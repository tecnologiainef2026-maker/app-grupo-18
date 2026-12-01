// =====================================================================
// tests.js — Tests de rendimiento (FTP, VO2 máx, contrarrelojes, sprint)
//
// El mismo bloque de tests aparece en dos sitios:
//   * en el inicio del deportista ("Mis tests"),
//   * en la vista de un deportista que abre su entrenador.
// Las políticas RLS dejan a los dos ver, apuntar y borrar tests.
//
// Cada test tiene su propia tabla (test_ftp, test_vo2max...) con las
// mismas columnas: id_test, dni_deportista, fecha y resultado.
// =====================================================================


// Los cinco tests. "tiempo" = el resultado son segundos y se escribe como
// 7:05 (minutos:segundos). "mejorSiMayor" sirve para saber si un cambio es
// una mejora (más vatios es mejor; menos segundos es mejor).
const TIPOS_TEST = [
  { tabla: 'test_ftp',                nombre: 'FTP',                 unidad: 'W',         tiempo: false, mejorSiMayor: true,  ejemplo: '250' },
  { tabla: 'test_vo2max',             nombre: 'VO2 máx',             unidad: 'ml/kg/min', tiempo: false, mejorSiMayor: true,  ejemplo: '55' },
  { tabla: 'test_contrarreloj_30min', nombre: 'Contrarreloj 30 min', unidad: 'm',         tiempo: false, mejorSiMayor: true,  ejemplo: '8000' },
  { tabla: 'test_contrarreloj_2000m', nombre: 'Contrarreloj 2000 m', unidad: 'min:s',     tiempo: true,  mejorSiMayor: false, ejemplo: '7:05' },
  { tabla: 'test_sprint_200m',        nombre: 'Sprint 200 m',        unidad: 's',         tiempo: true,  mejorSiMayor: false, ejemplo: '28,5' },
];


// ---------------------------------------------------------------------
// Leer y escribir resultados
// ---------------------------------------------------------------------

// "7:05" -> 425 s · "28,5" -> 28.5 s · "" -> null · algo raro -> NaN
function leerTiempo(texto) {
  if (!texto) return null;
  const limpio = texto.replace(',', '.');
  if (limpio.includes(':')) {
    const [minutos, segundos] = limpio.split(':').map(Number);
    if (Number.isNaN(minutos) || Number.isNaN(segundos) || segundos >= 60) return NaN;
    return minutos * 60 + segundos;
  }
  return Number(limpio);
}

// 425 -> "7:05" · 28.5 -> "28,5 s"
function formatearTiempo(segundosTotales) {
  if (segundosTotales < 60) return `${String(segundosTotales).replace('.', ',')} s`;
  const minutos = Math.floor(segundosTotales / 60);
  const segundos = Math.round((segundosTotales - minutos * 60) * 10) / 10;
  const texto = String(segundos).replace('.', ',');
  return `${minutos}:${segundos < 10 ? '0' + texto : texto}`;
}

function formatearResultado(tipo, valor) {
  if (tipo.tiempo) return formatearTiempo(Number(valor));
  return `${String(valor).replace('.', ',')} ${tipo.unidad}`;
}

// Cambio respecto al test anterior: "+10 W" (mejora) o "+3,2 s" (empeora).
function describirCambio(tipo, actual, anterior) {
  const cambio = Math.round((Number(actual) - Number(anterior)) * 10) / 10;
  if (cambio === 0) return { texto: 'igual que el anterior', clase: 'cambio' };
  const mejora = tipo.mejorSiMayor ? cambio > 0 : cambio < 0;
  const signo = cambio > 0 ? '+' : '−';
  const unidad = tipo.tiempo ? 's' : tipo.unidad;
  return {
    texto: `${signo}${String(Math.abs(cambio)).replace('.', ',')} ${unidad} respecto al anterior`,
    clase: mejora ? 'cambio mejora' : 'cambio empeora',
  };
}


// ---------------------------------------------------------------------
// El bloque de tests (se "monta" en cada sitio donde aparece)
// ---------------------------------------------------------------------
function montarTests(contenedor) {
  const bloque = document.getElementById('plantilla-tests').content.firstElementChild.cloneNode(true);
  contenedor.append(bloque);

  const formulario = bloque.querySelector('.formulario-test');
  const selectorTipo = formulario.elements.tipo;
  const campoResultado = formulario.elements.resultado;
  const etiquetaUnidad = bloque.querySelector('.unidad-resultado');
  const rejilla = bloque.querySelector('.rejilla-tests');
  const mensaje = bloque.querySelector('.mensaje');
  let dniActual = null;

  // Rellenar el desplegable con los cinco tests.
  TIPOS_TEST.forEach((tipo, i) => selectorTipo.append(new Option(tipo.nombre, i)));

  // Al cambiar de test, cambia la unidad y el ejemplo del campo resultado.
  function actualizarCampoResultado() {
    const tipo = TIPOS_TEST[selectorTipo.value];
    etiquetaUnidad.textContent = `(${tipo.unidad})`;
    campoResultado.placeholder = `Ej.: ${tipo.ejemplo}`;
  }
  selectorTipo.addEventListener('change', actualizarCampoResultado);
  actualizarCampoResultado();

  // Carga los cinco tests de un deportista y los pinta.
  async function cargar(dni) {
    dniActual = dni;
    ocultarMensaje(mensaje);
    formulario.elements.fecha.value = new Date().toISOString().slice(0, 10);

    // Una consulta por tabla, todas a la vez (Promise.all).
    const respuestas = await Promise.all(TIPOS_TEST.map((tipo) =>
      clienteSupabase.from(tipo.tabla)
        .select('id_test, fecha, resultado')
        .eq('dni_deportista', dni)
        .order('fecha', { ascending: false })
        .order('id_test', { ascending: false })));

    const error = respuestas.find((respuesta) => respuesta.error)?.error;
    if (error) {
      mostrarMensaje(mensaje, traducirError(error));
      return;
    }

    rejilla.replaceChildren();
    TIPOS_TEST.forEach((tipo, i) => rejilla.append(crearTarjetaTest(tipo, respuestas[i].data)));
  }

  function crearTarjetaTest(tipo, resultados) {
    const tarjeta = crearElemento('div', undefined, 'tarjeta-test');
    tarjeta.append(crearElemento('h3', tipo.nombre));

    if (resultados.length === 0) {
      tarjeta.append(crearElemento('p', 'Sin resultados', 'detalle'));
      return tarjeta;
    }

    // El más reciente, en grande.
    const [ultimo, anterior] = resultados;
    tarjeta.append(crearElemento('p', formatearResultado(tipo, ultimo.resultado), 'valor-test'));
    tarjeta.append(crearElemento('p', formatearFecha(ultimo.fecha), 'detalle'));
    if (anterior) {
      const cambio = describirCambio(tipo, ultimo.resultado, anterior.resultado);
      tarjeta.append(crearElemento('p', cambio.texto, cambio.clase));
    }

    // Historial completo, con botón para borrar cada resultado.
    const historial = crearElemento('ul', undefined, 'historial-test');
    for (const resultado of resultados) {
      const fila = document.createElement('li');
      fila.append(crearElemento('span', formatearFecha(resultado.fecha)));
      fila.append(crearElemento('strong', formatearResultado(tipo, resultado.resultado)));
      const borrar = crearElemento('button', '✕', 'boton-quitar');
      borrar.type = 'button';
      borrar.title = 'Borrar este resultado';
      borrar.addEventListener('click', () => borrarResultado(tipo, resultado));
      fila.append(borrar);
      historial.append(fila);
    }
    tarjeta.append(historial);
    return tarjeta;
  }

  async function borrarResultado(tipo, resultado) {
    const seguro = confirm(`¿Borrar el resultado de ${tipo.nombre} del ${formatearFecha(resultado.fecha)}?`);
    if (!seguro) return;
    const { error } = await clienteSupabase.from(tipo.tabla).delete().eq('id_test', resultado.id_test);
    if (error) {
      mostrarMensaje(mensaje, traducirError(error));
      return;
    }
    await cargar(dniActual);
  }

  // Apuntar un resultado nuevo.
  formulario.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    ocultarMensaje(mensaje);
    const tipo = TIPOS_TEST[selectorTipo.value];
    const texto = campoResultado.value.trim();
    const resultado = tipo.tiempo ? leerTiempo(texto) : numeroONulo(texto);

    if (resultado === null || Number.isNaN(resultado) || resultado <= 0) {
      mostrarMensaje(mensaje, `El resultado no es válido. Escríbelo como en el ejemplo: ${tipo.ejemplo}.`);
      return;
    }

    bloquearFormulario(formulario, true);
    const { error } = await clienteSupabase.from(tipo.tabla).insert({
      dni_deportista: dniActual,
      fecha: formulario.elements.fecha.value,
      resultado,
    });
    bloquearFormulario(formulario, false);

    if (error) {
      mostrarMensaje(mensaje, traducirError(error));
      return;
    }
    campoResultado.value = '';
    await cargar(dniActual);
  });

  return { cargar };
}


// Los dos sitios donde aparecen los tests.
const testsDelDeportista = montarTests(document.getElementById('tests-deportista'));
const testsVistaEntrenador = montarTests(document.getElementById('tests-entrenador'));
