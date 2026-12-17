// ============================================================================
// CONFIGURACIÓN DE SUPABASE - DTI.STORE3D
// ============================================================================
const SUPABASE_URL = "https://ctqgreqqkqcgvbwtoiqf.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_lDJCv8DkI_pH98MYEiODgA_KbJAzWhf";

// Inicializa el cliente global de Supabase (cargado vía CDN en index.html)
const supabaseClient = (SUPABASE_URL.startsWith("https://") && !SUPABASE_URL.includes("https://ctqgreqqkqcgvbwtoiqf.supabase.co"))
    ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
    : null;
