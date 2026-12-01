// =====================================================================
// config.js — Conexión con Supabase
//
// Aquí solo van datos PÚBLICOS, que cualquiera puede ver en el navegador:
//   * la URL del proyecto
//   * la clave publishable (sb_publishable_...)
// Eso es seguro porque lo que cada usuario puede leer o escribir lo
// deciden las políticas RLS de la base de datos.
//
// NUNCA pongas aquí la secret key (sb_secret_...) ni la service_role:
// esas claves se saltan toda la seguridad.
// =====================================================================

const SUPABASE_URL = 'https://kytabvdzigbwlsefyomh.supabase.co';
const SUPABASE_CLAVE_PUBLICA = 'sb_publishable_WyO2rHstbIOX-rCKJDUnSQ_cSQV9TVe';

// "supabase" (en minúsculas) es la librería que carga index.html desde el
// CDN. Con ella creamos el cliente que usaremos en toda la app.
const clienteSupabase = supabase.createClient(SUPABASE_URL, SUPABASE_CLAVE_PUBLICA);
