// =====================================================================
// worker/index.js — Conexión con Garmin Connect (parte "servidor")
//
// La página (public/) es estática: la sirve Cloudflare tal cual. Este
// programa solo atiende las direcciones /garmin/... (ver wrangler.jsonc,
// "run_worker_first"). Hace falta un servidor porque Garmin exige que el
// Client Secret no esté nunca en el navegador.
//
// Qué guarda en el almacén KV "GARMIN" (un diccionario clave -> valor):
//   estado:<aleatorio>        datos del inicio de la conexión (10 min)
//   token:<usuario>           tokens de Garmin del deportista
//   garmin:<id de Garmin>     a qué usuario de la app corresponde
//   act:<usuario>:<id>        actividad recibida, esperando a que el
//                             deportista abra la app (30 días como mucho)
//   envio:<id_sesion>         entrenamiento enviado a Garmin (para
//                             sustituirlo si se vuelve a enviar)
//
// Quién es quién: el navegador manda su sesión de Supabase (el "JWT") y
// aquí se comprueba con Supabase, con la clave PÚBLICA. Para leer una
// sesión de entrenamiento se usa ese mismo JWT, así que las políticas RLS
// deciden qué puede ver cada uno. Nunca se usa la secret key de Supabase.
//
// Variables (wrangler.jsonc y secretos de Cloudflare):
//   SUPABASE_URL, SUPABASE_CLAVE_PUBLICA         (públicas)
//   GARMIN_CLIENT_ID, GARMIN_CLIENT_SECRET       (secretos)
// =====================================================================

const GARMIN_AUTORIZAR = 'https://connect.garmin.com/oauth2Confirm';
const GARMIN_TOKEN = 'https://diauth.garmin.com/di-oauth2-service/oauth/token';
const GARMIN_API = 'https://apis.garmin.com';

// Deporte de la app -> deporte de la Training API. El piragüismo no existe
// en Garmin: se envía como "GENERIC" (si vuestro reloj no lo acepta,
// cambiadlo por 'CARDIO_TRAINING').
const DEPORTE_GARMIN = { carrera: 'RUNNING', ciclismo: 'CYCLING', piraguismo: 'GENERIC' };

const DIAS_ACTIVIDAD = 30;     // cuánto espera una actividad sin recoger
const PUNTOS_TRAZA = 480;      // como en public/js/reloj.js
const MAX_PASOS = 100;         // límite de Garmin para un deporte

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/garmin/')) return env.ASSETS.fetch(request);
    try {
      return await atender(request, env, ctx, url);
    } catch (error) {
      if (error instanceof ErrorApp) return json({ error: error.message }, error.estado);
      console.error(error);
      return json({ error: 'Error inesperado en el servidor. Inténtalo de nuevo.' }, 500);
    }
  },
};

class ErrorApp extends Error {
  constructor(mensaje, estado = 400) { super(mensaje); this.estado = estado; }
}

async function atender(request, env, ctx, url) {
  const ruta = `${request.method} ${url.pathname}`;
  switch (ruta) {
    case 'POST /garmin/push': return recibirDeGarmin(request, env, ctx);
    case 'GET /garmin/callback': return volverDeGarmin(request, env, url);
    case 'POST /garmin/conectar': return conectar(request, env, url);
    case 'GET /garmin/estado': return estado(request, env);
    case 'POST /garmin/desconectar': return desconectar(request, env);
    case 'POST /garmin/enviar': return enviarSesion(request, env);
    case 'GET /garmin/actividades': return listarActividades(request, env);
    case 'POST /garmin/actividades/borrar': return borrarActividades(request, env);
    case 'POST /garmin/olvidar-deportista': return olvidarDeportista(request, env);
    default: return json({ error: 'No existe.' }, 404);
  }
}


// ---------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------
function json(datos, estado = 200) {
  return new Response(JSON.stringify(datos), {
    status: estado,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

function base64url(bytes) {
  let texto = '';
  for (const b of new Uint8Array(bytes)) texto += String.fromCharCode(b);
  return btoa(texto).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const aleatorio = (n) => base64url(crypto.getRandomValues(new Uint8Array(n)));

async function leerKV(env, clave) {
  const texto = await env.GARMIN.get(clave);
  return texto ? JSON.parse(texto) : null;
}

const guardarKV = (env, clave, valor, segundos) =>
  env.GARMIN.put(clave, JSON.stringify(valor), segundos ? { expirationTtl: segundos } : undefined);

async function clavesConPrefijo(env, prefijo) {
  const claves = [];
  let cursor;
  do {
    const pagina = await env.GARMIN.list({ prefix: prefijo, cursor });
    claves.push(...pagina.keys.map((k) => k.name));
    cursor = pagina.list_complete ? null : pagina.cursor;
  } while (cursor);
  return claves;
}

async function leerCuerpo(request) {
  try { return await request.json(); } catch { throw new ErrorApp('Petición mal formada.'); }
}


// ---------------------------------------------------------------------
// Supabase: quién hace la petición y consultas con SU sesión (RLS)
// ---------------------------------------------------------------------
async function usuarioDe(request, env) {
  const coincide = (request.headers.get('Authorization') || '').match(/^Bearer (.+)$/);
  if (!coincide) throw new ErrorApp('Inicia sesión para usar Garmin.', 401);
  const respuesta = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: env.SUPABASE_CLAVE_PUBLICA, Authorization: `Bearer ${coincide[1]}` },
  });
  const usuario = respuesta.ok ? await respuesta.json() : null;
  if (!usuario || !usuario.id) throw new ErrorApp('Tu sesión ha caducado. Vuelve a entrar.', 401);
  return { id: usuario.id, jwt: coincide[1] };
}

async function consultar(env, usuario, ruta) {
  const respuesta = await fetch(`${env.SUPABASE_URL}/rest/v1/${ruta}`, {
    headers: { apikey: env.SUPABASE_CLAVE_PUBLICA, Authorization: `Bearer ${usuario.jwt}`, Accept: 'application/json' },
  });
  if (!respuesta.ok) throw new ErrorApp('No se han podido leer los datos de la sesión.', 502);
  return respuesta.json();
}

// Un registro 1:1 de PostgREST puede llegar como objeto o como lista.
const uno = (x) => (Array.isArray(x) ? x[0] || null : x || null);


// ---------------------------------------------------------------------
// Tokens de Garmin
// ---------------------------------------------------------------------
// Client ID y Client Secret de los secretos de Cloudflare. Se les quitan
// los espacios y saltos de línea que se cuelan al copiar y pegar. Si
// faltan, se avisa claramente en vez de mandar "undefined" a Garmin.
function credenciales(env) {
  const id = String(env.GARMIN_CLIENT_ID || '').trim();
  const secreto = String(env.GARMIN_CLIENT_SECRET || '').trim();
  const faltan = [!id && 'GARMIN_CLIENT_ID', !secreto && 'GARMIN_CLIENT_SECRET'].filter(Boolean);
  if (faltan.length) {
    throw new ErrorApp(`La conexión con Garmin no está configurada: falta ${faltan.join(' y ')} en Cloudflare ` +
      '(Workers → app-grupo-18 → Settings → Variables and Secrets, de tipo Secret).', 503);
  }
  return { id, secreto };
}

async function pedirToken(env, campos) {
  const { id, secreto } = credenciales(env);
  const respuesta = await fetch(GARMIN_TOKEN, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${btoa(`${id}:${secreto}`)}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams(campos),
  });
  if (!respuesta.ok) return null;
  const t = await respuesta.json();
  const ahora = Date.now();
  return {
    access: t.access_token,
    refresh: t.refresh_token,
    caduca: ahora + (t.expires_in || 0) * 1000,
    caducaRefresh: ahora + (t.refresh_token_expires_in || 0) * 1000,
  };
}

// Devuelve un token de acceso válido del usuario (lo renueva si hace falta).
async function tokenDe(env, idUsuario) {
  const guardado = await leerKV(env, `token:${idUsuario}`);
  if (!guardado) return null;
  // Garmin recomienda renovarlo 10 minutos antes de que caduque.
  if (guardado.caduca - 600000 > Date.now()) return guardado;
  const nuevo = await pedirToken(env, { grant_type: 'refresh_token', refresh_token: guardado.refresh });
  if (!nuevo) {
    // El permiso ya no vale (caducó o lo retiró): hay que volver a conectar.
    await olvidarUsuario(env, idUsuario, guardado.garmin);
    return null;
  }
  const actualizado = { ...guardado, ...nuevo };
  await guardarKV(env, `token:${idUsuario}`, actualizado);
  return actualizado;
}

async function olvidarUsuario(env, idUsuario, idGarmin, borrarActividadesTambien = true) {
  const borrar = [`token:${idUsuario}`];
  if (idGarmin) borrar.push(`garmin:${idGarmin}`);
  if (borrarActividadesTambien) borrar.push(...await clavesConPrefijo(env, `act:${idUsuario}:`));
  await Promise.all(borrar.map((clave) => env.GARMIN.delete(clave)));
}

function garmin(token, metodo, ruta, cuerpo) {
  return fetch(`${GARMIN_API}${ruta}`, {
    method: metodo,
    headers: {
      Authorization: `Bearer ${token.access}`,
      ...(cuerpo ? { 'Content-Type': 'application/json' } : {}),
    },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });
}

// Traduce un error de la Training API a un mensaje para el usuario.
async function errorGarmin(respuesta, que) {
  let detalle = '';
  try { detalle = (await respuesta.json()).errorMessage || ''; } catch { /* sin cuerpo */ }
  const mensajes = {
    401: 'Garmin no reconoce el permiso. El deportista tiene que volver a conectar Garmin.',
    403: 'Garmin no permite esta operación.',
    412: 'El deportista no ha dado permiso para importar entrenamientos. Puede activarlo en Garmin Connect (Aplicaciones conectadas → NEXØ).',
    429: 'Garmin ha recibido demasiadas peticiones. Prueba otra vez dentro de un minuto.',
  };
  const mensaje = mensajes[respuesta.status] || `Garmin no ha aceptado ${que}${detalle ? `: ${detalle}` : '.'}`;
  return new ErrorApp(mensaje, 502);
}


// ---------------------------------------------------------------------
// 1. Conectar la cuenta (OAuth 2.0 con PKCE)
// ---------------------------------------------------------------------
async function conectar(request, env, url) {
  const usuario = await usuarioDe(request, env);
  const { id: clientId } = credenciales(env);
  const ficha = await consultar(env, usuario, `deportistas?usuario_id=eq.${usuario.id}&select=dni_deportista`);
  if (!ficha.length) throw new ErrorApp('Solo los deportistas pueden conectar su cuenta de Garmin.', 403);

  // PKCE: un secreto de un solo uso (verificador) y su huella SHA-256
  // (desafío). Garmin recibe el desafío; al volver, demostramos que
  // tenemos el verificador. "state" sirve para reconocer la vuelta.
  const verificador = aleatorio(48);
  const desafio = base64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verificador)));
  const estadoOAuth = aleatorio(24);
  await guardarKV(env, `estado:${estadoOAuth}`, { usuario: usuario.id, verificador }, 600);

  const destino = new URL(GARMIN_AUTORIZAR);
  destino.search = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    code_challenge: desafio,
    code_challenge_method: 'S256',
    redirect_uri: `${url.origin}/garmin/callback`,
    state: estadoOAuth,
  });
  return json({ url: destino.toString() });
}

async function volverDeGarmin(request, env, url) {
  const volver = (resultado) => Response.redirect(`${url.origin}/?garmin=${resultado}#mificha`, 302);
  const codigo = url.searchParams.get('code');
  const estadoOAuth = url.searchParams.get('state');
  if (!estadoOAuth) return volver('error');
  const inicio = await leerKV(env, `estado:${estadoOAuth}`);
  await env.GARMIN.delete(`estado:${estadoOAuth}`);
  if (!inicio) return volver('caducado');
  if (!codigo) return volver('cancelado');

  let token;
  try { credenciales(env); } catch { return volver('config'); }
  token = await pedirToken(env, {
    grant_type: 'authorization_code',
    code: codigo,
    code_verifier: inicio.verificador,
    redirect_uri: `${url.origin}/garmin/callback`,
  });
  if (!token) return volver('error');

  const respuesta = await garmin(token, 'GET', '/partner-gateway/rest/user/id');
  const idGarmin = respuesta.ok ? (await respuesta.json()).userId : null;
  if (!idGarmin) return volver('error');
  let permisos = null;
  const respuestaPermisos = await garmin(token, 'GET', '/partner-gateway/rest/user/permissions');
  if (respuestaPermisos.ok) permisos = (await respuestaPermisos.json()).permissions || null;

  // Si esta cuenta de Garmin estaba unida a otro usuario, o este usuario
  // tenía otra cuenta de Garmin, se deshace la unión anterior.
  const anteriorUsuario = await env.GARMIN.get(`garmin:${idGarmin}`);
  if (anteriorUsuario && anteriorUsuario !== inicio.usuario) await olvidarUsuario(env, anteriorUsuario, null);
  const anterior = await leerKV(env, `token:${inicio.usuario}`);
  if (anterior && anterior.garmin !== idGarmin) await env.GARMIN.delete(`garmin:${anterior.garmin}`);

  await guardarKV(env, `token:${inicio.usuario}`, { ...token, garmin: idGarmin, permisos, desde: new Date().toISOString() });
  await env.GARMIN.put(`garmin:${idGarmin}`, inicio.usuario);
  return volver('conectado');
}

async function estado(request, env) {
  const usuario = await usuarioDe(request, env);
  const guardado = await leerKV(env, `token:${usuario.id}`);
  if (!guardado) return json({ conectado: false });
  return json({ conectado: true, desde: guardado.desde, permisos: guardado.permisos });
}

// Garmin obliga a avisarle si la app ofrece "Desconectar".
async function desconectar(request, env) {
  const usuario = await usuarioDe(request, env);
  const guardado = await leerKV(env, `token:${usuario.id}`);
  if (!guardado) return json({ conectado: false });
  const token = await tokenDe(env, usuario.id);
  if (token) await garmin(token, 'DELETE', '/partner-gateway/rest/user/registration');
  await olvidarUsuario(env, usuario.id, guardado.garmin);
  return json({ conectado: false });
}


// ---------------------------------------------------------------------
// 2. Enviar una sesión al calendario de Garmin (Training API)
// ---------------------------------------------------------------------
const CAMPOS_TAREA = 'id_tarea,id_tarea_padre,id_circuito,orden,series,duracion_min,descanso_s,esfuerzo_pct,' +
  'tareas_distancia(distancia,unidad),tareas_potencia(potencia_w),tareas_tiempo(tiempo_s),' +
  'tareas_ritmo(ritmo,unidad),tareas_frecuencia(frecuencia,unidad)';

async function enviarSesion(request, env) {
  const usuario = await usuarioDe(request, env);
  const { id_sesion: idSesion } = await leerCuerpo(request);
  if (!Number.isInteger(idSesion)) throw new ErrorApp('Falta la sesión.');

  // Con el JWT de quien pulsa: si no es el deportista ni su entrenador,
  // las políticas RLS no devuelven nada.
  const filas = await consultar(env, usuario, `sesiones?id_sesion=eq.${idSesion}` +
    `&select=id_sesion,fecha,objetivo,deportistas(usuario_id,nombre,deporte),circuitos(id_circuito,series),tareas(${CAMPOS_TAREA})`);
  const sesion = filas[0];
  if (!sesion) throw new ErrorApp('No se encuentra la sesión (o no tienes permiso para verla).', 404);
  const deportista = uno(sesion.deportistas);
  if (!deportista || !deportista.usuario_id) throw new ErrorApp('El deportista de esta sesión no tiene cuenta en la app.', 409);

  const token = await tokenDe(env, deportista.usuario_id);
  if (!token) {
    throw new ErrorApp(deportista.usuario_id === usuario.id
      ? 'Primero conecta tu cuenta de Garmin en «Mi ficha».'
      : `${deportista.nombre} no ha conectado su cuenta de Garmin.`, 409);
  }

  const entrenamiento = entrenamientoGarmin(sesion, deportista.deporte);

  // Si ya se envió antes, se borra el anterior para no duplicarlo.
  const anterior = await leerKV(env, `envio:${idSesion}`);
  if (anterior && anterior.usuario === deportista.usuario_id) {
    await garmin(token, 'DELETE', `/training-api/workout/v2/${anterior.workoutId}`);
  }

  const creado = await garmin(token, 'POST', '/workoutportal/workout/v2', entrenamiento);
  if (!creado.ok) throw await errorGarmin(creado, 'el entrenamiento');
  const { workoutId } = await creado.json();

  const programado = await garmin(token, 'POST', '/training-api/schedule/', { workoutId, date: sesion.fecha });
  if (!programado.ok) throw await errorGarmin(programado, 'la fecha del entrenamiento');
  let scheduleId = null;
  try { const p = await programado.json(); scheduleId = typeof p === 'number' ? p : p.scheduleId ?? null; } catch { /* sin cuerpo */ }

  await guardarKV(env, `envio:${idSesion}`, { usuario: deportista.usuario_id, workoutId, scheduleId, fecha: sesion.fecha }, 400 * 86400);
  return json({ ok: true, workoutId, fecha: sesion.fecha, pasos: contarPasos(entrenamiento.segments[0].steps) });
}

function claveDeporte(deporte) {
  const d = String(deporte || '').toLowerCase();
  if (d.includes('cicl') || d.includes('bici')) return 'ciclismo';
  if (d.includes('pira') || d.includes('kayak') || d.includes('canoa')) return 'piraguismo';
  if (d.includes('carr') || d.includes('corr') || d.includes('atlet')) return 'carrera';
  return d;
}

// Convierte la sesión (tareas, circuitos y partes) en un entrenamiento de
// Garmin: pasos de distancia/tiempo con un objetivo (rango), bloques
// "repetir N veces" para las series y pasos de descanso.
function entrenamientoGarmin(sesion, deporte) {
  const clave = claveDeporte(deporte);
  const deporteGarmin = DEPORTE_GARMIN[clave] || 'GENERIC';
  const tareas = sesion.tareas || [];
  const series = new Map((sesion.circuitos || []).map((c) => [c.id_circuito, c.series || 1]));
  const partesDe = (t) => tareas.filter((p) => p.id_tarea_padre === t.id_tarea).sort((a, b) => a.orden - b.orden);
  const principales = tareas.filter((t) => !t.id_tarea_padre).sort((a, b) => a.orden - b.orden);

  // Agrupa las tareas seguidas del mismo circuito (igual que el formulario).
  const bloques = [];
  for (const tarea of principales) {
    const ultimo = bloques[bloques.length - 1];
    if (tarea.id_circuito !== null && ultimo && ultimo.circuito === tarea.id_circuito) ultimo.tareas.push(tarea);
    else bloques.push({ circuito: tarea.id_circuito, tareas: [tarea] });
  }

  const pasos = [];
  for (const bloque of bloques) {
    if (bloque.circuito === null) {
      pasos.push(...pasosDeTarea(bloque.tareas[0], partesDe, clave, false));
    } else {
      // Dentro de un circuito, las series de cada tarea se escriben seguidas
      // (Garmin no documenta bloques repetidos dentro de otros).
      const interiores = bloque.tareas.flatMap((t) => pasosDeTarea(t, partesDe, clave, true));
      pasos.push(repetir(series.get(bloque.circuito) || 1, interiores));
    }
  }
  const pasosFinales = pasos.flatMap((p) => (p.type === 'WorkoutRepeatStep' && p.repeatValue === 1 ? p.steps : [p]));
  if (!pasosFinales.length) throw new ErrorApp('La sesión no tiene tareas que enviar.');
  numerarPasos(pasosFinales);
  if (contarPasos(pasosFinales) > MAX_PASOS) {
    throw new ErrorApp(`La sesión tiene demasiados pasos para Garmin (máximo ${MAX_PASOS}). Agrupa series o reduce tareas.`);
  }

  const nombre = (sesion.objetivo || '').trim() || `Sesión ${sesion.fecha}`;
  return {
    workoutName: `NEXØ · ${nombre}`.slice(0, 60),
    description: (sesion.objetivo || 'Sesión prescrita en NEXØ').slice(0, 1024),
    sport: deporteGarmin,
    poolLength: null,
    poolLengthUnit: null,
    workoutProvider: 'NEXO',
    workoutSourceId: 'NEXO',
    isSessionTransitionEnabled: false,
    segments: [{ segmentOrder: 1, sport: deporteGarmin, poolLength: null, poolLengthUnit: null, steps: pasosFinales }],
  };
}

// Pasos de una tarea con sus series y descansos. "enLinea": escribir las
// series una detrás de otra en vez de con un bloque "repetir".
function pasosDeTarea(tarea, partesDe, deporte, enLinea) {
  const partes = partesDe(tarea);
  const n = tarea.series || 1;
  const intensidad = n > 1 || partes.length ? 'INTERVAL' : 'ACTIVE';
  const serie = partes.length ? partes.map((p) => paso(p, deporte, intensidad)) : [paso(tarea, deporte, intensidad)];
  const descanso = tarea.descanso_s > 0 ? [pasoDescanso(tarea.descanso_s)] : [];
  if (n <= 1) return serie;
  if (!enLinea) return [repetir(n, [...serie, ...descanso])];
  const lista = [];
  // Cada serie lleva su propia copia de los pasos (cada uno tendrá su número).
  for (let i = 0; i < n; i++) lista.push(...structuredClone([...serie, ...(i < n - 1 ? descanso : [])]));
  return lista;
}

function paso(tarea, deporte, intensidad) {
  const distancia = uno(tarea.tareas_distancia);
  const tiempo = uno(tarea.tareas_tiempo);
  const potencia = uno(tarea.tareas_potencia);
  const ritmo = uno(tarea.tareas_ritmo);
  const frecuencia = uno(tarea.tareas_frecuencia);

  const p = { type: 'WorkoutStep', stepOrder: 0, intensity: intensidad, description: null };
  if (distancia) {
    Object.assign(p, { durationType: 'DISTANCE', durationValue: distancia.distancia * (distancia.unidad === 'km' ? 1000 : 1), durationValueType: 'METER' });
  } else if (tiempo) {
    Object.assign(p, { durationType: 'TIME', durationValue: tiempo.tiempo_s, durationValueType: null });
  } else if (tarea.duracion_min > 0) {
    Object.assign(p, { durationType: 'TIME', durationValue: Math.round(tarea.duracion_min * 60), durationValueType: null });
  } else {
    Object.assign(p, { durationType: 'OPEN', durationValue: null, durationValueType: null });
  }

  // Objetivo: un rango alrededor del valor prescrito.
  Object.assign(p, { targetType: 'OPEN', targetValue: null, targetValueLow: null, targetValueHigh: null, targetValueType: null });
  if (potencia) {
    Object.assign(p, { targetType: 'POWER', targetValueLow: Math.round(potencia.potencia_w * 0.95), targetValueHigh: Math.round(potencia.potencia_w * 1.05) });
  } else if (ritmo) {
    // Garmin quiere la velocidad en m/s (también para el ritmo).
    const ms = ritmo.unidad === 'km/h' ? ritmo.ritmo / 3.6 : 1000 / (ritmo.ritmo * 60);
    Object.assign(p, {
      targetType: ritmo.unidad === 'km/h' || deporte === 'ciclismo' ? 'SPEED' : 'PACE',
      targetValueLow: Math.round(ms * 0.97 * 1000) / 1000,
      targetValueHigh: Math.round(ms * 1.03 * 1000) / 1000,
    });
  } else if (frecuencia) {
    Object.assign(p, { targetType: 'CADENCE', targetValueLow: Math.round(frecuencia.frecuencia * 0.95), targetValueHigh: Math.round(frecuencia.frecuencia * 1.05) });
  }

  const notas = [];
  if (tarea.esfuerzo_pct) notas.push(`${tarea.esfuerzo_pct} % de esfuerzo`);
  if (frecuencia && frecuencia.unidad === 'pal/min') notas.push(`${frecuencia.frecuencia} paladas/min`);
  if (notas.length) p.description = notas.join(' · ').slice(0, 512);
  return p;
}

function pasoDescanso(segundos) {
  return {
    type: 'WorkoutStep', stepOrder: 0, intensity: 'REST', description: null,
    durationType: 'TIME', durationValue: segundos, durationValueType: null,
    targetType: 'OPEN', targetValue: null, targetValueLow: null, targetValueHigh: null, targetValueType: null,
  };
}

function repetir(veces, pasos) {
  return {
    type: 'WorkoutRepeatStep', stepOrder: 0, repeatType: 'REPEAT_UNTIL_STEPS_CMPLT', repeatValue: veces,
    skipLastRestStep: pasos.length > 0 && pasos[pasos.length - 1].intensity === 'REST',
    steps: pasos,
  };
}

function numerarPasos(pasos) {
  let n = 0;
  const recorrer = (lista) => lista.forEach((p) => { p.stepOrder = ++n; if (p.steps) recorrer(p.steps); });
  recorrer(pasos);
}

function contarPasos(pasos) {
  return pasos.reduce((total, p) => total + 1 + (p.steps ? contarPasos(p.steps) : 0), 0);
}


// ---------------------------------------------------------------------
// 3. Actividades que envía Garmin (Activity API, servicio "push")
// ---------------------------------------------------------------------
// Garmin exige responder 200 enseguida (antes de 30 s) y procesar después:
// para eso está ctx.waitUntil.
async function recibirDeGarmin(request, env, ctx) {
  const clientId = String(env.GARMIN_CLIENT_ID || '').trim();
  if (!clientId || (request.headers.get('garmin-client-id') || '').trim() !== clientId) return json({ error: 'No autorizado.' }, 401);
  let cuerpo;
  try { cuerpo = await request.json(); } catch { return json({ error: 'JSON no válido.' }, 400); }
  ctx.waitUntil(procesarPush(env, cuerpo).catch((e) => console.error('push', e)));
  return new Response('OK', { status: 200 });
}

async function procesarPush(env, cuerpo) {
  for (const baja of cuerpo.deregistrations || []) {
    const idUsuario = await env.GARMIN.get(`garmin:${baja.userId}`);
    if (idUsuario) await olvidarUsuario(env, idUsuario, baja.userId);
  }
  for (const cambio of cuerpo.userPermissionsChange || []) {
    const idUsuario = await env.GARMIN.get(`garmin:${cambio.userId}`);
    const guardado = idUsuario && await leerKV(env, `token:${idUsuario}`);
    if (guardado) await guardarKV(env, `token:${idUsuario}`, { ...guardado, permisos: cambio.permissions || [] });
  }
  // activityDetails trae el resumen y las muestras; activities, solo el
  // resumen (no sustituye a una actividad que ya tenga traza).
  const lista = [
    ...(cuerpo.activities || []).map((a) => ({ resumen: a, muestras: null, userId: a.userId })),
    ...(cuerpo.manuallyUpdatedActivities || []).map((a) => ({ resumen: a, muestras: null, userId: a.userId })),
    ...(cuerpo.activityDetails || []).map((a) => ({
      resumen: { ...(a.summary || {}), activityId: a.activityId ?? a.summary?.activityId, summaryId: a.summaryId },
      muestras: a.samples || [], userId: a.userId,
    })),
  ];
  for (const { resumen, muestras, userId } of lista) {
    if (resumen.isParent) continue;          // el "padre" de un multideporte
    const idUsuario = await env.GARMIN.get(`garmin:${userId}`);
    if (!idUsuario) continue;
    const actividad = actividadDe(resumen, muestras);
    const clave = `act:${idUsuario}:${actividad.id}`;
    if (!actividad.traza) {
      const existente = await leerKV(env, clave);
      if (existente && existente.traza) continue;
    }
    await guardarKV(env, clave, actividad, DIAS_ACTIVIDAD * 86400);
  }
}

// Resumen de la actividad. Las coordenadas GPS se descartan aquí mismo
// (la política de privacidad dice que no se guardan).
function actividadDe(r, muestras) {
  const inicioLocal = new Date(((r.startTimeInSeconds || 0) + (r.startTimeOffsetInSeconds || 0)) * 1000).toISOString();
  const traza = muestras && muestras.length >= 2 ? trazaDeMuestras(muestras, r.activityName) : null;
  const potencias = (muestras || []).map((m) => m.powerInWatts).filter((w) => w >= 0);
  return {
    id: String(r.activityId || r.summaryId).replace(/[^\w.-]/g, '').slice(0, 80),
    nombre: r.activityName || null,
    tipo: r.activityType || null,
    fecha: inicioLocal.slice(0, 10),
    hora: inicioLocal.slice(11, 16),
    duracion_s: r.durationInSeconds ?? null,
    distancia_m: r.distanceInMeters ?? null,
    fc_media: r.averageHeartRateInBeatsPerMinute ?? null,
    fc_max: r.maxHeartRateInBeatsPerMinute ?? null,
    velocidad_media: r.averageSpeedInMetersPerSecond ?? null,
    potencia_media: potencias.length && potencias.length > (muestras || []).length / 2 ? Math.round(potencias.reduce((a, b) => a + b, 0) / potencias.length) : null,
    dispositivo: r.deviceName || null,
    manual: Boolean(r.manual),
    traza,
  };
}

// Mismo formato que public/js/reloj.js: como mucho 480 puntos
// { n, t: [s], d: [m], fc: [ppm], pot: [W], alt: [m] }.
function trazaDeMuestras(muestras, nombre) {
  const ordenadas = muestras.filter((m) => Number.isFinite(m.startTimeInSeconds))
    .sort((a, b) => a.startTimeInSeconds - b.startTimeInSeconds);
  if (ordenadas.length < 2) return null;
  const t0 = ordenadas[0].startTimeInSeconds;
  let acumulada = 0;
  const puntos = ordenadas.map((m) => {
    if (Number.isFinite(m.totalDistanceInMeters)) acumulada = Math.max(acumulada, m.totalDistanceInMeters);
    return {
      t: m.startTimeInSeconds - t0, d: acumulada,
      alt: Number.isFinite(m.elevationInMeters) ? m.elevationInMeters : null,
      fc: m.heartRate > 0 ? m.heartRate : null,
      pot: Number.isFinite(m.powerInWatts) ? m.powerInWatts : null,
    };
  });
  const duracion = puntos[puntos.length - 1].t;
  if (!(duracion > 0)) return null;

  const n = Math.min(PUNTOS_TRAZA, puntos.length);
  const cajas = [];
  for (const p of puntos) {
    const i = Math.min(n - 1, Math.floor((p.t / duracion) * n));
    const c = cajas[i] || (cajas[i] = { t: 0, d: 0, alt: [0, 0], fc: [0, 0], pot: [0, 0] });
    c.t = p.t; c.d = p.d;
    if (p.alt !== null) { c.alt[0] += p.alt; c.alt[1]++; }
    if (p.fc !== null) { c.fc[0] += p.fc; c.fc[1]++; }
    if (p.pot !== null) { c.pot[0] += p.pot; c.pot[1]++; }
  }
  const p0 = puntos[0];
  const lista = [{ t: 0, d: p0.d, alt: [p0.alt || 0, p0.alt !== null ? 1 : 0], fc: [p0.fc || 0, p0.fc !== null ? 1 : 0], pot: [p0.pot || 0, p0.pot !== null ? 1 : 0] }]
    .concat(cajas.filter(Boolean));

  const traza = {
    n: String(nombre || 'Garmin').slice(0, 60),
    t: lista.map((c) => Math.round(c.t)),
    d: lista.map((c) => Math.round(c.d)),
  };
  for (const [clave, decimales] of [['alt', 10], ['fc', 1], ['pot', 1]]) {
    if (lista.filter((c) => c[clave][1]).length < lista.length / 2) continue;
    const valores = lista.map((c) => (c[clave][1] ? Math.round((c[clave][0] / c[clave][1]) * decimales) / decimales : null));
    const primero = valores.find((v) => v !== null);
    let ultimo = null;
    traza[clave] = valores.map((v) => { if (v !== null) ultimo = v; return ultimo !== null ? ultimo : primero; });
  }
  if (!(traza.d[traza.d.length - 1] > 0)) delete traza.d;
  return traza;
}

async function listarActividades(request, env) {
  const usuario = await usuarioDe(request, env);
  // Sin Garmin conectado no hay nada que buscar (y se ahorra un "list" de KV).
  if (!await env.GARMIN.get(`token:${usuario.id}`)) return json({ actividades: [] });
  const claves = await clavesConPrefijo(env, `act:${usuario.id}:`);
  const actividades = (await Promise.all(claves.map((c) => leerKV(env, c)))).filter(Boolean)
    .sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora));
  return json({ actividades });
}

// La app las borra en cuanto las ha guardado en una sesión (o descartado).
async function borrarActividades(request, env) {
  const usuario = await usuarioDe(request, env);
  const { ids } = await leerCuerpo(request);
  if (!Array.isArray(ids)) throw new ErrorApp('Faltan las actividades.');
  await Promise.all(ids.slice(0, 100).map((id) => env.GARMIN.delete(`act:${usuario.id}:${String(id).replace(/[^\w.-]/g, '')}`)));
  return json({ ok: true });
}

// Antes de que el entrenador elimine a un deportista (migración 008): se
// avisa a Garmin y se borra todo lo suyo del almacén. Solo su entrenador.
async function olvidarDeportista(request, env) {
  const usuario = await usuarioDe(request, env);
  const { dni } = await leerCuerpo(request);
  if (typeof dni !== 'string' || !dni) throw new ErrorApp('Falta el deportista.');
  const [yo] = await consultar(env, usuario, `entrenadores?usuario_id=eq.${usuario.id}&select=id_entrenador`);
  const [deportista] = await consultar(env, usuario,
    `deportistas?dni_deportista=eq.${encodeURIComponent(dni)}&select=usuario_id,id_entrenador`);
  if (!yo || !deportista || deportista.id_entrenador !== yo.id_entrenador) {
    throw new ErrorApp('Solo su entrenador puede eliminar a este deportista.', 403);
  }
  if (!deportista.usuario_id) return json({ ok: true });
  const guardado = await leerKV(env, `token:${deportista.usuario_id}`);
  if (guardado) {
    try {
      const token = await tokenDe(env, deportista.usuario_id);
      if (token) await garmin(token, 'DELETE', '/partner-gateway/rest/user/registration');
    } catch (error) {
      console.warn('No se ha podido avisar a Garmin', error);   // se borra igualmente
    }
  }
  await olvidarUsuario(env, deportista.usuario_id, guardado && guardado.garmin);
  return json({ ok: true });
}

// Para las pruebas.
export const _interno = { entrenamientoGarmin, trazaDeMuestras, actividadDe, claveDeporte };
