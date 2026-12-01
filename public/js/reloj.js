// =====================================================================
// reloj.js — Archivo del reloj (GPX o TCX)
//
// Los relojes deportivos (Garmin, Polar, Coros, Suunto) y Strava permiten
// exportar una actividad como GPX o TCX. Son archivos de texto en formato
// XML con un punto cada pocos segundos: hora, posición GPS, altitud,
// pulso y, a veces, potencia.
//
// Aquí se lee el archivo EN EL NAVEGADOR (no se sube) y se resume en unos
// 480 puntos, que es lo que se guarda en sesiones_realizadas.traza:
//   { n: nombre, t: [segundos], d: [metros], fc: [ppm], pot: [W], alt: [m] }
// (fc, pot y alt solo si el archivo los trae).
// =====================================================================

const PUNTOS_TRAZA = 480;

// Distancia en metros entre dos puntos GPS (fórmula del semiverseno).
function distanciaGps(a, b) {
  const R = 6371000, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

// Lee el texto de un GPX o TCX y devuelve la traza resumida.
// Si algo va mal, lanza un Error con un mensaje en español.
function leerArchivoReloj(texto, nombre) {
  const xml = new DOMParser().parseFromString(texto, 'application/xml');
  if (xml.getElementsByTagName('parsererror').length) {
    throw new Error('No se ha podido leer el archivo. Exporta la actividad como GPX o TCX.');
  }
  const etiqueta = (el, n) => {
    const x = el.getElementsByTagNameNS('*', n)[0];
    return x ? x.textContent.trim() : null;
  };
  const numero = (v) => (v === null || v === '' ? null : (Number.isNaN(Number(v)) ? null : Number(v)));

  // GPX: <trkpt lat lon><time/><ele/><extensions><hr/><power/></extensions></trkpt>
  let puntos = [...xml.getElementsByTagNameNS('*', 'trkpt')].map((p) => ({
    hora: Date.parse(etiqueta(p, 'time')),
    lat: numero(p.getAttribute('lat')), lon: numero(p.getAttribute('lon')),
    alt: numero(etiqueta(p, 'ele')), fc: numero(etiqueta(p, 'hr')), pot: numero(etiqueta(p, 'power')),
  }));
  // TCX: <Trackpoint><Time/><Position/><AltitudeMeters/><DistanceMeters/><HeartRateBpm><Value/>…
  if (!puntos.length) {
    puntos = [...xml.getElementsByTagNameNS('*', 'Trackpoint')].map((p) => ({
      hora: Date.parse(etiqueta(p, 'Time')),
      lat: numero(etiqueta(p, 'LatitudeDegrees')), lon: numero(etiqueta(p, 'LongitudeDegrees')),
      alt: numero(etiqueta(p, 'AltitudeMeters')), dist: numero(etiqueta(p, 'DistanceMeters')),
      fc: numero(etiqueta(p, 'Value')), pot: numero(etiqueta(p, 'Watts')),
    }));
  }
  puntos = puntos.filter((p) => !Number.isNaN(p.hora)).sort((a, b) => a.hora - b.hora);
  if (puntos.length < 2) throw new Error('El archivo no tiene puntos con hora. Exporta la actividad como GPX o TCX.');

  // Distancia acumulada: la del archivo (TCX) o calculada con el GPS.
  const usarDistancia = puntos.filter((p) => p.dist !== null && p.dist !== undefined).length > puntos.length / 2;
  let acumulada = 0, anterior = null;
  for (const p of puntos) {
    if (usarDistancia) { if (p.dist !== null && p.dist !== undefined) acumulada = Math.max(acumulada, p.dist); }
    else if (p.lat !== null && p.lon !== null) { if (anterior) acumulada += distanciaGps(anterior, p); anterior = p; }
    p.d = acumulada;
    p.t = (p.hora - puntos[0].hora) / 1000;
  }
  const duracion = puntos[puntos.length - 1].t;
  if (!(duracion > 0)) throw new Error('La actividad del archivo no tiene duración.');

  // Resumen: se agrupan los puntos en (como mucho) 480 "cajas" de tiempo.
  const n = Math.min(PUNTOS_TRAZA, puntos.length);
  const cajas = [];
  for (const p of puntos) {
    const i = Math.min(n - 1, Math.floor((p.t / duracion) * n));
    const c = cajas[i] || (cajas[i] = { t: 0, d: 0, alt: [0, 0], fc: [0, 0], pot: [0, 0] });
    c.t = p.t; c.d = p.d;
    if (p.alt !== null) { c.alt[0] += p.alt; c.alt[1]++; }
    if (p.fc > 0) { c.fc[0] += p.fc; c.fc[1]++; }
    if (p.pot !== null) { c.pot[0] += p.pot; c.pot[1]++; }
  }
  const p0 = puntos[0];
  const lista = [{ t: 0, d: p0.d, alt: [p0.alt || 0, p0.alt !== null ? 1 : 0], fc: [p0.fc || 0, p0.fc > 0 ? 1 : 0], pot: [p0.pot || 0, p0.pot !== null ? 1 : 0] }]
    .concat(cajas.filter(Boolean));

  const traza = {
    n: String(nombre || 'archivo').slice(0, 60),
    t: lista.map((c) => Math.round(c.t)),
    d: lista.map((c) => Math.round(c.d)),
  };
  // FC, potencia y altitud solo si al menos la mitad de los puntos las traen.
  // Los huecos se rellenan con el último valor conocido.
  for (const [clave, decimales] of [['alt', 10], ['fc', 1], ['pot', 1]]) {
    if (lista.filter((c) => c[clave][1]).length < lista.length / 2) continue;
    const valores = lista.map((c) => (c[clave][1] ? Math.round((c[clave][0] / c[clave][1]) * decimales) / decimales : null));
    const primero = valores.find((v) => v !== null);
    let ultimo = null;
    traza[clave] = valores.map((v) => { if (v !== null) ultimo = v; return ultimo !== null ? ultimo : primero; });
  }
  if (!(traza.d[traza.d.length - 1] > 0)) delete traza.d;   // archivo sin GPS ni distancia
  return traza;
}


// ---------------------------------------------------------------------
// Cálculos sobre una traza
// ---------------------------------------------------------------------
const duracionTraza = (traza) => traza.t[traza.t.length - 1];
const distanciaTraza = (traza) => (traza.d ? traza.d[traza.d.length - 1] : null);

function mediaDe(lista) {
  return lista && lista.length ? lista.reduce((a, v) => a + v, 0) / lista.length : null;
}

// "Rodaje.gpx · 45:12 · 8,4 km · con FC"
function describirTraza(traza) {
  const metros = distanciaTraza(traza);
  return [traza.n, formatearReloj(duracionTraza(traza)), metros ? formatearDistancia(metros) : '',
    traza.fc ? 'con FC' : '', traza.pot ? 'con potencia' : '', traza.alt ? 'con altitud' : '']
    .filter(Boolean).join(' · ');
}

// Segundos -> "45:12" o "1:15:30".
function formatearReloj(segundos) {
  const total = Math.round(segundos);
  const h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = total % 60;
  const dos = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${dos(m)}:${dos(s)}` : `${m}:${dos(s)}`;
}

function formatearDistancia(metros) {
  return metros >= 1000 ? `${formatearNumero(Math.round(metros / 10) / 100)} km` : `${Math.round(metros)} m`;
}

// Posición del primer instante >= t (búsqueda binaria).
function indiceEn(lista, valor) {
  let bajo = 0, alto = lista.length - 1;
  while (bajo < alto) { const medio = (bajo + alto) >> 1; if (lista[medio] < valor) bajo = medio + 1; else alto = medio; }
  return bajo;
}

// Valor de una serie en el segundo t (interpolando entre puntos).
function valorEn(traza, clave, t) {
  const tiempos = traza.t, valores = traza[clave];
  t = Math.max(tiempos[0], Math.min(tiempos[tiempos.length - 1], t));
  const i = indiceEn(tiempos, t);
  if (i === 0 || tiempos[i] === t) return valores[i];
  const f = (t - tiempos[i - 1]) / (tiempos[i] - tiempos[i - 1] || 1);
  return valores[i - 1] + (valores[i] - valores[i - 1]) * f;
}

// Segundo en el que se llega a cierta distancia.
function segundoEnDistancia(traza, metros) {
  const i = indiceEn(traza.d, metros);
  if (i === 0) return traza.t[0];
  const f = (metros - traza.d[i - 1]) / (traza.d[i] - traza.d[i - 1] || 1);
  return traza.t[i - 1] + (traza.t[i] - traza.t[i - 1]) * f;
}

// Estadísticas entre los segundos a y b: distancia, velocidad (m/s) y
// medias de FC, potencia y altitud.
function estadisticasTramo(traza, a, b) {
  const st = {};
  if (traza.d && b > a) { st.distancia = valorEn(traza, 'd', b) - valorEn(traza, 'd', a); st.velocidad = st.distancia / (b - a); }
  for (const clave of ['fc', 'pot', 'alt']) {
    if (!traza[clave]) continue;
    let suma = 0, cuenta = 0;
    for (let i = indiceEn(traza.t, a); i < traza.t.length && traza.t[i] <= b; i++) { suma += traza[clave][i]; cuenta++; }
    st[clave] = cuenta ? suma / cuenta : valorEn(traza, clave, (a + b) / 2);
  }
  return st;
}

// Velocidad (m/s) en cada punto, suavizada con los 2 puntos de cada lado.
function velocidadesTraza(traza) {
  const t = traza.t, d = traza.d, n = t.length, bruta = new Array(n).fill(0);
  for (let i = 1; i < n; i++) { const dt = t[i] - t[i - 1]; bruta[i] = dt > 0 ? (d[i] - d[i - 1]) / dt : bruta[i - 1]; }
  bruta[0] = bruta[1];
  return bruta.map((_, i) => {
    let suma = 0, cuenta = 0;
    for (let j = Math.max(0, i - 2); j <= Math.min(n - 1, i + 2); j++) { suma += bruta[j]; cuenta++; }
    return suma / cuenta;
  });
}

// Vueltas de "metros" (1000 m, o 5000 m en ciclismo): [{ t0, t1, etiqueta, ...estadísticas }]
function vueltasTraza(traza, metros) {
  const total = distanciaTraza(traza), fin = duracionTraza(traza);
  if (!total || total < metros * 1.5) return [];
  const vueltas = [];
  let a = 0;
  for (let k = metros; a < fin; k += metros) {
    let b = k >= total ? fin : segundoEnDistancia(traza, k);
    if (fin - b < 20) b = fin;   // un trocito final de menos de 20 s se une a la última vuelta
    const st = estadisticasTramo(traza, a, b);
    const ultima = b === fin && k > total;
    vueltas.push({ ...st, t0: a, t1: b, etiqueta: ultima ? formatearDistancia(st.distancia || 0) : `Km ${k / 1000}` });
    a = b;
  }
  return vueltas;
}
