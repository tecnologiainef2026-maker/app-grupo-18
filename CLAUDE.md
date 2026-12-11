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

- **Diseño final: el artefacto NEXØ.** La app tiene que acabar pareciéndose
  al prototipo NEXØ (artefacto de claude.ai), pero sobre Supabase y
  respetando las decisiones de este fichero (ver "Diferencias con NEXØ").
  Plan por fases: **1** aspecto y organización (hecha) · **2** FC umbral,
  carga hrTSS, % de esfuerzo, calculadora, notas y comentarios (hecha,
  migración `005`) · **3** tareas compuestas y archivo del reloj (GPX/TCX)
  con análisis (hecha, migración `006`).
- **Frontend:** página estática con HTML, CSS y JavaScript "a mano", **sin
  paso de compilación** (nada de npm build, React, Vite…). Los ficheros que se
  publican están en `public/`:
  - `public/index.html`: la única página. Tiene la cabecera NEXØ con
    pestañas, las vistas (acceso, ficha y una por pestaña) y el **panel
    lateral** ("hoja") donde se abren fichas, sesiones y formularios.
  - `public/css/estilos.css`: identidad NEXØ (Michroma + JetBrains Mono,
    violeta / verde neón). Colores en variables; modo oscuro automático o con
    el botón "◐ Tema" (se guarda en `localStorage`).
  - `public/js/config.js`: URL de Supabase y clave **publishable** (pública).
  - `public/js/utilidades.js`: funciones comunes (mensajes, errores en
    español, fechas, ritmos, deportes, `esc()` para meter texto en HTML).
  - `public/js/datos.js`: carga todo de Supabase en el objeto `D` y calcula
    estados ("Planificada", "Sin registrar", "Hecho 92 %", "Para revisar").
    También define los 5 tests (`TIPOS_TEST`).
  - `public/js/vistas.js`: pinta las pestañas. En el Panel (los dos roles), un
    **calendario mensual** de sesiones (pastillas con el color del deporte y del
    estado; al pulsar un día salen debajo sus sesiones). Entrenador: Panel · Sesiones ·
    Deportistas · Tests. Deportista: Panel · Mis sesiones · Mi ficha · Mis
    tests. También la ficha del deportista (panel lateral) y "Editar mi ficha".
    Al final de la ficha del deportista, el entrenador puede **eliminar su
    perfil** (aviso de confirmación): se desconecta su Garmin y se llama a
    `rpc('eliminar_deportista')` (migración `008`), que borra la ficha, todo
    lo suyo en cascada y su cuenta; para volver tendrá que registrarse de nuevo.
  - `public/js/carga.js`: cálculos de la fase 2. **Carga hrTSS** =
    horas × hrIF² × 100, con hrIF = (FC − reposo) / (umbral − reposo); real si
    la sesión está registrada con FC, estimada (≈) si no. **% de esfuerzo**:
    elige el test de referencia (FTP en ciclismo; si no, el test de velocidad
    de distancia/duración más parecida) y calcula vatios o ritmo. Gráfica de
    carga semanal (8 semanas) y tabla de referencias / calculadora.
  - `public/js/reloj.js`: lee el archivo del reloj (GPX o TCX) **en el
    navegador** y lo resume en ≤ 480 puntos `{ n, t, d, fc, pot, alt }`, que
    se guardan en `sesiones_realizadas.traza`. También estadísticas por
    tramo, velocidad suavizada y vueltas de 1 km (5 km en ciclismo).
  - `public/js/analisis.js`: gráficas del detalle de sesión: **estructura
    prevista** (barras por serie, parte y descanso, coloreadas por % de
    esfuerzo) y **análisis con el archivo del reloj** (ritmo/potencia, FC y
    altitud, vueltas por zona respecto al test, resumen y cursor).
  - `public/js/tests.js`: bloque de tests (apuntar con notas, historial, mini
    gráfica, borrar). Los tiempos (2000 m, sprint) se escriben como 7:05 y se guardan
    en segundos.
  - `public/js/nueva-sesion.js`: formulario de sesión (tareas y circuitos).
    Como en NEXØ, cada tarea tiene un **"Tipo de tarea"** (distancia,
    potencia, tiempo, ritmo, frecuencia o compuesta) y solo se ven los
    campos de ese tipo; "Compuesta" despliega sus partes, y cada parte
    tiene también su tipo. Debajo van el % de esfuerzo (con pista de
    cálculo; la zona 1–5 se guarda sola a partir del %), la duración por
    serie en mm:ss (se guarda en minutos: 4:30 → 4,5; si se deja vacía, se
    estima; en las de tipo Tiempo no se pide, porque es ese tiempo), las
    series y el descanso (mm:ss).
    Se guarda un objetivo por tarea: el del tipo elegido y, si hay %, el
    calculado (en una tarea de potencia, con la FTP).
    Sirve para **crear y para editar** ("✎ Editar sesión" en el detalle):
    al editar se actualiza la fila de `sesiones` y, solo si se han tocado
    las tareas, se borran y se vuelven a crear (pide confirmación si el
    deportista ya apuntó algo en ellas, porque eso se pierde; el resumen de
    la sesión y la traza se mantienen). El deportista no se cambia al editar.
  - `public/js/sesion.js`: detalle de una sesión; el deportista registra lo
    realizado y el entrenador lo ve en solo lectura y puede eliminarla.
  - `public/js/app.js`: arranque, login, registro, ficha, pestañas (van en la
    dirección: `#panel`, `#sesiones`…), panel lateral y tema. Se carga el
    último porque es el que pone la app en marcha.
  - `public/js/garmin.js`: Garmin en el navegador. En "Mi ficha"
    (deportista) conectar / desconectar Garmin y asignar o descartar las
    actividades recibidas que no tienen sesión; al entrar, el deportista
    recoge sus actividades nuevas y se guardan solas en la sesión de ese
    día si hay **una** sin registrar (como lo realizado + `traza`); en el
    detalle de una sesión de hoy o futura, "⌚ Enviar a Garmin" (deportista
    y entrenador).
  - `public/privacidad.html`: **política de privacidad** (español e inglés),
    adaptada del artefacto del grupo a la app real. Enlazada desde el pie de
    todas las pantallas.
  - **Regla de seguridad del frontend:** todo dato de la base de datos que
    se meta en un `innerHTML` tiene que pasar por `esc()`.
- **Base de datos y login:** Supabase (PostgreSQL + Supabase Auth). Se usa
  **supabase-js cargado desde un CDN** con una etiqueta `<script>`, sin
  instalar nada.
- **Publicación:** Cloudflare (proyecto `app-grupo-18`, publicado como Worker
  con assets estáticos; funciona igual que Cloudflare Pages). Cada push a
  `main` se publica solo. La configuración está en `wrangler.jsonc`.
  Dirección: https://app-grupo-18.tecnologiainef2026.workers.dev
- **Garmin Connect** (programa de desarrolladores, plan *Starter*, OAuth
  2.0 con PKCE, **Activity API** y **Training API**; la documentación de
  Garmin es confidencial y no está en el repo). Como Garmin exige que el
  Client Secret esté en un servidor, el Worker tiene un programa,
  `worker/index.js`, que **solo** atiende `/garmin/...`
  (`run_worker_first` en `wrangler.jsonc`); el resto lo sirve Cloudflare
  como siempre. Guarda en el almacén **KV `GARMIN`** (Cloudflare) los
  tokens de cada deportista (nunca llegan al navegador), las actividades
  que Garmin empuja a `/garmin/push` (30 días, sin coordenadas GPS) y el
  último entrenamiento enviado de cada sesión. Sabe quién llama comprobando
  el JWT de Supabase con la clave pública y lee las sesiones **con ese
  JWT** (las RLS deciden): no usa la secret key. Secretos en Cloudflare
  (Settings → Variables and Secrets): `GARMIN_CLIENT_ID` y
  `GARMIN_CLIENT_SECRET`. En el portal de Garmin: redirect
  `/garmin/callback` y, en la herramienta de *endpoints*, `/garmin/push`
  para *activity details*, *deregistrations* y *user permissions*.
  Sesión → entrenamiento de Garmin: distancia/tiempo/duración = duración
  del paso; ritmo/potencia/frecuencia = objetivo con rango (±3 % / ±5 %);
  series = "repetir N" con descanso; las partes de una compuesta van
  dentro; un circuito = "repetir N" con sus tareas (sus series, en línea).
  Piragüismo no existe en la Training API: se envía como `GENERIC`
  (constante `DEPORTE_GARMIN`). Máximo 100 pasos.
- **Login (Supabase Auth):** correo y contraseña (mínimo 8 caracteres). La
  Site URL y las Redirect URLs de Supabase apuntan a la dirección de arriba.
  **"Confirm email" está DESACTIVADO** para poder probar sin límite de
  correos. ⚠️ Pendiente: activarlo antes de la entrega o de tener usuarios
  reales (Authentication → Sign In / Providers → Email).
- **Migraciones SQL:** en `supabase/migraciones/`, numeradas en orden
  (`001_...`, `002_...`).
- **Privacidad (RGPD):** al darse de alta, deportistas y entrenadores marcan
  una casilla obligatoria de consentimiento explícito. Se guarda
  `consentimiento_version` (= `VERSION_POLITICA` en `utilidades.js`) y
  `consentimiento_fecha` (la pone la base de datos). Quien no la haya
  aceptado, o tenga una versión antigua, ve la pantalla "Antes de seguir" al
  entrar y no puede usar la app hasta aceptarla. ⚠️ **Si cambia el texto de
  la política**, cambiad la fecha de "Última actualización" en
  `privacidad.html` **y** `VERSION_POLITICA`: así se vuelve a pedir a todos.
  Un disparador (migración `007`) impide que alguien acepte por otro (p. ej.
  el entrenador por su deportista); desde el panel de Supabase sí se puede
  vaciar para retirar un consentimiento que se pida por correo.

## Modelo de datos (resumen)

Todas las tablas están en el esquema `public`, con nombres en español, en
minúsculas y sin tildes. Detalle completo en `supabase/migraciones/001_tablas.sql`.

| Tabla | Clave primaria | Se relaciona con |
|---|---|---|
| `entrenadores` | `id_entrenador` (código aleatorio; el DNI es una columna única aparte) | Supabase Auth (`usuario_id`) |
| `deportistas` | `dni_deportista` | `entrenadores` (N:1), Auth (`usuario_id`). Tiene `fc_maxima`, `fc_umbral` y `fc_reposo` (regla: reposo < umbral ≤ máxima) |
| `test_ftp`, `test_vo2max`, `test_contrarreloj_30min`, `test_contrarreloj_2000m`, `test_sprint_200m` | `id_test` | `deportistas` (N:1) |
| `sesiones` | `id_sesion` | `deportistas` (N:1), `entrenadores` (N:1) |
| `sesiones_realizadas` | `id_sesion` (también FK) | `sesiones` (1:1) |
| `circuitos` | `id_circuito` | `sesiones` (N:1) |
| `tareas` | `id_tarea` | `sesiones` (N:1), `circuitos` (N:1, opcional) y **ella misma** (`id_tarea_padre`, reflexiva 1:N: las partes de una tarea compuesta). `esfuerzo_pct` y `test_referencia` guardan el % de esfuerzo y el test usado |
| `tareas_distancia`, `tareas_potencia`, `tareas_tiempo`, `tareas_ritmo`, `tareas_frecuencia` | `id_tarea` (también FK) | `tareas` (1:1) |
| `tareas_realizadas` | `id_tarea` (también FK) | `tareas` (1:1) |

Ideas clave:

- No hay relaciones N:M: todas son 1:N o 1:1.
- Columnas de la fase 2 (`005`): `notas` en las 5 tablas de tests y
  `comentario` en `sesiones_realizadas` y `tareas_realizadas`.
- Fase 3 (`006`): **tareas compuestas** = tareas con `id_tarea_padre`. La
  padre lleva series y descanso (y su duración por serie = suma de partes);
  cada parte lleva duración, % de esfuerzo y objetivos (en las tablas
  `tareas_*` de siempre), con `series` = 1 y sin circuito. Una FK compuesta
  `(id_tarea_padre, id_sesion)` obliga a que la parte sea de la misma sesión.
  Solo un nivel (lo controla la app). Lo realizado se registra por tarea
  padre, no por parte. **`sesiones_realizadas.traza`** (jsonb, < 300 KB)
  guarda el resumen del archivo del reloj; si existe, la carga hrTSS se
  calcula con su FC punto a punto.
- Migración `008`: función `public.eliminar_deportista(p_dni)` (security
  definer): comprueba que quien llama es su entrenador, borra la ficha (los
  tests, sesiones y registros se van en cascada) y la cuenta de `auth.users`
  (salvo que sea también la de un entrenador). Sin la secret key.
- Migración `007`: `consentimiento_version` y `consentimiento_fecha` en
  `entrenadores` y `deportistas` (las dos o ninguna) + disparador
  `privado.proteger_consentimiento`.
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

## Diferencias con NEXØ (decididas por el grupo)

El prototipo NEXØ hace algunas cosas de otra manera. Se mantiene lo decidido:

- **No hay pestaña "Entrenadores"**: el DNI y el correo de los entrenadores
  son privados; solo se publica nombre y especialidad.
- **Solo el entrenador prescribe sesiones** (en NEXØ el deportista también
  podía crearlas).
- **Cada uno se registra él mismo** y el deportista elige entrenador (en
  NEXØ el entrenador daba de alta a los deportistas con un código).
- **Deporte**: se guarda como `ciclismo`, `piraguismo` o `carrera` en la
  columna `deporte` (texto). Fichas antiguas con otro texto se muestran tal
  cual, con color neutro.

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
