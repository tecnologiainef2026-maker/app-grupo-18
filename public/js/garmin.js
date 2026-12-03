// =====================================================================
// garmin.js — Garmin Connect en el navegador
//
// La parte difícil (tokens de Garmin, secreto, recibir actividades) la
// hace el Worker de Cloudflare (worker/index.js). Aquí solo:
//   · "Mi ficha" (deportista): conectar / desconectar Garmin y ver las
//     actividades recibidas que no se han podido asignar a una sesión.
//   · Al entrar el deportista: recoger las actividades nuevas y guardarlas
//     en la sesión de ese día (si hay exactamente una sin registrar).
//   · Detalle de sesión (deportista y entrenador): "⌚ Enviar a Garmin".
//
// Para que el Worker sepa quién llama, se le manda el token de la sesión
// de Supabase (como hace la propia librería de Supabase).
// =====================================================================

const GARMIN = {
  estado: null,          // { conectado, desde, permisos } o null si no se sabe
  pendientes: [],        // actividades recibidas sin sesión
};

async function peticionGarmin(metodo, ruta, cuerpo) {
  const { data } = await clienteSupabase.auth.getSession();
  const token = data.session ? data.session.access_token : '';
  let respuesta;
  try {
    respuesta = await fetch(`/garmin/${ruta}`, {
      method: metodo,
      headers: { Authorization: `Bearer ${token}`, ...(cuerpo ? { 'Content-Type': 'application/json' } : {}) },
      body: cuerpo ? JSON.stringify(cuerpo) : undefined,
    });
  } catch {
    throw new Error('No se ha podido conectar con el servidor. Revisa tu conexión.');
  }
  let datos = {};
  try { datos = await respuesta.json(); } catch { /* respuesta vacía */ }
  if (!respuesta.ok) throw new Error(datos.error || 'El servidor de la app no ha respondido bien.');
  return datos;
}


// ---------------------------------------------------------------------
// Al entrar: aviso de la vuelta de Garmin (?garmin=...) y recoger
// actividades nuevas (solo deportistas)
// ---------------------------------------------------------------------
const AVISOS_VUELTA_GARMIN = {
  conectado: ['Garmin conectado', false],
  cancelado: ['No se ha conectado Garmin: has cancelado el permiso.', true],
  caducado: ['La conexión con Garmin ha caducado. Inténtalo otra vez.', true],
  error: ['No se ha podido conectar con Garmin. Inténtalo otra vez.', true],
  config: ['La conexión con Garmin no está configurada en el servidor. Avisa a quien administra la app.', true],
};

function avisoVueltaGarmin() {
  const parametros = new URLSearchParams(location.search);
  const resultado = parametros.get('garmin');
  if (!resultado) return;
  // Se quita "?garmin=..." de la dirección para que no se repita al recargar.
  history.replaceState(null, '', location.pathname + location.hash);
  const aviso = AVISOS_VUELTA_GARMIN[resultado];
  if (aviso) avisar(...aviso);
}

async function alEntrarGarmin() {
  avisoVueltaGarmin();
  if (D.perfil.rol !== 'deportista') return;
  try {
    GARMIN.estado = await peticionGarmin('GET', 'estado');
    if (GARMIN.estado.conectado) await recogerActividades();
  } catch (error) {
    console.warn('Garmin:', error.message);   // sin Garmin la app sigue igual
  }
  if (vistaActual === 'mificha') pintarBloqueGarmin();
}

// Sesiones mías sin registrar (a las que se puede asignar una actividad).
function sesionesSinRegistrar() {
  return D.sesiones.filter((s) => s.dni_deportista === D.perfil.dni_deportista && !registroDe(s));
}

async function recogerActividades() {
  const { actividades } = await peticionGarmin('GET', 'actividades');
  let guardadas = 0;
  const quedan = [];
  for (const actividad of actividades) {
    const candidatas = sesionesSinRegistrar().filter((s) => s.fecha === actividad.fecha);
    if (candidatas.length === 1) {
      try {
        await guardarActividadEnSesion(actividad, candidatas[0].id_sesion);
        candidatas[0].sesiones_realizadas = [{}];     // ya no está libre
        guardadas++;
        continue;
      } catch (error) {
        console.warn('Garmin:', error.message);
      }
    }
    quedan.push(actividad);
  }
  GARMIN.pendientes = quedan;
  if (guardadas) {
    await cargarDatos();
    pintarVistaActual();
  }
  const partes = [];
  if (guardadas) partes.push(guardadas === 1 ? 'Actividad de Garmin guardada en tu sesión' : `${guardadas} actividades de Garmin guardadas en tus sesiones`);
  if (quedan.length) partes.push(quedan.length === 1 ? '1 actividad sin sesión: mírala en «Mi ficha»' : `${quedan.length} actividades sin sesión: míralas en «Mi ficha»`);
  if (partes.length) avisar(partes.join(' · '));
}

// Guarda la actividad como lo realizado de la sesión y la borra del Worker.
async function guardarActividadEnSesion(actividad, idSesion) {
  const deportista = deportistaPorDni(D.perfil.dni_deportista) || {};
  const ciclismo = claveDeporte(deportista.deporte) === 'ciclismo';
  const resumen = {
    id_sesion: idSesion,
    duracion_real_min: actividad.duracion_s ? Math.round(actividad.duracion_s / 60) : null,
    fc_media: actividad.fc_media > 0 ? Math.round(actividad.fc_media) : null,
    distancia_km: actividad.distancia_m > 0 ? Math.round(actividad.distancia_m / 10) / 100 : null,
    potencia_media_w: actividad.potencia_media ?? null,
    // Ritmo en min/km (en ciclismo no se usa el ritmo).
    ritmo_medio: !ciclismo && actividad.velocidad_media > 0
      ? Math.round((1000 / actividad.velocidad_media / 60) * 1000) / 1000 : null,
  };
  if (actividad.traza) resumen.traza = actividad.traza;
  const { error } = await clienteSupabase.from('sesiones_realizadas').upsert(resumen);
  if (error) throw new Error(traducirError(error));
  await peticionGarmin('POST', 'actividades/borrar', { ids: [actividad.id] });
}


// ---------------------------------------------------------------------
// "Mi ficha": bloque de Garmin
// ---------------------------------------------------------------------
function describirActividad(a) {
  const trozos = [formatearFechaCorta(a.fecha) + (a.hora ? ` ${a.hora}` : '')];
  if (a.duracion_s) trozos.push(formatearReloj(a.duracion_s));
  if (a.distancia_m) trozos.push(formatearDistancia(a.distancia_m));
  if (a.fc_media) trozos.push(`${Math.round(a.fc_media)} ppm`);
  return trozos.join(' · ');
}

function opcionesSesiones(actividad) {
  // Primero las de fecha más cercana a la de la actividad.
  const dia = (fecha) => aFecha(fecha).getTime();
  const sesiones = sesionesSinRegistrar()
    .sort((a, b) => Math.abs(dia(a.fecha) - dia(actividad.fecha)) - Math.abs(dia(b.fecha) - dia(actividad.fecha)))
    .slice(0, 15);
  return sesiones.map((s) => `<option value="${esc(s.id_sesion)}">${esc(formatearFechaCorta(s.fecha))} · ${esc(s.objetivo || 'Sesión')}</option>`).join('');
}

function pintarBloqueGarmin() {
  const caja = document.getElementById('bloque-garmin');
  if (!caja) return;
  const estado = GARMIN.estado;
  if (!estado) {
    caja.innerHTML = '<h3>⌚ Garmin Connect</h3><p class="atenuado">Comprobando la conexión con Garmin…</p>';
    return;
  }
  if (!estado.conectado) {
    caja.innerHTML = `<h3>⌚ Garmin Connect</h3>
      <p class="detalle">Conecta tu cuenta de Garmin para recibir en el reloj las sesiones que te prescribe tu entrenador
        y para que tus actividades lleguen solas a NEXØ. Puedes desconectarla cuando quieras.</p>
      <div class="fila-acciones"><button type="button" class="boton-principal" data-accion="conectar-garmin">Conectar con Garmin</button></div>`;
    return;
  }
  const permisos = estado.permisos || [];
  const avisos = [];
  if (estado.permisos && !permisos.includes('WORKOUT_IMPORT')) avisos.push('No has dado permiso para <b>recibir entrenamientos</b>: tu entrenador no podrá mandarte sesiones al reloj.');
  if (estado.permisos && !permisos.includes('ACTIVITY_EXPORT')) avisos.push('No has dado permiso para <b>compartir actividades</b>: no llegarán a NEXØ.');
  const pendientes = GARMIN.pendientes.map((a) => `<li class="actividad-garmin" data-id="${esc(a.id)}">
      <div><strong>${esc(a.nombre || 'Actividad')}</strong><br><span class="atenuado">${esc(describirActividad(a))}</span></div>
      ${sesionesSinRegistrar().length
        ? `<select aria-label="Sesión para esta actividad">${opcionesSesiones(a)}</select>
           <button type="button" class="boton-secundario boton-pequeno" data-accion="guardar-actividad-garmin">Guardar en la sesión</button>`
        : '<span class="atenuado">No tienes sesiones sin registrar.</span>'}
      <button type="button" class="boton-secundario boton-pequeno" data-accion="descartar-actividad-garmin">Descartar</button>
    </li>`).join('');
  caja.innerHTML = `<h3>⌚ Garmin Connect</h3>
    <p class="detalle">Conectado${estado.desde ? ` desde el ${esc(formatearFecha(estado.desde.slice(0, 10)))}` : ''}.
      Tus actividades se guardan solas en la sesión de ese día. Para cambiar los permisos, entra en Garmin Connect.</p>
    ${avisos.map((a) => `<p class="mensaje error">${a}</p>`).join('')}
    ${pendientes ? `<p><b>Actividades sin sesión</b> (elige a qué sesión corresponden):</p><ul class="lista-garmin">${pendientes}</ul>` : ''}
    <div class="fila-acciones"><button type="button" class="boton-secundario" data-accion="desconectar-garmin">Desconectar Garmin</button></div>`;
}

document.addEventListener('click', async (evento) => {
  const boton = evento.target.closest('[data-accion]');
  if (!boton) return;
  const accion = boton.dataset.accion;
  if (!['conectar-garmin', 'desconectar-garmin', 'guardar-actividad-garmin', 'descartar-actividad-garmin'].includes(accion)) return;
  boton.disabled = true;
  try {
    if (accion === 'conectar-garmin') {
      const { url } = await peticionGarmin('POST', 'conectar');
      location.href = url;               // se va a Garmin y vuelve a /garmin/callback
      return;
    }
    if (accion === 'desconectar-garmin') {
      if (!confirm('¿Desconectar Garmin? Dejarás de recibir sesiones en el reloj y tus actividades ya no llegarán a NEXØ.')) return;
      GARMIN.estado = await peticionGarmin('POST', 'desconectar');
      GARMIN.pendientes = [];
      avisar('Garmin desconectado');
    }
    const fila = boton.closest('.actividad-garmin');
    const actividad = fila && GARMIN.pendientes.find((a) => a.id === fila.dataset.id);
    if (accion === 'guardar-actividad-garmin' && actividad) {
      await guardarActividadEnSesion(actividad, Number(fila.querySelector('select').value));
      GARMIN.pendientes = GARMIN.pendientes.filter((a) => a !== actividad);
      await cargarDatos();
      avisar('Actividad guardada en la sesión');
    }
    if (accion === 'descartar-actividad-garmin' && actividad) {
      if (!confirm('¿Descartar esta actividad? No se guardará en NEXØ.')) return;
      await peticionGarmin('POST', 'actividades/borrar', { ids: [actividad.id] });
      GARMIN.pendientes = GARMIN.pendientes.filter((a) => a !== actividad);
    }
    pintarVistaActual();
  } catch (error) {
    avisar(error.message, true);
  } finally {
    boton.disabled = false;
  }
});


// ---------------------------------------------------------------------
// Detalle de sesión: "⌚ Enviar a Garmin" (deportista y entrenador)
// ---------------------------------------------------------------------
const botonEnviarGarmin = document.getElementById('boton-enviar-garmin');
const mensajeGarmin = document.getElementById('mensaje-garmin');

// Solo para sesiones de hoy en adelante (al reloj no le sirve una pasada).
function prepararEnvioGarmin(sesion) {
  document.getElementById('acciones-garmin').hidden = sesion.fecha < hoyISO();
  botonEnviarGarmin.dataset.idSesion = sesion.id_sesion;
  ocultarMensaje(mensajeGarmin);
}

botonEnviarGarmin.addEventListener('click', async () => {
  ocultarMensaje(mensajeGarmin);
  botonEnviarGarmin.disabled = true;
  botonEnviarGarmin.textContent = 'Enviando…';
  try {
    const r = await peticionGarmin('POST', 'enviar', { id_sesion: Number(botonEnviarGarmin.dataset.idSesion) });
    mostrarMensaje(mensajeGarmin, `Enviada al calendario de Garmin para el ${formatearFecha(r.fecha)}. ` +
      'Aparecerá en el reloj cuando se sincronice. Si cambias la sesión, vuelve a enviarla.', 'exito');
  } catch (error) {
    mostrarMensaje(mensajeGarmin, error.message);
  } finally {
    botonEnviarGarmin.disabled = false;
    botonEnviarGarmin.textContent = '⌚ Enviar a Garmin';
  }
});


// Antes de eliminar a un deportista (vistas.js): el Worker avisa a Garmin y
// borra sus tokens y actividades pendientes. Si no tenía Garmin, no hace nada.
async function olvidarGarminDeDeportista(dni) {
  await peticionGarmin('POST', 'olvidar-deportista', { dni });
}
