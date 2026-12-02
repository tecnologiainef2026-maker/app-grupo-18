// =====================================================================
// app.js — Arranque, login, ficha, navegación y panel lateral
//
// Flujo:
//   1. Al abrir la página miramos si hay una sesión iniciada.
//   2. Sin sesión          -> vista "acceso" (entrar / crear cuenta).
//   3. Con sesión sin ficha -> vista "ficha" (elegir rol y rellenar datos).
//   4. Con sesión y ficha   -> se cargan los datos y se enseñan las
//      pestañas (Panel, Sesiones...), que pinta vistas.js.
//
// La pestaña abierta se guarda en la dirección (#panel, #sesiones...), así
// funcionan los botones "atrás" y "adelante" del navegador.
// =====================================================================


// ---------------------------------------------------------------------
// Elementos de la página que vamos a usar
// ---------------------------------------------------------------------
const vistas = {
  cargando:    document.getElementById('vista-cargando'),
  acceso:      document.getElementById('vista-acceso'),
  ficha:       document.getElementById('vista-ficha'),
  consentimiento: document.getElementById('vista-consentimiento'),
  panel:       document.getElementById('vista-panel'),
  sesiones:    document.getElementById('vista-sesiones'),
  deportistas: document.getElementById('vista-deportistas'),
  mificha:     document.getElementById('vista-mificha'),
  tests:       document.getElementById('vista-tests'),
};

const botonSalir = document.getElementById('boton-salir');

const pestanaEntrar   = document.getElementById('pestana-entrar');
const pestanaRegistro = document.getElementById('pestana-registro');
const formularioEntrar   = document.getElementById('formulario-entrar');
const formularioRegistro = document.getElementById('formulario-registro');
const mensajeAcceso = document.getElementById('mensaje-acceso');

const formularioFicha  = document.getElementById('formulario-ficha');
const camposEntrenador = document.getElementById('campos-entrenador');
const camposDeportista = document.getElementById('campos-deportista');
const selectorEntrenador = formularioFicha.elements.id_entrenador;
const mensajeFicha = document.getElementById('mensaje-ficha');


// ---------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------

// Enseña una vista y esconde las demás.
function mostrarVista(nombre) {
  for (const [clave, elemento] of Object.entries(vistas)) {
    elemento.hidden = clave !== nombre;
  }
  // La cabecera con pestañas solo se ve dentro de la app.
  document.getElementById('cabecera').hidden = ['cargando', 'acceso', 'ficha', 'consentimiento'].includes(nombre);
}

// El resto de utilidades (mostrarMensaje, traducirError...) está en utilidades.js.

// ---------------------------------------------------------------------
// Arranque: ¿quién es el usuario y qué vista le toca?
// ---------------------------------------------------------------------

// Busca la ficha del usuario: primero como entrenador y, si no, como
// deportista. Las políticas RLS ya filtran, pero añadimos .eq() para
// pedir exactamente su fila.
async function buscarPerfil(idUsuario) {
  const entrenador = await clienteSupabase
    .from('entrenadores')
    .select('id_entrenador, nombre, especialidad, consentimiento_version')
    .eq('usuario_id', idUsuario)
    .maybeSingle();               // devuelve la fila o null, sin error si no hay
  if (entrenador.error) throw entrenador.error;
  if (entrenador.data) return { rol: 'entrenador', ...entrenador.data };

  const deportista = await clienteSupabase
    .from('deportistas')
    .select('dni_deportista, nombre, deporte, id_entrenador, consentimiento_version')
    .eq('usuario_id', idUsuario)
    .maybeSingle();
  if (deportista.error) throw deportista.error;
  if (deportista.data) return { rol: 'deportista', ...deportista.data };

  return null; // tiene cuenta, pero todavía no ha rellenado la ficha
}

async function cargarUsuario() {
  mostrarVista('cargando');

  const { data } = await clienteSupabase.auth.getSession();
  const sesion = data.session;

  if (!sesion) {
    mostrarVista('acceso');
    return;
  }

  try {
    const perfil = await buscarPerfil(sesion.user.id);
    if (perfil && perfil.consentimiento_version !== VERSION_POLITICA) {
      // Aún no ha aceptado la política (o ha cambiado): se le pide antes de seguir.
      D.perfil = perfil;
      pedirConsentimiento(perfil);
    } else if (perfil) {
      D.perfil = perfil;
      await cargarDatos();
      entrarEnLaApp();
    } else {
      formularioFicha.reset();
      elegirRol(null);
      mostrarVista('ficha');
    }
  } catch (error) {
    mostrarVista('acceso');
    mostrarMensaje(mensajeAcceso, traducirError(error));
  }
}


// ---------------------------------------------------------------------
// Vista "acceso": pestañas, iniciar sesión y crear cuenta
// ---------------------------------------------------------------------
function cambiarPestana(registro) {
  pestanaEntrar.classList.toggle('activa', !registro);
  pestanaRegistro.classList.toggle('activa', registro);
  pestanaEntrar.setAttribute('aria-selected', String(!registro));
  pestanaRegistro.setAttribute('aria-selected', String(registro));
  formularioEntrar.hidden = registro;
  formularioRegistro.hidden = !registro;
  ocultarMensaje(mensajeAcceso);
}

pestanaEntrar.addEventListener('click', () => cambiarPestana(false));
pestanaRegistro.addEventListener('click', () => cambiarPestana(true));

formularioEntrar.addEventListener('submit', async (evento) => {
  evento.preventDefault(); // evita que el navegador recargue la página
  ocultarMensaje(mensajeAcceso);
  bloquearFormulario(formularioEntrar, true);

  const datos = new FormData(formularioEntrar);
  const { error } = await clienteSupabase.auth.signInWithPassword({
    email: datos.get('correo').trim(),
    password: datos.get('contrasena'),
  });

  bloquearFormulario(formularioEntrar, false);
  if (error) {
    mostrarMensaje(mensajeAcceso, traducirError(error));
    return;
  }
  formularioEntrar.reset();
  await cargarUsuario();
});

formularioRegistro.addEventListener('submit', async (evento) => {
  evento.preventDefault();
  ocultarMensaje(mensajeAcceso);
  bloquearFormulario(formularioRegistro, true);

  const datos = new FormData(formularioRegistro);
  const { data, error } = await clienteSupabase.auth.signUp({
    email: datos.get('correo').trim(),
    password: datos.get('contrasena'),
    options: { emailRedirectTo: window.location.origin },
  });

  bloquearFormulario(formularioRegistro, false);
  if (error) {
    mostrarMensaje(mensajeAcceso, traducirError(error));
    return;
  }
  formularioRegistro.reset();

  // Si en Supabase está activado "Confirm email", no hay sesión hasta que
  // el usuario pulse el enlace del correo.
  if (!data.session) {
    cambiarPestana(false);
    mostrarMensaje(mensajeAcceso,
      'Cuenta creada. Revisa tu correo y pulsa el enlace para activarla.', 'exito');
    return;
  }
  await cargarUsuario();
});


// ---------------------------------------------------------------------
// Vista "ficha": elegir rol y guardar los datos
// ---------------------------------------------------------------------

// Enseña los campos del rol elegido (o ninguno si rol es null).
function elegirRol(rol) {
  camposEntrenador.hidden = rol !== 'entrenador';
  camposDeportista.hidden = rol !== 'deportista';
  ocultarMensaje(mensajeFicha);
  if (rol === 'deportista') cargarListaEntrenadores();
}

// Rellena el desplegable con la lista de entrenadores (solo nombre y
// especialidad: la función lista_entrenadores() no devuelve DNI ni correo).
async function cargarListaEntrenadores() {
  const { data, error } = await clienteSupabase.rpc('lista_entrenadores');
  if (error) {
    mostrarMensaje(mensajeFicha, traducirError(error));
    return;
  }
  selectorEntrenador.length = 1; // deja solo "Sin entrenador por ahora"
  for (const entrenador of data) {
    const opcion = document.createElement('option');
    opcion.value = entrenador.id_entrenador;
    opcion.textContent = entrenador.especialidad
      ? `${entrenador.nombre} (${entrenador.especialidad})`
      : entrenador.nombre;
    selectorEntrenador.append(opcion);
  }
}

for (const radio of formularioFicha.elements.rol) {
  radio.addEventListener('change', () => elegirRol(radio.value));
}

formularioFicha.addEventListener('submit', async (evento) => {
  evento.preventDefault();
  ocultarMensaje(mensajeFicha);

  const { data: sesionData } = await clienteSupabase.auth.getSession();
  const usuario = sesionData.session?.user;
  if (!usuario) {
    await cargarUsuario();
    return;
  }

  const datos = new FormData(formularioFicha);
  const rol = datos.get('rol');
  const comun = {
    usuario_id: usuario.id,
    nombre: datos.get('nombre').trim(),
  };

  let resultado;
  bloquearFormulario(formularioFicha, true);

  if (rol === 'entrenador') {
    resultado = await clienteSupabase.from('entrenadores').insert({
      ...comun,
      dni_entrenador: datos.get('dni').trim().toUpperCase(),
      correo: usuario.email,           // el mismo correo de la cuenta
      especialidad: valorONulo(datos.get('especialidad')),
      // Ha marcado la casilla (es obligatoria): se guarda qué versión de la
      // política acepta. La fecha la pone la base de datos (migración 007).
      consentimiento_version: VERSION_POLITICA,
    });
  } else {
    const fcMal = validarFc(numeroONulo(datos.get('fc_maxima')), numeroONulo(datos.get('fc_umbral')),
      numeroONulo(datos.get('fc_reposo')));
    if (fcMal) {
      bloquearFormulario(formularioFicha, false);
      mostrarMensaje(mensajeFicha, fcMal);
      return;
    }
    resultado = await clienteSupabase.from('deportistas').insert({
      ...comun,
      dni_deportista: datos.get('dni').trim().toUpperCase(),
      fecha_nacimiento: valorONulo(datos.get('fecha_nacimiento')),
      deporte: valorONulo(datos.get('deporte')),
      fc_maxima: numeroONulo(datos.get('fc_maxima')),
      fc_reposo: numeroONulo(datos.get('fc_reposo')),
      fc_umbral: numeroONulo(datos.get('fc_umbral')),
      id_entrenador: valorONulo(datos.get('id_entrenador')),
      consentimiento_version: VERSION_POLITICA,
    });
  }

  bloquearFormulario(formularioFicha, false);
  if (resultado.error) {
    mostrarMensaje(mensajeFicha, traducirError(resultado.error));
    return;
  }
  await cargarUsuario();
});


// ---------------------------------------------------------------------
// Dentro de la app: cabecera, pestañas y navegación
// ---------------------------------------------------------------------
function entrarEnLaApp() {
  const rol = D.perfil.rol;
  document.getElementById('rol').textContent = rol === 'entrenador' ? 'Entrenador' : 'Deportista';
  document.getElementById('pestanas').innerHTML = PESTANAS[rol]
    .map(([clave, nombre]) => `<a href="#${clave}" data-pestana="${clave}">${nombre}</a>`)
    .join('');
  irAPestanaDeLaDireccion();
  alEntrarGarmin();   // garmin.js: aviso de la vuelta de Garmin y actividades nuevas
}

// Lee la pestaña de la dirección (#sesiones) y la enseña.
function irAPestanaDeLaDireccion() {
  if (!D.perfil) return;
  const validas = PESTANAS[D.perfil.rol].map(([clave]) => clave);
  const pedida = window.location.hash.slice(1);
  vistaActual = validas.includes(pedida) ? pedida : 'panel';
  for (const enlace of document.querySelectorAll('#pestanas a')) {
    if (enlace.dataset.pestana === vistaActual) enlace.setAttribute('aria-current', 'page');
    else enlace.removeAttribute('aria-current');
  }
  cerrarHoja();
  mostrarVista(vistaActual);
  pintarVistaActual();
  window.scrollTo(0, 0);
}

window.addEventListener('hashchange', irAPestanaDeLaDireccion);


// ---------------------------------------------------------------------
// Panel lateral ("hoja"): fichas, sesiones y formularios
// ---------------------------------------------------------------------
const hoja = document.getElementById('hoja');

function abrirHoja(idSeccion) {
  // Solo las secciones de primer nivel del panel (no las de dentro).
  for (const seccion of hoja.querySelectorAll('.hoja-panel > .contenido-hoja')) {
    seccion.hidden = seccion.id !== idSeccion;
  }
  hoja.hidden = false;
  document.body.style.overflow = 'hidden';   // que no se mueva la página de detrás
  hoja.querySelector('.hoja-panel').scrollTop = 0;
}

function cerrarHoja() {
  hoja.hidden = true;
  document.body.style.overflow = '';
}

for (const elemento of document.querySelectorAll('[data-cerrar-hoja]')) {
  elemento.addEventListener('click', cerrarHoja);
}
document.addEventListener('keydown', (evento) => {
  if (evento.key === 'Escape' && !hoja.hidden) cerrarHoja();
});


// ---------------------------------------------------------------------
// Modo claro / oscuro
// Por defecto se sigue el del sistema. El botón lo cambia y lo recuerda en
// este navegador (localStorage).
// ---------------------------------------------------------------------
function aplicarTema(tema) {
  if (tema) document.documentElement.dataset.tema = tema;
  else delete document.documentElement.dataset.tema;
}

function leerTemaGuardado() {
  try { return localStorage.getItem('nexo-tema'); } catch { return null; }
}

aplicarTema(leerTemaGuardado());

document.getElementById('boton-tema').addEventListener('click', () => {
  const oscuroAhora = document.documentElement.dataset.tema
    ? document.documentElement.dataset.tema === 'oscuro'
    : window.matchMedia('(prefers-color-scheme: dark)').matches;
  const nuevo = oscuroAhora ? 'claro' : 'oscuro';
  aplicarTema(nuevo);
  try { localStorage.setItem('nexo-tema', nuevo); } catch { /* sin almacenamiento: no pasa nada */ }
});


// ---------------------------------------------------------------------
// Aceptar la política de privacidad (usuarios ya registrados, o cuando
// cambia la versión). Solo la propia persona puede aceptar la suya: lo
// comprueba también la base de datos (disparador de la migración 007).
// ---------------------------------------------------------------------
const formularioConsentimiento = document.getElementById('formulario-consentimiento');

function pedirConsentimiento(perfil) {
  formularioConsentimiento.reset();
  ocultarMensaje(document.getElementById('mensaje-consentimiento'));
  document.getElementById('texto-consentimiento').textContent = perfil.consentimiento_version
    ? 'Hemos actualizado nuestra política de privacidad. Para seguir usando NEXØ, revísala y acéptala.'
    : 'Para usar NEXØ necesitamos que aceptes nuestra política de privacidad.';
  mostrarVista('consentimiento');
}

formularioConsentimiento.addEventListener('submit', async (evento) => {
  evento.preventDefault();
  const mensaje = document.getElementById('mensaje-consentimiento');
  ocultarMensaje(mensaje);
  const { data } = await clienteSupabase.auth.getSession();
  const usuario = data.session?.user;
  if (!usuario) { await cargarUsuario(); return; }

  bloquearFormulario(formularioConsentimiento, true);
  const tabla = D.perfil.rol === 'entrenador' ? 'entrenadores' : 'deportistas';
  const { error } = await clienteSupabase.from(tabla)
    .update({ consentimiento_version: VERSION_POLITICA })
    .eq('usuario_id', usuario.id);
  bloquearFormulario(formularioConsentimiento, false);
  if (error) { mostrarMensaje(mensaje, traducirError(error)); return; }
  await cargarUsuario();
});


// ---------------------------------------------------------------------
// Cerrar sesión
// ---------------------------------------------------------------------
async function cerrarSesion() {
  await clienteSupabase.auth.signOut();
  D.perfil = null;
  cerrarHoja();
  cambiarPestana(false);
  history.replaceState(null, '', window.location.pathname);   // quita el #pestaña
  mostrarVista('acceso');
}
botonSalir.addEventListener('click', cerrarSesion);
document.getElementById('boton-salir-consentimiento').addEventListener('click', cerrarSesion);


// ¡Arrancamos!
cargarUsuario();
