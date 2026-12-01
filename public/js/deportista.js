// =====================================================================
// deportista.js — Pantallas del deportista
//
//   * Lista "Mis sesiones" (dentro de la vista de inicio). Al pulsar una
//     sesión se abre su detalle, que está en sesion.js.
// =====================================================================


// Perfil del deportista que ha iniciado sesión (lo usa sesion.js para
// recargar la lista después de guardar).
let perfilDeportista = null;

async function cargarMisSesiones(perfil) {
  perfilDeportista = perfil;
  const lista = document.getElementById('lista-mis-sesiones');
  const vacio = document.getElementById('sin-mis-sesiones');
  lista.replaceChildren();

  // RLS solo deja ver las sesiones propias; el .eq() lo deja claro.
  const { data, error } = await clienteSupabase
    .from('sesiones')
    .select('id_sesion, fecha, hora, duracion_min, objetivo, sesiones_realizadas(id_sesion)')
    .eq('dni_deportista', perfil.dni_deportista)
    .order('fecha', { ascending: false })
    .order('hora', { ascending: false });

  if (error) {
    vacio.textContent = traducirError(error);
    vacio.hidden = false;
    return;
  }

  vacio.hidden = data.length > 0;
  for (const sesion of data) {
    const realizada = uno(sesion.sesiones_realizadas) !== null;

    const boton = crearElemento('button', undefined, 'elemento-lista fila-sesion');
    const texto = crearElemento('div', undefined, 'texto-sesion');
    texto.append(crearElemento('strong',
      formatearFecha(sesion.fecha) + (sesion.hora ? ` · ${sesion.hora.slice(0, 5)}` : '')));
    const detalles = [];
    if (sesion.objetivo) detalles.push(sesion.objetivo);
    if (sesion.duracion_min) detalles.push(`${sesion.duracion_min} min`);
    texto.append(crearElemento('span', detalles.join(' · ') || 'Sin detalles', 'detalle'));
    boton.append(texto, crearElemento('span', realizada ? 'Realizada' : 'Pendiente',
      realizada ? 'etiqueta realizada' : 'etiqueta pendiente'));
    boton.addEventListener('click', () => abrirSesion(sesion.id_sesion, 'deportista'));

    const item = document.createElement('li');
    item.append(boton);
    lista.append(item);
  }
}
