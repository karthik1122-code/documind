import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { addressOf, databaseDown } from './steady.mjs';
import { createAccounts } from '../accounts/auth.mjs';
import { createMemoryStore } from '../accounts/store.mjs';

/** Asks the system for a port nobody is using. */
const freePort = () => new Promise(ok => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });
const start = async (env = {}) => {
  const port = await freePort(), child = spawn(process.execPath, ['server.mjs'], { env: { ...process.env, DATABASE_URL: '', PORT: String(port), ...env }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((ok, no) => { const late = setTimeout(() => no(new Error('server did not start')), 20_000); child.stdout.on('data', d => { if (String(d).includes('ready')) { clearTimeout(late); ok(); } }); child.on('exit', c => { clearTimeout(late); no(new Error(`server stopped with ${c}`)); }); });
  return { port, child, base: `http://127.0.0.1:${port}`, stop: async () => { if (child.exitCode === null && child.signalCode === null) { child.kill('SIGKILL'); await once(child, 'exit'); } } };
};
/** Sends bytes as they are, which fetch would tidy up first. */
const raw = (port, text) => new Promise((ok, no) => { let out = ''; const s = net.connect(port, '127.0.0.1', () => s.write(text)); s.on('data', d => { out += d; }); s.on('close', () => ok(out.split('\r\n')[0])); s.on('error', no); });

test('an odd address never throws', () => {
  for (const url of ['//', '/', '', undefined, '*', 'http://x/y', '/%', '//evil.example/x', '/\\..', '/a b']) assert.ok(addressOf({ url }) instanceof URL, String(url));
});

test('one strange request does not stop the server', async () => {
  const s = await start();
  try {
    for (const line of ['GET // HTTP/1.1', 'GET //api/health HTTP/1.1', 'OPTIONS * HTTP/1.1', 'GET /% HTTP/1.1', 'GET http://other/ HTTP/1.1']) assert.match(await raw(s.port, `${line}\r\nHost: a b\r\nConnection: close\r\n\r\n`), /^HTTP\/1\.1 [234]/, line);
    for (const body of ['null', '1', '[]', '"x"', '{']) assert.equal((await fetch(`${s.base}/api/account/login`, { method: 'POST', headers: { 'x-footnote': '1' }, body })).status, 400, body);
    for (const body of ['null', '[]', '7']) assert.equal((await fetch(`${s.base}/api/ask`, { method: 'POST', body })).status, 400, body);
    assert.equal((await fetch(`${s.base}/api/health`)).status, 200);
  } finally { await s.stop(); }
});

test('guessing one password from many addresses is stopped too', async () => {
  const a = createAccounts({ db: createMemoryStore() }); await a.signup({ name: 'a', email: 'a@example.com', password: 'correct-horse-battery' }, '1.1.1.1');
  let code; for (let i = 0; i < 51; i++) code = await a.login({ email: 'a@example.com', password: 'wrong' }, `10.0.0.${i}`).catch(e => e.code);
  assert.equal(code, 'locked');
});

test('a restart finishes the request in progress', { skip: process.platform === 'win32' }, async () => {
  const s = await start();
  const slow = fetch(`${s.base}/api/account/signup`, { method: 'POST', headers: { 'x-footnote': '1' }, body: JSON.stringify({ name: 'A', email: 'a@example.com', password: 'correct-horse-battery' }) });
  await new Promise(r => setTimeout(r, 25)); s.child.kill('SIGTERM');
  assert.equal((await slow).status, 201);
  if (s.child.exitCode === null) await once(s.child, 'exit');
  assert.equal(s.child.exitCode, 0);
});

const url = process.env.TEST_DATABASE_URL;
test('losing every database connection does not stop the server', { skip: !url && 'TEST_DATABASE_URL not set' }, async () => {
  const { default: pg } = await import('pg'); const db = new pg.Client({ connectionString: url }); await db.connect(); const s = await start({ DATABASE_URL: url });
  try {
    await fetch(`${s.base}/api/account`);
    await db.query('SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = current_database() AND pid <> pg_backend_pid()');
    await new Promise(r => setTimeout(r, 300));
    assert.equal((await fetch(`${s.base}/api/account`)).status, 200);
  } finally { await s.stop(); await db.end(); }
});

test('only the database being away counts as the database being away', () => {
  for (const e of [{ code: '57P01' }, { code: '08006' }, { code: 'ECONNREFUSED' }, { message: 'Connection terminated unexpectedly' }]) assert.equal(databaseDown(e), true);
  for (const e of [{ code: '23505' }, new TypeError('x'), null]) assert.equal(databaseDown(e), false);
});
