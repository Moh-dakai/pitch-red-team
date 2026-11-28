// Pitch Red-Team: zero-dependency Node server. Talks to ANY OpenAI-compatible endpoint
// (Ollama local, Groq free tier, Google Gemini free tier OpenAI-compat, OpenRouter ":free" models).
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const BASE = (process.env.LLM_BASE_URL || 'http://localhost:11434/v1').replace(/\/$/, '');
const KEY = process.env.LLM_API_KEY || 'ollama';
const MODEL = process.env.LLM_MODEL || 'llama3.1:8b';

const stats = { calls: 0, tokens: 0 };

async function llm(system, user, retries = 2) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const r = await fetch(BASE + '/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + KEY },
        body: JSON.stringify({
          model: MODEL, temperature: 0.4,
          messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
        }),
      });
      if (!r.ok) throw new Error('LLM HTTP ' + r.status + ': ' + (await r.text()).slice(0, 200));
      const j = await r.json();
      stats.calls++; stats.tokens += (j.usage && j.usage.total_tokens) || 0;
      return j.choices[0].message.content;
    } catch (e) {
      if (attempt === retries) throw e;
      await new Promise(res => setTimeout(res, 800 * (attempt + 1)));
    }
  }
}

function extractJSON(text) {
  const m = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const raw = m ? m[1] : text.slice(text.search(/[\[{]/));
  const end = Math.max(raw.lastIndexOf('}'), raw.lastIndexOf(']'));
  return JSON.parse(raw.slice(0, end + 1));
}

// Ask for JSON; on parse failure, retry once telling the model what went wrong.
async function llmJSON(system, user) {
  let out = await llm(system, user);
  try { return extractJSON(out); } catch (e) {
    out = await llm(system, user + '\n\nYour previous reply was not valid JSON. Reply with ONLY valid JSON.');
    return extractJSON(out);
  }
}

const SYS = 'You are a rigorous, fair startup advisor. Never invent facts about the market; when you reference the pitch, QUOTE it exactly. Say "unknown" instead of guessing numbers.';

const steps = {
  // Step 1: extract the claims the pitch silently depends on.
  async assumptions({ pitch }) {
    const j = await llmJSON(SYS,
      `Pitch:\n"""${pitch}"""\n\nList 5-7 hidden assumptions this pitch depends on (customer, problem, pricing, channel, market size, competition, team). ` +
      `Return JSON: {"assumptions":[{"id":1,"category":"...","assumption":"...","quote":"exact words from the pitch that imply it, or empty if inferred","risk":"high|medium|low","why_risky":"..."}]}`);
    return j.assumptions || [];
  },
  // Step 2: only run on assumptions the HUMAN kept.
  async challenges({ pitch, assumptions }) {
    const j = await llmJSON(SYS,
      `Pitch:\n"""${pitch}"""\nFounder-approved assumptions to stress-test:\n${JSON.stringify(assumptions)}\n\n` +
      `For each, write the toughest fair question an investor would ask, the evidence that would answer it, and a cheap test the founder can run within 7 days. ` +
      `Return JSON: {"challenges":[{"id":<assumption id>,"question":"...","evidence_needed":"...","cheap_test":"..."}]}`);
    return j.challenges || [];
  },
  // Step 3: critique the founder's own answers (the human writes the answers).
  async critique({ challenges, answers }) {
    const items = challenges.map(c => ({ id: c.id, question: c.question, founder_answer: answers[c.id] || '' }));
    const j = await llmJSON(SYS,
      `Review the founder's answers. For each: verdict (strong|partial|weak|unanswered), what is missing, and one sharper rewrite suggestion. ` +
      `Do NOT write the answer for them; only point at gaps.\n${JSON.stringify(items)}\n` +
      `Return JSON: {"critiques":[{"id":1,"verdict":"...","missing":"...","suggestion":"..."}]}`);
    return j.critiques || [];
  },
};

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

http.createServer(async (req, res) => {
  const send = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
  try {
    if (req.method === 'GET' && req.url === '/api/info') return send(200, { model: MODEL, base: BASE, ...stats });
    if (req.method === 'POST' && req.url.startsWith('/api/')) {
      const name = req.url.slice(5);
      if (!steps[name]) return send(404, { error: 'unknown step' });
      let body = ''; for await (const c of req) { body += c; if (body.length > 2e5) return send(413, { error: 'too large' }); }
      const input = JSON.parse(body || '{}');
      if (name !== 'critique' && (!input.pitch || input.pitch.trim().length < 40))
        return send(400, { error: 'Please write at least a few sentences about your idea.' });
      return send(200, { result: await steps[name](input), ...stats });
    }
    const file = req.url === '/' ? 'index.html' : path.basename(req.url);
    const fp = path.join(__dirname, 'public', file);
    if (!fs.existsSync(fp)) return send(404, { error: 'not found' });
    res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'text/plain' });
    fs.createReadStream(fp).pipe(res);
  } catch (e) { send(500, { error: 'The model failed: ' + e.message + '. Check LLM_BASE_URL / LLM_API_KEY / that Ollama is running.' }); }
}).listen(PORT, () => console.log(`Pitch Red-Team on http://localhost:${PORT}  model=${MODEL} @ ${BASE}`));
