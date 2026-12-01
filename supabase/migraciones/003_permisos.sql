-- =====================================================================
-- 003_permisos.sql
-- Da permiso a los usuarios con sesión iniciada (rol "authenticated")
-- para usar las tablas. Sin esto, la app recibe "permission denied for
-- table ...", aunque las políticas RLS estén bien.
--
-- En PostgreSQL hay dos capas de seguridad:
--   1. GRANT (este fichero): ¿puede este tipo de usuario usar la tabla?
--   2. RLS (002_seguridad.sql): de esa tabla, ¿qué FILAS puede tocar?
-- Hacen falta las dos. Los proyectos nuevos de Supabase ya no dan la
-- capa 1 automáticamente a las tablas creadas con SQL.
--
-- Al rol "anon" (sin iniciar sesión) NO se le da ningún permiso.
--
-- Aplicado al proyecto grupo-18 de Supabase el 2026-12-01.
-- =====================================================================

grant select, insert, update, delete on
  public.entrenadores,
  public.deportistas,
  public.test_ftp,
  public.test_vo2max,
  public.test_contrarreloj_30min,
  public.test_contrarreloj_2000m,
  public.test_sprint_200m,
  public.sesiones,
  public.sesiones_realizadas,
  public.circuitos,
  public.tareas,
  public.tareas_distancia,
  public.tareas_potencia,
  public.tareas_tiempo,
  public.tareas_ritmo,
  public.tareas_frecuencia,
  public.tareas_realizadas
to authenticated;
