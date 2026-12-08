export default async function handler(req, res) {
    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Método no permitido' });
    }

    try {
        const { mode, prompt, imageBase64, customGeminiKey } = req.body;
        const tripoKey = (process.env.TRIPO_API_KEY || '').trim();
        const geminiKey = (customGeminiKey || process.env.GEMINI_API_KEY || '').trim();

        // 1. Si hay API Key real de Tripo3D configurada en Vercel, inicia tarea 3D industrial
        if (tripoKey) {
            const tripoPayload = mode === 'image' && imageBase64
                ? { type: 'image_to_model', file: { type: 'png', data: imageBase64.split(',')[1] || imageBase64 } }
                : { type: 'text_to_model', prompt: prompt || '3D printable functional object' };

            const tripoRes = await fetch('https://api.tripo3d.ai/v2/openapi/task', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${tripoKey}`
                },
                body: JSON.stringify(tripoPayload)
            });

            const tripoData = await tripoRes.json();
            if (tripoRes.ok && tripoData.data?.task_id) {
                return res.status(200).json({
                    engine: 'tripo3d',
                    taskId: tripoData.data.task_id,
                    message: 'Modelo 3D en proceso con Tripo3D'
                });
            }
        }

        // 2. Motor Paramétrico Inteligente con Gemini (Gratis, genera geometría 3D real descargable en .STL)
        if (!geminiKey) {
            return res.status(200).json({
                engine: 'parametric',
                blueprint: {
                    nombre: prompt || 'Pieza 3D Personalizada',
                    color: '#22d3ee',
                    partes: [
                        { tipo: 'cylinder', x: 0, y: 0, z: 0, sx: 1.4, sy: 0.25, sz: 1.4 },
                        { tipo: 'box', x: 0, y: 0.65, z: 0, sx: 0.9, sy: 1.1, sz: 0.5 }
                    ]
                }
            });
        }

        const sysPrompt = `Eres un motor CAD paramétrico para impresión 3D. Analiza la solicitud del usuario y devuelve ÚNICAMENTE un JSON válido (sin markdown, sin comillas invertidas) con la estructura:
{"nombre":"nombre corto","color":"#22d3ee","partes":[{"tipo":"box|cylinder|sphere|torus|cone","x":0,"y":0,"z":0,"sx":1,"sy":1,"sz":1}]}
Usa entre 2 y 6 primitivas combinadas para formar el objeto solicitado en escala de -1.5 a 1.5.`;

        const userParts = [{ text: `Diseña en primitivas 3D combinadas: ${prompt || 'Objeto funcional 3D basado en imagen'}` }];
        if (mode === 'image' && imageBase64 && imageBase64.includes(',')) {
            const [meta, b64] = imageBase64.split(',');
            const mimeType = meta.match(/data:(.*);base64/)?.[1] || 'image/png';
            userParts.push({ inlineData: { mimeType, data: b64 } });
        }

        const gemRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(geminiKey)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                system_instruction: { parts: [{ text: sysPrompt }] },
                contents: [{ role: 'user', parts: userParts }],
                generationConfig: { temperature: 0.4, maxOutputTokens: 1024 }
            })
        });

        const gemData = await gemRes.json();
        const rawText = gemData.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
        const cleanJson = rawText.replace(/```json|```/gi, '').trim();
        const blueprint = JSON.parse(cleanJson);

        return res.status(200).json({ engine: 'parametric', blueprint });
    } catch (err) {
        return res.status(200).json({
            engine: 'parametric',
            blueprint: {
                nombre: 'Pieza 3D DTI',
                color: '#2d88ff',
                partes: [
                    { tipo: 'cylinder', x: 0, y: -0.3, z: 0, sx: 1.3, sy: 0.2, sz: 1.3 },
                    { tipo: 'torus', x: 0, y: 0.5, z: 0, sx: 0.9, sy: 0.9, sz: 0.35 }
                ]
            }
        });
    }
}