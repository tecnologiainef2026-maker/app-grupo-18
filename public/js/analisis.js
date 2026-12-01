// =====================================================================
// analisis.js — Gráficas del detalle de una sesión (fase 3)
//
//   1. ESTRUCTURA PREVISTA: una barra por cada serie, parte y descanso.
//      La altura y el color dependen del % de esfuerzo (zonas 1 a 5).
//   2. ANÁLISIS CON EL ARCHIVO DEL RELOJ: líneas de ritmo (o potencia en
//      ciclismo), FC y altitud a lo largo del tiempo; vueltas de 1 km
//      (5 km en ciclismo) coloreadas según el % del test de referencia;
//      resumen; y un cursor que enseña los valores de cada momento.
//
// Las gráficas son SVG hechos "a mano": un dibujo con rectángulos, líneas
// y textos cuyas posiciones se calculan aquí.
// =====================================================================

const ZONAS_TEXTO = ['', '< 70 %', '70–84 %', '85–94 %', '95–105 %', '> 105 %'];
const MARGEN_IZQ = 46, MARGEN_DER = 8;
// Ancho del dibujo: en el móvil se dibuja más estrecho para que los
// textos no queden diminutos al encogerse.
let ANCHO_GRAFICA = 600;
function ajustarAnchoGrafica() {
  ANCHO_GRAFICA = window.innerWidth >= 600 ? 600 : 380;
}

// Paso de las marcas de tiempo del eje: 1, 2, 5, 10... minutos.
function pasoTiempo(total) {
  return [60, 120, 300, 600, 900, 1200, 1800, 3600, 7200].find((s) => total / s <= 7) || 14400;
}
const horasMinutos = (s) => `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}`;
const f1 = (v) => v.toFixed(1);


// ---------------------------------------------------------------------
// 1. Estructura prevista
// ---------------------------------------------------------------------
function graficaEstructura(tramos) {
  ajustarAnchoGrafica();
  const total = tramos.reduce((a, t) => a + t.segundos, 0);
  if (!(total > 0)) return '';
  const ancho = ANCHO_GRAFICA, alto = 110, arriba = 6, util = alto - arriba - 20;
  const anchoUtil = ancho - MARGEN_IZQ - MARGEN_DER;
  const maximo = Math.max(110, ...tramos.map((t) => (t.pct || 0) + 8));
  const x = (s) => MARGEN_IZQ + (s / total) * anchoUtil;
  const y = (v) => arriba + util - (v / maximo) * util;

  let dibujo = '';
  for (const v of [50, 100]) {
    dibujo += `<line class="rejilla-grafica" x1="${MARGEN_IZQ}" x2="${ancho - MARGEN_DER}" y1="${f1(y(v))}" y2="${f1(y(v))}"/>` +
      `<text x="${MARGEN_IZQ - 5}" y="${f1(y(v) + 3.5)}" text-anchor="end">${v} %</text>`;
  }
  let inicio = 0;
  for (const tramo of tramos) {
    // Sin % de esfuerzo: barra gris a media altura. Descanso: barra baja.
    const valor = tramo.pct || (tramo.tipo === 'descanso' ? 32 : 55);
    const clase = tramo.pct ? `relleno-zona-${zonaDePct(tramo.pct)}` : tramo.tipo === 'descanso' ? 'relleno-zona-1' : 'relleno-sin-pct';
    const descripcion = tramo.tipo === 'descanso' ? 'descanso' : tramo.pct ? `${formatearNumero(tramo.pct)} %` : 'sin % de esfuerzo';
    dibujo += `<rect class="${clase}" x="${f1(x(inicio) + 0.4)}" y="${f1(y(valor))}" width="${f1(Math.max(0.6, x(inicio + tramo.segundos) - x(inicio) - 0.8))}" height="${f1(arriba + util - y(valor))}">` +
      `<title>${esc(tramo.etiqueta)}: ${descripcion} · ${formatearReloj(tramo.segundos)}</title></rect>`;
    inicio += tramo.segundos;
  }
  const paso = pasoTiempo(total);
  for (let s = 0; s <= total + 1; s += paso) {
    dibujo += `<text x="${f1(x(s))}" y="${alto - 5}" text-anchor="${s === 0 ? 'start' : x(s) > ancho - 24 ? 'end' : 'middle'}">${horasMinutos(s)}</text>`;
  }
  return `<svg class="grafica-analisis" viewBox="0 0 ${ancho} ${alto}" role="img" aria-label="Estructura prevista de la sesión">${dibujo}</svg>`;
}


// ---------------------------------------------------------------------
// 2. Análisis con el archivo del reloj
// ---------------------------------------------------------------------
let analisisAbierto = null;   // datos de la gráfica abierta, para el cursor

// % del test de referencia que supone una vuelta: velocidad / velocidad
// del test, o potencia / FTP.
function referenciaVueltas(deportista, metrica, metrosVuelta) {
  const dni = deportista.dni_deportista;
  if (metrica === 'pot') return ultimoTest(dni, 'test_ftp');
  const tests = TESTS_VELOCIDAD.map((tabla) => ultimoTest(dni, tabla)).filter(Boolean);
  if (!tests.length) return null;
  // El test de distancia más parecida a la vuelta.
  return tests.reduce((mejor, t) => (Math.abs(Math.log(metrosVuelta / tamanoTest(t).metros)) <
    Math.abs(Math.log(metrosVuelta / tamanoTest(mejor).metros)) ? t : mejor));
}

function porcentajeDeTest(test, velocidad, potencia) {
  if (!test) return null;
  if (test.tabla === 'test_ftp') return potencia > 0 ? (100 * potencia) / test.resultado : null;
  const v = velocidadTest(test);
  return v && velocidad > 0 ? (100 * velocidad) / v : null;
}

function formatearVelocidad(v, ciclismo) {
  if (!(v > 0)) return '—';
  return ciclismo ? `${formatearNumero(Math.round(v * 36) / 10)} km/h` : `${formatearMinSeg(1000 / v)} /km`;
}

function htmlAnalisis(sesion, deportista, traza) {
  ajustarAnchoGrafica();
  const ciclismo = claveDeporte(deportista.deporte) === 'ciclismo';
  const total = duracionTraza(traza);
  const metrica = ciclismo && traza.pot ? 'pot' : traza.d ? 'velocidad' : null;
  const velocidades = traza.d ? velocidadesTraza(traza) : null;
  const metrosVuelta = ciclismo ? 5000 : 1000;
  const referencia = metrica ? referenciaVueltas(deportista, metrica, metrosVuelta) : null;

  // Vueltas con su % del test y su zona.
  const vueltas = vueltasTraza(traza, metrosVuelta).map((v) => {
    const pct = porcentajeDeTest(referencia, v.velocidad, v.pot);
    return { ...v, pct, zona: pct !== null ? zonaDePct(pct) : 0 };
  });

  // Paneles de la gráfica, uno debajo de otro.
  const paneles = [];
  let yActual = 6;
  const anadirPanel = (panel) => {
    const top = yActual;
    panel.top = top;
    panel.y = (v) => top + panel.alto - ((Math.min(panel.max, Math.max(panel.min, v)) - panel.min) / (panel.max - panel.min || 1)) * panel.alto;
    paneles.push(panel);
    yActual += panel.alto + 12;
  };
  if (metrica) {
    const serie = metrica === 'pot' ? traza.pot : velocidades;
    const ordenados = serie.filter((v) => v > 0).sort((a, b) => a - b);
    if (ordenados.length) {
      const min = metrica === 'pot' ? 0 : ordenados[Math.floor(ordenados.length * 0.05)] * 0.82;
      let max = ordenados[ordenados.length - 1] * 1.06;
      if (max - min < 0.2) max = min + 0.5;
      anadirPanel({ clave: metrica, serie, alto: 132, min, max, clase: 'principal',
        unidad: metrica === 'pot' ? 'W' : ciclismo ? 'km/h' : 'min/km',
        formato: (v) => (metrica === 'pot' ? `${Math.round(v)}` : ciclismo ? formatearNumero(Math.round(v * 36) / 10) : formatearMinSeg(1000 / v)) });
    }
  }
  if (traza.fc) {
    const lo = Math.min(...traza.fc), hi = Math.max(...traza.fc);
    anadirPanel({ clave: 'fc', serie: traza.fc, alto: 72, min: Math.floor(lo * 0.94), max: Math.ceil(hi * 1.03) + (hi === lo ? 5 : 0), clase: 'fc', unidad: 'ppm', formato: (v) => `${Math.round(v)}` });
  }
  if (traza.alt) {
    const lo = Math.min(...traza.alt), hi = Math.max(...traza.alt), margen = Math.max(4, (10 - (hi - lo)) / 2);
    anadirPanel({ clave: 'alt', serie: traza.alt, alto: 56, min: lo - margen, max: hi + margen, clase: 'alt', unidad: 'm', formato: (v) => `${Math.round(v)}` });
  }
  if (!paneles.length) return '<p class="atenuado">El archivo no trae ritmo, FC ni altitud que dibujar.</p>';

  const anchoUtil = ANCHO_GRAFICA - MARGEN_IZQ - MARGEN_DER;
  const x = (s) => MARGEN_IZQ + (s / total) * anchoUtil;
  const abajo = yActual - 12, alto = abajo + 20;
  let dibujo = '';
  // Bandas de color por vuelta (zona respecto al test de referencia).
  vueltas.forEach((v, i) => {
    dibujo += `<rect class="banda relleno-zona-${v.zona || 0}" data-vuelta="${i}" x="${f1(x(v.t0))}" y="6" width="${f1(Math.max(0.5, x(v.t1) - x(v.t0)))}" height="${abajo - 6}"/>`;
  });
  for (const panel of paneles) {
    for (const f of [0.15, 0.5, 0.85]) {
      const v = panel.min + (panel.max - panel.min) * f, yy = f1(panel.y(v));
      dibujo += `<line class="rejilla-grafica" x1="${MARGEN_IZQ}" x2="${ANCHO_GRAFICA - MARGEN_DER}" y1="${yy}" y2="${yy}"/>` +
        `<text x="${MARGEN_IZQ - 5}" y="${f1(Number(yy) + 3.5)}" text-anchor="end">${esc(panel.formato(v))}</text>`;
    }
    dibujo += `<text x="2" y="${panel.top + 9}">${esc(panel.unidad)}</text>`;
    const base = f1(panel.top + panel.alto);
    const puntos = panel.serie.map((v, i) => `${f1(x(traza.t[i]))},${f1(panel.y(v))}`);
    dibujo += `<path class="area-${panel.clase}" d="M${f1(x(traza.t[0]))},${base} L${puntos.join(' L')} L${f1(x(total))},${base} Z"/>` +
      `<path class="linea linea-${panel.clase}" d="M${puntos.join(' L')}"/>`;
  }
  const paso = pasoTiempo(total);
  for (let s = 0; s <= total + 1; s += paso) {
    dibujo += `<text x="${f1(x(s))}" y="${abajo + 15}" text-anchor="${s === 0 ? 'start' : x(s) > ANCHO_GRAFICA - 24 ? 'end' : 'middle'}">${horasMinutos(s)}</text>`;
  }
  dibujo += `<line class="cursor" id="cursor-analisis" x1="0" x2="0" y1="6" y2="${abajo}" visibility="hidden"/>`;
  analisisAbierto = { traza, velocidades, ciclismo, metrica, vueltas, total, anchoUtil, ancho: ANCHO_GRAFICA };

  // Tira de vueltas.
  const tiraVueltas = vueltas.length ? `<div class="vueltas">${vueltas.map((v, i) => `
      <div class="vuelta borde-zona-${v.zona || 0}" data-vuelta="${i}" title="${esc(v.pct !== null && referencia ? `${Math.round(v.pct)} % de ${TEST_POR_TABLA[referencia.tabla].nombre}` : '')}">
        <span class="etiqueta-vuelta">${esc(v.etiqueta)}</span>
        <b>${formatearReloj(v.t1 - v.t0)}</b>
        <span class="valor-vuelta">${metrica === 'pot' && v.pot ? `${Math.round(v.pot)} W` : esc(formatearVelocidad(v.velocidad, ciclismo))}</span>
        <span>${v.fc ? `${Math.round(v.fc)} ppm` : '&nbsp;'}</span>
        <span class="zona-vuelta">${v.zona ? `Z${v.zona} · ${Math.round(v.pct)} %` : '—'}</span>
      </div>`).join('')}</div>` : '';

  const distancia = distanciaTraza(traza);
  const fcMedia = traza.fc ? mediaDe(traza.fc) : null;
  const carga = cargaReal(sesion);
  const leyendaZonas = [1, 2, 3, 4, 5].map((z) => `<span class="etiqueta-color zona-${z}" title="${ZONAS_TEXTO[z]} del test">Z${z}</span>`).join('');

  return `
    <div class="tarjeta-cabeza" style="margin:0"><h3>Análisis de la sesión</h3><span class="antetitulo">Archivo del reloj</span></div>
    ${tiraVueltas}
    <div class="lectura-analisis" id="lectura-analisis"><span>Pasa el dedo o el ratón por la gráfica para ver cada momento.</span></div>
    <svg class="grafica-analisis" id="grafica-analisis" viewBox="0 0 ${ANCHO_GRAFICA} ${alto}" role="img" aria-label="Ritmo, frecuencia cardiaca y altitud de la sesión">${dibujo}</svg>
    ${vueltas.length ? `<div class="leyenda">${leyendaZonas}<span class="detalle">${referencia
      ? `% de ${esc(TEST_POR_TABLA[referencia.tabla].nombre)} (${esc(formatearResultado(TEST_POR_TABLA[referencia.tabla], referencia.resultado))})`
      : 'Sin test de referencia: registra un test para ver las zonas'}</span></div>` : ''}
    <dl class="datos-clave">
      <div><dt>Duración</dt><dd>${formatearReloj(total)}</dd></div>
      <div><dt>Distancia</dt><dd>${distancia ? esc(formatearDistancia(distancia)) : '—'}</dd></div>
      <div><dt>FC media</dt><dd>${fcMedia ? `${Math.round(fcMedia)} ppm` : '—'}</dd></div>
      <div><dt>hrTSS</dt><dd>${carga !== null ? Math.round(carga) : '—'}</dd></div>
    </dl>`;
}

// Cursor: al mover el dedo o el ratón sobre la gráfica se enseñan los
// valores de ese instante y se resalta la vuelta.
document.addEventListener('pointermove', (evento) => {
  const svg = evento.target.closest && evento.target.closest('#grafica-analisis');
  if (!svg || !analisisAbierto) return;
  const A = analisisAbierto;
  const caja = svg.getBoundingClientRect();
  const xEnDibujo = ((evento.clientX - caja.left) * A.ancho) / caja.width;
  const t = Math.max(0, Math.min(A.total, ((xEnDibujo - MARGEN_IZQ) / A.anchoUtil) * A.total));
  const cursor = document.getElementById('cursor-analisis');
  const cx = f1(MARGEN_IZQ + (t / A.total) * A.anchoUtil);
  cursor.setAttribute('x1', cx); cursor.setAttribute('x2', cx); cursor.setAttribute('visibility', 'visible');

  const i = indiceEn(A.traza.t, t);
  const indiceVuelta = A.vueltas.findIndex((v) => t >= v.t0 && t <= v.t1);
  document.querySelectorAll('#analisis-sesion .activa').forEach((el) => el.classList.remove('activa'));
  if (indiceVuelta >= 0) document.querySelectorAll(`#analisis-sesion [data-vuelta="${indiceVuelta}"]`).forEach((el) => el.classList.add('activa'));

  const partes = [`<b>${formatearReloj(t)}</b>`];
  if (A.metrica === 'pot' && A.traza.pot) partes.push(`<b>${Math.round(A.traza.pot[i])} W</b>`);
  if (A.velocidades) partes.push(`<b>${esc(formatearVelocidad(A.velocidades[i], A.ciclismo))}</b>`);
  if (A.traza.fc) partes.push(`<b>${Math.round(A.traza.fc[i])} ppm</b>`);
  if (A.traza.alt) partes.push(`${Math.round(A.traza.alt[i])} m`);
  const vuelta = A.vueltas[indiceVuelta];
  if (vuelta && vuelta.zona) partes.push(`${esc(vuelta.etiqueta)} al ${Math.round(vuelta.pct)} % · Z${vuelta.zona}`);
  document.getElementById('lectura-analisis').innerHTML = partes.map((p) => `<span>${p}</span>`).join('');
});
