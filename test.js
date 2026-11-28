// Offline pipeline test using a fake OpenAI-compatible server (no model, no cost).
const http = require('http'); const { spawn } = require('child_process');
const fake = http.createServer((req, res) => { let b=''; req.on('data',d=>b+=d); req.on('end',()=>{
  const p = JSON.parse(b).messages[1].content; let out;
  if (p.includes('hidden assumptions')) out = '```json\n{"assumptions":[{"id":1,"category":"customer","assumption":"Freelancers pay","quote":"freelancers","risk":"high","why_risky":"x"}]}\n```';
  else if (p.includes('stress-test')) out = '{"challenges":[{"id":1,"question":"Who pays?","evidence_needed":"e","cheap_test":"t"}]}';
  else out = 'not json at all'; // forces retry path then failure
  res.setHeader('Content-Type','application/json'); res.end(JSON.stringify({choices:[{message:{content:out}}],usage:{total_tokens:10}})); }); });
fake.listen(4999, async () => {
  const srv = spawn('node', ['server.js'], { env: { ...process.env, PORT: 4998, LLM_BASE_URL: 'http://localhost:4999', LLM_MODEL: 'fake' }, stdio: 'ignore' });
  await new Promise(r => setTimeout(r, 700));
  const post = (n, b) => fetch('http://localhost:4998/api/' + n, { method: 'POST', body: JSON.stringify(b) }).then(async r => [r.status, await r.json()]);
  const pitch = 'We build an invoicing tool for freelancers who hate chasing late payments, charging 9 euros a month.';
  const assert = (c, m) => { if (!c) { console.error('FAIL', m); srv.kill(); fake.close(); process.exit(1); } console.log('ok -', m); };
  let [s, j] = await post('assumptions', { pitch }); assert(s === 200 && j.result[0].risk === 'high', 'assumptions parse fenced JSON');
  [s, j] = await post('challenges', { pitch, assumptions: j.result }); assert(s === 200 && j.result[0].question, 'challenges');
  [s, j] = await post('assumptions', { pitch: 'short' }); assert(s === 400, 'rejects too-short pitch');
  [s, j] = await post('critique', { challenges: [{ id: 1, question: 'q' }], answers: {} }); assert(s === 500 && /model failed/.test(j.error), 'bad model output -> clear error');
  srv.kill(); fake.close(); console.log('ALL PASS');
});
