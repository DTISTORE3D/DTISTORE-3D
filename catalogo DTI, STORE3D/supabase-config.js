// ============================================================================
// CONFIGURACIÓN DE SUPABASE - DTI.STORE3D
// Reemplaza estos dos valores con los de tu proyecto en Supabase -> Settings -> API
// ============================================================================
const SUPABASE_URL = "https://TU-PROYECTO.supabase.co";
const SUPABASE_ANON_KEY = "TU-LLAVE-ANON-PUBLICA-AQUI";

// Inicializa el cliente global de Supabase (cargado vía CDN en index.html)
const supabaseClient = (SUPABASE_URL.startsWith("https://") && !SUPABASE_URL.includes("TU-PROYECTO"))
    ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
    : null;