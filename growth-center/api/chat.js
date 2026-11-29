// Vercel serverless function: relays the Growth Analyst's requests to Google Gemini with a server-side key.
// The browser never sees the key. The tool loop still runs in the page (tools read the live dashboard data);
// this endpoint only forwards one model call at a time.
// Env: GEMINI_API_KEY (required), GEMINI_MODEL (optional, default gemini-2.5-flash).
const WINDOW_MS = 10 * 60 * 1000;
const MAX_CALLS = 60;               // per IP per 10 minutes (one question uses ~3-6 calls)
const MAX_BODY = 400 * 1024;        // bytes
const hits = new Map();             // in-memory; resets when the function instance recycles

function limited(ip) {
  const now = Date.now(); const arr = (hits.get(ip) || []).filter(t => now - t < WINDOW_MS);
  arr.push(now); hits.set(ip, arr); return arr.length > MAX_CALLS;
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET') return res.status(200).json({ ok: !!process.env.GEMINI_API_KEY, provider: 'gemini', model: process.env.GEMINI_MODEL || 'gemini-2.5-flash' });
  if (req.method !== 'POST') return res.status(405).json({ error: { message: 'Use POST' } });
  if (!process.env.GEMINI_API_KEY) return res.status(503).json({ error: { message: 'The server has no GEMINI_API_KEY set.' } });
  const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
  if (limited(ip)) return res.status(429).json({ error: { message: 'Too many requests. Wait a few minutes and try again.' } });
  let body = req.body;
  if (typeof body === 'string') { if (body.length > MAX_BODY) return res.status(413).json({ error: { message: 'Request too large' } }); try { body = JSON.parse(body); } catch (e) { return res.status(400).json({ error: { message: 'Invalid JSON' } }); } }
  if (!body || !Array.isArray(body.contents)) return res.status(400).json({ error: { message: 'contents[] is required' } });
  if (JSON.stringify(body).length > MAX_BODY) return res.status(413).json({ error: { message: 'Request too large' } });
  const payload = { contents: body.contents, systemInstruction: body.systemInstruction, tools: body.tools, generationConfig: { temperature: 0.2, maxOutputTokens: 1500 } };
  const model = encodeURIComponent(process.env.GEMINI_MODEL || 'gemini-2.5-flash');
  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY }, body: JSON.stringify(payload)
    });
    const j = await r.json();
    return res.status(r.status).json(j);
  } catch (e) {
    return res.status(502).json({ error: { message: 'Upstream model call failed: ' + e.message } });
  }
};
