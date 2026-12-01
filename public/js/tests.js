// =====================================================================
// tests.js — Tests de rendimiento (FTP, VO2 máx, contrarrelojes, sprint)
//
// El mismo bloque de tests aparece en dos sitios:
//   * en la pestaña "Tests" (el entrenador elige de qué deportista),
//   * en la ficha de un deportista que abre su entrenador.
// Las políticas RLS dejan a los dos (deportista y entrenador) ver,
// apuntar y borrar tests.
//
// Cada test tiene su propia tabla (test_ftp, test_vo2max...) con las
// mismas columnas: id_test, dni_deportista, fecha y resultado.
// La lista de los cinco tests (TIPOS_TEST) está en datos.js.
// =====================================================================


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
  if (segundosTotales < 60) return `${formatearNumero(segundosTotales)} s`;
  const minutos = Math.floor(segundosTotales / 60);
  const segundos = Math.round((segundosTotales - minutos * 60) * 10) / 10;
  const texto = formatearNumero(segundos);
  return `${minutos}:${segundos < 10 ? '0' + texto : texto}`;
}

function formatearResultado(tipo, valor) {
  if (tipo.tiempo) return formatearTiempo(Number(valor));
  return `${formatearNumero(valor)} ${tipo.unidad}`;
}

// Cambio respecto al test anterior: "+10 W" (mejora) o "+3,2 s" (empeora).
function describirCambio(tipo, actual, anterior) {
  const cambio = Math.round((Number(actual) - Number(anterior)) * 10) / 10;
  if (cambio === 0) return { texto: 'igual que el anterior', clase: 'cambio' };
  const mejora = tipo.mejorSiMayor ? cambio > 0 : cambio < 0;
  const signo = cambio > 0 ? '+' : '−';
  const unidad = tipo.tiempo ? 's' : tipo.unidad;
  return {
    texto: `${signo}${formatearNumero(Math.abs(cambio))} ${unidad} respecto al anterior`,
    clase: mejora ? 'cambio mejora' : 'cambio empeora',
  };
}

// Mini gráfica de evolución (una línea con un punto en el último valor).
// "valores" va del más antiguo al más reciente.
function miniGrafica(valores) {
  if (valores.length < 2) return '';
  const ancho = 180, alto = 34;
  const minimo = Math.min(...valores), maximo = Math.max(...valores);
  const rango = maximo - minimo || 1;
  const puntos = valores.map((v, i) => [
    (i / (valores.length - 1)) * (ancho - 6) + 3,
    alto - 4 - ((v - minimo) / rango) * (alto - 8),
  ]);
  const ultimo = puntos[puntos.length - 1];
  return `<svg class="mini-grafica" viewBox="0 0 ${ancho} ${alto}" preserveAspectRatio="none" aria-hidden="true">
    <polyline points="${puntos.map((p) => p.map((x) => x.toFixed(1)).join(',')).join(' ')}"/>
    <circle cx="${ultimo[0].toFixed(1)}" cy="${ultimo[1].toFixed(1)}" r="2.8"/></svg>`;
}


// ---------------------------------------------------------------------
// El bloque de tests (se "monta" en cada sitio donde aparece)
//   contenedor: el elemento donde se pinta.
//   alCambiar:  función que se llama después de apuntar o borrar un test
//               (para que el resto de pantallas se actualicen).
// ---------------------------------------------------------------------
function montarTests(contenedor, alCambiar) {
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
    formulario.elements.fecha.value = hoyISO();

    // Una consulta por tabla, todas a la vez (Promise.all).
    const respuestas = await Promise.all(TIPOS_TEST.map((tipo) =>
      clienteSupabase.from(tipo.tabla)
        .select('id_test, fecha, resultado, notas')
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
    tarjeta.append(crearElemento('span', tipo.nombre, 'antetitulo'));

    if (resultados.length === 0) {
      tarjeta.append(crearElemento('p', '—', 'valor-test atenuado'));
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
    // La mini gráfica va del más antiguo al más reciente (al revés que la lista).
    tarjeta.insertAdjacentHTML('beforeend',
      miniGrafica(resultados.map((r) => Number(r.resultado)).reverse()));

    // Historial completo, con botón para borrar cada resultado.
    const historial = crearElemento('ul', undefined, 'historial-test');
    for (const resultado of resultados) {
      const fila = document.createElement('li');
      // Fecha y, debajo, la nota si la tiene.
      const fecha = crearElemento('span', formatearFecha(resultado.fecha));
      if (resultado.notas) fecha.append(crearElemento('span', resultado.notas, 'nota-test'));
      fila.append(fecha);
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
    if (alCambiar) await alCambiar();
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
      notas: valorONulo(formulario.elements.notas.value),
    });
    bloquearFormulario(formulario, false);

    if (error) {
      mostrarMensaje(mensaje, traducirError(error));
      return;
    }
    campoResultado.value = '';
    formulario.elements.notas.value = '';
    avisar(`${tipo.nombre} registrado`);
    await cargar(dniActual);
    if (alCambiar) await alCambiar();
  });

  return { cargar };
}
