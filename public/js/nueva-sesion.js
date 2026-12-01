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
  tarea.querySelector('.boton-quitar').addEventListener('click', () => {
    tarea.remove();
    renumerarBloques();
  });
  contenedor.append(tarea);
  renumerarBloques();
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
}


// ---------------------------------------------------------------------
// Vista "Nueva sesión": leer el formulario
// ---------------------------------------------------------------------

// Lee el valor de un campo de un bloque (tarea o circuito).
function leerCampo(bloque, campo) {
  return bloque.querySelector(`[data-campo="${campo}"]`).value.trim();
}

// Convierte una tarea del formulario en los datos para la base de datos.
function leerTarea(bloque) {
  const ritmo = leerRitmo(leerCampo(bloque, 'ritmo'));
  return {
    tarea: {
      series: numeroONulo(leerCampo(bloque, 'series')) || 1,
      duracion_min: numeroONulo(leerCampo(bloque, 'duracion_min')),
      descanso_s: numeroONulo(leerCampo(bloque, 'descanso_s')),
      zona_entrenamiento: numeroONulo(leerCampo(bloque, 'zona_entrenamiento')),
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
  const todas = pasos.flatMap((paso) => (paso.tipo === 'circuito' ? paso.tareas : [paso.datos]));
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
async function guardarTarea(idSesion, idCircuito, orden, { tarea, objetivos }) {
  const resultado = await clienteSupabase.from('tareas').insert({
    ...tarea,
    id_sesion: idSesion,
    id_circuito: idCircuito,
    orden,
  }).select('id_tarea').single();
  if (resultado.error) throw resultado.error;

  for (const [tabla, valores] of Object.entries(objetivos)) {
    if (!valores) continue;   // ese objetivo se dejó vacío
    const { error } = await clienteSupabase.from(tabla)
      .insert({ id_tarea: resultado.data.id_tarea, ...valores });
    if (error) throw error;
  }
}
