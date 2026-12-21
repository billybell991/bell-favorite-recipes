import { json } from './http.js';

const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

/**
 * POST /api/gemini?model=MODEL_NAME
 * Forwards the body to Google's Gemini API with the server-side key, so the key never reaches the browser.
 * model defaults to gemini-2.5-flash for text; pass an image model (e.g. gemini-3.1-flash-image-preview) for images.
 */
export async function geminiProxy(request, env) {
  if (request.method !== 'POST') return json({ error: { message: 'Method not allowed' } }, 405);
  if (!env.GEMINI_API_KEY) {
    return json({ error: { message: 'Gemini API key is not configured on the server. Contact the site owner.' } }, 500);
  }

  const model = (new URL(request.url).searchParams.get('model') || 'gemini-2.5-flash').replace(/[^a-zA-Z0-9._-]/g, '');

  try {
    const upstream = await fetch(`${GEMINI_BASE}/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
      body: request.body,
    });
    return new Response(upstream.body, {
      status: upstream.status,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  } catch (err) {
    return json({ error: { message: 'Proxy error: ' + err.message } }, 502);
  }
}
