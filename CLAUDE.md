# App Grupo 18

## Qué es la app

Una aplicación web para la **prescripción de entrenamientos y su posterior
registro**:

- El **entrenador** diseña (prescribe) sesiones para sus deportistas. Cada
  sesión se compone de tareas, que pueden agruparse en circuitos, y cada tarea
  tiene un objetivo de distancia, potencia, tiempo, ritmo y/o frecuencia.
- El **deportista** consulta sus sesiones y registra lo que ha hecho de verdad
  (duración, RPE, frecuencia cardiaca, ritmo, potencia, distancia), además de
  sus tests de rendimiento (FTP, VO2 máx, contrarrelojes y sprint).

## Miembros del grupo

- Martin Antelo
- Alvaro Anes
- Gonzalo Aguin

## Tecnología

- **Frontend:** página estática con HTML, CSS y JavaScript "a mano", **sin
  paso de compilación** (nada de npm build, React, Vite…). Los ficheros que se
  publican están en `public/`:
  - `public/index.html`: la única página; tiene varias "vistas" (acceso,
    ficha, inicio, deportista, nueva sesión, detalle de sesión) que se
    enseñan u ocultan desde JavaScript.
  - `public/css/estilos.css`: estilos (colores en variables al principio).
  - `public/js/config.js`: URL de Supabase y clave **publishable** (pública).
  - `public/js/utilidades.js`: funciones comunes (mensajes, errores en
    español, formatos de fecha y ritmo).
  - `public/js/entrenador.js`: "Mis deportistas", sesiones de un deportista
    y formulario "Nueva sesión" (tareas y circuitos).
  - `public/js/deportista.js`: "Mis sesiones" del deportista.
  - `public/js/tests.js`: tests de rendimiento (apuntar, ver historial y
    borrar). El mismo bloque aparece en el inicio del deportista y en la
    vista del deportista que abre el entrenador. Los tiempos (2000 m,
    sprint) se escriben como 7:05 y se guardan en segundos.
  - `public/js/sesion.js`: detalle de una sesión; el deportista registra lo
    realizado y el entrenador lo ve en solo lectura.
  - `public/js/app.js`: arranque, login, registro y ficha. Se carga el
    último porque es el que pone la app en marcha.
- **Base de datos y login:** Supabase (PostgreSQL + Supabase Auth). Se usa
  **supabase-js cargado desde un CDN** con una etiqueta `<script>`, sin
  instalar nada.
- **Publicación:** Cloudflare (proyecto `app-grupo-18`, publicado como Worker
  con assets estáticos; funciona igual que Cloudflare Pages). Cada push a
  `main` se publica solo. La configuración está en `wrangler.jsonc`.
  Dirección: https://app-grupo-18.tecnologiainef2026.workers.dev
- **Login (Supabase Auth):** correo y contraseña (mínimo 8 caracteres). La
  Site URL y las Redirect URLs de Supabase apuntan a la dirección de arriba.
  **"Confirm email" está DESACTIVADO** para poder probar sin límite de
  correos. ⚠️ Pendiente: activarlo antes de la entrega o de tener usuarios
  reales (Authentication → Sign In / Providers → Email).
- **Migraciones SQL:** en `supabase/migraciones/`, numeradas en orden
  (`001_...`, `002_...`).

## Modelo de datos (resumen)

Todas las tablas están en el esquema `public`, con nombres en español, en
minúsculas y sin tildes. Detalle completo en `supabase/migraciones/001_tablas.sql`.

| Tabla | Clave primaria | Se relaciona con |
|---|---|---|
| `entrenadores` | `id_entrenador` (código aleatorio; el DNI es una columna única aparte) | Supabase Auth (`usuario_id`) |
| `deportistas` | `dni_deportista` | `entrenadores` (N:1), Auth (`usuario_id`) |
| `test_ftp`, `test_vo2max`, `test_contrarreloj_30min`, `test_contrarreloj_2000m`, `test_sprint_200m` | `id_test` | `deportistas` (N:1) |
| `sesiones` | `id_sesion` | `deportistas` (N:1), `entrenadores` (N:1) |
| `sesiones_realizadas` | `id_sesion` (también FK) | `sesiones` (1:1) |
| `circuitos` | `id_circuito` | `sesiones` (N:1) |
| `tareas` | `id_tarea` | `sesiones` (N:1), `circuitos` (N:1, opcional) |
| `tareas_distancia`, `tareas_potencia`, `tareas_tiempo`, `tareas_ritmo`, `tareas_frecuencia` | `id_tarea` (también FK) | `tareas` (1:1) |
| `tareas_realizadas` | `id_tarea` (también FK) | `tareas` (1:1) |

Ideas clave:

- No hay relaciones N:M: todas son 1:N o 1:1.
- Lo **prescrito** (`sesiones`, `tareas`) y lo **realizado**
  (`sesiones_realizadas`, `tareas_realizadas`) están en tablas separadas.
- Una tarea siempre pertenece a una sesión. Si además está en un circuito,
  ese circuito tiene que ser de la misma sesión (lo garantiza una clave
  foránea compuesta).
- Alta de usuarios: entrenadores y deportistas se registran ellos mismos.
  El deportista, al darse de alta, elige a su entrenador de la lista.
  De los entrenadores solo se publica nombre y especialidad: la app usa
  `supabase.rpc('lista_entrenadores')` y guarda el `id_entrenador` elegido
  en la ficha del deportista. El DNI y el correo del entrenador solo los ve
  él mismo; `deportistas` y `sesiones` guardan `id_entrenador`, no el DNI.
- Seguridad: RLS activado en todas las tablas (`002_seguridad.sql`). Un
  entrenador solo ve a sus deportistas; un deportista solo ve lo suyo; sin
  iniciar sesión no se ve nada.

## Reglas para Claude

1. **Explica cada cambio para principiantes.** Somos estudiantes: di qué has
   cambiado, por qué y cómo funciona, sin dar por sabida la jerga (si usas
   términos como "clave foránea" o "RLS", explícalos).
2. **No cambies tablas sin aprobación.** Nada de crear, modificar o borrar
   tablas, columnas o políticas en Supabase (ni aplicar migraciones) sin que
   el grupo lo apruebe antes de forma explícita. Proponer cambios en ficheros
   `.sql` del repo sí está permitido.
3. **No uses nunca la secret key de Supabase** (ni la antigua `service_role`).
   En el frontend solo va la clave pública (publishable / `anon`); la
   seguridad la dan las políticas RLS. Si algo parece necesitar la secret key,
   para y pregunta.
