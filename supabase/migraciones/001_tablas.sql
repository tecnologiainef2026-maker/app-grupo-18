-- =====================================================================
-- 001_tablas.sql
-- Crea las tablas de la app del Grupo 18 (prescripción y registro de
-- entrenamientos), traducidas del diagrama entidad-relación.
--
-- Convenciones:
--   * Nombres en español, en minúsculas, sin tildes y con guion bajo.
--   * Tablas en plural (deportistas, sesiones...).
--   * Las unidades van en el nombre de la columna cuando son fijas
--     (_min = minutos, _s = segundos, _w = vatios, _km = kilómetros).
--   * PK = clave primaria (identifica cada fila).
--     FK = clave foránea (apunta a la PK de otra tabla).
--
-- IMPORTANTE: este fichero NO se ha aplicado todavía a Supabase.
-- =====================================================================


-- ---------------------------------------------------------------------
-- ENTRENADORES
-- ---------------------------------------------------------------------
create table public.entrenadores (
  dni_entrenador text primary key,                         -- PK
  usuario_id     uuid unique
                 references auth.users (id) on delete set null,
                 -- Enlace con la cuenta de Supabase Auth (para RLS).
                 -- No aparece en el diagrama: se añade para el login.
  codigo         uuid not null unique default gen_random_uuid(),
                 -- Código público aleatorio. Sirve para que el deportista
                 -- elija entrenador sin ver su DNI. No está en el diagrama.
  nombre         text not null,
  correo         text not null unique,
  especialidad   text
);


-- ---------------------------------------------------------------------
-- DEPORTISTAS
-- Relación "Entrena": un entrenador (1) entrena a muchos deportistas (N)
-- El deportista se da de alta él mismo y después elige a su entrenador.
-- -> la FK dni_entrenador va en la tabla del lado N (deportistas).
-- ---------------------------------------------------------------------
create table public.deportistas (
  dni_deportista   text primary key,                       -- PK
  usuario_id       uuid unique
                   references auth.users (id) on delete set null,
  nombre           text not null,
  foto             text,          -- URL de la foto (p. ej. en Supabase Storage)
  fecha_nacimiento date,
  deporte          text,
  fc_maxima        smallint check (fc_maxima > 0),          -- pulsaciones/min
  fc_reposo        smallint check (fc_reposo > 0),          -- pulsaciones/min
  dni_entrenador   text
                   references public.entrenadores (dni_entrenador)
                   on delete set null                       -- FK
);


-- ---------------------------------------------------------------------
-- TESTS (5 tablas, una por test, como en el diagrama)
-- Relación "Realiza": un deportista (1) hace muchos tests (N)
-- -> la FK dni_deportista va en cada tabla de test.
-- El diagrama no indica clave primaria, así que se añade id_test.
-- ---------------------------------------------------------------------
create table public.test_ftp (
  id_test        bigint generated always as identity primary key,
  dni_deportista text not null
                 references public.deportistas (dni_deportista) on delete cascade,
  fecha          date not null default current_date,
  resultado      numeric not null          -- vatios (W)
);

create table public.test_vo2max (
  id_test        bigint generated always as identity primary key,
  dni_deportista text not null
                 references public.deportistas (dni_deportista) on delete cascade,
  fecha          date not null default current_date,
  resultado      numeric not null          -- ml/kg/min
);

create table public.test_contrarreloj_30min (
  id_test        bigint generated always as identity primary key,
  dni_deportista text not null
                 references public.deportistas (dni_deportista) on delete cascade,
  fecha          date not null default current_date,
  resultado      numeric not null          -- distancia (m) recorrida en 30 min
);

create table public.test_contrarreloj_2000m (
  id_test        bigint generated always as identity primary key,
  dni_deportista text not null
                 references public.deportistas (dni_deportista) on delete cascade,
  fecha          date not null default current_date,
  resultado      numeric not null          -- tiempo (s) en hacer 2000 m
);

create table public.test_sprint_200m (
  id_test        bigint generated always as identity primary key,
  dni_deportista text not null
                 references public.deportistas (dni_deportista) on delete cascade,
  fecha          date not null default current_date,
  resultado      numeric not null          -- tiempo (s) en hacer 200 m
);


-- ---------------------------------------------------------------------
-- SESIONES (lo que el entrenador prescribe)
-- "Realiza": deportista (1) - sesiones (N) -> FK dni_deportista
-- "Diseña":  entrenador (1) - sesiones (N) -> FK dni_entrenador
-- ---------------------------------------------------------------------
create table public.sesiones (
  id_sesion      bigint generated always as identity primary key,  -- PK
  dni_deportista text not null
                 references public.deportistas (dni_deportista) on delete cascade,
  dni_entrenador text
                 references public.entrenadores (dni_entrenador) on delete set null,
  fecha          date not null,
  hora           time,
  duracion_min   integer check (duracion_min > 0),
  objetivo       text,
  rpe_previsto   smallint check (rpe_previsto between 0 and 10)  -- escala 0-10
);


-- ---------------------------------------------------------------------
-- SESIONES REALIZADAS (lo que el deportista hizo de verdad)
-- "Registra": sesión (1) - sesión realizada (1)
-- -> la PK es a la vez FK a sesiones (como mucho 1 registro por sesión).
-- ---------------------------------------------------------------------
create table public.sesiones_realizadas (
  id_sesion          bigint primary key
                     references public.sesiones (id_sesion) on delete cascade,
  duracion_real_min  integer check (duracion_real_min >= 0),
  rpe_real           smallint check (rpe_real between 0 and 10),
  fc_media           smallint check (fc_media > 0),
  ritmo_medio        numeric check (ritmo_medio > 0),     -- min/km (4:30 -> 4.5)
  potencia_media_w   numeric check (potencia_media_w >= 0),
  distancia_km       numeric check (distancia_km >= 0)
);


-- ---------------------------------------------------------------------
-- CIRCUITOS (bloques de tareas que se repiten X series dentro de una sesión)
-- "Tienen": sesión (1) - circuitos (N) -> FK id_sesion
-- El diagrama no tiene PK propia, así que se añade id_circuito.
-- ---------------------------------------------------------------------
create table public.circuitos (
  id_circuito bigint generated always as identity primary key,     -- PK
  id_sesion   bigint not null
              references public.sesiones (id_sesion) on delete cascade,
  orden       smallint not null check (orden > 0),
  series      smallint not null default 1 check (series > 0),
  unique (id_sesion, orden),            -- no puede haber dos circuitos "nº 1" en la misma sesión
  unique (id_circuito, id_sesion)       -- necesario para la FK compuesta de tareas (ver abajo)
);


-- ---------------------------------------------------------------------
-- TAREAS (cada ejercicio/bloque de la sesión)
-- "Tienen": sesión (1) - tareas (N)   -> FK id_sesion (obligatoria)
-- "Tienen": circuito (1) - tareas (N) -> FK id_circuito (opcional)
-- La FK compuesta (id_circuito, id_sesion) garantiza que, si la tarea
-- está en un circuito, ese circuito sea de la MISMA sesión.
-- Si id_circuito está vacío (NULL), la FK compuesta no se comprueba.
-- ---------------------------------------------------------------------
create table public.tareas (
  id_tarea           bigint generated always as identity primary key,  -- PK
  id_sesion          bigint not null
                     references public.sesiones (id_sesion) on delete cascade,
  id_circuito        bigint,
  orden              smallint not null check (orden > 0),
  descanso_s         integer check (descanso_s >= 0),
  zona_entrenamiento smallint check (zona_entrenamiento between 1 and 7),
  series             smallint not null default 1 check (series > 0),
  duracion_min       numeric check (duracion_min > 0),
  foreign key (id_circuito, id_sesion)
    references public.circuitos (id_circuito, id_sesion) on delete cascade
);


-- ---------------------------------------------------------------------
-- TIPOS DE TAREA (relaciones 1:1 "Tiene" con tareas)
-- Cada tabla guarda el objetivo concreto de la tarea. La PK es a la vez
-- FK a tareas. Una tarea puede tener varios (p. ej. 5 km a 250 W).
-- ---------------------------------------------------------------------
create table public.tareas_distancia (
  id_tarea  bigint primary key
            references public.tareas (id_tarea) on delete cascade,
  distancia numeric not null check (distancia > 0),
  unidad    text not null check (unidad in ('m', 'km'))
);

create table public.tareas_potencia (
  id_tarea   bigint primary key
             references public.tareas (id_tarea) on delete cascade,
  potencia_w numeric not null check (potencia_w > 0)
);

create table public.tareas_tiempo (
  id_tarea bigint primary key
           references public.tareas (id_tarea) on delete cascade,
  tiempo_s integer not null check (tiempo_s > 0)
);

create table public.tareas_ritmo (
  id_tarea bigint primary key
           references public.tareas (id_tarea) on delete cascade,
  ritmo    numeric not null check (ritmo > 0),
  unidad   text not null check (unidad in ('min/km', 'km/h'))
);

create table public.tareas_frecuencia (
  id_tarea   bigint primary key
             references public.tareas (id_tarea) on delete cascade,
  frecuencia numeric not null check (frecuencia > 0),
  unidad     text not null check (unidad in ('rpm', 'pal/min'))  -- pal/min = paladas por minuto
);


-- ---------------------------------------------------------------------
-- TAREAS REALIZADAS
-- "Registra": tarea (1) - tarea realizada (1) -> PK que es también FK.
-- ---------------------------------------------------------------------
create table public.tareas_realizadas (
  id_tarea          bigint primary key
                    references public.tareas (id_tarea) on delete cascade,
  estado            text not null default 'pendiente'
                    check (estado in ('pendiente', 'completada', 'parcial', 'no_realizada')),
  duracion_real_min numeric check (duracion_real_min >= 0),
  fc_media          smallint check (fc_media > 0),
  ritmo_medio       numeric check (ritmo_medio > 0),      -- min/km
  potencia_media_w  numeric check (potencia_media_w >= 0),
  distancia_km      numeric check (distancia_km >= 0)
);


-- ---------------------------------------------------------------------
-- ÍNDICES en las claves foráneas
-- PostgreSQL crea índices para las PK y los UNIQUE, pero NO para las FK.
-- Sin ellos, buscar "las sesiones de un deportista" o borrar en cascada
-- obliga a recorrer la tabla entera.
-- ---------------------------------------------------------------------
create index on public.deportistas (dni_entrenador);
create index on public.test_ftp (dni_deportista);
create index on public.test_vo2max (dni_deportista);
create index on public.test_contrarreloj_30min (dni_deportista);
create index on public.test_contrarreloj_2000m (dni_deportista);
create index on public.test_sprint_200m (dni_deportista);
create index on public.sesiones (dni_deportista);
create index on public.sesiones (dni_entrenador);
create index on public.tareas (id_sesion);
create index on public.tareas (id_circuito, id_sesion);
-- circuitos (id_sesion) ya queda cubierto por unique (id_sesion, orden).
