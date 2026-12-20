// ============================================================================
// SERVERLESS FUNCTION EN VERCEL: /api/chat.js
// Protege GEMINI_API_KEY, filtra origen/tamaño y usa cascada multi-modelo rápida
// ============================================================================
module.exports = async function handler(req, res) {
    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Método no permitido' });
    }

    // Protección de origen: solo permitir peticiones desde tu dominio o desarrollo local
    const origin = req.headers.origin || req.headers.referer || '';
    const host = req.headers.host || '';
    if (origin && host && !origin.includes(host) && !origin.includes('localhost') && !origin.includes('127.0.0.1')) {
        return res.status(403).json({ error: 'Acceso denegado' });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
        return res.status(500).json({ error: 'Servicio IA no configurado temporalmente' });
    }

    try {
        const bodyStr = JSON.stringify(req.body || {});
        if (bodyStr.length > 2_500_000) {
            return res.status(413).json({ error: 'La consulta o imagen es demasiado pesada' });
        }

        const { contents, systemInstruction } = req.body || {};
        if (!contents || !Array.isArray(contents) || contents.length === 0 || contents.length > 12) {
            return res.status(400).json({ error: 'Formato de consulta inválido' });
        }

        // Lista priorizada de modelos rápidos y respaldos ante tráfico alto
        const models = [
            'gemini-3.5-flash-lite',
            'gemini-3.8-flash',
            'gemini-3-flash-preview',
            'gemini-2.5-flash-lite',
            'gemini-2.0-flash'
        ];

        for (const model of models) {
            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), 6500);

            try {
                const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
                const response = await fetch(url, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    signal: controller.signal,
                    body: JSON.stringify({
                        systemInstruction,
                        contents,
                        generationConfig: {
                            temperature: 0.7,
                            maxOutputTokens: 350,
                            thinkingConfig: { thinkingBudget: 0 }
                        }
                    })
                });
                clearTimeout(timeout);

                if (response.ok) {
                    const data = await response.json();
                    return res.status(200).json(data);
                }
            } catch (err) {
                clearTimeout(timeout);
            }
        }

        return res.status(502).json({
            error: 'El asistente está ocupado en este momento. Intenta de nuevo o contáctanos por WhatsApp.'
        });
    } catch (error) {
        return res.status(500).json({ error: 'Error interno al procesar la solicitud' });
    }
};
