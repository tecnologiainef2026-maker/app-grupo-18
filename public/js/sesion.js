// =====================================================================
// sesion.js — Detalle de una sesión
//
// La usan los dos roles:
//   * DEPORTISTA: ve lo que le han prescrito y apunta lo que ha hecho
//     (tabla tareas_realizadas para cada tarea y sesiones_realizadas para
//     el resumen de la sesión).
//   * ENTRENADOR: ve lo mismo, pero en modo solo lectura, y puede
//     eliminar la sesión.
// Se abre en el panel lateral (abrirHoja está en app.js).
// =====================================================================


const estadoSesion = {
  idSesion: null,
  rol: null,          // 'deportista' o 'entrenador'
  dni: null,          // deportista de la sesión
  desdeFicha: false,  // true si se abrió desde la ficha del deportista
  traza: null,         // archivo del reloj (resumen) de esta sesión
  trazaCambiada: false, // true si el deportista ha elegido o quitado un archivo
};

const formularioRealizado = document.getElementById('formulario-realizado');
const contenedorTareas = document.getElementById('detalle-tareas');
const plantillaRegistroTarea = document.getElementById('plantilla-registro-tarea');
const mensajeRealizado = document.getElementById('mensaje-realizado');

// Los cinco tipos de objetivo: tabla y cómo se escribe cada uno.
const TIPOS_OBJETIVO = [
  ['tareas_distancia',  (o) => `${String(o.distancia).replace('.', ',')} ${o.unidad}`],
  ['tareas_potencia',   (o) => `${o.potencia_w} W`],
  ['tareas_tiempo',     (o) => formatearReloj(o.tiempo_s)],
  ['tareas_ritmo',      (o) => `${formatearRitmo(o.ritmo, o.unidad)} ${o.unidad}`],
  ['tareas_frecuencia', (o) => `${o.frecuencia} ${o.unidad}`],
];


// ---------------------------------------------------------------------
// Abrir una sesión: cargar datos y pintarlos
// ---------------------------------------------------------------------
async function abrirSesion(idSesion, desdeFicha = false) {
  const rol = D.perfil.rol;
  estadoSesion.idSesion = idSesion;
  estadoSesion.rol = rol;
  estadoSesion.desdeFicha = desdeFicha;
  ocultarMensaje(mensajeRealizado);
  contenedorTareas.replaceChildren();
  formularioRealizado.reset();

  // "← Volver a la ficha" solo si el entrenador venía de la ficha.
  document.getElementById('volver-sesion').hidden = !desdeFicha;

  document.getElementById('sesion-titulo').textContent = 'Cargando…';
  document.getElementById('sesion-prescrita').textContent = '';
  document.getElementById('sesion-etiquetas').replaceChildren();
  document.getElementById('acciones-entrenador').hidden = true;
  // Vaciar las gráficas de la sesión anterior mientras llegan los datos.
  for (const id of ['analisis-sesion', 'estructura-prevista']) {
    const seccion = document.getElementById(id);
    seccion.hidden = true;
    seccion.replaceChildren();
  }
  abrirHoja('vista-sesion');

  // Tres consultas separadas (sesión, circuitos y tareas). Entre paréntesis
  // pedimos también las tablas relacionadas por clave foránea: así cada
  // tarea llega con sus objetivos y con lo que haya registrado el deportista.
  const [sesion, circuitos, tareas] = await Promise.all([
    clienteSupabase.from('sesiones')
      .select('id_sesion, dni_deportista, fecha, hora, duracion_min, objetivo, rpe_previsto, sesiones_realizadas(*)')
      .eq('id_sesion', idSesion)
      .single(),
    clienteSupabase.from('circuitos')
      .select('id_circuito, orden, series')
      .eq('id_sesion', idSesion),
    clienteSupabase.from('tareas')
      .select('id_tarea, id_tarea_padre, orden, id_circuito, series, duracion_min, descanso_s, zona_entrenamiento, esfuerzo_pct, test_referencia, ' +
        'tareas_distancia(*), tareas_potencia(*), tareas_tiempo(*), tareas_ritmo(*), ' +
        'tareas_frecuencia(*), tareas_realizadas(*)')
      .eq('id_sesion', idSesion)
      .order('orden'),
  ]);

  const error = sesion.error || circuitos.error || tareas.error;
  if (error) {
    document.getElementById('sesion-titulo').textContent = 'Sesión';
    mostrarMensaje(mensajeRealizado, traducirError(error));
    return;
  }

  // Las partes de las tareas compuestas se pintan dentro de su tarea.
  const principales = tareas.data.filter((t) => !t.id_tarea_padre);
  const partesPorTarea = new Map();
  for (const parte of tareas.data.filter((t) => t.id_tarea_padre)) {
    if (!partesPorTarea.has(parte.id_tarea_padre)) partesPorTarea.set(parte.id_tarea_padre, []);
    partesPorTarea.get(parte.id_tarea_padre).push(parte);
  }

  const registro = uno(sesion.data.sesiones_realizadas);
  pintarCabecera(sesion.data);
  prepararEnvioGarmin(sesion.data);   // garmin.js: "⌚ Enviar a Garmin"
  pintarTareas(principales, circuitos.data, partesPorTarea);
  pintarGraficas(sesion.data, tareas.data, registro);
  prepararReloj(registro);
  rellenarResumen(registro);
  aplicarModo(rol, registro);
}

// Fase 3: análisis con el archivo del reloj y estructura prevista.
function pintarGraficas(sesion, tareas, registro) {
  const deportista = deportistaPorDni(sesion.dni_deportista) || {};
  const seccionAnalisis = document.getElementById('analisis-sesion');
  const seccionEstructura = document.getElementById('estructura-prevista');

  seccionAnalisis.hidden = !(registro && registro.traza);
  if (registro && registro.traza) {
    // La versión de D.sesiones trae lo necesario para calcular la carga.
    const resumen = D.sesiones.find((s) => s.id_sesion === sesion.id_sesion) || { ...sesion, tareas };
    seccionAnalisis.innerHTML = htmlAnalisis(resumen, deportista, registro.traza);
  }

  const tramos = tramosPrevistos({ tareas });
  const grafica = graficaEstructura(tramos);
  seccionEstructura.hidden = !grafica;
  if (grafica) {
    const minutos = tramos.reduce((a, t) => a + t.segundos, 0) / 60;
    seccionEstructura.innerHTML = `<div class="tarjeta-cabeza" style="margin:0"><h3>Estructura prevista</h3>
        <span class="antetitulo">${esc(formatearMinutos(minutos))} · % de esfuerzo por tramo</span></div>${grafica}`;
  }
}

function pintarCabecera(sesion) {
  estadoSesion.dni = sesion.dni_deportista;
  const deportista = deportistaPorDni(sesion.dni_deportista) || {};
  document.getElementById('sesion-antetitulo').textContent = estadoSesion.rol === 'entrenador'
    ? `Sesión de ${deportista.nombre || 'deportista'}`
    : 'Sesión';
  // Etiquetas: deporte y estado ("Planificada", "Hecho 92 %"...).
  const resumen = D.sesiones.find((s) => s.id_sesion === sesion.id_sesion);
  // ...y la carga: "62 TSS" (real) o "≈ 55 TSS" (estimada), de carga.js.
  document.getElementById('sesion-etiquetas').innerHTML =
    chipDeporte(deportista.deporte) + (resumen ? etiquetaEstado(resumen) + etiquetaCarga(resumen) : '');
  document.getElementById('sesion-titulo').textContent =
    formatearDia(sesion.fecha) + (sesion.hora ? ` · ${sesion.hora.slice(0, 5)}` : '');
  const partes = [];
  if (sesion.objetivo) partes.push(sesion.objetivo);
  if (sesion.duracion_min) partes.push(`${sesion.duracion_min} min`);
  if (sesion.rpe_previsto !== null) partes.push(`RPE previsto ${sesion.rpe_previsto}`);
  document.getElementById('sesion-prescrita').textContent = partes.join(' · ');
}

// Pinta las tareas en orden. Las que comparten circuito van juntas dentro
// de una caja "Circuito N · X series".
function pintarTareas(tareas, circuitos, partesPorTarea) {
  const circuitoPorId = new Map(circuitos.map((c) => [c.id_circuito, c]));
  let cajaCircuito = null;
  let idCircuitoActual = null;

  for (const tarea of tareas) {
    if (tarea.id_circuito !== idCircuitoActual) {
      idCircuitoActual = tarea.id_circuito;
      cajaCircuito = null;
      if (tarea.id_circuito !== null) {
        const circuito = circuitoPorId.get(tarea.id_circuito);
        cajaCircuito = crearElemento('div', undefined, 'bloque circuito');
        cajaCircuito.append(crearElemento('strong',
          `Circuito ${circuito.orden} · ${circuito.series} ${circuito.series === 1 ? 'serie' : 'series'}`));
        contenedorTareas.append(cajaCircuito);
      }
    }
    (cajaCircuito || contenedorTareas).append(crearTarjetaTarea(tarea, partesPorTarea.get(tarea.id_tarea) || []));
  }
}

// "4 min · zona 3 · 90 % de Contrarreloj 2000 m"
function textoIntensidad(tarea) {
  const partes = [];
  if (tarea.duracion_min) partes.push(`${formatearNumero(tarea.duracion_min)} min`);
  if (tarea.zona_entrenamiento) partes.push(`zona ${tarea.zona_entrenamiento}`);
  if (tarea.esfuerzo_pct) {
    const test = TEST_POR_TABLA[tarea.test_referencia];
    partes.push(`${formatearNumero(tarea.esfuerzo_pct)} %${test ? ' de ' + test.nombre : ''}`);
  }
  return partes;
}

// "280 W · 500 m · 4:30 min/km"
function textoObjetivos(tarea) {
  const objetivos = [];
  for (const [tabla, formatear] of TIPOS_OBJETIVO) {
    const objetivo = uno(tarea[tabla]);
    if (objetivo) objetivos.push(formatear(objetivo));
  }
  return objetivos;
}

function crearTarjetaTarea(tarea, partes = []) {
  const tarjeta = crearElemento('div', undefined, 'bloque tarea');
  tarjeta.dataset.idTarea = tarea.id_tarea;
  tarjeta.append(crearElemento('strong', partes.length
    ? `Tarea ${tarea.orden} · compuesta (${partes.length} partes)` : `Tarea ${tarea.orden}`));

  // Lo prescrito, en una línea: "3 series · 4 min · descanso 60 s · zona 3"
  const prescrito = [];
  if (tarea.series > 1) prescrito.push(`${tarea.series} series`);
  if (partes.length) {
    if (tarea.duracion_min) prescrito.push(`${formatearNumero(tarea.duracion_min)} min por serie`);
  } else {
    prescrito.push(...textoIntensidad(tarea));
  }
  if (tarea.descanso_s) prescrito.push(`descanso ${formatearReloj(tarea.descanso_s)}`);
  if (prescrito.length) tarjeta.append(crearElemento('span', prescrito.join(' · '), 'detalle'));

  if (partes.length) {
    // Lista de partes: "1. 4 min · 90 % de ... — 1000 m · 4:32 min/km"
    const lista = crearElemento('ol', undefined, 'lista-partes');
    for (const parte of partes) {
      const item = document.createElement('li');
      item.append(crearElemento('strong', textoObjetivos(parte).join(' · ') || 'Sin objetivo'));
      const intensidad = textoIntensidad(parte);
      if (intensidad.length) item.append(crearElemento('span', ' · ' + intensidad.join(' · ')));
      lista.append(item);
    }
    tarjeta.append(lista);
  } else {
    // ...y en otra línea, los objetivos.
    const objetivos = textoObjetivos(tarea);
    if (objetivos.length) tarjeta.append(crearElemento('span', 'Objetivo: ' + objetivos.join(' · '), 'objetivo-tarea'));
  }

  // Campos para apuntar lo realizado, rellenos si ya había algo guardado.
  const registro = plantillaRegistroTarea.content.firstElementChild.cloneNode(true);
  const realizado = uno(tarea.tareas_realizadas);
  if (realizado) {
    campo(registro, 'estado').value = realizado.estado;
    campo(registro, 'duracion_real_min').value = realizado.duracion_real_min ?? '';
    campo(registro, 'fc_media').value = realizado.fc_media ?? '';
    campo(registro, 'ritmo_medio').value = formatearRitmo(realizado.ritmo_medio);
    campo(registro, 'potencia_media_w').value = realizado.potencia_media_w ?? '';
    campo(registro, 'distancia_km').value = realizado.distancia_km ?? '';
    campo(registro, 'comentario').value = realizado.comentario ?? '';
  }
  tarjeta.append(registro);
  return tarjeta;
}

function campo(bloque, nombre) {
  return bloque.querySelector(`[data-campo="${nombre}"]`);
}

function rellenarResumen(realizada) {
  const campos = formularioRealizado.elements;
  campos.duracion_real_min.value = realizada?.duracion_real_min ?? '';
  campos.rpe_real.value = realizada?.rpe_real ?? '';
  campos.fc_media.value = realizada?.fc_media ?? '';
  campos.ritmo_medio.value = formatearRitmo(realizada?.ritmo_medio);
  campos.potencia_media_w.value = realizada?.potencia_media_w ?? '';
  campos.distancia_km.value = realizada?.distancia_km ?? '';
  campos.comentario.value = realizada?.comentario ?? '';
}

// El entrenador ve los campos bloqueados (solo lectura) y sin botones.
function aplicarModo(rol, realizada) {
  const soloLectura = rol === 'entrenador';
  for (const control of formularioRealizado.querySelectorAll('input, select, textarea')) {
    control.disabled = soloLectura;
  }
  document.getElementById('boton-guardar-realizado').hidden = soloLectura;
  document.getElementById('boton-eliminar-sesion').hidden = !soloLectura;
  document.getElementById('bloque-reloj').hidden = soloLectura;
  document.getElementById('acciones-entrenador').hidden = !soloLectura;   // "✎ Editar sesión"
  document.getElementById('boton-todas-completadas').hidden = soloLectura;
  document.getElementById('ayuda-registro').textContent = soloLectura
    ? 'Debajo de cada tarea está lo que ha apuntado el deportista.'
    : 'Debajo de cada tarea, apunta cómo te ha ido. Rellena solo lo que sepas.';
  document.getElementById('sin-registro').hidden = !(soloLectura && !realizada);
}

document.getElementById('boton-todas-completadas').addEventListener('click', () => {
  for (const selector of contenedorTareas.querySelectorAll('[data-campo="estado"]')) {
    selector.value = 'completada';
  }
});


// ---------------------------------------------------------------------
// Guardar lo realizado (solo el deportista)
// ---------------------------------------------------------------------
formularioRealizado.addEventListener('submit', async (evento) => {
  evento.preventDefault();
  ocultarMensaje(mensajeRealizado);

  // 1. Leer lo apuntado en cada tarea.
  const filasTareas = [];
  for (const tarjeta of contenedorTareas.querySelectorAll('.tarea')) {
    filasTareas.push({
      id_tarea: Number(tarjeta.dataset.idTarea),
      estado: campo(tarjeta, 'estado').value,
      duracion_real_min: numeroONulo(campo(tarjeta, 'duracion_real_min').value),
      fc_media: numeroONulo(campo(tarjeta, 'fc_media').value),
      ritmo_medio: leerRitmo(campo(tarjeta, 'ritmo_medio').value.trim()),
      potencia_media_w: numeroONulo(campo(tarjeta, 'potencia_media_w').value),
      distancia_km: numeroONulo(campo(tarjeta, 'distancia_km').value),
      comentario: valorONulo(campo(tarjeta, 'comentario').value),
    });
  }

  // 2. Leer el resumen de la sesión.
  const datos = new FormData(formularioRealizado);
  const resumen = {
    id_sesion: estadoSesion.idSesion,
    duracion_real_min: numeroONulo(datos.get('duracion_real_min')),
    rpe_real: numeroONulo(datos.get('rpe_real')),
    fc_media: numeroONulo(datos.get('fc_media')),
    ritmo_medio: leerRitmo((datos.get('ritmo_medio') || '').trim()),
    potencia_media_w: numeroONulo(datos.get('potencia_media_w')),
    distancia_km: numeroONulo(datos.get('distancia_km')),
    comentario: valorONulo(datos.get('comentario')),
  };
  // El archivo del reloj solo se envía si se ha elegido o quitado uno.
  // (Si no se envía, el "upsert" deja el que hubiera.)
  if (estadoSesion.trazaCambiada) resumen.traza = estadoSesion.traza;

  // Un ritmo mal escrito (p. ej. "4:75") se convierte en NaN.
  const ritmos = [resumen.ritmo_medio, ...filasTareas.map((fila) => fila.ritmo_medio)];
  if (ritmos.some((ritmo) => Number.isNaN(ritmo))) {
    mostrarMensaje(mensajeRealizado, 'Algún ritmo no es válido. Escríbelo como 4:30 (minutos:segundos por km).');
    return;
  }

  bloquearFormulario(formularioRealizado, true);

  // 3. "upsert" = insertar, o actualizar si ya existe una fila con la misma
  //    clave primaria. Así se puede guardar varias veces y corregir.
  let resultado = await clienteSupabase.from('tareas_realizadas').upsert(filasTareas);
  if (!resultado.error) {
    resultado = await clienteSupabase.from('sesiones_realizadas').upsert(resumen);
  }

  bloquearFormulario(formularioRealizado, false);
  if (resultado.error) {
    mostrarMensaje(mensajeRealizado, traducirError(resultado.error));
    return;
  }

  // Recargamos los datos para que la sesión salga ya como "Hecho X %".
  await cargarDatos();
  cerrarHoja();
  pintarVistaActual();
  avisar('Sesión registrada');
});


// ---------------------------------------------------------------------
// Eliminar la sesión (solo el entrenador)
// ---------------------------------------------------------------------
document.getElementById('boton-eliminar-sesion').addEventListener('click', async () => {
  const seguro = confirm('¿Eliminar esta sesión? Se borrarán también sus tareas, ' +
    'sus circuitos y lo que haya registrado el deportista.');
  if (!seguro) return;

  // Gracias a ON DELETE CASCADE, al borrar la sesión se borran solos sus
  // circuitos, tareas, objetivos y registros.
  const { error } = await clienteSupabase.from('sesiones').delete().eq('id_sesion', estadoSesion.idSesion);
  if (error) {
    mostrarMensaje(mensajeRealizado, traducirError(error));
    return;
  }
  await cargarDatos();
  avisar('Sesión eliminada');
  if (estadoSesion.desdeFicha) abrirFichaDeportista(estadoSesion.dni);
  else cerrarHoja();
  pintarVistaActual();
});

// Editar la sesión (solo el entrenador): abre el formulario de
// nueva-sesion.js con los datos de esta sesión ya rellenados.
document.getElementById('boton-editar-sesion').addEventListener('click', () => {
  abrirEditarSesion(estadoSesion.idSesion, estadoSesion.desdeFicha);
});

document.getElementById('volver-sesion').addEventListener('click', () => {
  abrirFichaDeportista(estadoSesion.dni);
});



// ---------------------------------------------------------------------
// Archivo del reloj (fase 3, solo el deportista)
// El archivo se lee en el navegador (reloj.js) y solo se guarda su
// resumen, al pulsar "Guardar lo realizado".
// ---------------------------------------------------------------------
const campoArchivoReloj = document.getElementById('archivo-reloj');
const infoReloj = document.getElementById('info-reloj');
const botonQuitarReloj = document.getElementById('quitar-reloj');
const TEXTO_AYUDA_RELOJ = infoReloj.textContent;

function prepararReloj(registro) {
  estadoSesion.traza = (registro && registro.traza) || null;
  estadoSesion.trazaCambiada = false;
  campoArchivoReloj.value = '';
  mostrarInfoReloj();
}

function mostrarInfoReloj(prefijo = 'Guardado') {
  const traza = estadoSesion.traza;
  infoReloj.textContent = traza ? `${prefijo}: ${describirTraza(traza)}` : TEXTO_AYUDA_RELOJ;
  botonQuitarReloj.hidden = !traza;
}

campoArchivoReloj.addEventListener('change', async () => {
  const archivo = campoArchivoReloj.files[0];
  if (!archivo) return;
  ocultarMensaje(mensajeRealizado);
  if (/\.fit$/i.test(archivo.name)) {
    mostrarMensaje(mensajeRealizado, 'Los archivos .FIT no se pueden leer aquí. Exporta la actividad como GPX o TCX.');
    campoArchivoReloj.value = '';
    return;
  }
  try {
    const traza = leerArchivoReloj(await archivo.text(), archivo.name);
    estadoSesion.traza = traza;
    estadoSesion.trazaCambiada = true;
    mostrarInfoReloj('Listo para guardar');
    rellenarDesdeReloj(traza);
  } catch (error) {
    mostrarMensaje(mensajeRealizado, error.message);
    campoArchivoReloj.value = '';
  }
});

botonQuitarReloj.addEventListener('click', () => {
  estadoSesion.traza = null;
  estadoSesion.trazaCambiada = true;
  campoArchivoReloj.value = '';
  mostrarInfoReloj();
  avisar('Se quitará el archivo al guardar');
});

// Rellena el resumen de la sesión con los datos del archivo, pero solo los
// campos que estén vacíos (lo que haya escrito el deportista se respeta).
function rellenarDesdeReloj(traza) {
  const campos = formularioRealizado.elements;
  const deportista = deportistaPorDni(estadoSesion.dni) || {};
  const rellenar = (nombre, valor) => { if (valor !== null && campos[nombre].value === '') campos[nombre].value = valor; };
  const segundos = duracionTraza(traza), metros = distanciaTraza(traza);
  rellenar('duracion_real_min', Math.round(segundos / 60));
  if (traza.fc) rellenar('fc_media', Math.round(mediaDe(traza.fc)));
  if (traza.pot) rellenar('potencia_media_w', Math.round(mediaDe(traza.pot)));
  if (metros) {
    rellenar('distancia_km', Math.round(metros / 10) / 100);
    if (claveDeporte(deportista.deporte) !== 'ciclismo') rellenar('ritmo_medio', formatearMinSeg((segundos / metros) * 1000));
  }
}
