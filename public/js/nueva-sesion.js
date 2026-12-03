// =====================================================================
// nueva-sesion.js — Formulario "Nueva sesión" (solo entrenador)
//
// Se abre en el panel lateral. El entrenador elige el deportista, los
// datos de la sesión y añade tareas sueltas y circuitos. Un circuito es un
// grupo de tareas que se repite varias series seguidas.
//
// Al guardar se crean filas en: sesiones, circuitos, tareas y, para cada
// objetivo rellenado, en tareas_distancia / tareas_potencia / ...
// =====================================================================


// ---------------------------------------------------------------------
// Vista "Nueva sesión": construir el formulario
// ---------------------------------------------------------------------
const formularioSesion = document.getElementById('formulario-sesion');
const contenedorBloques = document.getElementById('bloques');
const plantillaTarea = document.getElementById('plantilla-tarea');
const plantillaCircuito = document.getElementById('plantilla-circuito');
const plantillaParte = document.getElementById('plantilla-parte');
const mensajeSesion = document.getElementById('mensaje-sesion');

// El mismo formulario sirve para CREAR y para EDITAR una sesión.
//   · Crear: desde la ficha de un deportista (ya elegido) o desde
//     "Nueva sesión" en el panel o en Sesiones (hay que elegirlo).
//   · Editar: desde el detalle de la sesión ("✎ Editar sesión").
const edicion = {
  idSesion: null,          // null = crear; un número = editar esa sesión
  desdeFicha: false,       // de dónde se abrió (para el botón "volver")
  tareasCambiadas: false,  // si al editar se ha tocado alguna tarea
  conRealizado: false,     // si el deportista ya apuntó algo en las tareas
  rellenando: false,       // true mientras se rellena el formulario (no cuenta como cambio)
};

// Prepara el formulario vacío (para crear o para editar).
function prepararFormularioSesion(dni, editar) {
  formularioSesion.reset();
  contenedorBloques.replaceChildren();
  ocultarMensaje(mensajeSesion);

  // Desplegable con los deportistas del entrenador.
  const selector = formularioSesion.elements.dni_deportista;
  selector.replaceChildren(new Option('Elige un deportista…', ''));
  for (const deportista of D.deportistas) {
    selector.append(new Option(deportista.nombre, deportista.dni_deportista));
  }
  selector.value = dni;
  selector.disabled = editar;   // al editar no se cambia el deportista

  document.getElementById('titulo-nueva-sesion').textContent = editar ? 'Editar sesión' : 'Nueva sesión';
  document.getElementById('boton-guardar-sesion').textContent = editar ? 'Guardar cambios' : 'Guardar sesión';
  document.getElementById('aviso-edicion').hidden = !editar;
  document.getElementById('nota-deportista').hidden = !editar;
  const volver = document.getElementById('volver-nueva-sesion');
  volver.textContent = editar ? '← Volver a la sesión' : '← Volver a la ficha';
  volver.hidden = !editar && !edicion.desdeFicha;
}

function abrirNuevaSesion(dni = '', desdeFicha = false) {
  if (!D.deportistas.length) {
    avisar('Aún no tienes deportistas: cuando uno te elija como entrenador podrás prescribirle sesiones.', true);
    return;
  }
  Object.assign(edicion, { idSesion: null, desdeFicha, tareasCambiadas: false, conRealizado: false });
  prepararFormularioSesion(dni, false);
  formularioSesion.elements.fecha.value = hoyISO();   // por defecto, hoy
  anadirTarea(contenedorBloques);   // empezamos con una tarea vacía
  abrirHoja('vista-nueva-sesion');
}

// Editar: se carga la sesión con sus circuitos, tareas, partes y objetivos
// y se rellena el formulario con ellos.
async function abrirEditarSesion(idSesion, desdeFicha = false) {
  const [sesion, circuitos, tareas] = await Promise.all([
    clienteSupabase.from('sesiones')
      .select('id_sesion, dni_deportista, fecha, hora, duracion_min, objetivo, rpe_previsto')
      .eq('id_sesion', idSesion).single(),
    clienteSupabase.from('circuitos').select('id_circuito, orden, series').eq('id_sesion', idSesion),
    clienteSupabase.from('tareas')
      .select('id_tarea, id_tarea_padre, orden, id_circuito, series, duracion_min, descanso_s, zona_entrenamiento, ' +
        'esfuerzo_pct, test_referencia, tareas_distancia(*), tareas_potencia(*), tareas_tiempo(*), tareas_ritmo(*), ' +
        'tareas_frecuencia(*), tareas_realizadas(id_tarea)')
      .eq('id_sesion', idSesion).order('orden'),
  ]);
  const error = sesion.error || circuitos.error || tareas.error;
  if (error) { avisar(traducirError(error), true); return; }

  Object.assign(edicion, {
    idSesion, desdeFicha, tareasCambiadas: false,
    conRealizado: tareas.data.some((t) => uno(t.tareas_realizadas)),
  });
  prepararFormularioSesion(sesion.data.dni_deportista, true);
  edicion.rellenando = true;
  rellenarFormularioSesion(sesion.data, circuitos.data, tareas.data);
  edicion.rellenando = false;
  abrirHoja('vista-nueva-sesion');
}

document.getElementById('volver-nueva-sesion').addEventListener('click', () => {
  if (edicion.idSesion) abrirSesion(edicion.idSesion, edicion.desdeFicha);
  else abrirFichaDeportista(formularioSesion.elements.dni_deportista.value);
});

// ---------------------------------------------------------------------
// Tipo de tarea (como en NEXØ): distancia, potencia, tiempo, ritmo,
// frecuencia o compuesta. Solo se enseñan los campos del tipo elegido.
// ---------------------------------------------------------------------

// Los campos de "unidad" (valor, %, duración) de un bloque: en una parte
// es la propia parte; en una tarea, su caja .unidad (no la de sus partes).
function cajaUnidad(bloque) {
  return bloque.classList.contains('parte') ? bloque : bloque.querySelector(':scope > .unidad');
}

// Enseña solo el valor del tipo elegido (y, si es compuesta, las partes).
function mostrarTipo(bloque) {
  const tipo = leerCampo(bloque, 'tipo');
  if (bloque.classList.contains('tarea')) bloque.classList.toggle('compuesta', tipo === 'compuesta');
  for (const campo of cajaUnidad(bloque).querySelectorAll(':scope > .valores > .valor-tipo')) {
    campo.hidden = campo.dataset.tipo !== tipo;
  }
  // En una tarea de tiempo, la duración de la serie ES ese tiempo: no se pide.
  const duracion = cajaUnidad(bloque).querySelector('.campo-duracion');
  if (duracion) duracion.hidden = tipo === 'tiempo';
}

// Qué tipo era una tarea guardada (para editarla).
function tipoDeTarea(tarea, partes) {
  if (partes.length) return 'compuesta';
  const calculado = objetivoCalculado(tarea);
  if (uno(tarea.tareas_distancia)) return 'distancia';
  if (uno(tarea.tareas_potencia) && calculado !== 'potencia') return 'potencia';
  if (uno(tarea.tareas_tiempo)) return 'tiempo';
  if (uno(tarea.tareas_ritmo) && calculado !== 'ritmo') return 'ritmo';
  if (uno(tarea.tareas_frecuencia)) return 'frecuencia';
  if (uno(tarea.tareas_potencia)) return 'potencia';   // potencia calculada con el %
  if (uno(tarea.tareas_ritmo)) return 'ritmo';         // ritmo calculado con el %
  return 'distancia';
}

// Si el objetivo salió del % de esfuerzo: 'potencia', 'ritmo' o null.
function objetivoCalculado(tarea) {
  if (!tarea.esfuerzo_pct) return null;
  if (tarea.test_referencia === 'test_ftp') return 'potencia';
  return TESTS_VELOCIDAD.includes(tarea.test_referencia) ? 'ritmo' : null;
}

// ---------------------------------------------------------------------
// Rellenar el formulario con una sesión guardada (para editarla)
// ---------------------------------------------------------------------
function poner(bloque, campo, valor) {
  bloque.querySelector(`[data-campo="${campo}"]`).value = valor ?? '';
}

// Tipo, valor, % y duración de una tarea simple o de una parte.
function rellenarUnidad(bloque, tarea, tipo) {
  poner(bloque, 'tipo', tipo);
  poner(bloque, 'duracion_min', tarea.duracion_min ? formatearReloj(tarea.duracion_min * 60) : '');
  poner(bloque, 'esfuerzo_pct', tarea.esfuerzo_pct);
  poner(bloque, 'zona_entrenamiento', tarea.zona_entrenamiento ?? '');
  // Si el objetivo salió del %, se deja vacío para que se vuelva a calcular.
  const calculado = objetivoCalculado(tarea);
  const distancia = uno(tarea.tareas_distancia);
  const potencia = uno(tarea.tareas_potencia);
  const tiempo = uno(tarea.tareas_tiempo);
  const ritmo = uno(tarea.tareas_ritmo);
  const frecuencia = uno(tarea.tareas_frecuencia);
  if (tipo === 'distancia' && distancia) { poner(bloque, 'distancia', distancia.distancia); poner(bloque, 'unidad_distancia', distancia.unidad); }
  if (tipo === 'potencia' && potencia && calculado !== 'potencia') poner(bloque, 'potencia_w', potencia.potencia_w);
  if (tipo === 'tiempo' && tiempo) poner(bloque, 'tiempo', formatearReloj(tiempo.tiempo_s));
  if (tipo === 'ritmo' && ritmo && calculado !== 'ritmo') { poner(bloque, 'ritmo', formatearRitmo(ritmo.ritmo, ritmo.unidad)); poner(bloque, 'unidad_ritmo', ritmo.unidad); }
  if (tipo === 'frecuencia' && frecuencia) { poner(bloque, 'frecuencia', frecuencia.frecuencia); poner(bloque, 'unidad_frecuencia', frecuencia.unidad); }
  mostrarTipo(bloque);
}

function rellenarFormularioSesion(sesion, circuitos, tareas) {
  const campos = formularioSesion.elements;
  campos.fecha.value = sesion.fecha;
  campos.hora.value = sesion.hora ? sesion.hora.slice(0, 5) : '';
  campos.duracion_min.value = sesion.duracion_min ?? '';
  campos.rpe_previsto.value = sesion.rpe_previsto ?? '';
  campos.objetivo.value = sesion.objetivo ?? '';

  const circuitoPorId = new Map(circuitos.map((c) => [c.id_circuito, c]));
  const principales = tareas.filter((t) => !t.id_tarea_padre).sort((a, b) => a.orden - b.orden);
  let circuitoActual = null, cajaCircuito = null;
  for (const tarea of principales) {
    // Las tareas seguidas del mismo circuito van dentro de su caja.
    if (tarea.id_circuito !== circuitoActual) {
      circuitoActual = tarea.id_circuito;
      cajaCircuito = null;
      if (tarea.id_circuito !== null) {
        cajaCircuito = anadirCircuito(false);
        poner(cajaCircuito, 'series', circuitoPorId.get(tarea.id_circuito)?.series ?? 1);
      }
    }
    const bloque = anadirTarea(cajaCircuito ? cajaCircuito.querySelector('.tareas-circuito') : contenedorBloques);
    poner(bloque, 'series', tarea.series ?? 1);
    poner(bloque, 'descanso', tarea.descanso_s ? formatearReloj(tarea.descanso_s) : '');
    const partes = tareas.filter((t) => t.id_tarea_padre === tarea.id_tarea).sort((a, b) => a.orden - b.orden);
    if (partes.length) {
      poner(bloque, 'tipo', 'compuesta');
      mostrarTipo(bloque);
      for (const parte of partes) {
        const elemento = anadirParte(bloque);
        rellenarUnidad(elemento, parte, tipoDeTarea(parte, []));
      }
      actualizarResumenPartes(bloque);
    } else {
      rellenarUnidad(bloque, tarea, tipoDeTarea(tarea, []));
    }
  }
  if (!principales.length) anadirTarea(contenedorBloques);
  renumerarBloques();
  formularioSesion.querySelectorAll('.tarea:not(.compuesta), .parte').forEach(actualizarPista);
}

// Cualquier cambio en las tareas (escribir, añadir o quitar) se apunta,
// para no volver a guardarlas si no se han tocado.
function marcarTareasCambiadas() {
  if (!edicion.rellenando) edicion.tareasCambiadas = true;
}
contenedorBloques.addEventListener('input', marcarTareasCambiadas);
contenedorBloques.addEventListener('change', marcarTareasCambiadas);
contenedorBloques.addEventListener('click', (evento) => {
  if (evento.target.closest('.boton-quitar, .boton-anadir-parte, .boton-anadir-tarea-circuito')) marcarTareasCambiadas();
});
document.getElementById('boton-anadir-tarea').addEventListener('click', marcarTareasCambiadas);
document.getElementById('boton-anadir-circuito').addEventListener('click', marcarTareasCambiadas);

// Añade una tarea dentro de "contenedor" (la sesión o un circuito).
function anadirTarea(contenedor) {
  const tarea = plantillaTarea.content.firstElementChild.cloneNode(true);
  // OJO: ":scope >" para coger el botón de la tarea y no el de una parte.
  tarea.querySelector(':scope > .bloque-cabecera .boton-quitar').addEventListener('click', () => {
    tarea.remove();
    renumerarBloques();
  });
  tarea.querySelector('.boton-anadir-parte').addEventListener('click', () => anadirParte(tarea));
  contenedor.append(tarea);
  mostrarTipo(tarea);
  renumerarBloques();
  return tarea;
}

// ---------------------------------------------------------------------
// Tareas compuestas (fase 3): una tarea cuyas series se componen de
// varias partes, p. ej. 4 × [1000 m al 90 % + 2 min al 60 %].
// En la base de datos cada parte es otra tarea con id_tarea_padre.
// ---------------------------------------------------------------------
function anadirParte(tarea) {
  const parte = plantillaParte.content.firstElementChild.cloneNode(true);
  parte.querySelector('.boton-quitar').addEventListener('click', () => {
    parte.remove();
    // Sin partes, la tarea vuelve a ser simple (de distancia).
    if (!tarea.querySelector('.parte')) {
      poner(tarea, 'tipo', 'distancia');
      mostrarTipo(tarea);
    }
    renumerarBloques();
    actualizarResumenPartes(tarea);
  });
  tarea.querySelector('.partes-tarea').append(parte);
  mostrarTipo(parte);
  renumerarBloques();
  actualizarResumenPartes(tarea);
  return parte;
}

// Al elegir "Compuesta" en una tarea sin partes se añaden dos (una tarea
// compuesta de una sola parte no tiene sentido).
function alElegirTipo(bloque) {
  mostrarTipo(bloque);
  if (bloque.classList.contains('compuesta') && !bloque.querySelector('.parte')) {
    anadirParte(bloque);
    anadirParte(bloque);
  }
}

// Lee el descanso ("2:00" o "90") en segundos; NaN si está mal escrito.
function leerDescanso(bloque) {
  const segundos = leerTiempo(leerCampo(bloque, 'descanso'));
  return segundos === null ? null : (Number.isNaN(segundos) ? NaN : Math.round(segundos));
}

// "Cada serie: 6:00 · total con 4 series y descansos: 28:30"
function actualizarResumenPartes(tarea) {
  const resumen = tarea.querySelector('.resumen-partes');
  const duraciones = [...tarea.querySelectorAll('.parte')].map((p) => duracionDe(p));
  if (!duraciones.length) { resumen.textContent = ''; return; }
  if (duraciones.some((d) => d === null)) {
    resumen.textContent = 'Pon la duración de cada parte (o un % con distancia o un tiempo) para calcular la de la tarea.';
    return;
  }
  const porSerie = duraciones.reduce((a, d) => a + d, 0);
  const series = numeroONulo(leerCampo(tarea, 'series')) || 1;
  const descanso = leerDescanso(tarea) || 0;
  const total = series * porSerie + (series - 1) * descanso / 60;
  resumen.textContent = `Cada serie: ${formatearReloj(porSerie * 60)} · ` +
    `total con ${series} ${series === 1 ? 'serie' : 'series'}${descanso ? ' y descansos' : ''}: ${formatearReloj(total * 60)}`;
}

function anadirCircuito(conTareas = true) {
  const circuito = plantillaCircuito.content.firstElementChild.cloneNode(true);
  const tareas = circuito.querySelector('.tareas-circuito');
  circuito.querySelector('.boton-quitar').addEventListener('click', () => {
    circuito.remove();
    renumerarBloques();
  });
  circuito.querySelector('.boton-anadir-tarea-circuito')
    .addEventListener('click', () => anadirTarea(tareas));
  contenedorBloques.append(circuito);
  if (conTareas) {
    anadirTarea(tareas);   // un circuito empieza con una tarea
    anadirTarea(tareas);   // ...y otra, que un circuito de una sola tarea es raro
  }
  return circuito;
}

document.getElementById('boton-anadir-tarea').addEventListener('click', () => anadirTarea(contenedorBloques));
document.getElementById('boton-anadir-circuito').addEventListener('click', () => anadirCircuito());

// Pone "Tarea 1", "Tarea 2"... y "Circuito 1"... en el orden de la página.
function renumerarBloques() {
  formularioSesion.querySelectorAll('.titulo-tarea')
    .forEach((titulo, i) => { titulo.textContent = `Tarea ${i + 1}`; });
  formularioSesion.querySelectorAll('.titulo-circuito')
    .forEach((titulo, i) => { titulo.textContent = `Circuito ${i + 1}`; });
  // Las partes se numeran dentro de su tarea: Parte 1, Parte 2...
  formularioSesion.querySelectorAll('.tarea').forEach((tarea) => {
    tarea.querySelectorAll('.titulo-parte').forEach((titulo, i) => { titulo.textContent = `Parte ${i + 1}`; });
  });
}


// ---------------------------------------------------------------------
// Vista "Nueva sesión": leer el formulario
// ---------------------------------------------------------------------

// Lee el valor de un campo de un bloque (tarea o circuito).
function leerCampo(bloque, campo) {
  return bloque.querySelector(`[data-campo="${campo}"]`).value.trim();
}

// ---------------------------------------------------------------------
// % de esfuerzo (fase 2)
// Si el entrenador escribe un %, se elige el test más adecuado del
// deportista (carga.js) y se calcula el objetivo: vatios con la FTP, o un
// ritmo con las contrarrelojes y el sprint. Si ya ha escrito la potencia o
// el ritmo a mano, se respeta lo suyo.
// ---------------------------------------------------------------------

// Devuelve null (sin %), { error } o { pct, test, motivo, resultado }.
function calcularEsfuerzo(bloque) {
  const pct = numeroONulo(leerCampo(bloque, 'esfuerzo_pct'));
  if (pct === null) return null;
  if (!(pct > 0 && pct <= 200)) return { error: 'El % de esfuerzo tiene que estar entre 1 y 200.' };
  const deportista = deportistaPorDni(formularioSesion.elements.dni_deportista.value);
  if (!deportista) return { error: 'Elige primero el deportista para poder calcular el % de esfuerzo.' };

  // Distancia (m) y duración (s) de la serie, para elegir el test más parecido.
  const tipo = leerCampo(bloque, 'tipo');
  const metros = tipo === 'distancia' ? metrosDe(bloque) : 0;
  const tiempo = tipo === 'tiempo' ? leerTiempo(leerCampo(bloque, 'tiempo')) : null;
  const segundos = tiempo > 0 ? tiempo : (duracionEscrita(bloque) || 0) * 60;

  const eleccion = elegirTestReferencia(deportista, metros, segundos, tipo);
  if (!eleccion) {
    return { error: `${deportista.nombre} no tiene tests registrados: escribe el objetivo a mano o registra antes un test.` };
  }
  return { pct, ...eleccion, resultado: intensidad(eleccion.test, pct, deportista.deporte), deporte: deportista.deporte };
}

function metrosDe(bloque) {
  const distancia = numeroONulo(leerCampo(bloque, 'distancia'));
  return distancia ? distancia * (leerCampo(bloque, 'unidad_distancia') === 'km' ? 1000 : 1) : 0;
}

// Duración estimada (min) si no se ha escrito: la de una tarea de tiempo,
// o la distancia al ritmo calculado con el %. null si no se puede saber.
function estimarDuracion(bloque, calculo) {
  const tipo = leerCampo(bloque, 'tipo');
  if (tipo === 'tiempo') {
    const segundos = leerTiempo(leerCampo(bloque, 'tiempo'));
    return segundos > 0 ? segundos / 60 : null;
  }
  if (tipo === 'distancia' && calculo && !calculo.error && calculo.resultado.tipo === 'velocidad') {
    const metros = metrosDe(bloque);
    return metros > 0 ? (metros / 1000) * calculo.resultado.ritmoMinKm : null;
  }
  return null;
}

// Duración de un bloque: la escrita o, si no hay, la estimada. En una tarea
// de tiempo es siempre el tiempo (el campo de duración está oculto).
// Se escribe como 4:30 (minutos:segundos); un número solo son minutos ("5").
// Devuelve minutos (4:30 -> 4.5), null si está vacía o NaN si está mal escrita.
function leerDuracion(bloque) {
  const texto = leerCampo(bloque, 'duracion_min');
  if (!texto) return null;
  const segundos = texto.includes(':') ? leerTiempo(texto) : Number(texto.replace(',', '.')) * 60;
  if (Number.isNaN(segundos) || !(segundos > 0)) return NaN;
  return Math.round((segundos / 60) * 1000) / 1000;
}

function duracionEscrita(bloque) {
  if (leerCampo(bloque, 'tipo') === 'tiempo') return null;
  const minutos = leerDuracion(bloque);
  return Number.isNaN(minutos) ? null : minutos;
}

function duracionDe(bloque) {
  const escrita = duracionEscrita(bloque);
  if (escrita !== null) return escrita;
  const estimada = estimarDuracion(bloque, calcularEsfuerzo(bloque));
  return estimada !== null ? Math.round(estimada * 10) / 10 : null;
}

// Pinta la pista bajo la tarea ("85 % de FTP (250 W) → 213 W ...") y la
// duración estimada.
function actualizarPista(bloque) {
  const caja = cajaUnidad(bloque);
  const pista = caja.querySelector(':scope > .pista-esfuerzo');
  const pistaDuracion = caja.querySelector('.pista-duracion');
  const calculo = calcularEsfuerzo(bloque);

  const escrita = duracionEscrita(bloque);
  const estimada = escrita !== null ? null : estimarDuracion(bloque, calculo);
  pistaDuracion.textContent = estimada !== null
    ? `≈ ${formatearReloj(Math.round(estimada * 10) / 10 * 60)} (estimada; se guardará así)`
    : 'Con un % se estima sola.';

  pista.hidden = !calculo;
  if (!calculo) return;
  pista.classList.toggle('error', Boolean(calculo.error));
  if (calculo.error) { pista.textContent = calculo.error; return; }

  const tipo = TEST_POR_TABLA[calculo.test.tabla];
  const tipoTarea = leerCampo(bloque, 'tipo');
  let destino;
  if (calculo.resultado.tipo === 'potencia') {
    destino = tipoTarea === 'potencia' && leerCampo(bloque, 'potencia_w')
      ? 'Has escrito una potencia: se guardará la tuya.' : 'Se guardará como objetivo de potencia.';
  } else if (calculo.resultado.tipo === 'velocidad') {
    destino = tipoTarea === 'ritmo' && leerCampo(bloque, 'ritmo')
      ? 'Has escrito un ritmo: se guardará el tuyo.' : 'Se guardará como objetivo de ritmo.';
  } else {
    destino = 'Es orientativo: el VO₂ no se guarda como objetivo.';
  }
  pista.textContent = `${formatearNumero(calculo.pct)} % de ${tipo.nombre} ` +
    `(${formatearResultado(tipo, calculo.test.resultado)}, ${formatearFecha(calculo.test.fecha)}) → ` +
    `${calculo.resultado.texto}. Elegido porque ${calculo.motivo}. ${destino}`;
}

// Cualquier cambio en una tarea o parte (o de deportista) recalcula las
// pistas del % de esfuerzo y el resumen de duración de las compuestas.
function alCambiarCampo(evento) {
  if (evento.target.name === 'dni_deportista') {
    formularioSesion.querySelectorAll('.tarea:not(.compuesta), .parte').forEach(actualizarPista);
    formularioSesion.querySelectorAll('.tarea.compuesta').forEach(actualizarResumenPartes);
    return;
  }
  const bloque = evento.target.closest('.parte') || evento.target.closest('.tarea');
  if (!bloque) return;
  if (evento.type === 'change' && evento.target.dataset.campo === 'tipo') alElegirTipo(bloque);
  if (!(bloque.classList.contains('tarea') && bloque.classList.contains('compuesta'))) actualizarPista(bloque);
  const tarea = evento.target.closest('.tarea');
  if (tarea && tarea.classList.contains('compuesta')) actualizarResumenPartes(tarea);
}
formularioSesion.addEventListener('input', alCambiarCampo);
formularioSesion.addEventListener('change', alCambiarCampo);

// Convierte una tarea del formulario en los datos para la base de datos.
// Si es compuesta, sus objetivos van en las partes ("partes": [...]) y su
// duración es la suma de las partes.
function leerTarea(bloque) {
  const descanso = leerDescanso(bloque);
  const comun = {
    series: numeroONulo(leerCampo(bloque, 'series')) || 1,
    descanso_s: Number.isNaN(descanso) ? null : descanso,
  };
  const errorDescanso = Number.isNaN(descanso) ? 'El descanso no es válido. Escríbelo como 2:00 (minutos:segundos) o en segundos.' : null;
  if (!bloque.classList.contains('compuesta')) {
    const unidad = leerUnidad(bloque);
    return { ...unidad, errorEsfuerzo: errorDescanso || unidad.errorEsfuerzo, tarea: { ...comun, ...unidad.tarea } };
  }
  const partes = [...bloque.querySelectorAll('.parte')].map(leerUnidad);
  const duraciones = partes.map((p) => p.tarea.duracion_min);
  return {
    errorEsfuerzo: errorDescanso || partes.map((p) => p.errorEsfuerzo).find(Boolean),
    tarea: {
      ...comun,
      duracion_min: duraciones.every((d) => d > 0) ? Math.round(duraciones.reduce((a, d) => a + d, 0) * 10) / 10 : null,
      zona_entrenamiento: null, esfuerzo_pct: null, test_referencia: null,
    },
    objetivos: {},
    partes,
  };
}

// Lee tipo, valor, % y duración de una tarea simple o de una parte. Solo
// se guarda el valor del TIPO elegido (más el que se calcule con el %).
function leerUnidad(bloque) {
  const tipo = leerCampo(bloque, 'tipo');
  const calculo = calcularEsfuerzo(bloque);
  const conEsfuerzo = calculo && !calculo.error;
  const pct = conEsfuerzo ? calculo.pct : null;
  let error = calculo && calculo.error;
  if (tipo !== 'tiempo' && Number.isNaN(leerDuracion(bloque))) {
    error = error || 'La duración por serie no es válida. Escríbela como 4:30 (minutos:segundos).';
  }

  const objetivos = {};
  if (tipo === 'distancia' && leerCampo(bloque, 'distancia')) {
    objetivos.tareas_distancia = { distancia: Number(leerCampo(bloque, 'distancia')), unidad: leerCampo(bloque, 'unidad_distancia') };
  }
  if (tipo === 'potencia' && leerCampo(bloque, 'potencia_w')) {
    objetivos.tareas_potencia = { potencia_w: Number(leerCampo(bloque, 'potencia_w')) };
  }
  if (tipo === 'tiempo' && leerCampo(bloque, 'tiempo')) {
    const segundos = leerTiempo(leerCampo(bloque, 'tiempo'));
    if (Number.isNaN(segundos) || !(segundos > 0)) error = error || 'El tiempo no es válido. Escríbelo como 4:00 (minutos:segundos).';
    else objetivos.tareas_tiempo = { tiempo_s: Math.round(segundos) };
  }
  if (tipo === 'ritmo' && leerCampo(bloque, 'ritmo')) {
    objetivos.tareas_ritmo = { ritmo: leerRitmo(leerCampo(bloque, 'ritmo')), unidad: leerCampo(bloque, 'unidad_ritmo') };
  }
  if (tipo === 'frecuencia' && leerCampo(bloque, 'frecuencia')) {
    objetivos.tareas_frecuencia = { frecuencia: Number(leerCampo(bloque, 'frecuencia')), unidad: leerCampo(bloque, 'unidad_frecuencia') };
  }
  // Objetivo calculado con el %, solo si no se escribió a mano.
  if (conEsfuerzo && calculo.resultado.tipo === 'potencia' && !objetivos.tareas_potencia) {
    objetivos.tareas_potencia = { potencia_w: calculo.resultado.vatios };
  }
  if (conEsfuerzo && calculo.resultado.tipo === 'velocidad' && !objetivos.tareas_ritmo) {
    objetivos.tareas_ritmo = claveDeporte(calculo.deporte) === 'ciclismo'
      ? { ritmo: calculo.resultado.kmh, unidad: 'km/h' }
      : { ritmo: Math.round(calculo.resultado.ritmoMinKm * 1000) / 1000, unidad: 'min/km' };
  }

  return {
    errorEsfuerzo: error,
    tarea: {
      duracion_min: duracionDe(bloque),
      // La zona (1-5) sale del %; si no hay %, se conserva la que tuviera.
      zona_entrenamiento: pct ? zonaDePct(pct) : numeroONulo(leerCampo(bloque, 'zona_entrenamiento')),
      esfuerzo_pct: pct,
      test_referencia: conEsfuerzo ? calculo.test.tabla : null,
    },
    objetivos,
  };
}

// Recorre los bloques en orden y devuelve una lista de pasos:
//   { tipo: 'tarea', datos }  o  { tipo: 'circuito', series, tareas: [datos...] }
function leerBloques() {
  const pasos = [];
  for (const bloque of contenedorBloques.children) {
    if (bloque.classList.contains('circuito')) {
      const tareas = [...bloque.querySelectorAll('.tarea')].map(leerTarea);
      pasos.push({ tipo: 'circuito', series: Number(leerCampo(bloque, 'series')) || 1, tareas });
    } else {
      pasos.push({ tipo: 'tarea', datos: leerTarea(bloque) });
    }
  }
  return pasos;
}


// ---------------------------------------------------------------------
// Vista "Nueva sesión": guardar
// ---------------------------------------------------------------------
formularioSesion.addEventListener('submit', async (evento) => {
  evento.preventDefault();
  ocultarMensaje(mensajeSesion);

  const pasos = leerBloques();
  const numeroTareas = pasos.reduce((total, paso) =>
    total + (paso.tipo === 'circuito' ? paso.tareas.length : 1), 0);
  if (numeroTareas === 0) {
    mostrarMensaje(mensajeSesion, 'Añade al menos una tarea.');
    return;
  }
  if (pasos.some((paso) => paso.tipo === 'circuito' && paso.tareas.length === 0)) {
    mostrarMensaje(mensajeSesion, 'Hay un circuito sin tareas: añádele alguna o quítalo.');
    return;
  }
  const tareasLeidas = pasos.flatMap((paso) => (paso.tipo === 'circuito' ? paso.tareas : [paso.datos]));
  // Las comprobaciones miran también dentro de las partes.
  const todas = tareasLeidas.flatMap((t) => [t, ...(t.partes || [])]);
  const conError = todas.find((t) => t.errorEsfuerzo);
  if (conError) {
    mostrarMensaje(mensajeSesion, conError.errorEsfuerzo);
    return;
  }
  if (todas.some((t) => Number.isNaN(t.objetivos.tareas_ritmo?.ritmo))) {
    mostrarMensaje(mensajeSesion, 'El ritmo no es válido. Escríbelo como 4:30 (min/km) o 12,5 (km/h).');
    return;
  }

  // Al editar, si el deportista ya apuntó algo en las tareas y se van a
  // guardar de nuevo, se pide confirmación.
  if (edicion.idSesion && edicion.tareasCambiadas && edicion.conRealizado) {
    const seguro = confirm('El deportista ya ha apuntado lo realizado en alguna tarea. Si guardas los cambios ' +
      'en las tareas, se borrará lo que apuntó en cada tarea (el resumen de la sesión, sus comentarios y el ' +
      'archivo del reloj se mantienen). ¿Guardar igualmente?');
    if (!seguro) return;
  }

  bloquearFormulario(formularioSesion, true);
  const error = edicion.idSesion ? await guardarCambiosSesion(pasos) : await guardarSesion(pasos);
  bloquearFormulario(formularioSesion, false);

  if (error) {
    mostrarMensaje(mensajeSesion, traducirError(error) + (edicion.idSesion && edicion.tareasCambiadas
      ? ' Puede que las tareas se hayan quedado a medias: revisa el formulario y vuelve a pulsar «Guardar cambios».' : ''));
    return;
  }
  const dni = formularioSesion.elements.dni_deportista.value;
  await cargarDatos();
  pintarVistaActual();
  if (edicion.idSesion) {
    avisar('Sesión actualizada');
    abrirSesion(edicion.idSesion, edicion.desdeFicha);
    return;
  }
  avisar('Sesión guardada');
  if (edicion.desdeFicha) abrirFichaDeportista(dni);
  else cerrarHoja();
});

// Guarda la sesión paso a paso. Si algo falla a mitad, borra la sesión
// (y con ella, en cascada, todo lo que ya se hubiera guardado), para no
// dejar sesiones a medias. Devuelve el error, o null si todo fue bien.
async function guardarSesion(pasos) {
  const datos = new FormData(formularioSesion);

  // 1. La sesión. Con .select().single() Supabase nos devuelve la fila
  //    creada, y así conocemos el id_sesion que ha generado la base de datos.
  const sesion = await clienteSupabase.from('sesiones').insert({
    dni_deportista: datos.get('dni_deportista'),
    id_entrenador: D.perfil.id_entrenador,
    fecha: datos.get('fecha'),
    hora: valorONulo(datos.get('hora')),
    duracion_min: numeroONulo(datos.get('duracion_min')),
    rpe_previsto: numeroONulo(datos.get('rpe_previsto')),
    objetivo: valorONulo(datos.get('objetivo')),
  }).select('id_sesion').single();
  if (sesion.error) return sesion.error;
  const idSesion = sesion.data.id_sesion;

  try {
    await guardarPasos(idSesion, pasos);
    return null;
  } catch (error) {
    await clienteSupabase.from('sesiones').delete().eq('id_sesion', idSesion);
    return error;
  }
}

// 2. Circuitos y tareas de una sesión, en orden. Lanza (throw) el error si
//    algo falla. Se usa al crear y al editar.
async function guardarPasos(idSesion, pasos) {
  let ordenTarea = 0;
  let ordenCircuito = 0;
  for (const paso of pasos) {
    if (paso.tipo === 'tarea') {
      await guardarTarea(idSesion, null, ++ordenTarea, paso.datos);
      continue;
    }
    // Un circuito y, dentro, sus tareas.
    const circuito = await clienteSupabase.from('circuitos').insert({
      id_sesion: idSesion,
      orden: ++ordenCircuito,
      series: paso.series,
    }).select('id_circuito').single();
    if (circuito.error) throw circuito.error;

    for (const datosTarea of paso.tareas) {
      await guardarTarea(idSesion, circuito.data.id_circuito, ++ordenTarea, datosTarea);
    }
  }
}

// Guardar los cambios de una sesión que ya existía. Devuelve el error, o
// null si todo fue bien.
async function guardarCambiosSesion(pasos) {
  const datos = new FormData(formularioSesion);
  // 1. Los datos de la sesión (update = modificar la fila que ya existe).
  const { error } = await clienteSupabase.from('sesiones').update({
    fecha: datos.get('fecha'),
    hora: valorONulo(datos.get('hora')),
    duracion_min: numeroONulo(datos.get('duracion_min')),
    rpe_previsto: numeroONulo(datos.get('rpe_previsto')),
    objetivo: valorONulo(datos.get('objetivo')),
  }).eq('id_sesion', edicion.idSesion);
  if (error) return error;
  if (!edicion.tareasCambiadas) return null;   // las tareas no se han tocado

  // 2. Si se han tocado las tareas: se borran las antiguas y se guardan las
  //    del formulario. Al borrar una tarea se borran en cascada sus partes,
  //    sus objetivos y lo apuntado en ella (ON DELETE CASCADE).
  try {
    const tareasViejas = await clienteSupabase.from('tareas').delete().eq('id_sesion', edicion.idSesion);
    if (tareasViejas.error) throw tareasViejas.error;
    const circuitosViejos = await clienteSupabase.from('circuitos').delete().eq('id_sesion', edicion.idSesion);
    if (circuitosViejos.error) throw circuitosViejos.error;
    await guardarPasos(edicion.idSesion, pasos);
    edicion.tareasCambiadas = false;
    return null;
  } catch (errorTareas) {
    return errorTareas;
  }
}

// 3. Una tarea y sus objetivos. Lanza (throw) el error si algo falla.
async function guardarTarea(idSesion, idCircuito, orden, { tarea, objetivos, partes }, idPadre = null) {
  const resultado = await clienteSupabase.from('tareas').insert({
    ...tarea,
    id_sesion: idSesion,
    id_circuito: idCircuito,
    id_tarea_padre: idPadre,
    orden,
  }).select('id_tarea').single();
  if (resultado.error) throw resultado.error;

  for (const [tabla, valores] of Object.entries(objetivos)) {
    if (!valores) continue;   // ese objetivo se dejó vacío
    const { error } = await clienteSupabase.from(tabla)
      .insert({ id_tarea: resultado.data.id_tarea, ...valores });
    if (error) throw error;
  }

  // 4. Las partes de una tarea compuesta: tareas con id_tarea_padre = esta.
  //    Se numeran 1, 2, 3... dentro de su tarea y no van en ningún circuito
  //    (el circuito ya lo lleva la tarea padre).
  for (const [i, parte] of (partes || []).entries()) {
    await guardarTarea(idSesion, null, i + 1, { ...parte, tarea: { ...parte.tarea, series: 1 } }, resultado.data.id_tarea);
  }
}
