// =====================================================================
// vistas.js — Las pestañas de la app
//
//   ENTRENADOR:  Panel · Sesiones · Deportistas · Tests
//   DEPORTISTA:  Panel · Mis sesiones · Mi ficha · Mis tests
//
// Cada pestaña tiene una función "pintar..." que construye su HTML a
// partir de los datos de D (datos.js). Las fichas y las sesiones se abren
// en el panel lateral (abrirHoja, en app.js).
//
// Los botones llevan atributos data-...:
//   data-sesion="12"      -> abre la sesión 12
//   data-deportista="DNI" -> abre la ficha de ese deportista
//   data-accion="..."     -> otras acciones (nueva sesión, copiar enlace...)
// Un único "escuchador" de clics (al final del fichero) los atiende todos.
// =====================================================================


const PESTANAS = {
  entrenador: [['panel', 'Panel'], ['sesiones', 'Sesiones'], ['deportistas', 'Deportistas'], ['tests', 'Tests']],
  deportista: [['panel', 'Panel'], ['sesiones', 'Mis sesiones'], ['mificha', 'Mi ficha'], ['tests', 'Mis tests']],
};

let vistaActual = 'panel';
const filtros = { deportista: '', deporte: '' };   // filtros de "Sesiones"
let dniTests = '';                                  // deportista elegido en "Tests"

const esEntrenador = () => D.perfil && D.perfil.rol === 'entrenador';

function pintarVistaActual() {
  if (!D.perfil) return;
  const pintores = {
    panel: pintarPanel,
    sesiones: pintarSesiones,
    deportistas: pintarDeportistas,
    mificha: pintarMiFicha,
    tests: pintarTests,
  };
  (pintores[vistaActual] || pintarPanel)();
}


// ---------------------------------------------------------------------
// Piezas que se repiten
// ---------------------------------------------------------------------

// Una fila de sesión (botón): barra de color del deporte, título, datos.
function filaSesion(sesion) {
  const deportista = deportistaPorDni(sesion.dni_deportista) || {};
  const registro = registroDe(sesion);
  const titulo = esEntrenador() ? (deportista.nombre || 'Deportista') : (sesion.objetivo || 'Sesión');
  const subtitulo = esEntrenador() ? (sesion.objetivo || 'Sin objetivo') : nombreDeporte(deportista.deporte);

  const datos = [];
  datos.push(`<span class="etiqueta">${esc(formatearFechaCorta(sesion.fecha))}${sesion.hora ? ' ' + esc(sesion.hora.slice(0, 5)) : ''}</span>`);
  if (registro && registro.duracion_real_min !== null && sesion.duracion_min) {
    datos.push(`<span class="etiqueta">${esc(registro.duracion_real_min)} / ${esc(sesion.duracion_min)} min</span>`);
  } else if (sesion.duracion_min) {
    datos.push(`<span class="etiqueta">${esc(formatearMinutos(sesion.duracion_min))}</span>`);
  }
  // RPE: el real si ya está registrado; si no, el previsto.
  const rpe = registro && registro.rpe_real !== null ? registro.rpe_real : sesion.rpe_previsto;
  if (rpe !== null && rpe !== undefined) {
    datos.push(`<span class="etiqueta-color ${colorRpe(rpe)}">RPE ${esc(rpe)}</span>`);
  }
  const numeroTareas = tareasPrincipales(sesion).length;   // las partes no cuentan aparte
  datos.push(`<span class="etiqueta">${numeroTareas} ${numeroTareas === 1 ? 'tarea' : 'tareas'}</span>`);
  datos.push(etiquetaCarga(sesion));   // "62 TSS" o "≈ 55 TSS" (carga.js)
  datos.push(etiquetaEstado(sesion));

  return `<button class="fila-sesion dep-${claveDeporte(deportista.deporte)}" data-sesion="${esc(sesion.id_sesion)}">
    <span class="barra"></span>
    <span class="principal"><strong>${esc(titulo)}</strong><span>${esc(subtitulo)}</span></span>
    <span class="datos">${datos.join('')}</span>
  </button>`;
}

function listaSesiones(sesiones, textoVacio) {
  if (!sesiones.length) return `<p class="atenuado">${esc(textoVacio)}</p>`;
  return `<div class="filas">${sesiones.map(filaSesion).join('')}</div>`;
}

// En el móvil, las gráficas grandes se dibujan en versión compacta para
// que los números no queden diminutos.
function pantallaAncha() {
  return window.innerWidth >= 600;
}

function edad(deportista) {
  const anios = calcularEdad(deportista.fecha_nacimiento);
  return anios === null ? '—' : `${anios}`;
}

function miEntrenador() {
  return D.entrenadores.find((e) => e.es_mi_entrenador) || null;
}


// ---------------------------------------------------------------------
// PANEL
// ---------------------------------------------------------------------
function pintarPanel() {
  const vista = document.getElementById('vista-panel');
  const tarjetaUltimas = `<section class="tarjeta" id="tarjeta-calendario">${contenidoCalendario()}</section>`;

  if (!esEntrenador()) {
    vista.innerHTML = panelDeportista(tarjetaUltimas);
    return;
  }

  // --- Entrenador ---
  const hayTests = TIPOS_TEST.some((tipo) => (D.tests[tipo.tabla] || []).length);
  const pasos = [
    { hecho: D.deportistas.length > 0, titulo: 'Consigue tu primer deportista',
      texto: 'Comparte la dirección de NEXØ: al darse de alta, el deportista te elige como entrenador.',
      boton: '<button class="boton-secundario boton-pequeno" data-accion="copiar-enlace">Copiar enlace</button>' },
    { hecho: hayTests, titulo: 'Registra un test',
      texto: 'FTP, VO₂ máx, contrarrelojes o sprint: sirven para seguir su evolución.',
      boton: '<a class="boton-secundario boton-pequeno" href="#tests">Ir a Tests</a>' },
    { hecho: D.sesiones.length > 0, titulo: 'Prescribe una sesión',
      texto: 'Con tareas sueltas y circuitos. El deportista registra después lo que ha hecho.',
      boton: '<button class="boton-secundario boton-pequeno" data-accion="nueva-sesion">Nueva sesión</button>' },
  ];
  const hechos = pasos.filter((p) => p.hecho).length;
  const primerosPasos = hechos === pasos.length ? '' : `<section class="tarjeta separado">
      <div class="tarjeta-cabeza"><h3>Primeros pasos</h3><span class="antetitulo">${hechos} de ${pasos.length}</span></div>
      ${pasos.map((p, i) => `<div class="paso ${p.hecho ? 'hecho' : ''}">
        <span class="numero">${p.hecho ? '✓' : i + 1}</span>
        <div><div class="titulo-paso">${p.titulo}</div><div class="detalle">${p.texto}</div></div>
        ${p.hecho ? '<span></span>' : p.boton}</div>`).join('')}
    </section>`;

  const revisar = sesionesParaRevisar();
  const tarjetaRevisar = `<section class="tarjeta separado">
      <div class="tarjeta-cabeza"><h3>Para revisar</h3><span class="antetitulo">Últimos 14 días · incompletas o sin registrar</span></div>
      ${revisar.length
        ? `<div class="filas">${revisar.slice(0, 10).map(filaSesion).join('')}</div>` +
          (revisar.length > 10 ? `<p class="detalle">Y ${revisar.length - 10} más en Sesiones.</p>` : '')
        : '<p class="atenuado">Todo en orden: no hay sesiones incompletas ni sin registrar.</p>'}
    </section>`;

  const porDeporte = Object.keys(DEPORTES).map((clave) =>
    [clave, D.deportistas.filter((d) => claveDeporte(d.deporte) === clave).length]);
  const otros = D.deportistas.filter((d) => !claveDeporte(d.deporte)).length;
  const tarjetaPlantilla = `<section class="tarjeta">
      <div class="tarjeta-cabeza"><h3>Plantilla</h3><a href="#deportistas" class="antetitulo">${D.deportistas.length} ${D.deportistas.length === 1 ? 'deportista' : 'deportistas'}</a></div>
      <div class="fila-acciones">
        ${porDeporte.map(([clave, n]) => `<span class="chip dep-${clave}">${DEPORTES[clave]} · ${n}</span>`).join('')}
        ${otros ? `<span class="chip">Otros · ${otros}</span>` : ''}
      </div>
    </section>`;

  const cargas = D.deportistas.length ? `<section>
      <div class="tarjeta-cabeza"><h3>Carga semanal por deportista</h3><span class="antetitulo">${FORMULA_CARGA} · últimas 8 semanas</span></div>
      <div class="cargas">${D.deportistas.map((d) => {
        const semanas = cargaSemanal(sesionesDe(d.dni_deportista));
        return `<button class="tarjeta-carga dep-${claveDeporte(d.deporte)}" data-deportista="${esc(d.dni_deportista)}">
          <span class="cabeza-carga">${avatar(d)}<span style="min-width:0"><strong>${esc(d.nombre)}</strong>${chipDeporte(d.deporte)}</span></span>
          ${graficaCarga(semanas, d.deporte, false)}${resumenSemana(semanas[7])}
          ${tieneUmbral(d) ? '' : '<span class="etiqueta alerta" style="justify-self:start">Falta la FC umbral o en reposo</span>'}
        </button>`;
      }).join('')}</div>
    </section>` : '';

  vista.innerHTML = `<div class="cabeza-vista">
      <div><h2>Panel</h2><p>Carga de entrenamiento de cada deportista, sesiones por revisar y calendario de sesiones.</p></div>
      <div class="fila-acciones"><a class="boton-secundario" href="#tests">Registrar test</a>
        <button data-accion="nueva-sesion">Nueva sesión</button></div>
    </div>
    ${primerosPasos}${cargas}${tarjetaRevisar}
    <div class="rejilla-panel">${tarjetaUltimas}<div class="columna">${tarjetaPlantilla}</div></div>`;
}

function panelDeportista(tarjetaUltimas) {
  const yo = deportistaPorDni(D.perfil.dni_deportista) || D.perfil;
  const pendientes = D.sesiones.filter((s) => !registroDe(s) && s.fecha <= hoyISO());
  const aviso = pendientes.length ? `<div class="aviso-destacado">
      <span>${pendientes.length === 1 ? 'Tienes 1 sesión' : `Tienes ${pendientes.length} sesiones`} sin registrar.
        Apunta lo que hiciste para que tu entrenador lo vea.</span>
      <button class="boton-pequeno" data-sesion="${esc(pendientes[0].id_sesion)}">Registrar la última</button>
    </div>` : '';

  const entrenador = miEntrenador();
  const tarjetaEntrenador = `<section class="tarjeta">
      <h3>Tu entrenador</h3>
      <p style="margin-top:8px">${entrenador
        ? `<strong>${esc(entrenador.nombre)}</strong>${entrenador.especialidad ? ` · <span class="atenuado">${esc(entrenador.especialidad)}</span>` : ''}`
        : '<span class="atenuado">Todavía no has elegido entrenador. Puedes hacerlo en «Mi ficha».</span>'}</p>
    </section>`;

  const tarjetaTests = `<section class="tarjeta">
      <div class="tarjeta-cabeza"><h3>Tus referencias (100 %)</h3><a href="#tests" class="antetitulo">Calculadora</a></div>
      ${tablaReferencias(yo, 100)}
    </section>`;

  const semanas = cargaSemanal(D.sesiones);
  const tarjetaCarga = `<section class="tarjeta">
      <div class="tarjeta-cabeza"><h3>Carga semanal</h3>${resumenSemana(semanas[7])}</div>
      ${graficaCarga(semanas, yo.deporte, pantallaAncha())}
      <div class="leyenda">
        ${tieneUmbral(yo) ? '' : '<span class="texto-alerta detalle">Falta tu FC umbral o en reposo en «Mi ficha»: sin ellas no se puede calcular la carga.</span>'}
        <span class="antetitulo">${FORMULA_CARGA}</span>
      </div>
    </section>`;

  const nombre = String(yo.nombre || '').split(' ')[0];
  return `<div class="cabeza-vista">
      <div><h2>Hola, ${esc(nombre)}</h2><p>Tus sesiones, tu entrenador y tus tests de referencia.</p></div>
      <a class="boton-secundario" href="#tests">Registrar test</a>
    </div>
    ${aviso}
    <div class="rejilla-panel"><div class="columna">${tarjetaCarga}${tarjetaUltimas}</div>
      <div class="columna">${tarjetaEntrenador}${tarjetaTests}</div></div>`;
}


// ---------------------------------------------------------------------
// CALENDARIO (Panel): las sesiones del mes, día a día
// Cada sesión es una "pastilla" con el color del deporte y del estado
// (hecha / sin registrar / planificada). Al pulsar un día se ven debajo sus
// sesiones completas; al pulsar una pastilla se abre la sesión.
// ---------------------------------------------------------------------
const calendario = { mes: null, dia: null };   // 'AAAA-MM' y 'AAAA-MM-DD'
const MAX_PASTILLAS = 3;                        // por día; el resto, "+N"

function isoDeFecha(fecha) {
  const dos = (n) => String(n).padStart(2, '0');
  return `${fecha.getFullYear()}-${dos(fecha.getMonth() + 1)}-${dos(fecha.getDate())}`;
}

function estadoCalendario(sesion) {
  if (registroDe(sesion)) return 'hecha';
  return sesion.fecha < hoyISO() ? 'pendiente' : 'planificada';
}

function pastillaSesion(sesion) {
  const deportista = deportistaPorDni(sesion.dni_deportista) || {};
  const texto = esEntrenador() ? (deportista.nombre || 'Deportista') : (sesion.objetivo || 'Sesión');
  const titulo = [esEntrenador() ? deportista.nombre : null, sesion.objetivo || 'Sin objetivo',
    sesion.hora ? sesion.hora.slice(0, 5) : null].filter(Boolean).join(' · ');
  return `<button class="pastilla-cal dep-${claveDeporte(deportista.deporte)} ${estadoCalendario(sesion)}"
    data-sesion="${esc(sesion.id_sesion)}" title="${esc(titulo)}"><span>${esc(texto)}</span></button>`;
}

function contenidoCalendario() {
  const hoy = hoyISO();
  calendario.mes = calendario.mes || hoy.slice(0, 7);
  calendario.dia = calendario.dia || hoy;
  const [anio, mes] = calendario.mes.split('-').map(Number);

  // De lunes a domingo: desde el lunes de la semana del día 1 hasta el
  // domingo de la semana del último día del mes.
  const inicio = new Date(anio, mes - 1, 1);
  inicio.setDate(1 - ((inicio.getDay() + 6) % 7));
  const fin = new Date(anio, mes, 0);
  fin.setDate(fin.getDate() + (6 - ((fin.getDay() + 6) % 7)));

  const porDia = new Map();
  for (const s of D.sesiones) {
    if (!porDia.has(s.fecha)) porDia.set(s.fecha, []);
    porDia.get(s.fecha).push(s);
  }
  for (const lista of porDia.values()) lista.sort((a, b) => (a.hora || '').localeCompare(b.hora || ''));

  const celdas = [];
  for (const d = new Date(inicio); d <= fin; d.setDate(d.getDate() + 1)) {
    const iso = isoDeFecha(d);
    const sesiones = porDia.get(iso) || [];
    const clases = ['dia-cal', iso.slice(0, 7) !== calendario.mes && 'fuera', iso === hoy && 'hoy',
      iso === calendario.dia && 'elegido', sesiones.length && 'con-sesiones'].filter(Boolean).join(' ');
    const resto = sesiones.length - MAX_PASTILLAS;
    celdas.push(`<div class="${clases}" data-dia="${iso}" role="button" tabindex="0"
        aria-label="${esc(formatearDia(iso))}: ${sesiones.length} ${sesiones.length === 1 ? 'sesión' : 'sesiones'}">
      <span class="num-dia">${d.getDate()}</span>
      <span class="pastillas">${sesiones.slice(0, MAX_PASTILLAS).map(pastillaSesion).join('')}${resto > 0 ? `<span class="mas-cal">+${resto}</span>` : ''}</span>
    </div>`);
  }

  const mesLargo = new Date(anio, mes - 1, 1).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });
  const nombreMes = mesLargo.charAt(0).toUpperCase() + mesLargo.slice(1);   // "Diciembre de 2026"
  const delDia = porDia.get(calendario.dia) || [];
  return `<div class="tarjeta-cabeza">
      <h3>Calendario</h3>
      <div class="nav-cal">
        <button type="button" class="boton-secundario boton-pequeno" data-cal="-1" aria-label="Mes anterior">‹</button>
        <span class="mes-cal">${esc(nombreMes)}</span>
        <button type="button" class="boton-secundario boton-pequeno" data-cal="1" aria-label="Mes siguiente">›</button>
        <button type="button" class="boton-secundario boton-pequeno" data-cal="0">Hoy</button>
      </div>
    </div>
    <div class="rejilla-cal">
      ${['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((n) => `<span class="cabeza-cal">${n}</span>`).join('')}
      ${celdas.join('')}
    </div>
    <div class="leyenda-cal">
      <span><i class="punto hecha"></i>Hecha</span><span><i class="punto pendiente"></i>Sin registrar</span>
      <span><i class="punto planificada"></i>Planificada</span>
      <a href="#sesiones" class="antetitulo">Ver todas</a>
    </div>
    <div class="dia-elegido">
      <span class="antetitulo">${esc(formatearDia(calendario.dia))}</span>
      ${listaSesiones(delDia, D.sesiones.length ? 'No hay sesiones este día.' : esEntrenador()
        ? 'Aún no hay sesiones. Crea la primera con «Nueva sesión».'
        : 'Aún no tienes sesiones. Cuando tu entrenador te prescriba una, aparecerá aquí.')}
    </div>`;
}

function repintarCalendario() {
  const tarjeta = document.getElementById('tarjeta-calendario');
  if (tarjeta) tarjeta.innerHTML = contenidoCalendario();
}

// ‹ › Hoy: cambiar de mes. Pulsar un día: ver sus sesiones debajo.
function alPulsarCalendario(evento) {
  const nav = evento.target.closest('[data-cal]');
  if (nav) {
    const paso = Number(nav.dataset.cal);
    if (paso === 0) {
      calendario.dia = hoyISO();
      calendario.mes = calendario.dia.slice(0, 7);
    } else {
      const [anio, mes] = calendario.mes.split('-').map(Number);
      calendario.mes = isoDeFecha(new Date(anio, mes - 1 + paso, 1)).slice(0, 7);
    }
    repintarCalendario();
    return true;
  }
  const dia = evento.target.closest('[data-dia]');
  if (dia) {
    calendario.dia = dia.dataset.dia;
    calendario.mes = calendario.dia.slice(0, 7);
    repintarCalendario();
    document.querySelector(`#tarjeta-calendario [data-dia="${calendario.dia}"]`)?.focus();
    return true;
  }
  return false;
}

// Con el teclado: Intro o espacio sobre un día.
document.addEventListener('keydown', (evento) => {
  if ((evento.key === 'Enter' || evento.key === ' ') && evento.target.matches?.('#tarjeta-calendario [data-dia]')) {
    evento.preventDefault();
    alPulsarCalendario(evento);
  }
});


// ---------------------------------------------------------------------
// SESIONES
// ---------------------------------------------------------------------
function pintarSesiones() {
  const vista = document.getElementById('vista-sesiones');
  let lista = D.sesiones;
  if (filtros.deportista) lista = lista.filter((s) => s.dni_deportista === filtros.deportista);
  if (filtros.deporte) {
    lista = lista.filter((s) => claveDeporte((deportistaPorDni(s.dni_deportista) || {}).deporte) === filtros.deporte);
  }

  // Agrupar por día (la lista ya viene ordenada de más reciente a más antigua).
  const grupos = [];
  for (const sesion of lista) {
    const ultimo = grupos[grupos.length - 1];
    if (ultimo && ultimo.fecha === sesion.fecha) ultimo.sesiones.push(sesion);
    else grupos.push({ fecha: sesion.fecha, sesiones: [sesion] });
  }

  const barraFiltros = esEntrenador() ? `<div class="barra-filtros">
      <label>Deportista <select data-filtro="deportista">
        <option value="">Todos</option>
        ${D.deportistas.map((d) => `<option value="${esc(d.dni_deportista)}" ${d.dni_deportista === filtros.deportista ? 'selected' : ''}>${esc(d.nombre)}</option>`).join('')}
      </select></label>
      <label>Deporte <select data-filtro="deporte">
        <option value="">Todos</option>
        ${Object.entries(DEPORTES).map(([clave, nombre]) => `<option value="${clave}" ${clave === filtros.deporte ? 'selected' : ''}>${nombre}</option>`).join('')}
      </select></label>
      <span class="antetitulo resumen">${lista.length} ${lista.length === 1 ? 'sesión' : 'sesiones'}</span>
    </div>` : '';

  const vacio = `<div class="vacio"><strong>Sin sesiones</strong>${D.sesiones.length
    ? 'Ninguna sesión coincide con los filtros.'
    : esEntrenador()
      ? 'Prescribe la primera sesión a uno de tus deportistas.<br><button data-accion="nueva-sesion">Nueva sesión</button>'
      : 'Cuando tu entrenador te prescriba una sesión, aparecerá aquí.'}</div>`;

  vista.innerHTML = `<div class="cabeza-vista">
      <div><h2>${esEntrenador() ? 'Sesiones' : 'Mis sesiones'}</h2>
        <p>${esEntrenador()
          ? 'Cada sesión la prescribes tú y la registra el deportista. Ábrela para ver sus tareas y lo realizado.'
          : 'Tus sesiones de entrenamiento. Ábrelas para ver las tareas y apuntar lo que has hecho.'}</p></div>
      ${esEntrenador() ? '<button data-accion="nueva-sesion">Nueva sesión</button>' : ''}
    </div>
    ${barraFiltros}
    ${grupos.length ? grupos.map((g) => `<div class="dia">
        <span class="antetitulo">${esc(formatearDia(g.fecha))}</span>
        <div class="filas">${g.sesiones.map(filaSesion).join('')}</div></div>`).join('') : vacio}`;
}


// ---------------------------------------------------------------------
// DEPORTISTAS (entrenador)
// ---------------------------------------------------------------------
function pintarDeportistas() {
  const vista = document.getElementById('vista-deportistas');
  const tarjetas = D.deportistas.map((d) => {
    const numeroSesiones = sesionesDe(d.dni_deportista).length;
    return `<button class="tarjeta-deportista dep-${claveDeporte(d.deporte)}" data-deportista="${esc(d.dni_deportista)}">
      ${avatar(d)}
      <div style="min-width:0;display:grid;gap:4px;align-content:center">
        <h3>${esc(d.nombre)}</h3><div>${chipDeporte(d.deporte)}</div>
      </div>
      <dl>
        <div><dt>Edad</dt><dd>${esc(edad(d))}</dd></div>
        <div><dt>Sesiones</dt><dd>${numeroSesiones}</dd></div>
        <div><dt>Tests</dt><dd>${numeroTestsHechos(d.dni_deportista)} de 5</dd></div>
      </dl>
    </button>`;
  });

  vista.innerHTML = `<div class="cabeza-vista">
      <div><h2>Deportistas</h2><p>Aparecen aquí cuando se dan de alta en NEXØ y te eligen como entrenador.</p></div>
      <button class="boton-secundario" data-accion="copiar-enlace">Copiar enlace de la app</button>
    </div>
    ${tarjetas.length ? `<div class="deportistas">${tarjetas.join('')}</div>` : `<div class="vacio">
      <strong>Sin deportistas</strong>Comparte la dirección de NEXØ con tus deportistas: al darse de alta te eligen como entrenador.
      <br><button data-accion="copiar-enlace">Copiar enlace</button></div>`}`;
}

// Ficha de un deportista, en el panel lateral (entrenador).
function abrirFichaDeportista(dni) {
  if (!deportistaPorDni(dni)) { cerrarHoja(); return; }
  pintarFichaDeportista(dni);
  abrirHoja('hoja-deportista');
  testsFicha.cargar(dni);
}

// Pinta (o repinta) los datos de la ficha sin moverla de sitio.
function pintarFichaDeportista(dni) {
  const d = deportistaPorDni(dni);
  const sesiones = sesionesDe(dni);
  document.getElementById('boton-eliminar-deportista').dataset.dni = dni;
  document.getElementById('ficha-deportista').innerHTML = `
    <div class="pila">
      <div class="cabeza-ficha">${avatar(d, 'grande')}
        <div><span class="antetitulo">Deportista</span><h2>${esc(d.nombre)}</h2><div>${chipDeporte(d.deporte)}</div></div>
      </div>
      <dl class="datos-clave">
        <div><dt>Edad</dt><dd>${esc(edad(d))}${d.fecha_nacimiento ? ' años' : ''}</dd></div>
        <div><dt>Nacimiento</dt><dd>${esc(formatearFecha(d.fecha_nacimiento) || '—')}</dd></div>
        <div><dt>FC máxima</dt><dd>${esc(d.fc_maxima ?? '—')}</dd></div>
        <div><dt>FC umbral</dt><dd>${esc(d.fc_umbral ?? '—')}</dd></div>
        <div><dt>FC en reposo</dt><dd>${esc(d.fc_reposo ?? '—')}</dd></div>
      </dl>
      <div class="fila-acciones"><button data-accion="nueva-sesion-ficha" data-dni="${esc(dni)}">Nueva sesión</button></div>
      <div class="seccion-hoja">
        <div class="tarjeta-cabeza" style="margin:0"><h3>Carga semanal</h3>${resumenSemana(cargaSemanal(sesiones)[7])}</div>
        ${graficaCarga(cargaSemanal(sesiones), d.deporte, pantallaAncha())}
        ${tieneUmbral(d) ? '' : '<p class="texto-alerta detalle">Le falta la FC umbral o en reposo: sin ellas no se puede calcular su carga. Puede añadirlas en «Mi ficha».</p>'}
      </div>
      <div class="seccion-hoja">
        <div class="tarjeta-cabeza" style="margin:0"><h3>Referencias (100 %)</h3></div>
        ${tablaReferencias(d, 100)}
      </div>
      <div class="seccion-hoja">
        <div class="tarjeta-cabeza" style="margin:0"><h3>Sesiones</h3><span class="antetitulo">${sesiones.length}</span></div>
        ${listaSesiones(sesiones, 'Todavía no le has prescrito ninguna sesión.')}
      </div>
    </div>`;
}


// ---------------------------------------------------------------------
// MI FICHA (deportista)
// ---------------------------------------------------------------------
function pintarMiFicha() {
  const vista = document.getElementById('vista-mificha');
  const d = deportistaPorDni(D.perfil.dni_deportista);
  if (!d) { vista.innerHTML = '<p class="atenuado">No se ha encontrado tu ficha.</p>'; return; }
  const entrenador = miEntrenador();
  vista.innerHTML = `<div class="cabeza-vista">
      <div><h2>Mi ficha</h2><p>Tus datos y tu entrenador. Solo los ves tú y tu entrenador.</p></div>
      <button class="boton-secundario" data-accion="editar-ficha">Editar</button>
    </div>
    <div class="tarjeta pila">
      <div class="cabeza-ficha">${avatar(d, 'grande')}
        <div><h2>${esc(d.nombre)}</h2><div>${chipDeporte(d.deporte)}</div></div>
      </div>
      <dl class="datos-clave">
        <div><dt>DNI</dt><dd>${esc(d.dni_deportista)}</dd></div>
        <div><dt>Edad</dt><dd>${esc(edad(d))}${d.fecha_nacimiento ? ' años' : ''}</dd></div>
        <div><dt>Nacimiento</dt><dd>${esc(formatearFecha(d.fecha_nacimiento) || '—')}</dd></div>
        <div><dt>FC máxima</dt><dd>${esc(d.fc_maxima ?? '—')}</dd></div>
        <div><dt>FC umbral</dt><dd>${esc(d.fc_umbral ?? '—')}</dd></div>
        <div><dt>FC en reposo</dt><dd>${esc(d.fc_reposo ?? '—')}</dd></div>
        <div><dt>Entrenador</dt><dd>${esc(entrenador ? entrenador.nombre : 'Sin entrenador')}</dd></div>
      </dl>
      <p class="detalle">${d.consentimiento_fecha
        ? `Aceptaste la <a href="/privacidad.html" target="_blank" rel="noopener">política de privacidad</a> el ${esc(formatearFecha(d.consentimiento_fecha.slice(0, 10)))}.`
        : '<a href="/privacidad.html" target="_blank" rel="noopener">Política de privacidad</a>'}
        Para retirar tu consentimiento o pedir que borremos tus datos, escribe a tecnologiainef2026@gmail.com.</p>
    </div>
    <div class="tarjeta pila" id="bloque-garmin"></div>`;
  pintarBloqueGarmin();   // garmin.js
}

// Formulario "Editar mi ficha" en el panel lateral.
const formularioEditarFicha = document.getElementById('formulario-editar-ficha');

function abrirEditarFicha() {
  const d = deportistaPorDni(D.perfil.dni_deportista);
  const campos = formularioEditarFicha.elements;
  ocultarMensaje(document.getElementById('mensaje-editar-ficha'));
  campos.dni.value = d.dni_deportista;
  campos.nombre.value = d.nombre;
  campos.deporte.value = claveDeporte(d.deporte);
  campos.fecha_nacimiento.value = d.fecha_nacimiento || '';
  campos.fc_maxima.value = d.fc_maxima ?? '';
  campos.fc_reposo.value = d.fc_reposo ?? '';
  campos.fc_umbral.value = d.fc_umbral ?? '';
  // Entrenadores: solo nombre y especialidad (función lista_entrenadores).
  campos.id_entrenador.replaceChildren(new Option('Sin entrenador', ''));
  for (const e of D.entrenadores) {
    campos.id_entrenador.append(new Option(e.especialidad ? `${e.nombre} (${e.especialidad})` : e.nombre, e.id_entrenador));
  }
  campos.id_entrenador.value = d.id_entrenador || '';
  abrirHoja('hoja-editar-ficha');
}

formularioEditarFicha.addEventListener('submit', async (evento) => {
  evento.preventDefault();
  const mensaje = document.getElementById('mensaje-editar-ficha');
  ocultarMensaje(mensaje);
  const datos = new FormData(formularioEditarFicha);
  const fcMal = validarFc(numeroONulo(datos.get('fc_maxima')), numeroONulo(datos.get('fc_umbral')),
    numeroONulo(datos.get('fc_reposo')));
  if (fcMal) { mostrarMensaje(mensaje, fcMal); return; }
  bloquearFormulario(formularioEditarFicha, true);
  // El DNI no se cambia: es la clave primaria y lo usan sesiones y tests.
  const { error } = await clienteSupabase.from('deportistas').update({
    nombre: datos.get('nombre').trim(),
    deporte: valorONulo(datos.get('deporte')),
    fecha_nacimiento: valorONulo(datos.get('fecha_nacimiento')),
    fc_maxima: numeroONulo(datos.get('fc_maxima')),
    fc_reposo: numeroONulo(datos.get('fc_reposo')),
    fc_umbral: numeroONulo(datos.get('fc_umbral')),
    id_entrenador: valorONulo(datos.get('id_entrenador')),
  }).eq('dni_deportista', D.perfil.dni_deportista);
  bloquearFormulario(formularioEditarFicha, false);
  if (error) {
    mostrarMensaje(mensaje, traducirError(error));
    return;
  }
  await cargarDatos();
  D.perfil.nombre = datos.get('nombre').trim();
  cerrarHoja();
  pintarVistaActual();
  avisar('Ficha guardada');
});


// ---------------------------------------------------------------------
// TESTS
// ---------------------------------------------------------------------
// Al apuntar o borrar un test se recargan los datos (para el panel y las
// tarjetas de deportistas).
const testsVista = montarTests(document.getElementById('tests-vista'), async () => {
  await cargarDatos();
  pintarCalculadora();   // la calculadora usa el último resultado de cada test
});
const testsFicha = montarTests(document.getElementById('tests-ficha'), async () => {
  await cargarDatos();
  const dni = document.querySelector('#ficha-deportista [data-accion=nueva-sesion-ficha]')?.dataset.dni;
  if (dni) pintarFichaDeportista(dni);   // repinta referencias y carga de la ficha
});

// Calculadora de esfuerzo: "a este % le corresponde esta potencia / ritmo".
function dniDeLaPestanaTests() {
  return esEntrenador() ? dniTests : D.perfil.dni_deportista;
}

function pintarCalculadora() {
  const deportista = deportistaPorDni(dniDeLaPestanaTests());
  document.getElementById('calculadora').hidden = !deportista;
  if (!deportista) return;
  const pct = Number(document.getElementById('pct-calculadora').value);
  document.getElementById('salida-calculadora').innerHTML = pct > 0 && pct <= 200
    ? tablaReferencias(deportista, pct)
    : '<p class="texto-alerta">Escribe un % entre 1 y 200.</p>';
}

document.getElementById('pct-calculadora').addEventListener('input', pintarCalculadora);

function pintarTests() {
  document.getElementById('titulo-tests').textContent = esEntrenador() ? 'Tests' : 'Mis tests';
  const eleccion = document.getElementById('elegir-deportista-tests');
  const sinDeportistas = document.getElementById('tests-sin-deportistas');
  const bloque = document.getElementById('tests-vista');

  if (!esEntrenador()) {
    eleccion.hidden = true;
    sinDeportistas.hidden = true;
    bloque.hidden = false;
    testsVista.cargar(D.perfil.dni_deportista);
    pintarCalculadora();
    return;
  }

  sinDeportistas.hidden = D.deportistas.length > 0;
  eleccion.hidden = bloque.hidden = D.deportistas.length === 0;
  if (!D.deportistas.length) { pintarCalculadora(); return; }

  if (!deportistaPorDni(dniTests)) dniTests = D.deportistas[0].dni_deportista;
  const selector = document.getElementById('selector-deportista-tests');
  selector.replaceChildren(...D.deportistas.map((d) =>
    new Option(`${d.nombre}${d.deporte ? ' · ' + nombreDeporte(d.deporte) : ''}`, d.dni_deportista)));
  selector.value = dniTests;
  testsVista.cargar(dniTests);
  pintarCalculadora();
}

document.getElementById('selector-deportista-tests').addEventListener('change', (evento) => {
  dniTests = evento.target.value;
  testsVista.cargar(dniTests);
  pintarCalculadora();
});


// ---------------------------------------------------------------------
// Un solo "escuchador" para todos los botones con data-...
// ---------------------------------------------------------------------
async function copiarEnlace() {
  const enlace = window.location.origin;
  try {
    await navigator.clipboard.writeText(enlace);
    avisar('Enlace copiado: ' + enlace);
  } catch {
    prompt('Copia este enlace y compártelo con tus deportistas:', enlace);
  }
}

document.addEventListener('click', (evento) => {
  const desdeFicha = Boolean(evento.target.closest('#hoja-deportista'));

  const sesion = evento.target.closest('[data-sesion]');
  if (sesion) { abrirSesion(Number(sesion.dataset.sesion), desdeFicha); return; }

  const deportista = evento.target.closest('[data-deportista]');
  if (deportista) { abrirFichaDeportista(deportista.dataset.deportista); return; }

  if (alPulsarCalendario(evento)) return;

  const accion = evento.target.closest('[data-accion]');
  if (!accion) return;
  if (accion.dataset.accion === 'nueva-sesion') abrirNuevaSesion();
  if (accion.dataset.accion === 'nueva-sesion-ficha') abrirNuevaSesion(accion.dataset.dni, true);
  if (accion.dataset.accion === 'copiar-enlace') copiarEnlace();
  if (accion.dataset.accion === 'editar-ficha') abrirEditarFicha();
});

// Eliminar el perfil de un deportista (solo su entrenador). Borra la ficha,
// todo lo suyo y su cuenta, con la función eliminar_deportista (migración
// 008). Antes se desconecta su Garmin, si lo tenía (garmin.js).
const botonEliminarDeportista = document.getElementById('boton-eliminar-deportista');
botonEliminarDeportista.addEventListener('click', async () => {
  const d = deportistaPorDni(botonEliminarDeportista.dataset.dni);
  if (!d) return;
  const seguro = confirm(`¿Seguro que quieres eliminar el perfil de ${d.nombre}?\n\n` +
    'Se borrarán su ficha, sus sesiones, sus tests y todo lo que ha registrado, y también su cuenta. ' +
    'Si quiere volver a entrar, tendrá que crearse una cuenta nueva.\n\n' +
    'Esta acción no se puede deshacer.');
  if (!seguro) return;

  botonEliminarDeportista.disabled = true;
  botonEliminarDeportista.textContent = 'Eliminando…';
  try {
    await olvidarGarminDeDeportista(d.dni_deportista);
    const { error } = await clienteSupabase.rpc('eliminar_deportista', { p_dni: d.dni_deportista });
    if (error) throw new Error(traducirError(error));
    await cargarDatos();
    cerrarHoja();
    pintarVistaActual();
    avisar(`Perfil de ${d.nombre} eliminado`);
  } catch (error) {
    avisar(`No se ha podido eliminar: ${error.message}`, true);
  } finally {
    botonEliminarDeportista.disabled = false;
    botonEliminarDeportista.textContent = 'Eliminar deportista';
  }
});

// Filtros de "Sesiones".
document.getElementById('vista-sesiones').addEventListener('change', (evento) => {
  const filtro = evento.target.dataset.filtro;
  if (!filtro) return;
  filtros[filtro] = evento.target.value;
  pintarSesiones();
});
