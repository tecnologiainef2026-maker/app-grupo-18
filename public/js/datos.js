// =====================================================================
// datos.js — Los datos de la app, cargados de Supabase
//
// Al entrar (y cada vez que se guarda algo) se llama a cargarDatos(), que
// trae de una vez lo que necesitan las pestañas y lo deja en el objeto D.
// No hace falta filtrar por usuario: las políticas RLS ya hacen que un
// entrenador reciba solo lo de sus deportistas y un deportista solo lo suyo.
// =====================================================================

// Los cinco tests. "tiempo" = el resultado son segundos y se escribe como
// 7:05 (minutos:segundos). "mejorSiMayor" sirve para saber si un cambio es
// una mejora (más vatios es mejor; menos segundos es mejor).
const TIPOS_TEST = [
  { tabla: 'test_ftp',                nombre: 'FTP',                 unidad: 'W',         tiempo: false, mejorSiMayor: true,  ejemplo: '250' },
  { tabla: 'test_vo2max',             nombre: 'VO₂ máx',             unidad: 'ml/kg/min', tiempo: false, mejorSiMayor: true,  ejemplo: '55' },
  { tabla: 'test_contrarreloj_30min', nombre: 'Contrarreloj 30 min', unidad: 'm',         tiempo: false, mejorSiMayor: true,  ejemplo: '8000' },
  { tabla: 'test_contrarreloj_2000m', nombre: 'Contrarreloj 2000 m', unidad: 'min:s',     tiempo: true,  mejorSiMayor: false, ejemplo: '7:05' },
  { tabla: 'test_sprint_200m',        nombre: 'Sprint 200 m',        unidad: 's',         tiempo: true,  mejorSiMayor: false, ejemplo: '28,5' },
];

const D = {
  perfil: null,        // quién ha entrado: { rol, nombre, ... }
  deportistas: [],     // entrenador: sus deportistas · deportista: él mismo
  sesiones: [],        // con su registro realizado y el estado de sus tareas
  tests: {},           // por tabla: { test_ftp: [filas], ... }
  entrenadores: [],    // lista pública (id, nombre, especialidad)
};

async function cargarDatos() {
  const consultas = [
    clienteSupabase.from('deportistas')
      .select('dni_deportista, nombre, deporte, fecha_nacimiento, fc_maxima, fc_reposo, fc_umbral, foto, id_entrenador, consentimiento_fecha')
      .order('nombre'),
    // Entre paréntesis pedimos tablas relacionadas por clave foránea: el
    // registro realizado de la sesión y, de cada tarea, lo que hace falta
    // para el estado y para calcular la carga (carga.js).
    clienteSupabase.from('sesiones')
      .select('id_sesion, dni_deportista, fecha, hora, duracion_min, objetivo, rpe_previsto, ' +
        'sesiones_realizadas(duracion_real_min, rpe_real, fc_media, traza), ' +
        'tareas(id_tarea, id_tarea_padre, orden, series, duracion_min, descanso_s, esfuerzo_pct, test_referencia, ' +
        'tareas_realizadas(estado, duracion_real_min, fc_media))')
      .order('fecha', { ascending: false })
      .order('hora', { ascending: false }),
    clienteSupabase.rpc('lista_entrenadores'),
    ...TIPOS_TEST.map((tipo) => clienteSupabase.from(tipo.tabla)
      .select('id_test, dni_deportista, fecha, resultado, notas')
      .order('fecha')
      .order('id_test')),
  ];
  const [deportistas, sesiones, entrenadores, ...tests] = await Promise.all(consultas);

  const error = [deportistas, sesiones, entrenadores, ...tests].find((r) => r.error)?.error;
  if (error) throw error;

  D.deportistas = deportistas.data;
  D.sesiones = sesiones.data;
  D.entrenadores = entrenadores.data;
  TIPOS_TEST.forEach((tipo, i) => { D.tests[tipo.tabla] = tests[i].data; });
}


// ---------------------------------------------------------------------
// Cálculos sobre los datos
// ---------------------------------------------------------------------
function deportistaPorDni(dni) {
  return D.deportistas.find((d) => d.dni_deportista === dni) || null;
}

function sesionesDe(dni) {
  return D.sesiones.filter((s) => s.dni_deportista === dni);
}

function testsDe(dni, tabla) {
  return (D.tests[tabla] || []).filter((t) => t.dni_deportista === dni);
}

// Cuántos de los 5 tests tiene hechos un deportista.
function numeroTestsHechos(dni) {
  return TIPOS_TEST.filter((tipo) => testsDe(dni, tipo.tabla).length > 0).length;
}

// Tareas "principales" (no las partes de una tarea compuesta), en orden.
function tareasPrincipales(sesion) {
  return (sesion.tareas || []).filter((t) => !t.id_tarea_padre)
    .sort((a, b) => (a.orden || 0) - (b.orden || 0));
}

// Partes de una tarea compuesta, en orden.
function partesDe(sesion, idTarea) {
  return (sesion.tareas || []).filter((t) => t.id_tarea_padre === idTarea)
    .sort((a, b) => (a.orden || 0) - (b.orden || 0));
}

function registroDe(sesion) {
  return uno(sesion.sesiones_realizadas);
}

// % cumplido = duración real / duración prescrita. null si falta alguna.
function cumplimiento(sesion) {
  const real = registroDe(sesion);
  if (!real || real.duracion_real_min === null || !sesion.duracion_min) return null;
  return Math.round(100 * real.duracion_real_min / sesion.duracion_min);
}

// ¿Alguna tarea registrada como parcial, no realizada o pendiente?
function tieneTareasIncompletas(sesion) {
  return tareasPrincipales(sesion).some((tarea) => {
    const registro = uno(tarea.tareas_realizadas);
    return registro && registro.estado !== 'completada';
  });
}

// Estado de una sesión, como etiqueta HTML:
//   · registrada -> "Hecho 92 %" (verde ≥ 90 %, ámbar ≥ 50 %, rojo < 50 %)
//   · sin registrar y ya pasó -> "Sin registrar"
//   · futura -> "Planificada"
function etiquetaEstado(sesion) {
  if (registroDe(sesion)) {
    const p = cumplimiento(sesion);
    if (p === null) return '<span class="etiqueta-color color-ok">Registrada</span>';
    const color = p >= 90 ? 'color-ok' : p >= 50 ? 'color-alerta' : 'color-mal';
    return `<span class="etiqueta-color ${color}">Hecho ${p} %</span>`;
  }
  if (sesion.fecha < hoyISO()) return '<span class="etiqueta alerta">Sin registrar</span>';
  return '<span class="etiqueta">Planificada</span>';
}

// Sesiones de los últimos 14 días que conviene revisar: sin registrar (y ya
// pasadas), o registradas con menos del 90 % o con alguna tarea incompleta.
function sesionesParaRevisar() {
  const hoy = hoyISO();
  const desde = hoyISO(-14);
  return D.sesiones.filter((s) => {
    if (s.fecha < desde || s.fecha > hoy) return false;
    if (!registroDe(s)) return s.fecha < hoy;
    return (cumplimiento(s) ?? 100) < 90 || tieneTareasIncompletas(s);
  });
}

// Color del RPE: suave (≤3) verde, medio (≤6) ámbar, duro rojo.
function colorRpe(rpe) {
  return rpe <= 3 ? 'color-ok' : rpe <= 6 ? 'color-alerta' : 'color-mal';
}
