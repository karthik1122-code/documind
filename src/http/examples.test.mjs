import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { EXAMPLES } from './examples.mjs';

test('every question the landing page asks is in the cached example list', () => {
  const js = readFileSync(new URL('../../public/landing.js', import.meta.url), 'utf8');
  const lists = ['EX', 'QS'].map(name => js.match(new RegExp(`const ${name} = \\[(.*?)\\];`, 's'))[1]);
  const asked = lists.flatMap(l => [...l.matchAll(/'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"/g)].map(m => (m[1] ?? m[2]).replace(/\\'/g, "'")));
  assert.ok(asked.length >= 7);
  for (const q of asked) assert.ok(EXAMPLES.has(q), `landing asks a question that is not cached: ${q}`);
});

const PORT = 4196, base = `http://127.0.0.1:${PORT}`;
let child;
before(async () => {
  child = spawn(process.execPath, ['server.mjs'], { cwd: new URL('../../', import.meta.url).pathname, env: { ...process.env, PORT: String(PORT), GEMINI_API_KEY: '', RATE_LIMIT: '2' }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((resolve, reject) => { child.stdout.on('data', d => String(d).includes('ready') && resolve()); child.on('error', reject); setTimeout(() => reject(new Error('server did not start')), 8000); });
});
after(() => child.kill());
const ask = question => fetch(`${base}/api/ask`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ question }) });

test('example questions do not use up the rate limit, and other questions are still limited', async () => {
  for (let i = 0; i < 4; i++) for (const q of EXAMPLES) { const r = await ask(q); assert.equal(r.status, 200, q); await r.text(); }
  const cached = await (await ask('How do I make part of a route path optional?')).text();
  assert.match(cached, /"type":"answer"/);
  assert.match(cached, /braces/);
  const statuses = [];
  for (let i = 0; i < 3; i++) { const r = await ask('How do I serve static files?'); statuses.push(r.status); await r.text(); }
  assert.deepEqual(statuses, [200, 200, 429]);
});
