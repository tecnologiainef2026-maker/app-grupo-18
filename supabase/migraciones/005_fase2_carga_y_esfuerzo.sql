-- =====================================================================
-- 005_fase2_carga_y_esfuerzo.sql
-- Columnas nuevas para la fase 2 de NEXØ. Solo AÑADE columnas: no borra
-- ni cambia nada de lo que ya hay, y todas pueden quedar vacías (NULL),
-- así que las filas que ya existen siguen siendo válidas.
--
-- No hacen falta políticas nuevas: las políticas RLS y los permisos
-- (GRANT) son por tabla y cubren también las columnas nuevas.
--
-- Aplicado al proyecto grupo-18 de Supabase el 2026-12-01 (aprobado por el grupo).
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. FC umbral (LTHR) del deportista
-- Es la frecuencia cardiaca que se puede mantener unos 60 min a tope.
-- Con ella (y la FC en reposo) se calcula la carga de entrenamiento:
--     hrIF  = (FC media − FC reposo) / (FC umbral − FC reposo)
--     hrTSS = horas × hrIF² × 100
-- Ejemplo: 1 h justo en el umbral = 100 hrTSS.
-- ---------------------------------------------------------------------
alter table public.deportistas
  add column fc_umbral smallint check (fc_umbral > 0);   -- pulsaciones/min

-- La FC umbral tiene que estar entre la FC en reposo y la FC máxima.
-- (Si alguna de las tres está vacía, no se comprueba.)
alter table public.deportistas
  add constraint deportistas_fc_coherentes check (
    (fc_umbral is null or fc_reposo is null or fc_umbral > fc_reposo) and
    (fc_umbral is null or fc_maxima is null or fc_umbral <= fc_maxima) and
    (fc_reposo is null or fc_maxima is null or fc_reposo < fc_maxima)
  );


-- ---------------------------------------------------------------------
-- 2. % de esfuerzo de cada tarea
-- El entrenador puede escribir "85 %" en vez de los vatios o el ritmo.
-- La app elige el test del deportista que mejor encaja (FTP para
-- potencia; contrarreloj o sprint para ritmo/distancia...), calcula el
-- objetivo y lo guarda en tareas_potencia / tareas_ritmo como siempre.
-- Aquí se guarda el % y qué test se usó, para poder enseñarlo después
-- ("85 % de la FTP").
-- ---------------------------------------------------------------------
alter table public.tareas
  add column esfuerzo_pct numeric check (esfuerzo_pct > 0 and esfuerzo_pct <= 200),
  add column test_referencia text check (test_referencia in (
    'test_ftp', 'test_vo2max', 'test_contrarreloj_30min',
    'test_contrarreloj_2000m', 'test_sprint_200m'
  ));


-- ---------------------------------------------------------------------
-- 3. Notas en los tests ("con viento", "después de una semana suave"...)
-- ---------------------------------------------------------------------
alter table public.test_ftp                add column notas text;
alter table public.test_vo2max             add column notas text;
alter table public.test_contrarreloj_30min add column notas text;
alter table public.test_contrarreloj_2000m add column notas text;
alter table public.test_sprint_200m        add column notas text;


-- ---------------------------------------------------------------------
-- 4. Comentarios del deportista en lo realizado
-- ---------------------------------------------------------------------
alter table public.sesiones_realizadas add column comentario text;
alter table public.tareas_realizadas   add column comentario text;
