-- =====================================================================
-- 006_fase3_compuestas_y_reloj.sql
-- Fase 3 de NEXØ: tareas compuestas y archivo del reloj.
-- Solo AÑADE columnas y reglas; no borra ni cambia datos. Las columnas
-- nuevas pueden quedar vacías, así que lo que ya existe sigue siendo válido.
--
-- No hacen falta políticas nuevas: las de "tareas" se basan en id_sesion
-- (las partes también lo tienen) y las de "sesiones_realizadas" en
-- id_sesion, así que cubren las columnas nuevas.
--
-- Aplicado al proyecto grupo-18 de Supabase el 2026-12-01 (aprobado por el grupo).
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. TAREAS COMPUESTAS: "tareas dentro de tareas"
-- Ejemplo: 4 series de [1000 m al 90 % + 2 min al 60 %].
--   · La tarea "padre" lleva las series y el descanso.
--   · Cada parte es otra fila de "tareas" con id_tarea_padre = la del
--     padre, y sus objetivos van en las tablas de siempre
--     (tareas_distancia, tareas_potencia...).
-- Es una relación REFLEXIVA 1:N (una tabla que se apunta a sí misma):
-- una tarea se compone de 0..N partes.
-- ---------------------------------------------------------------------

-- Necesario para la clave foránea compuesta de abajo.
alter table public.tareas
  add constraint tareas_id_tarea_id_sesion_key unique (id_tarea, id_sesion);

alter table public.tareas
  add column id_tarea_padre bigint,
  -- La parte tiene que ser de la MISMA sesión que su padre: por eso la
  -- clave foránea usa las dos columnas. Si se borra el padre, se borran
  -- sus partes (cascade).
  add constraint tareas_padre_fkey foreign key (id_tarea_padre, id_sesion)
    references public.tareas (id_tarea, id_sesion) on delete cascade,
  -- Una tarea no puede ser parte de sí misma.
  add constraint tareas_padre_distinto check (id_tarea_padre <> id_tarea);

-- Índice para encontrar rápido las partes de una tarea.
create index on public.tareas (id_tarea_padre, id_sesion);


-- ---------------------------------------------------------------------
-- 2. ARCHIVO DEL RELOJ (GPX o TCX)
-- La app lee el archivo en el navegador y guarda solo un RESUMEN:
-- unos 480 puntos con tiempo, distancia, FC, potencia y altitud, en
-- formato JSON. Ejemplo (abreviado):
--   { "n": "Rodaje.gpx", "t": [0, 5, 10, ...], "d": [0, 18, 37, ...],
--     "fc": [98, 112, ...], "alt": [12.5, 12.8, ...] }
-- jsonb = JSON guardado en un formato que PostgreSQL entiende y comprime.
-- ---------------------------------------------------------------------
alter table public.sesiones_realizadas
  add column traza jsonb,
  -- Tiene que ser un objeto JSON y no pasar de ~300 KB (un resumen ocupa
  -- unos 15-30 KB; así nadie puede llenar la base de datos).
  add constraint sesiones_realizadas_traza_valida check (
    traza is null or (jsonb_typeof(traza) = 'object' and octet_length(traza::text) < 300000)
  );
