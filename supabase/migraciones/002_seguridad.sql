-- =====================================================================
-- 002_seguridad.sql
-- Activa RLS (Row Level Security, seguridad a nivel de fila) en todas
-- las tablas y crea las políticas iniciales.
--
-- Idea general:
--   * Sin iniciar sesión (rol "anon") no se puede leer ni escribir nada:
--     con RLS activado, todo lo que no permite una política está prohibido.
--   * El ENTRENADOR ve y gestiona a SUS deportistas y les prescribe
--     sesiones, circuitos y tareas.
--   * El DEPORTISTA se da de alta él mismo, elige a su entrenador, ve sus
--     sesiones y registra lo que ha hecho (sesiones/tareas realizadas) y
--     sus tests.
--   * Cada usuario de Supabase Auth se reconoce por la columna usuario_id
--     de entrenadores o deportistas.
--
-- IMPORTANTE: este fichero NO se ha aplicado todavía a Supabase.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. FUNCIONES DE AYUDA
-- Van en un esquema "privado" que la API de Supabase no publica, para que
-- nadie pueda llamarlas desde fuera como si fueran endpoints.
--
-- "security definer" = la función se ejecuta con los permisos de quien la
-- creó, saltándose RLS. Hace falta porque, si no, la política de
-- deportistas tendría que consultar deportistas, que a su vez aplicaría
-- la política... y se entraría en un bucle infinito.
-- "set search_path = ''" obliga a escribir public.tabla, para que nadie
-- pueda colar una tabla falsa con el mismo nombre.
-- ---------------------------------------------------------------------
create schema if not exists privado;
grant usage on schema privado to authenticated;

-- DNI del entrenador que ha iniciado sesión (NULL si no es entrenador).
create function privado.mi_dni_entrenador()
returns text
language sql stable security definer set search_path = ''
as $$
  select dni_entrenador from public.entrenadores
  where usuario_id = (select auth.uid());
$$;

-- DNI del deportista que ha iniciado sesión (NULL si no es deportista).
create function privado.mi_dni_deportista()
returns text
language sql stable security definer set search_path = ''
as $$
  select dni_deportista from public.deportistas
  where usuario_id = (select auth.uid());
$$;

-- DNI del entrenador del deportista que ha iniciado sesión.
create function privado.mi_entrenador()
returns text
language sql stable security definer set search_path = ''
as $$
  select dni_entrenador from public.deportistas
  where usuario_id = (select auth.uid());
$$;

-- ¿El deportista p_dni está entrenado por el usuario actual?
create function privado.es_mi_deportista(p_dni text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.deportistas d
    where d.dni_deportista = p_dni
      and d.dni_entrenador = privado.mi_dni_entrenador()
  );
$$;

-- ¿El usuario actual es ese deportista o su entrenador?
create function privado.puede_ver_deportista(p_dni text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select p_dni = privado.mi_dni_deportista()
      or privado.es_mi_deportista(p_dni);
$$;

-- ¿El usuario actual puede ver la sesión? (es su deportista o su entrenador)
create function privado.puede_ver_sesion(p_id_sesion bigint)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.sesiones s
    where s.id_sesion = p_id_sesion
      and privado.puede_ver_deportista(s.dni_deportista)
  );
$$;

-- ¿El usuario actual es el entrenador del deportista de la sesión?
create function privado.es_entrenador_de_sesion(p_id_sesion bigint)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.sesiones s
    where s.id_sesion = p_id_sesion
      and privado.es_mi_deportista(s.dni_deportista)
  );
$$;

-- Lo mismo, pero partiendo de una tarea (para las tablas tareas_*).
create function privado.puede_ver_tarea(p_id_tarea bigint)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.tareas t
    where t.id_tarea = p_id_tarea
      and privado.puede_ver_sesion(t.id_sesion)
  );
$$;

create function privado.es_entrenador_de_tarea(p_id_tarea bigint)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.tareas t
    where t.id_tarea = p_id_tarea
      and privado.es_entrenador_de_sesion(t.id_sesion)
  );
$$;

-- Solo los usuarios con sesión iniciada pueden usar estas funciones.
revoke all on all functions in schema privado from public;
grant execute on all functions in schema privado to authenticated;


-- ---------------------------------------------------------------------
-- 2. ACTIVAR RLS EN TODAS LAS TABLAS
-- ---------------------------------------------------------------------
alter table public.entrenadores            enable row level security;
alter table public.deportistas             enable row level security;
alter table public.test_ftp                enable row level security;
alter table public.test_vo2max             enable row level security;
alter table public.test_contrarreloj_30min enable row level security;
alter table public.test_contrarreloj_2000m enable row level security;
alter table public.test_sprint_200m        enable row level security;
alter table public.sesiones                enable row level security;
alter table public.sesiones_realizadas     enable row level security;
alter table public.circuitos               enable row level security;
alter table public.tareas                  enable row level security;
alter table public.tareas_distancia        enable row level security;
alter table public.tareas_potencia         enable row level security;
alter table public.tareas_tiempo           enable row level security;
alter table public.tareas_ritmo            enable row level security;
alter table public.tareas_frecuencia       enable row level security;
alter table public.tareas_realizadas       enable row level security;


-- ---------------------------------------------------------------------
-- 3. POLÍTICAS
-- "using"      = qué filas EXISTENTES puedes ver / modificar / borrar.
-- "with check" = cómo deben quedar las filas que INSERTAS o MODIFICAS.
-- Todas son "to authenticated": no hay ninguna para "anon".
-- ---------------------------------------------------------------------

-- ENTRENADORES ---------------------------------------------------------
-- Cada entrenador solo ve su propia ficha completa. Los demás usuarios
-- ven únicamente nombre y especialidad, a través de la función
-- public.lista_entrenadores() (ver sección 4).
create policy "entrenadores: ver mi ficha"
  on public.entrenadores for select to authenticated
  using (usuario_id = (select auth.uid()));

create policy "entrenadores: darme de alta"
  on public.entrenadores for insert to authenticated
  with check (usuario_id = (select auth.uid()));

create policy "entrenadores: editar mi ficha"
  on public.entrenadores for update to authenticated
  using (usuario_id = (select auth.uid()))
  with check (usuario_id = (select auth.uid()));

-- (No hay política de borrado: un entrenador no se borra desde la app.)

-- DEPORTISTAS ----------------------------------------------------------
create policy "deportistas: ver mi ficha o las de mis deportistas"
  on public.deportistas for select to authenticated
  using (
    usuario_id = (select auth.uid())
    or dni_entrenador = (select privado.mi_dni_entrenador())
  );

-- Cada deportista crea su propia ficha (y en ella elige entrenador).
create policy "deportistas: darme de alta"
  on public.deportistas for insert to authenticated
  with check (usuario_id = (select auth.uid()));

create policy "deportistas: editar mi ficha o las de mis deportistas"
  on public.deportistas for update to authenticated
  using (
    usuario_id = (select auth.uid())
    or dni_entrenador = (select privado.mi_dni_entrenador())
  )
  with check (
    usuario_id = (select auth.uid())
    or dni_entrenador = (select privado.mi_dni_entrenador())
  );

create policy "deportistas: el entrenador borra a sus deportistas"
  on public.deportistas for delete to authenticated
  using (dni_entrenador = (select privado.mi_dni_entrenador()));

-- TESTS (las 5 tablas tienen las mismas reglas) -----------------------
-- El deportista y su entrenador pueden ver, apuntar, corregir y borrar.
create policy "test_ftp: deportista o su entrenador"
  on public.test_ftp for all to authenticated
  using (privado.puede_ver_deportista(dni_deportista))
  with check (privado.puede_ver_deportista(dni_deportista));

create policy "test_vo2max: deportista o su entrenador"
  on public.test_vo2max for all to authenticated
  using (privado.puede_ver_deportista(dni_deportista))
  with check (privado.puede_ver_deportista(dni_deportista));

create policy "test_contrarreloj_30min: deportista o su entrenador"
  on public.test_contrarreloj_30min for all to authenticated
  using (privado.puede_ver_deportista(dni_deportista))
  with check (privado.puede_ver_deportista(dni_deportista));

create policy "test_contrarreloj_2000m: deportista o su entrenador"
  on public.test_contrarreloj_2000m for all to authenticated
  using (privado.puede_ver_deportista(dni_deportista))
  with check (privado.puede_ver_deportista(dni_deportista));

create policy "test_sprint_200m: deportista o su entrenador"
  on public.test_sprint_200m for all to authenticated
  using (privado.puede_ver_deportista(dni_deportista))
  with check (privado.puede_ver_deportista(dni_deportista));

-- SESIONES -------------------------------------------------------------
-- Las ven el deportista y su entrenador; solo el entrenador las prescribe.
create policy "sesiones: ver las mías o las de mis deportistas"
  on public.sesiones for select to authenticated
  using (privado.puede_ver_deportista(dni_deportista));

create policy "sesiones: el entrenador prescribe"
  on public.sesiones for insert to authenticated
  with check (
    privado.es_mi_deportista(dni_deportista)
    and dni_entrenador = (select privado.mi_dni_entrenador())
  );

create policy "sesiones: el entrenador modifica"
  on public.sesiones for update to authenticated
  using (privado.es_mi_deportista(dni_deportista))
  with check (
    privado.es_mi_deportista(dni_deportista)
    and dni_entrenador = (select privado.mi_dni_entrenador())
  );

create policy "sesiones: el entrenador borra"
  on public.sesiones for delete to authenticated
  using (privado.es_mi_deportista(dni_deportista));

-- SESIONES REALIZADAS --------------------------------------------------
-- El deportista registra lo que hizo; el entrenador también puede corregir.
create policy "sesiones_realizadas: deportista o su entrenador"
  on public.sesiones_realizadas for all to authenticated
  using (privado.puede_ver_sesion(id_sesion))
  with check (privado.puede_ver_sesion(id_sesion));

-- CIRCUITOS y TAREAS ---------------------------------------------------
-- Los ve quien ve la sesión; solo el entrenador los crea, cambia o borra.
create policy "circuitos: ver"
  on public.circuitos for select to authenticated
  using (privado.puede_ver_sesion(id_sesion));
create policy "circuitos: el entrenador crea"
  on public.circuitos for insert to authenticated
  with check (privado.es_entrenador_de_sesion(id_sesion));
create policy "circuitos: el entrenador modifica"
  on public.circuitos for update to authenticated
  using (privado.es_entrenador_de_sesion(id_sesion))
  with check (privado.es_entrenador_de_sesion(id_sesion));
create policy "circuitos: el entrenador borra"
  on public.circuitos for delete to authenticated
  using (privado.es_entrenador_de_sesion(id_sesion));

create policy "tareas: ver"
  on public.tareas for select to authenticated
  using (privado.puede_ver_sesion(id_sesion));
create policy "tareas: el entrenador crea"
  on public.tareas for insert to authenticated
  with check (privado.es_entrenador_de_sesion(id_sesion));
create policy "tareas: el entrenador modifica"
  on public.tareas for update to authenticated
  using (privado.es_entrenador_de_sesion(id_sesion))
  with check (privado.es_entrenador_de_sesion(id_sesion));
create policy "tareas: el entrenador borra"
  on public.tareas for delete to authenticated
  using (privado.es_entrenador_de_sesion(id_sesion));

-- TIPOS DE TAREA (mismas reglas que tareas, pero partiendo de id_tarea) --
create policy "tareas_distancia: ver"
  on public.tareas_distancia for select to authenticated
  using (privado.puede_ver_tarea(id_tarea));
create policy "tareas_distancia: el entrenador gestiona"
  on public.tareas_distancia for all to authenticated
  using (privado.es_entrenador_de_tarea(id_tarea))
  with check (privado.es_entrenador_de_tarea(id_tarea));

create policy "tareas_potencia: ver"
  on public.tareas_potencia for select to authenticated
  using (privado.puede_ver_tarea(id_tarea));
create policy "tareas_potencia: el entrenador gestiona"
  on public.tareas_potencia for all to authenticated
  using (privado.es_entrenador_de_tarea(id_tarea))
  with check (privado.es_entrenador_de_tarea(id_tarea));

create policy "tareas_tiempo: ver"
  on public.tareas_tiempo for select to authenticated
  using (privado.puede_ver_tarea(id_tarea));
create policy "tareas_tiempo: el entrenador gestiona"
  on public.tareas_tiempo for all to authenticated
  using (privado.es_entrenador_de_tarea(id_tarea))
  with check (privado.es_entrenador_de_tarea(id_tarea));

create policy "tareas_ritmo: ver"
  on public.tareas_ritmo for select to authenticated
  using (privado.puede_ver_tarea(id_tarea));
create policy "tareas_ritmo: el entrenador gestiona"
  on public.tareas_ritmo for all to authenticated
  using (privado.es_entrenador_de_tarea(id_tarea))
  with check (privado.es_entrenador_de_tarea(id_tarea));

create policy "tareas_frecuencia: ver"
  on public.tareas_frecuencia for select to authenticated
  using (privado.puede_ver_tarea(id_tarea));
create policy "tareas_frecuencia: el entrenador gestiona"
  on public.tareas_frecuencia for all to authenticated
  using (privado.es_entrenador_de_tarea(id_tarea))
  with check (privado.es_entrenador_de_tarea(id_tarea));

-- TAREAS REALIZADAS ----------------------------------------------------
-- El deportista registra cómo le fue cada tarea; el entrenador puede corregir.
create policy "tareas_realizadas: deportista o su entrenador"
  on public.tareas_realizadas for all to authenticated
  using (privado.puede_ver_tarea(id_tarea))
  with check (privado.puede_ver_tarea(id_tarea));


-- ---------------------------------------------------------------------
-- 4. ELEGIR ENTRENADOR SIN VER SUS DATOS PERSONALES
-- Estas dos funciones están en "public", así que la app puede llamarlas
-- con supabase.rpc('nombre_funcion'). Son "security definer" para poder
-- leer la tabla entrenadores, pero solo devuelven o cambian lo justo.
-- ---------------------------------------------------------------------

-- Lista de entrenadores: SOLO código, nombre y especialidad (ni DNI ni
-- correo). es_mi_entrenador = true marca el entrenador del deportista
-- que pregunta, para que la app pueda mostrar "Tu entrenador: ...".
-- Uso: supabase.rpc('lista_entrenadores')
create function public.lista_entrenadores()
returns table (codigo uuid, nombre text, especialidad text, es_mi_entrenador boolean)
language sql stable security definer set search_path = ''
as $$
  select e.codigo, e.nombre, e.especialidad,
         coalesce(e.dni_entrenador = privado.mi_entrenador(), false)
  from public.entrenadores e
  order by e.nombre;
$$;

-- El deportista que ha iniciado sesión elige (o cambia) su entrenador
-- usando el código que le ha dado lista_entrenadores().
-- Uso: supabase.rpc('elegir_entrenador', { p_codigo: '...' })
create function public.elegir_entrenador(p_codigo uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_dni_entrenador text;
begin
  select dni_entrenador into v_dni_entrenador
  from public.entrenadores where codigo = p_codigo;

  if v_dni_entrenador is null then
    raise exception 'No existe ningún entrenador con ese código';
  end if;

  update public.deportistas
  set dni_entrenador = v_dni_entrenador
  where usuario_id = (select auth.uid());

  if not found then
    raise exception 'Primero tienes que crear tu ficha de deportista';
  end if;
end;
$$;

-- Por defecto cualquiera podría ejecutarlas; solo los usuarios con
-- sesión iniciada pueden.
revoke all on function public.lista_entrenadores() from public, anon;
revoke all on function public.elegir_entrenador(uuid) from public, anon;
grant execute on function public.lista_entrenadores() to authenticated;
grant execute on function public.elegir_entrenador(uuid) to authenticated;
