// =====================================================================
// carga.js — Cálculos de la fase 2 (como en NEXØ)
//
//   1. CARGA DE ENTRENAMIENTO (hrTSS)
//        hrIF  = (FC − FC reposo) / (FC umbral − FC reposo)
//        hrTSS = horas × hrIF² × 100
//      Una hora justo en el umbral = 100. Hace falta que el deportista
//      tenga FC en reposo y FC umbral en su ficha.
//      · Sesión registrada: se suma tarea a tarea con su FC media y sus
//        minutos reales (a las tareas sin FC se les pone la FC media de las
//        demás). Si las tareas no tienen datos, se usa el resumen de la sesión.
//      · Sesión sin registrar: carga ESTIMADA (≈) con el % de esfuerzo de
//        las tareas o, si no hay, con el RPE previsto.
//
//   2. % DE ESFUERZO sobre los tests
//        FTP -> % de la potencia · VO₂ máx -> % del VO₂ máx ·
//        Contrarrelojes y sprint -> % de su velocidad media, expresada como
//        ritmo (min/km) o, en ciclismo, en km/h.
//
// Todo son cálculos: aquí no se lee ni se escribe en Supabase.
// =====================================================================


// ---------------------------------------------------------------------
// Tests de referencia
// ---------------------------------------------------------------------
const TEST_POR_TABLA = Object.fromEntries(TIPOS_TEST.map((tipo) => [tipo.tabla, tipo]));
const TESTS_VELOCIDAD = ['test_sprint_200m', 'test_contrarreloj_2000m', 'test_contrarreloj_30min'];

// Test que se usa por defecto según el deporte (el primero que tenga hecho).
const PREFERENCIA_TEST = {
  ciclismo:   ['test_ftp', 'test_contrarreloj_30min', 'test_sprint_200m', 'test_vo2max', 'test_contrarreloj_2000m'],
  carrera:    ['test_contrarreloj_30min', 'test_contrarreloj_2000m', 'test_sprint_200m', 'test_vo2max', 'test_ftp'],
  piraguismo: ['test_contrarreloj_2000m', 'test_contrarreloj_30min', 'test_sprint_200m', 'test_vo2max', 'test_ftp'],
};

// Último resultado de un test de un deportista: { tabla, resultado, fecha } o null.
function ultimoTest(dni, tabla) {
  const lista = testsDe(dni, tabla);
  const ultimo = lista[lista.length - 1];
  return ultimo && Number(ultimo.resultado) > 0
    ? { tabla, resultado: Number(ultimo.resultado), fecha: ultimo.fecha }
    : null;
}

function testsDeReferencia(dni) {
  return TIPOS_TEST.map((tipo) => ultimoTest(dni, tipo.tabla)).filter(Boolean);
}

// Velocidad media del test en metros por segundo (solo tests de velocidad).
function velocidadTest(test) {
  if (test.tabla === 'test_contrarreloj_30min') return test.resultado / 1800;   // metros en 30 min
  if (test.tabla === 'test_contrarreloj_2000m') return 2000 / test.resultado;   // segundos en 2000 m
  if (test.tabla === 'test_sprint_200m') return 200 / test.resultado;           // segundos en 200 m
  return null;
}

// Distancia (m) y duración (s) típicas de cada test de velocidad.
function tamanoTest(test) {
  if (test.tabla === 'test_sprint_200m') return { metros: 200, segundos: test.resultado };
  if (test.tabla === 'test_contrarreloj_2000m') return { metros: 2000, segundos: test.resultado };
  return { metros: test.resultado, segundos: 1800 };
}

// Segundos -> "4:05" (para ritmos en min/km).
function formatearMinSeg(segundos) {
  const total = Math.round(segundos);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}


// ---------------------------------------------------------------------
// % de esfuerzo -> objetivo
// ---------------------------------------------------------------------

// Qué supone un % de un test. Devuelve { tipo, texto, ... } o null.
//   tipo 'potencia':  vatios        -> { vatios }
//   tipo 'velocidad': ritmo o km/h  -> { ritmoMinKm, kmh }
//   tipo 'vo2':       solo texto
function intensidad(test, pct, deporte) {
  if (!test || !(pct > 0)) return null;
  const p = pct / 100;
  if (test.tabla === 'test_ftp') {
    const vatios = Math.round(test.resultado * p);
    return { tipo: 'potencia', vatios, texto: `${vatios} W` };
  }
  if (test.tabla === 'test_vo2max') {
    return { tipo: 'vo2', texto: `${formatearNumero(Math.round(test.resultado * p * 10) / 10)} ml/kg/min` };
  }
  const velocidad = velocidadTest(test) * p;                 // m/s
  const ritmoMinKm = 1000 / velocidad / 60;                  // minutos por km
  const kmh = Math.round(velocidad * 36) / 10;
  return {
    tipo: 'velocidad', ritmoMinKm, kmh,
    texto: claveDeporte(deporte) === 'ciclismo' ? `${formatearNumero(kmh)} km/h` : `${formatearMinSeg(1000 / velocidad)} /km`,
  };
}

// Elige automáticamente el test sobre el que aplicar el % de una tarea
// (las mismas reglas que NEXØ):
//   · Tarea de potencia, o de ciclismo que no sea de ritmo -> FTP si la tiene.
//   · Si no -> el test de velocidad cuya distancia o duración se parece más a
//     la de la tarea (sprint 200 m, contrarreloj 2000 m o 30 min).
//   · Sin distancia ni duración -> el test principal de su deporte.
//   · Si no tiene tests de velocidad -> FTP y, en último caso, VO₂ máx.
// Devuelve { test, motivo } o null si el deportista no tiene tests.
function elegirTestReferencia(deportista, metros, segundos, tipo) {
  const dni = deportista.dni_deportista;
  const deporte = claveDeporte(deportista.deporte);
  const ftp = ultimoTest(dni, 'test_ftp');
  const vo2 = ultimoTest(dni, 'test_vo2max');
  const velocidad = TESTS_VELOCIDAD.map((tabla) => ultimoTest(dni, tabla)).filter(Boolean);

  if (tipo === 'potencia' && ftp) return { test: ftp, motivo: 'la tarea es de potencia' };
  if (deporte === 'ciclismo' && ftp && tipo !== 'ritmo') return { test: ftp, motivo: 'en ciclismo se usa la FTP' };
  if (velocidad.length) {
    const masParecido = (medida, valor) => velocidad.reduce((mejor, test) =>
      Math.abs(Math.log(valor / tamanoTest(test)[medida])) < Math.abs(Math.log(valor / tamanoTest(mejor)[medida])) ? test : mejor);
    if (metros > 0) return { test: masParecido('metros', metros), motivo: 'es el test de distancia más parecida' };
    if (segundos > 0) return { test: masParecido('segundos', segundos), motivo: 'es el test de duración más parecida' };
    const preferido = (PREFERENCIA_TEST[deporte] || TESTS_VELOCIDAD)
      .map((tabla) => velocidad.find((t) => t.tabla === tabla)).find(Boolean) || velocidad[0];
    return { test: preferido, motivo: 'es el test principal de su deporte' };
  }
  if (ftp) return { test: ftp, motivo: 'es su único test de rendimiento' };
  if (vo2) return { test: vo2, motivo: 'es su único test' };
  return null;
}


// ---------------------------------------------------------------------
// Carga de entrenamiento (hrTSS)
// ---------------------------------------------------------------------
function tieneUmbral(deportista) {
  return Boolean(deportista && deportista.fc_reposo > 0 && deportista.fc_umbral > deportista.fc_reposo);
}

function hrIF(fc, deportista) {
  return Math.max(0, (fc - deportista.fc_reposo) / (deportista.fc_umbral - deportista.fc_reposo));
}

// Carga real de una sesión registrada. Devuelve un número o null.
function cargaReal(sesion) {
  const deportista = deportistaPorDni(sesion.dni_deportista);
  const registro = registroDe(sesion);
  if (!registro || !tieneUmbral(deportista)) return null;

  // Con el archivo del reloj se suma punto a punto (cada pocos segundos).
  const traza = registro.traza;
  if (traza && traza.fc && traza.t && traza.t.length > 1) {
    let suma = 0;
    for (let i = 1; i < traza.t.length; i++) {
      suma += ((traza.t[i] - traza.t[i - 1]) / 3600) * hrIF((traza.fc[i] + traza.fc[i - 1]) / 2, deportista) ** 2 * 100;
    }
    return suma;
  }

  // Tramos: uno por tarea registrada (minutos reales y FC media).
  let tramos = tareasPrincipales(sesion).map((tarea) => {
    const r = uno(tarea.tareas_realizadas);
    if (!r) return null;
    return { minutos: r.estado === 'no_realizada' ? 0 : Number(r.duracion_real_min) || 0, fc: Number(r.fc_media) || null };
  }).filter(Boolean);
  // Si las tareas no tienen minutos y FC, se usa el resumen de la sesión.
  if (!tramos.some((t) => t.minutos > 0 && t.fc > 0)) {
    tramos = [{ minutos: Number(registro.duracion_real_min) || 0, fc: Number(registro.fc_media) || null }];
  }
  const conFc = tramos.filter((t) => t.minutos > 0 && t.fc > 0);
  if (!conFc.length) return null;
  const fcMedia = conFc.reduce((a, t) => a + t.fc * t.minutos, 0) / conFc.reduce((a, t) => a + t.minutos, 0);
  return tramos.reduce((suma, t) => suma + (t.minutos / 60) * hrIF(t.fc || fcMedia, deportista) ** 2 * 100, 0);
}

// Intensidad relativa al umbral de un % de esfuerzo sobre un test.
// El umbral es la FTP en potencia y la contrarreloj de 30 min en velocidad.
// Si no tiene contrarreloj de 30 min se usan factores aproximados.
const FACTOR_UMBRAL = { test_contrarreloj_30min: 1, test_contrarreloj_2000m: 1.1, test_sprint_200m: 1.35 };
function intensidadRelativa(tabla, pct, deportista) {
  if (!tabla || !(pct > 0)) return null;
  if (tabla === 'test_vo2max') return pct / 85;        // el umbral está en torno al 85 % del VO₂ máx
  if (tabla === 'test_ftp') return pct / 100;
  const test = ultimoTest(deportista.dni_deportista, tabla);
  const umbral = ultimoTest(deportista.dni_deportista, 'test_contrarreloj_30min');
  if (test && umbral) return (pct / 100) * velocidadTest(test) / velocidadTest(umbral);
  return (pct / 100) * (FACTOR_UMBRAL[tabla] || 1);
}

// Carga estimada de una sesión aún sin registrar. Devuelve { valor, segun } o null.
const IF_DESCANSO = 0.55;
function cargaEstimada(sesion) {
  const deportista = deportistaPorDni(sesion.dni_deportista);
  if (!tieneUmbral(deportista)) return null;
  // Tope: no se puede ir por encima de la FC máxima.
  const tope = deportista.fc_maxima > deportista.fc_umbral
    ? (deportista.fc_maxima - deportista.fc_reposo) / (deportista.fc_umbral - deportista.fc_reposo) : 1.15;
  const ifRpe = Math.min(tope, 0.45 + 0.06 * (sesion.rpe_previsto ?? 5));

  // Se recorren los tramos previstos (series, partes y descansos).
  let suma = 0, minutosTareas = 0, conPorcentaje = false;
  for (const tramo of tramosPrevistos(sesion)) {
    const minutos = tramo.segundos / 60;
    let intensidad = IF_DESCANSO;
    if (tramo.tipo === 'trabajo') {
      const relativa = intensidadRelativa(tramo.test_referencia, tramo.pct, deportista);
      if (relativa !== null) conPorcentaje = true;
      intensidad = Math.min(tope, relativa ?? ifRpe);
    }
    suma += (minutos / 60) * intensidad ** 2 * 100;
    minutosTareas += minutos;
  }
  // Minutos de la sesión que no cubren las tareas: al ritmo del RPE previsto.
  const resto = (sesion.duracion_min || 0) - minutosTareas;
  if (resto > 0) suma += (resto / 60) * ifRpe ** 2 * 100;
  if (!(suma > 0)) return null;
  return { valor: suma, segun: conPorcentaje ? 'el % de esfuerzo de las tareas' : 'el RPE previsto' };
}

// Etiqueta de carga para las filas de sesión: "62 TSS" o "≈ 55 TSS".
function etiquetaCarga(sesion) {
  const real = cargaReal(sesion);
  if (real !== null) return `<span class="etiqueta" title="Carga de entrenamiento (hrTSS)">${Math.round(real)} TSS</span>`;
  if (registroDe(sesion)) return '';
  const estimada = cargaEstimada(sesion);
  return estimada
    ? `<span class="etiqueta" title="Carga estimada según ${esc(estimada.segun)}">≈ ${Math.round(estimada.valor)} TSS</span>`
    : '';
}


// ---------------------------------------------------------------------
// Carga semanal (últimas 8 semanas, de lunes a domingo)
// ---------------------------------------------------------------------
function lunesDe(fecha) {
  const d = new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate());
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
}

function cargaSemanal(sesiones) {
  const estaSemana = lunesDe(new Date());
  const semanas = [];
  for (let i = 7; i >= 0; i--) {
    const lunes = new Date(estaSemana);
    lunes.setDate(lunes.getDate() - 7 * i);
    semanas.push({ lunes, carga: 0, sesiones: 0, minutos: 0, sinFc: 0 });
  }
  for (const sesion of sesiones) {
    const semana = semanas.find((s) => s.lunes.getTime() === lunesDe(aFecha(sesion.fecha)).getTime());
    if (!semana) continue;
    const carga = cargaReal(sesion);
    const registro = registroDe(sesion);
    semana.carga += carga || 0;
    semana.sesiones++;
    semana.minutos += registro && registro.duracion_real_min !== null ? Number(registro.duracion_real_min) : Number(sesion.duracion_min) || 0;
    if (registro && carga === null) semana.sinFc++;
  }
  return semanas;
}

// "Esta semana: 3 sesiones · 2 h 30 min · 180 TSS · 1 sin FC"
function resumenSemana(semana) {
  return `<span class="resumen-semana">Esta semana: <b>${semana.sesiones}</b> ${semana.sesiones === 1 ? 'sesión' : 'sesiones'}
    · <b>${formatearMinutos(semana.minutos)}</b> · <b>${Math.round(semana.carga)}</b> TSS${semana.sinFc
      ? ` · <span class="texto-alerta">${semana.sinFc} sin FC</span>` : ''}</span>`;
}

// Gráfica de barras (SVG) de la carga de 8 semanas.
function graficaCarga(semanas, deporte, grande) {
  const maximo = Math.max(0, ...semanas.map((s) => s.carga));
  const pasos = [50, 100, 200, 250, 500, 1000, 2000, 2500, 5000];
  const paso = pasos.find((p) => maximo / p <= (grande ? 4 : 2)) || 10000;
  const techo = Math.max(paso, Math.ceil(maximo / paso) * paso);
  const ancho = grande ? 640 : 320, alto = grande ? 220 : 130;
  const izq = grande ? 48 : 38, der = 8, arriba = 14, abajo = grande ? 26 : 22;
  const anchoUtil = ancho - izq - der, altoUtil = alto - arriba - abajo, anchoBarra = anchoUtil / 8;
  const y = (v) => arriba + altoUtil - (v / techo) * altoUtil;
  const dos = (n) => String(n).padStart(2, '0');

  let lineas = '';
  for (let v = 0; v <= techo; v += paso) {
    lineas += `<line class="rejilla-grafica" x1="${izq}" x2="${ancho - der}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/>` +
      `<text x="${izq - 6}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end">${v}</text>`;
  }
  let barras = '';
  semanas.forEach((s, i) => {
    const x = izq + i * anchoBarra + anchoBarra * 0.18, w = anchoBarra * 0.64;
    if (s.carga) {
      barras += `<rect class="barra-carga" x="${x.toFixed(1)}" y="${y(s.carga).toFixed(1)}" width="${w.toFixed(1)}" height="${(y(0) - y(s.carga)).toFixed(1)}" rx="1.5">` +
        `<title>Semana del ${dos(s.lunes.getDate())}/${dos(s.lunes.getMonth() + 1)}: ${Math.round(s.carga)} TSS · ${s.sesiones} sesiones</title></rect>` +
        `<text class="total" x="${(x + w / 2).toFixed(1)}" y="${(y(s.carga) - 4).toFixed(1)}" text-anchor="middle">${Math.round(s.carga)}</text>`;
    }
    if (grande || i % 2 === 1) {
      barras += `<text x="${(x + w / 2).toFixed(1)}" y="${alto - 7}" text-anchor="middle">${i === 7 ? 'Esta' : dos(s.lunes.getDate()) + '/' + dos(s.lunes.getMonth() + 1)}</text>`;
    }
  });
  const vacia = maximo === 0
    ? `<text x="${izq + anchoUtil / 2}" y="${arriba + altoUtil / 2}" text-anchor="middle">Sin carga registrada en 8 semanas</text>` : '';
  return `<svg class="grafica dep-${claveDeporte(deporte)}" viewBox="0 0 ${ancho} ${alto}" role="img" aria-label="Carga semanal de las últimas 8 semanas">${lineas}${barras}${vacia}</svg>`;
}

const FORMULA_CARGA = 'hrTSS = horas × hrIF² × 100';


// ---------------------------------------------------------------------
// Tabla de referencias para un % (calculadora y fichas)
// ---------------------------------------------------------------------
function tablaReferencias(deportista, pct) {
  const tests = testsDeReferencia(deportista.dni_deportista);
  if (!tests.length) {
    return '<p class="atenuado">Registra algún test (FTP, VO₂ máx, contrarrelojes o sprint) para calcular objetivos por % de esfuerzo.</p>';
  }
  return `<div class="tabla-zonas">${tests.map((test) => {
    const tipo = TEST_POR_TABLA[test.tabla];
    const resultado = intensidad(test, pct, deportista.deporte);
    return `<div class="fila-zona">
      <span class="etiqueta-color zona-${zonaDePct(pct)}">${esc(formatearNumero(pct))} %</span>
      <span>${esc(tipo.nombre)}<small>${esc(formatearResultado(tipo, test.resultado))} · ${esc(formatearFecha(test.fecha))}</small></span>
      <strong>${resultado ? esc(resultado.texto) : '—'}</strong>
    </div>`;
  }).join('')}</div>`;
}

// Zona de color según el %: <70 suave ... >105 máximo.
function zonaDePct(pct) {
  return pct < 70 ? 1 : pct < 85 ? 2 : pct < 95 ? 3 : pct <= 105 ? 4 : 5;
}


// ---------------------------------------------------------------------
// Tramos previstos de una sesión (para la carga estimada y la gráfica
// "Estructura prevista"): cada serie de cada tarea, sus partes si es
// compuesta, y los descansos entre series.
//   [{ tipo: 'trabajo' | 'descanso', segundos, pct, test_referencia, etiqueta }]
// ---------------------------------------------------------------------
function tramosPrevistos(sesion) {
  const tramos = [];
  for (const tarea of tareasPrincipales(sesion)) {
    const partes = partesDe(sesion, tarea.id_tarea);
    const piezas = partes.length ? partes : [tarea];
    const series = Math.max(1, tarea.series || 1);
    for (let i = 0; i < series; i++) {
      piezas.forEach((pieza, j) => {
        if (!(pieza.duracion_min > 0)) return;
        tramos.push({
          tipo: 'trabajo', segundos: pieza.duracion_min * 60,
          pct: pieza.esfuerzo_pct || null, test_referencia: pieza.test_referencia || null,
          etiqueta: `Tarea ${tarea.orden}` + (series > 1 ? ` · serie ${i + 1}/${series}` : '') + (partes.length ? ` · parte ${j + 1}` : ''),
        });
      });
      if (i < series - 1 && tarea.descanso_s > 0) {
        tramos.push({ tipo: 'descanso', segundos: tarea.descanso_s, pct: null, etiqueta: `Descanso (tarea ${tarea.orden})` });
      }
    }
  }
  return tramos;
}
