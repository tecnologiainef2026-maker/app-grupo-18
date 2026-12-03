-- =====================================================================
-- 008_eliminar_deportista.sql
-- El entrenador puede ELIMINAR el perfil de uno de sus deportistas,
-- incluida su CUENTA (correo y contraseña de Supabase Auth). Si el
-- deportista quiere volver, tendrá que crearse una cuenta nueva.
--
-- Por qué hace falta una función:
--   · Borrar la fila de "deportistas" ya lo permite la política RLS
--     "deportistas: el entrenador borra a sus deportistas" (002), y al
--     borrarla se borran solos (ON DELETE CASCADE) sus tests, sus
--     sesiones, sus tareas y todo lo que registró.
--   · Pero la cuenta vive en auth.users, una tabla de Supabase que la app
--     no puede tocar con la clave pública (y la secret key está prohibida).
--     Una función "security definer" se ejecuta con los permisos de quien
--     la creó (el administrador), así que sí puede borrarla, PERO solo
--     después de comprobar que quien la llama es el entrenador de ese
--     deportista.
--
-- La app la llama con supabase.rpc('eliminar_deportista', { p_dni }).
-- Solo AÑADE una función; no cambia tablas, columnas ni políticas.
-- Aplicada al proyecto grupo-18 de Supabase el 2026-12-03 (aprobado por el grupo).
-- =====================================================================

create function public.eliminar_deportista(p_dni text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_usuario uuid;
begin
  -- 1. Solo su entrenador (con sesión iniciada) puede eliminarlo.
  if not coalesce(privado.es_mi_deportista(p_dni), false) then
    raise exception 'Solo su entrenador puede eliminar a este deportista'
      using errcode = '42501';
  end if;

  -- 2. Se borra la ficha (y, en cascada, sus tests, sesiones y registros).
  select usuario_id into v_usuario from public.deportistas where dni_deportista = p_dni;
  delete from public.deportistas where dni_deportista = p_dni;

  -- 3. Se borra su cuenta, salvo que esa cuenta sea también la de un
  --    entrenador (o la de quien está borrando): esa no se toca.
  if v_usuario is not null
     and v_usuario is distinct from (select auth.uid())
     and not exists (select 1 from public.entrenadores where usuario_id = v_usuario) then
    delete from auth.users where id = v_usuario;
  end if;
end;
$$;

-- Por defecto cualquiera podría ejecutarla: solo los usuarios con sesión.
revoke all on function public.eliminar_deportista(text) from public, anon;
grant execute on function public.eliminar_deportista(text) to authenticated;
