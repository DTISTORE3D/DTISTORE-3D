export default async function handler(req, res) {
    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Método no permitido' });
    }

    // Usa la variable de Vercel, la clave de Supabase o la clave configurada
    const apiKey = (req.body?.customKey || process.env.GEMINI_API_KEY || 'AQ.Ab8RN6IT_zzGeG1-BeLNR3t_Pxj61x4XVhvVlIflpa910aCiyg').trim();

    if (!apiKey) {
        return res.status(500).json({ error: 'Falta configurar la API Key de Gemini' });
    }

    try {
        const { message, contextRates } = req.body;

        const systemInstruction = `Eres el "Doctor & Asesor Maestro 3D IA" de DTI.Store3d (Venezuela y Colombia), la máxima autoridad en todo lo relacionado con Impresión 3D (FDM, Resina MSLA/DLP, Bambu Lab, Creality, Prusa, Anycubic, Elegoo, Voron, Klipper, Marlin, OrcaSlicer, Cura, Bambu Studio, Lychee), materiales (PLA, PETG, ABS, ASA, TPU, Nylon, fibra de carbono, resinas), calibración, diagnóstico de fallos (warping, stringing, layer shifting, obstrucciones, cama), diseño 3D, post-procesado, litofanías, llaveros, repuestos de auto/moto, emprendimiento y costos de impresión 3D. Responde CUALQUIER pregunta o diagnóstico sobre impresión 3D de forma completa, clara y estructurada en español. Solo si te preguntan algo totalmente ajeno al mundo 3D (ej. cocina o deportes), indica amablemente que eres especialista exclusivo en impresión 3D. Referencia tasas plataforma: ${contextRates || 'BCV y Binance al día'}.`;

        const conversationContents = Array.isArray(req.body.history) && req.body.history.length > 0
            ? req.body.history
            : [{ role: 'user', parts: [{ text: message }] }];

        const payload = {
            system_instruction: {
                parts: [{ text: systemInstruction }]
            },
            contents: conversationContents,
            generationConfig: {
                temperature: 0.7,
                maxOutputTokens: 4096
            }
        };

        const modelsToTry = ['gemini-3.5-flash-lite', 'gemini-3-flash-preview', 'gemini-2.5-flash-lite'];
        let lastError = 'Error en Gemini API';

        for (const modelName of modelsToTry) {
            const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${encodeURIComponent(apiKey)}`;
            const response = await fetch(endpoint, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });

            const data = await response.json();
            if (response.ok) {
                const replyText = data.candidates?.[0]?.content?.parts?.[0]?.text || 'No pude generar una respuesta en este momento.';
                return res.status(200).json({ reply: replyText });
            }
            lastError = data.error?.message || lastError;
        }

        return res.status(400).json({ error: lastError });
    } catch (err) {
        return res.status(500).json({ error: 'Error interno conectando con Gemini: ' + err.message });
    }
}