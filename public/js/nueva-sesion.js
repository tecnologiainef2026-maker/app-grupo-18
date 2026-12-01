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

// Se puede abrir desde la ficha de un deportista (ya elegido) o desde
// "Nueva sesión" en el panel o en Sesiones (hay que elegirlo).
let nuevaSesionDesdeFicha = false;

function abrirNuevaSesion(dni = '', desdeFicha = false) {
  if (!D.deportistas.length) {
    avisar('Aún no tienes deportistas: cuando uno te elija como entrenador podrás prescribirle sesiones.', true);
    return;
  }
  nuevaSesionDesdeFicha = desdeFicha;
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

  formularioSesion.elements.fecha.value = hoyISO();   // por defecto, hoy
  document.getElementById('volver-nueva-sesion').hidden = !desdeFicha;
  anadirTarea(contenedorBloques);   // empezamos con una tarea vacía
  abrirHoja('vista-nueva-sesion');
}

document.getElementById('volver-nueva-sesion').addEventListener('click', () => {
  abrirFichaDeportista(formularioSesion.elements.dni_deportista.value);
});

// Añade una tarea dentro de "contenedor" (la sesión o un circuito).
function anadirTarea(contenedor) {
  const tarea = plantillaTarea.content.firstElementChild.cloneNode(true);
  // OJO: ":scope >" para coger el botón de la tarea y no el de una parte.
  tarea.querySelector(':scope > .bloque-cabecera .boton-quitar').addEventListener('click', () => {
    tarea.remove();
    renumerarBloques();
  });
  tarea.querySelector('.boton-anadir-parte').addEventListener('click', () => {
    // La primera vez se añaden dos partes (una tarea compuesta de una sola
    // parte no tiene sentido); después, de una en una.
    const primeraVez = !tarea.classList.contains('compuesta');
    anadirParte(tarea);
    if (primeraVez) anadirParte(tarea);
  });
  contenedor.append(tarea);
  renumerarBloques();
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
    // Sin partes, la tarea vuelve a ser simple.
    if (!tarea.querySelector('.parte')) tarea.classList.remove('compuesta');
    renumerarBloques();
    actualizarResumenPartes(tarea);
  });
  tarea.classList.add('compuesta');
  tarea.querySelector('.partes-tarea').append(parte);
  renumerarBloques();
  actualizarResumenPartes(tarea);
}

// "Cada serie: 6 min · total con 4 series y descansos: 28,5 min"
function actualizarResumenPartes(tarea) {
  const resumen = tarea.querySelector('.resumen-partes');
  const duraciones = [...tarea.querySelectorAll('.parte')].map((p) => numeroONulo(leerCampo(p, 'duracion_min')));
  if (!duraciones.length) { resumen.textContent = ''; return; }
  if (duraciones.some((d) => d === null)) {
    resumen.textContent = 'Pon la duración de cada parte para calcular la duración de la tarea.';
    return;
  }
  const porSerie = duraciones.reduce((a, d) => a + d, 0);
  const series = numeroONulo(leerCampo(tarea, 'series')) || 1;
  const descanso = numeroONulo(leerCampo(tarea, 'descanso_s')) || 0;
  const total = series * porSerie + (series - 1) * descanso / 60;
  resumen.textContent = `Cada serie: ${formatearNumero(Math.round(porSerie * 10) / 10)} min · ` +
    `total con ${series} ${series === 1 ? 'serie' : 'series'}${descanso ? ' y descansos' : ''}: ${formatearNumero(Math.round(total * 10) / 10)} min`;
}

function anadirCircuito() {
  const circuito = plantillaCircuito.content.firstElementChild.cloneNode(true);
  const tareas = circuito.querySelector('.tareas-circuito');
  circuito.querySelector('.boton-quitar').addEventListener('click', () => {
    circuito.remove();
    renumerarBloques();
  });
  circuito.querySelector('.boton-anadir-tarea-circuito')
    .addEventListener('click', () => anadirTarea(tareas));
  contenedorBloques.append(circuito);
  anadirTarea(tareas);   // un circuito empieza con una tarea
  anadirTarea(tareas);   // ...y otra, que un circuito de una sola tarea es raro
}

document.getElementById('boton-anadir-tarea').addEventListener('click', () => anadirTarea(contenedorBloques));
document.getElementById('boton-anadir-circuito').addEventListener('click', anadirCircuito);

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
  const distancia = numeroONulo(leerCampo(bloque, 'distancia'));
  const metros = distancia ? distancia * (leerCampo(bloque, 'unidad_distancia') === 'km' ? 1000 : 1) : 0;
  const segundos = numeroONulo(leerCampo(bloque, 'tiempo_s')) || (numeroONulo(leerCampo(bloque, 'duracion_min')) || 0) * 60;

  const eleccion = elegirTestReferencia(deportista, metros, segundos);
  if (!eleccion) {
    return { error: `${deportista.nombre} no tiene tests registrados: escribe el objetivo a mano o registra antes un test.` };
  }
  return { pct, ...eleccion, resultado: intensidad(eleccion.test, pct, deportista.deporte), deporte: deportista.deporte };
}

// Pinta la pista bajo la tarea: "85 % de FTP (250 W) → 213 W ...".
function actualizarPista(bloque) {
  const pista = bloque.querySelector('.pista-esfuerzo');
  const calculo = calcularEsfuerzo(bloque);
  pista.hidden = !calculo;
  if (!calculo) return;
  pista.classList.toggle('error', Boolean(calculo.error));
  if (calculo.error) { pista.textContent = calculo.error; return; }

  const tipo = TEST_POR_TABLA[calculo.test.tabla];
  let destino;
  if (calculo.resultado.tipo === 'potencia') {
    destino = leerCampo(bloque, 'potencia_w') ? 'Has escrito una potencia: se guardará la tuya.' : 'Se guardará como objetivo de potencia.';
  } else if (calculo.resultado.tipo === 'velocidad') {
    destino = leerCampo(bloque, 'ritmo') ? 'Has escrito un ritmo: se guardará el tuyo.' : 'Se guardará como objetivo de ritmo.';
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
    return;
  }
  const bloque = evento.target.closest('.parte') || evento.target.closest('.tarea');
  if (bloque) actualizarPista(bloque);
  const tarea = evento.target.closest('.tarea');
  if (tarea && tarea.classList.contains('compuesta')) actualizarResumenPartes(tarea);
}
formularioSesion.addEventListener('input', alCambiarCampo);
formularioSesion.addEventListener('change', alCambiarCampo);

// Convierte una tarea del formulario en los datos para la base de datos.
// Si es compuesta, sus objetivos van en las partes ("partes": [...]) y su
// duración es la suma de las partes.
function leerTarea(bloque) {
  const comun = {
    series: numeroONulo(leerCampo(bloque, 'series')) || 1,
    descanso_s: numeroONulo(leerCampo(bloque, 'descanso_s')),
  };
  if (!bloque.classList.contains('compuesta')) {
    const unidad = leerUnidad(bloque);
    return { ...unidad, tarea: { ...comun, ...unidad.tarea } };
  }
  const partes = [...bloque.querySelectorAll('.parte')].map(leerUnidad);
  const duraciones = partes.map((p) => p.tarea.duracion_min);
  return {
    errorEsfuerzo: partes.map((p) => p.errorEsfuerzo).find(Boolean),
    tarea: {
      ...comun,
      duracion_min: duraciones.every((d) => d > 0) ? duraciones.reduce((a, d) => a + d, 0) : null,
      zona_entrenamiento: null, esfuerzo_pct: null, test_referencia: null,
    },
    objetivos: {},
    partes,
  };
}

// Lee duración, zona, % de esfuerzo y objetivos de una tarea simple o de
// una parte de una compuesta.
function leerUnidad(bloque) {
  const ritmo = leerRitmo(leerCampo(bloque, 'ritmo'));
  const calculo = calcularEsfuerzo(bloque);
  const conEsfuerzo = calculo && !calculo.error;
  const datos = {
    errorEsfuerzo: calculo && calculo.error,
    tarea: {
      duracion_min: numeroONulo(leerCampo(bloque, 'duracion_min')),
      zona_entrenamiento: numeroONulo(leerCampo(bloque, 'zona_entrenamiento')),
      esfuerzo_pct: conEsfuerzo ? calculo.pct : null,
      test_referencia: conEsfuerzo ? calculo.test.tabla : null,
    },
    // Cada objetivo va a su propia tabla (tareas_distancia, etc.).
    objetivos: {
      tareas_distancia: leerCampo(bloque, 'distancia') &&
        { distancia: Number(leerCampo(bloque, 'distancia')), unidad: leerCampo(bloque, 'unidad_distancia') },
      tareas_potencia: leerCampo(bloque, 'potencia_w') &&
        { potencia_w: Number(leerCampo(bloque, 'potencia_w')) },
      tareas_tiempo: leerCampo(bloque, 'tiempo_s') &&
        { tiempo_s: Number(leerCampo(bloque, 'tiempo_s')) },
      tareas_ritmo: ritmo !== null &&
        { ritmo, unidad: leerCampo(bloque, 'unidad_ritmo') },
      tareas_frecuencia: leerCampo(bloque, 'frecuencia') &&
        { frecuencia: Number(leerCampo(bloque, 'frecuencia')), unidad: leerCampo(bloque, 'unidad_frecuencia') },
    },
  };

  // Objetivo calculado con el %, solo si no se escribió a mano.
  if (conEsfuerzo && calculo.resultado.tipo === 'potencia' && !datos.objetivos.tareas_potencia) {
    datos.objetivos.tareas_potencia = { potencia_w: calculo.resultado.vatios };
  }
  if (conEsfuerzo && calculo.resultado.tipo === 'velocidad' && !datos.objetivos.tareas_ritmo) {
    datos.objetivos.tareas_ritmo = claveDeporte(calculo.deporte) === 'ciclismo'
      ? { ritmo: calculo.resultado.kmh, unidad: 'km/h' }
      : { ritmo: Math.round(calculo.resultado.ritmoMinKm * 1000) / 1000, unidad: 'min/km' };
  }
  return datos;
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

  bloquearFormulario(formularioSesion, true);
  const error = await guardarSesion(pasos);
  bloquearFormulario(formularioSesion, false);

  if (error) {
    mostrarMensaje(mensajeSesion, traducirError(error));
    return;
  }
  const dni = formularioSesion.elements.dni_deportista.value;
  await cargarDatos();
  avisar('Sesión guardada');
  if (nuevaSesionDesdeFicha) abrirFichaDeportista(dni);
  else cerrarHoja();
  pintarVistaActual();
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
    let ordenTarea = 0;
    let ordenCircuito = 0;

    for (const paso of pasos) {
      if (paso.tipo === 'tarea') {
        await guardarTarea(idSesion, null, ++ordenTarea, paso.datos);
        continue;
      }
      // 2. Un circuito y, dentro, sus tareas.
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
    return null;
  } catch (error) {
    await clienteSupabase.from('sesiones').delete().eq('id_sesion', idSesion);
    return error;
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
