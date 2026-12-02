-- =====================================================================
-- 007_consentimiento_privacidad.sql
-- Prueba del consentimiento a la política de privacidad (RGPD).
--
-- El RGPD (art. 7.1) obliga a poder DEMOSTRAR que cada persona aceptó la
-- política, sobre todo cuando se tratan datos de salud como la
-- frecuencia cardiaca (art. 9.2.a, consentimiento explícito). Por eso se
-- guarda, en la ficha de cada entrenador y de cada deportista:
--   · consentimiento_version: qué versión de la política aceptó
--     (p. ej. '2026-12-02', la fecha de "Última actualización").
--   · consentimiento_fecha:   cuándo la aceptó.
-- Si la política cambia, la app pide aceptarla otra vez.
--
-- Solo AÑADE columnas, una regla y un disparador; no cambia datos.
-- Aplicado al proyecto grupo-18 de Supabase el 2026-12-02 (aprobado por el grupo).
-- =====================================================================

alter table public.entrenadores
  add column consentimiento_version text,
  add column consentimiento_fecha timestamptz,
  -- Las dos a la vez o ninguna.
  add constraint entrenadores_consentimiento_completo
    check ((consentimiento_version is null) = (consentimiento_fecha is null));

alter table public.deportistas
  add column consentimiento_version text,
  add column consentimiento_fecha timestamptz,
  add constraint deportistas_consentimiento_completo
    check ((consentimiento_version is null) = (consentimiento_fecha is null));


-- ---------------------------------------------------------------------
-- Disparador ("trigger") que protege el consentimiento.
-- Un disparador es una función que PostgreSQL ejecuta SOLA antes de
-- guardar una fila. Este hace dos cosas:
--   1. La FECHA la pone siempre el servidor (now()), así nadie puede
--      escribir una fecha falsa desde el navegador.
--   2. Solo la PROPIA persona puede aceptar su política. Hace falta porque
--      el entrenador puede modificar la ficha de sus deportistas (política
--      RLS de 002): sin esto podría "aceptar" en nombre del deportista.
--      (Desde el panel de Supabase, sin usuario, sí se puede: sirve para
--      retirar el consentimiento si alguien lo pide por correo.)
-- ---------------------------------------------------------------------
create function privado.proteger_consentimiento()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.consentimiento_version is not distinct from old.consentimiento_version then
    -- No cambia la versión: la fecha tampoco se puede tocar a mano.
    new.consentimiento_fecha := old.consentimiento_fecha;
    return new;
  end if;

  if tg_op = 'UPDATE' and (select auth.uid()) is not null
     and old.usuario_id is distinct from (select auth.uid()) then
    raise exception 'Solo la propia persona puede aceptar la política de privacidad'
      using errcode = '42501';
  end if;

  new.consentimiento_fecha := case when new.consentimiento_version is null then null else now() end;
  return new;
end;
$$;

create trigger proteger_consentimiento
  before insert or update on public.entrenadores
  for each row execute function privado.proteger_consentimiento();

create trigger proteger_consentimiento
  before insert or update on public.deportistas
  for each row execute function privado.proteger_consentimiento();
