// =====================================================================
// utilidades.js — Funciones pequeñas que usan todas las pantallas
// (mensajes, errores, formatos de fecha y ritmo...).
// Se carga antes que el resto de ficheros .js.
// =====================================================================


// ---------------------------------------------------------------------
// Mensajes y errores
// ---------------------------------------------------------------------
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

// Convierte un campo en número, o null si está vacío. Acepta coma
// decimal ("12,5"), que es como escribimos en español.
function numeroONulo(valor) {
  const limpio = valorONulo(valor);
  return limpio === null ? null : Number(limpio.replace(',', '.'));
}


// ---------------------------------------------------------------------
// Formatos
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

// Al revés que leerRitmo: 5.25 min/km -> "5:15"; 12.5 km/h -> "12,5".
function formatearRitmo(ritmo, unidad = 'min/km') {
  if (ritmo === null || ritmo === undefined) return '';
  if (unidad === 'km/h') return String(ritmo).replace('.', ',');
  let minutos = Math.floor(ritmo);
  let segundos = Math.round((ritmo - minutos) * 60);
  if (segundos === 60) { minutos++; segundos = 0; }
  return `${minutos}:${String(segundos).padStart(2, '0')}`;
}

// Supabase a veces devuelve una relación 1:1 como objeto y otras como
// lista de un elemento. Esta función devuelve siempre el objeto (o null).
function uno(valor) {
  if (Array.isArray(valor)) return valor[0] || null;
  return valor || null;
}
