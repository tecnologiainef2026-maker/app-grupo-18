// =====================================================================
// entrenador.js — Pantallas del entrenador
//
//   * Lista de "Mis deportistas" (dentro de la vista de inicio).
//   * Vista de un deportista: sus datos y sus sesiones.
//   * Vista "Nueva sesión": formulario para prescribir una sesión con
//     tareas sueltas y circuitos.
//
// Usa funciones de app.js (mostrarVista, mostrarMensaje, traducirError...).
// app.js se carga DESPUÉS, pero no pasa nada: estas funciones solo se
// ejecutan cuando el usuario ya está dentro, y para entonces todo está
// cargado.
// =====================================================================


// Datos que recordamos mientras el entrenador navega.
const estadoEntrenador = {
  perfil: null,             // { id_entrenador, nombre, ... } del entrenador
  deportistaActual: null,   // deportista que está mirando
};


// ---------------------------------------------------------------------
// Utilidades de formato
// ---------------------------------------------------------------------

// "2026-12-05" -> "05/12/2026"
function formatearFecha(fechaISO) {
  if (!fechaISO) return '';
  const [anio, mes, dia] = fechaISO.split('-');
  return `${dia}/${mes}/${anio}`;
}

// Edad en años a partir de la fecha de nacimiento.
function calcularEdad(fechaISO) {
  if (!fechaISO) return null;
  const hoy = new Date();
  const nacimiento = new Date(fechaISO);
  let edad = hoy.getFullYear() - nacimiento.getFullYear();
  const aunNoCumplido =
    hoy.getMonth() < nacimiento.getMonth() ||
    (hoy.getMonth() === nacimiento.getMonth() && hoy.getDate() < nacimiento.getDate());
  if (aunNoCumplido) edad--;
  return edad;
}

// Crea un elemento HTML con texto (textContent evita que un nombre con
// símbolos raros se interprete como HTML).
function crearElemento(etiqueta, texto, clase) {
  const elemento = document.createElement(etiqueta);
  if (texto !== undefined) elemento.textContent = texto;
  if (clase) elemento.className = clase;
  return elemento;
}


// ---------------------------------------------------------------------
// Lista "Mis deportistas"
// ---------------------------------------------------------------------
async function cargarMisDeportistas(perfil) {
  estadoEntrenador.perfil = perfil;
  const lista = document.getElementById('lista-deportistas');
  const vacio = document.getElementById('sin-deportistas');
  lista.replaceChildren();   // vacía la lista

  // RLS ya solo devuelve los deportistas de este entrenador; el .eq() lo
  // deja claro al leer el código.
  const { data, error } = await clienteSupabase
    .from('deportistas')
    .select('dni_deportista, nombre, deporte, fecha_nacimiento, fc_maxima, fc_reposo')
    .eq('id_entrenador', perfil.id_entrenador)
    .order('nombre');

  if (error) {
    vacio.textContent = traducirError(error);
    vacio.hidden = false;
    return;
  }

  vacio.hidden = data.length > 0;
  for (const deportista of data) {
    const boton = crearElemento('button', undefined, 'elemento-lista');
    boton.append(crearElemento('strong', deportista.nombre));
    boton.append(crearElemento('span', resumenDeportista(deportista), 'detalle'));
    boton.addEventListener('click', () => abrirDeportista(deportista));
    const item = document.createElement('li');
    item.append(boton);
    lista.append(item);
  }
}

// "Remo · 24 años · FC máx 190 · FC reposo 50"
function resumenDeportista(deportista) {
  const partes = [];
  if (deportista.deporte) partes.push(deportista.deporte);
  const edad = calcularEdad(deportista.fecha_nacimiento);
  if (edad !== null) partes.push(`${edad} años`);
  if (deportista.fc_maxima) partes.push(`FC máx ${deportista.fc_maxima}`);
  if (deportista.fc_reposo) partes.push(`FC reposo ${deportista.fc_reposo}`);
  return partes.join(' · ') || 'Sin datos todavía';
}


// ---------------------------------------------------------------------
// Vista de un deportista: sus sesiones
// ---------------------------------------------------------------------
async function abrirDeportista(deportista) {
  estadoEntrenador.deportistaActual = deportista;
  document.getElementById('deportista-nombre').textContent = deportista.nombre;
  document.getElementById('deportista-datos').textContent = resumenDeportista(deportista);
  ocultarMensaje(document.getElementById('mensaje-deportista'));
  mostrarVista('deportista');
  await cargarSesiones();
}

async function cargarSesiones() {
  const deportista = estadoEntrenador.deportistaActual;
  const lista = document.getElementById('lista-sesiones');
  const vacio = document.getElementById('sin-sesiones');
  const mensaje = document.getElementById('mensaje-deportista');
  lista.replaceChildren();

  // sesiones_realizadas(id_sesion) trae también el registro realizado, si
  // existe, gracias a la clave foránea entre las dos tablas.
  const { data, error } = await clienteSupabase
    .from('sesiones')
    .select('id_sesion, fecha, hora, duracion_min, objetivo, rpe_previsto, sesiones_realizadas(id_sesion)')
    .eq('dni_deportista', deportista.dni_deportista)
    .order('fecha', { ascending: false })
    .order('hora', { ascending: false });

  if (error) {
    mostrarMensaje(mensaje, traducirError(error));
    return;
  }

  vacio.hidden = data.length > 0;
  for (const sesion of data) {
    // La relación es 1:1, pero según la versión puede llegar como objeto
    // o como lista: contemplamos los dos casos.
    const registro = sesion.sesiones_realizadas;
    const realizada = Array.isArray(registro) ? registro.length > 0 : Boolean(registro);

    const item = crearElemento('li', undefined, 'elemento-lista fila-sesion');
    const texto = document.createElement('div');
    const cabecera = formatearFecha(sesion.fecha) + (sesion.hora ? ` · ${sesion.hora.slice(0, 5)}` : '');
    texto.append(crearElemento('strong', cabecera));
    const detalles = [];
    if (sesion.objetivo) detalles.push(sesion.objetivo);
    if (sesion.duracion_min) detalles.push(`${sesion.duracion_min} min`);
    if (sesion.rpe_previsto !== null) detalles.push(`RPE ${sesion.rpe_previsto}`);
    texto.append(crearElemento('span', detalles.join(' · ') || 'Sin detalles', 'detalle'));

    const estado = crearElemento('span', realizada ? 'Realizada' : 'Pendiente',
      realizada ? 'etiqueta realizada' : 'etiqueta pendiente');

    const borrar = crearElemento('button', 'Eliminar', 'boton-secundario boton-pequeno');
    borrar.addEventListener('click', () => eliminarSesion(sesion));

    item.append(texto, estado, borrar);
    lista.append(item);
  }
}

async function eliminarSesion(sesion) {
  const seguro = confirm(`¿Eliminar la sesión del ${formatearFecha(sesion.fecha)}? ` +
    'Se borrarán también sus tareas y lo que haya registrado el deportista.');
  if (!seguro) return;

  // Gracias a ON DELETE CASCADE, al borrar la sesión se borran solos sus
  // circuitos, tareas, objetivos y registros.
  const { error } = await clienteSupabase.from('sesiones').delete().eq('id_sesion', sesion.id_sesion);
  if (error) {
    mostrarMensaje(document.getElementById('mensaje-deportista'), traducirError(error));
    return;
  }
  await cargarSesiones();
}


// ---------------------------------------------------------------------
// Vista "Nueva sesión": construir el formulario
// ---------------------------------------------------------------------
const formularioSesion = document.getElementById('formulario-sesion');
const contenedorBloques = document.getElementById('bloques');
const plantillaTarea = document.getElementById('plantilla-tarea');
const plantillaCircuito = document.getElementById('plantilla-circuito');
const mensajeSesion = document.getElementById('mensaje-sesion');

document.getElementById('boton-nueva-sesion').addEventListener('click', abrirNuevaSesion);

function abrirNuevaSesion() {
  formularioSesion.reset();
  contenedorBloques.replaceChildren();
  ocultarMensaje(mensajeSesion);
  // Por defecto, la fecha de hoy.
  formularioSesion.elements.fecha.value = new Date().toISOString().slice(0, 10);
  document.getElementById('nueva-sesion-para').textContent =
    `Para ${estadoEntrenador.deportistaActual.nombre}`;
  anadirTarea(contenedorBloques);   // empezamos con una tarea vacía
  mostrarVista('nuevaSesion');
}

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

// El ritmo en min/km se escribe "4:30"; lo guardamos como 4.5 minutos.
// En km/h se escribe un número normal ("12" o "12,5").
function leerRitmo(texto) {
  if (!texto) return null;
  if (texto.includes(':')) {
    const [minutos, segundos] = texto.split(':').map(Number);
    if (Number.isNaN(minutos) || Number.isNaN(segundos) || segundos >= 60) return NaN;
    return minutos + segundos / 60;
  }
  return Number(texto.replace(',', '.'));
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
  mostrarVista('deportista');
  await cargarSesiones();
});

// Guarda la sesión paso a paso. Si algo falla a mitad, borra la sesión
// (y con ella, en cascada, todo lo que ya se hubiera guardado), para no
// dejar sesiones a medias. Devuelve el error, o null si todo fue bien.
async function guardarSesion(pasos) {
  const datos = new FormData(formularioSesion);

  // 1. La sesión. Con .select().single() Supabase nos devuelve la fila
  //    creada, y así conocemos el id_sesion que ha generado la base de datos.
  const sesion = await clienteSupabase.from('sesiones').insert({
    dni_deportista: estadoEntrenador.deportistaActual.dni_deportista,
    id_entrenador: estadoEntrenador.perfil.id_entrenador,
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
