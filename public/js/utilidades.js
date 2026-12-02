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
  if (error.code === '23514' && texto.includes('fc_coherentes')) return MENSAJE_FC;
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


// ---------------------------------------------------------------------
// Para pintar HTML con texto de la base de datos
// ---------------------------------------------------------------------

// "Escapa" un texto: convierte < > & " ' en códigos HTML. Así, si alguien
// se llama "<b>Ana</b>", se ve tal cual y no se interpreta como HTML.
// IMPORTANTE: todo dato que venga de Supabase y se meta en un innerHTML
// tiene que pasar por esc().
function esc(valor) {
  return String(valor ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}


// ---------------------------------------------------------------------
// Fechas
// ---------------------------------------------------------------------

// Fecha de hoy en formato "2026-12-01", con la hora LOCAL del usuario.
// (toISOString() usa la hora de Greenwich y de noche daría el día equivocado.)
function hoyISO(desplazamientoDias = 0) {
  const d = new Date();
  d.setDate(d.getDate() + desplazamientoDias);
  const dos = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
}

// "2026-12-01" -> objeto Date a medianoche local.
function aFecha(fechaISO) {
  const [anio, mes, dia] = fechaISO.split('-').map(Number);
  return new Date(anio, mes - 1, dia);
}

// "2026-12-01" -> "Martes, 1 de diciembre de 2026"
function formatearDia(fechaISO) {
  if (!fechaISO) return 'Sin fecha';
  const texto = aFecha(fechaISO).toLocaleDateString('es-ES',
    { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

// "2026-12-01" -> "1 dic"
function formatearFechaCorta(fechaISO) {
  if (!fechaISO) return '—';
  return aFecha(fechaISO).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
}

// 75 -> "1 h 15 min"; 40 -> "40 min"
function formatearMinutos(minutos) {
  const total = Math.round(Number(minutos) || 0);
  const horas = Math.floor(total / 60);
  const resto = total % 60;
  if (!horas) return `${resto} min`;
  return `${horas} h` + (resto ? ` ${resto} min` : '');
}

// Número con coma decimal: 21.5 -> "21,5"
function formatearNumero(valor) {
  return String(valor).replace('.', ',');
}


// ---------------------------------------------------------------------
// Deportes (cada uno con su color en estilos.css: .dep-ciclismo, ...)
// ---------------------------------------------------------------------
const DEPORTES = {
  ciclismo:   'Ciclismo',
  piraguismo: 'Piragüismo',
  carrera:    'Carrera de fondo',
};

// Fichas antiguas pueden tener el deporte escrito a mano ("Remo", "BTT"...).
// Esta función lo convierte en una de las tres claves si se parece, o en
// '' si no (y entonces se usa un color neutro).
function claveDeporte(texto) {
  const t = String(texto || '').toLowerCase();
  if (DEPORTES[t]) return t;
  if (t.includes('cicl') || t.includes('bici')) return 'ciclismo';
  if (t.includes('pirag') || t.includes('kayak') || t.includes('canoa')) return 'piraguismo';
  if (t.includes('carrera') || t.includes('correr') || t.includes('fondo') || t.includes('running')) return 'carrera';
  return '';
}

function nombreDeporte(texto) {
  return DEPORTES[claveDeporte(texto)] || texto || '';
}

// Etiqueta de color con el deporte: <span class="chip dep-ciclismo">Ciclismo</span>
function chipDeporte(texto) {
  if (!texto) return '';
  return `<span class="chip dep-${claveDeporte(texto)}">${esc(nombreDeporte(texto))}</span>`;
}

// Círculo con las iniciales (o la foto, si hay URL).
function avatar(deportista, clase = '') {
  const deporte = 'dep-' + claveDeporte(deportista.deporte);
  if (deportista.foto) {
    return `<img class="avatar ${clase} ${deporte}" src="${esc(deportista.foto)}" alt="">`;
  }
  const iniciales = String(deportista.nombre || '?').trim().split(/\s+/)
    .slice(0, 2).map((palabra) => palabra[0]).join('').toUpperCase();
  return `<span class="avatar ${clase} ${deporte}" aria-hidden="true">${esc(iniciales)}</span>`;
}


// ---------------------------------------------------------------------
// Aviso flotante abajo de la pantalla ("Sesión guardada")
// ---------------------------------------------------------------------
let temporizadorAviso = null;
function avisar(texto, esError = false) {
  const aviso = document.getElementById('aviso-flotante');
  aviso.textContent = texto;
  aviso.className = 'aviso-flotante' + (esError ? ' error' : '');
  aviso.hidden = false;
  clearTimeout(temporizadorAviso);
  temporizadorAviso = setTimeout(() => { aviso.hidden = true; }, esError ? 5000 : 2600);
}


// ---------------------------------------------------------------------
// Frecuencias cardiacas: reposo < umbral ≤ máxima
// (la base de datos también lo comprueba: regla deportistas_fc_coherentes)
// ---------------------------------------------------------------------
const MENSAJE_FC = 'Las frecuencias cardiacas no cuadran: la FC en reposo tiene que ser menor que la umbral, ' +
  'y la umbral no puede ser mayor que la máxima.';

// Devuelve el mensaje de error, o '' si todo está bien (o hay campos vacíos).
function validarFc(maxima, umbral, reposo) {
  if (umbral && reposo && umbral <= reposo) return MENSAJE_FC;
  if (umbral && maxima && umbral > maxima) return MENSAJE_FC;
  if (reposo && maxima && reposo >= maxima) return MENSAJE_FC;
  return '';
}


// ---------------------------------------------------------------------
// Política de privacidad
// Versión = fecha de "Última actualización" de public/privacidad.html.
// Si cambiáis la política, cambiad las DOS: la app pedirá a todo el mundo
// que la acepte otra vez (se guarda en consentimiento_version).
// ---------------------------------------------------------------------
const VERSION_POLITICA = '2026-12-02-v2';
