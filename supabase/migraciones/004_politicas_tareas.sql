-- =====================================================================
-- 004_politicas_tareas.sql
-- Arregla el aviso de Supabase "Multiple Permissive Policies" en las 5
-- tablas de objetivos de las tareas.
--
-- Problema: cada tabla tenía dos políticas que se aplicaban al LEER:
--   * "ver"                      (select)  -> deportista y entrenador
--   * "el entrenador gestiona"   (for all) -> incluía también select
-- Así que en cada lectura PostgreSQL comprobaba las dos.
--
-- Solución: cambiar "el entrenador gestiona" (todas las acciones) por tres
-- políticas, una para crear, otra para modificar y otra para borrar.
-- La de "ver" no se toca. Quién puede hacer qué NO cambia:
--   * el deportista ve los objetivos de sus tareas, pero no los toca;
--   * el entrenador los ve, crea, modifica y borra (de sus deportistas).
-- Es el mismo esquema que ya usan las tablas "tareas" y "circuitos".
--
-- Aplicado al proyecto grupo-18 de Supabase el 2026-12-01.
-- =====================================================================

-- TAREAS_DISTANCIA -----------------------------------------------------
drop policy "tareas_distancia: el entrenador gestiona" on public.tareas_distancia;
create policy "tareas_distancia: el entrenador crea"
  on public.tareas_distancia for insert to authenticated
  with check (privado.es_entrenador_de_tarea(id_tarea));
create policy "tareas_distancia: el entrenador modifica"
  on public.tareas_distancia for update to authenticated
  using (privado.es_entrenador_de_tarea(id_tarea))
  with check (privado.es_entrenador_de_tarea(id_tarea));
create policy "tareas_distancia: el entrenador borra"
  on public.tareas_distancia for delete to authenticated
  using (privado.es_entrenador_de_tarea(id_tarea));

-- TAREAS_POTENCIA ------------------------------------------------------
drop policy "tareas_potencia: el entrenador gestiona" on public.tareas_potencia;
create policy "tareas_potencia: el entrenador crea"
  on public.tareas_potencia for insert to authenticated
  with check (privado.es_entrenador_de_tarea(id_tarea));
create policy "tareas_potencia: el entrenador modifica"
  on public.tareas_potencia for update to authenticated
  using (privado.es_entrenador_de_tarea(id_tarea))
  with check (privado.es_entrenador_de_tarea(id_tarea));
create policy "tareas_potencia: el entrenador borra"
  on public.tareas_potencia for delete to authenticated
  using (privado.es_entrenador_de_tarea(id_tarea));

-- TAREAS_TIEMPO --------------------------------------------------------
drop policy "tareas_tiempo: el entrenador gestiona" on public.tareas_tiempo;
create policy "tareas_tiempo: el entrenador crea"
  on public.tareas_tiempo for insert to authenticated
  with check (privado.es_entrenador_de_tarea(id_tarea));
create policy "tareas_tiempo: el entrenador modifica"
  on public.tareas_tiempo for update to authenticated
  using (privado.es_entrenador_de_tarea(id_tarea))
  with check (privado.es_entrenador_de_tarea(id_tarea));
create policy "tareas_tiempo: el entrenador borra"
  on public.tareas_tiempo for delete to authenticated
  using (privado.es_entrenador_de_tarea(id_tarea));

-- TAREAS_RITMO ---------------------------------------------------------
drop policy "tareas_ritmo: el entrenador gestiona" on public.tareas_ritmo;
create policy "tareas_ritmo: el entrenador crea"
  on public.tareas_ritmo for insert to authenticated
  with check (privado.es_entrenador_de_tarea(id_tarea));
create policy "tareas_ritmo: el entrenador modifica"
  on public.tareas_ritmo for update to authenticated
  using (privado.es_entrenador_de_tarea(id_tarea))
  with check (privado.es_entrenador_de_tarea(id_tarea));
create policy "tareas_ritmo: el entrenador borra"
  on public.tareas_ritmo for delete to authenticated
  using (privado.es_entrenador_de_tarea(id_tarea));

-- TAREAS_FRECUENCIA ----------------------------------------------------
drop policy "tareas_frecuencia: el entrenador gestiona" on public.tareas_frecuencia;
create policy "tareas_frecuencia: el entrenador crea"
  on public.tareas_frecuencia for insert to authenticated
  with check (privado.es_entrenador_de_tarea(id_tarea));
create policy "tareas_frecuencia: el entrenador modifica"
  on public.tareas_frecuencia for update to authenticated
  using (privado.es_entrenador_de_tarea(id_tarea))
  with check (privado.es_entrenador_de_tarea(id_tarea));
create policy "tareas_frecuencia: el entrenador borra"
  on public.tareas_frecuencia for delete to authenticated
  using (privado.es_entrenador_de_tarea(id_tarea));
