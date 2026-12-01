// =====================================================================
// app.js — Lógica de la app
//
// Flujo:
//   1. Al abrir la página miramos si hay una sesión iniciada.
//   2. Sin sesión          -> vista "acceso" (entrar / crear cuenta).
//   3. Con sesión sin ficha -> vista "ficha" (elegir rol y rellenar datos).
//   4. Con sesión y ficha   -> vista "inicio".
// =====================================================================


// ---------------------------------------------------------------------
// Elementos de la página que vamos a usar
// ---------------------------------------------------------------------
const vistas = {
  cargando: document.getElementById('vista-cargando'),
  acceso:   document.getElementById('vista-acceso'),
  ficha:    document.getElementById('vista-ficha'),
  inicio:   document.getElementById('vista-inicio'),
  deportista:  document.getElementById('vista-deportista'),   // entrenador.js
  nuevaSesion: document.getElementById('vista-nueva-sesion'), // entrenador.js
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
  // El botón de cerrar sesión solo tiene sentido con la sesión iniciada.
  botonSalir.hidden = nombre === 'acceso' || nombre === 'cargando';
}

// Muestra un mensaje de error o de éxito debajo de un formulario.
function mostrarMensaje(elemento, texto, tipo = 'error') {
  elemento.textContent = texto;
  elemento.className = 'mensaje ' + tipo;
  elemento.hidden = false;
}

function ocultarMensaje(elemento) {
  elemento.hidden = true;
}

// Supabase devuelve los errores en inglés: traducimos los más comunes.
function traducirError(error) {
  const texto = error.message || '';
  if (texto.includes('Invalid login credentials')) return 'Correo o contraseña incorrectos.';
  if (texto.includes('User already registered')) return 'Ya existe una cuenta con ese correo.';
  if (texto.includes('Password should be at least')) return 'La contraseña debe tener al menos 8 caracteres.';
  if (texto.includes('Unable to validate email')) return 'El correo no es válido.';
  if (texto.includes('rate limit')) return 'Demasiados intentos. Espera unos minutos y vuelve a probar.';
  if (texto.includes('Failed to fetch')) return 'No hay conexión con el servidor. Revisa tu internet.';
  // Código 23505 de PostgreSQL = valor repetido en una columna "unique".
  // La columna repetida viene en "details", p. ej. "Key (dni_deportista)=(...)".
  if (error.code === '23505') {
    const detalle = texto + ' ' + (error.details || '');
    if (detalle.includes('dni_')) return 'Ese DNI ya está registrado.';
    if (detalle.includes('correo')) return 'Ese correo ya está registrado como entrenador.';
    if (detalle.includes('usuario_id')) return 'Tu cuenta ya tiene una ficha. Recarga la página.';
    return 'Ya existe una ficha con esos datos.';
  }
  // 23514 = un valor no cumple una regla "check" (p. ej. RPE mayor que 10).
  if (error.code === '23514') return 'Algún valor está fuera de lo permitido. Revisa los números.';
  // 42501 = RLS ha bloqueado la operación.
  if (error.code === '42501') return 'No tienes permiso para hacer eso.';
  return 'Ha ocurrido un error: ' + texto;
}

// Desactiva el botón de un formulario mientras se espera a Supabase,
// para que no se envíe dos veces.
function bloquearFormulario(formulario, bloquear) {
  formulario.querySelector('button[type="submit"]').disabled = bloquear;
}

// Convierte un campo vacío en null (la base de datos espera null, no "").
function valorONulo(valor) {
  const limpio = (valor || '').trim();
  return limpio === '' ? null : limpio;
}

function numeroONulo(valor) {
  const limpio = valorONulo(valor);
  return limpio === null ? null : Number(limpio);
}


// ---------------------------------------------------------------------
// Arranque: ¿quién es el usuario y qué vista le toca?
// ---------------------------------------------------------------------

// Busca la ficha del usuario: primero como entrenador y, si no, como
// deportista. Las políticas RLS ya filtran, pero añadimos .eq() para
// pedir exactamente su fila.
async function buscarPerfil(idUsuario) {
  const entrenador = await clienteSupabase
    .from('entrenadores')
    .select('id_entrenador, nombre, especialidad')
    .eq('usuario_id', idUsuario)
    .maybeSingle();               // devuelve la fila o null, sin error si no hay
  if (entrenador.error) throw entrenador.error;
  if (entrenador.data) return { rol: 'entrenador', ...entrenador.data };

  const deportista = await clienteSupabase
    .from('deportistas')
    .select('nombre, deporte')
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
    if (perfil) {
      await pintarInicio(perfil);
      mostrarVista('inicio');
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
    });
  } else {
    resultado = await clienteSupabase.from('deportistas').insert({
      ...comun,
      dni_deportista: datos.get('dni').trim().toUpperCase(),
      fecha_nacimiento: valorONulo(datos.get('fecha_nacimiento')),
      deporte: valorONulo(datos.get('deporte')),
      fc_maxima: numeroONulo(datos.get('fc_maxima')),
      fc_reposo: numeroONulo(datos.get('fc_reposo')),
      id_entrenador: valorONulo(datos.get('id_entrenador')),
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
// Vista "inicio"
// ---------------------------------------------------------------------
async function pintarInicio(perfil) {
  document.getElementById('saludo').textContent = `Hola, ${perfil.nombre}`;

  const descripcion = document.getElementById('descripcion-rol');
  const miEntrenador = document.getElementById('mi-entrenador');
  miEntrenador.hidden = true;
  document.getElementById('panel-entrenador').hidden = perfil.rol !== 'entrenador';
  document.getElementById('aviso-proximamente').hidden = perfil.rol === 'entrenador';

  if (perfil.rol === 'entrenador') {
    descripcion.textContent = perfil.especialidad
      ? `Entrenador · ${perfil.especialidad}`
      : 'Entrenador';
    await cargarMisDeportistas(perfil);   // está en entrenador.js
    return;
  }

  descripcion.textContent = perfil.deporte
    ? `Deportista · ${perfil.deporte}`
    : 'Deportista';

  // Buscamos cuál de la lista es su entrenador (es_mi_entrenador = true).
  const { data } = await clienteSupabase.rpc('lista_entrenadores');
  const suyo = (data || []).find((entrenador) => entrenador.es_mi_entrenador);
  miEntrenador.textContent = suyo
    ? `Tu entrenador: ${suyo.nombre}`
    : 'Todavía no has elegido entrenador.';
  miEntrenador.hidden = false;
}


// ---------------------------------------------------------------------
// Cerrar sesión
// ---------------------------------------------------------------------
botonSalir.addEventListener('click', async () => {
  await clienteSupabase.auth.signOut();
  cambiarPestana(false);
  mostrarVista('acceso');
});


// Botones "← Volver" (tienen data-volver con la vista a la que vuelven).
for (const boton of document.querySelectorAll('[data-volver]')) {
  boton.addEventListener('click', () => mostrarVista(boton.dataset.volver));
}


// ¡Arrancamos!
cargarUsuario();
