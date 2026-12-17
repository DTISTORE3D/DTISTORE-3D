// ============================================================================
// VERCEL SERVERLESS FUNCTION: /api/chat.js
// Soporta chat persuasivo (texto) y cotizador 3D multimodal (imagen + texto)
// Protege tu GEMINI_API_KEY en el servidor
// ============================================================================
module.exports = async function handler(req, res) {
    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Método no permitido' });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
        return res.status(500).json({ error: 'Falta GEMINI_API_KEY en Environment Variables de Vercel' });
    }

    try {
        const { contents, systemInstruction } = req.body;
        if (!contents || !Array.isArray(contents)) {
            return res.status(400).json({ error: 'Formato de consulta inválido' });
        }

        // Modelos vigentes en la API de Gemini con respaldo automático
        const models = ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash'];
        let lastError = 'No se pudo obtener respuesta de Gemini';

        for (const model of models) {
            const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

            const response = await fetch(apiUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    contents,
                    systemInstruction,
                    generationConfig: {
                        temperature: 0.7
                    }
                })
            });

            const data = await response.json();
            if (response.ok && data.candidates?.[0]?.content?.parts?.[0]?.text) {
                return res.status(200).json(data);
            }
            lastError = data.error?.message || `Error en ${model}`;
        }

        return res.status(502).json({ error: lastError });
    } catch (error) {
        return res.status(500).json({ error: 'Error interno al conectar con Gemini: ' + error.message });
    }
};
