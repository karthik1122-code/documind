// Accounts in a real browser. Uses Postgres when TEST_DATABASE_URL is set, memory otherwise.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const PORT = 5200 + Math.floor(Math.random() * 300), base = `http://127.0.0.1:${PORT}`; let child, browser;
before(async () => {
  child = spawn(process.execPath, ['server.mjs'], { env: { ...process.env, PORT: String(PORT), GEMINI_API_KEY: '', RATE_LIMIT: '500', DATABASE_URL: process.env.TEST_DATABASE_URL || '' }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise(r => child.stdout.on('data', d => String(d).includes('ready') && r())); browser = await chromium.launch({ executablePath: process.env.CHROME });
});
after(async () => { await browser?.close(); child.kill(); });

const who = { name: 'Grace Hopper', email: `grace-${Date.now()}@example.com`, password: 'a long password' };
test('sign up, save documents, come back on another device, then delete everything', async () => {
  const open = async () => { const c = await browser.newContext({ viewport: { width: 1280, height: 860 } }), p = await c.newPage(), bad = []; p.on('pageerror', e => bad.push(e.message)); p.on('response', r => r.status() >= 500 && bad.push(r.url())); await p.goto(`${base}/app`); return { c, p, bad }; };
  const { p, bad } = await open();
  await p.getByRole('button', { name: 'Log in' }).click(); await p.getByRole('button', { name: 'Create an account' }).click();
  await p.getByLabel('Name').fill(who.name); await p.getByLabel('Email').fill(who.email); await p.locator('#a-pass').fill(who.password); await p.getByRole('button', { name: 'Create account' }).click();
  await p.getByRole('heading', { name: 'Your recovery code' }).waitFor(); const code = await p.locator('#codeText').textContent(); await p.getByRole('button', { name: 'I’ve saved it' }).click();
  await p.locator('#me', { hasText: 'Grace' }).waitFor();
  await p.getByRole('tab', { name: 'Your documents' }).click();
  await p.locator('#files').setInputFiles([{ name: 'handbook.md', mimeType: 'text/markdown', buffer: Buffer.from('# Handbook\n\n## Holidays\nEveryone gets twenty four days of paid holiday each year.\n\n## Pets\nDogs are welcome in the office on Fridays only.\n') }]);
  await p.getByRole('button', { name: 'Index documents' }).click(); await p.getByText('Saved to your account.').waitFor();
  await p.locator('#q').fill('When are dogs welcome in the office?'); await p.keyboard.press('Enter'); await p.locator('#ans mark', { hasText: 'Fridays' }).waitFor();

  // A second device: log in, open the saved set and ask again.
  const two = await open(); await two.p.getByRole('button', { name: 'Log in' }).click(); await two.p.getByLabel('Email').fill(who.email); await two.p.locator('#a-pass').fill('wrong password'); await two.p.locator('#acctGo').click(); await two.p.getByText('don’t match').waitFor();
  await two.p.locator('#a-pass').fill(who.password); await two.p.locator('#acctGo').click(); await two.p.locator('#me', { hasText: 'Grace' }).waitFor();
  await two.p.locator('#hist').getByText('When are dogs welcome').waitFor();
  await two.p.getByRole('tab', { name: 'Your documents' }).click(); await two.p.locator('.set', { hasText: 'handbook.md' }).click(); await two.p.locator('#indexedNote', { hasText: 'Opened handbook.md' }).waitFor();
  await two.p.locator('#q').fill('How many days of paid holiday does everyone get?'); await two.p.keyboard.press('Enter'); await two.p.locator('#ans mark', { hasText: 'twenty four' }).waitFor(); await two.p.locator('#rb mark').first().waitFor();

  // Reloading keeps the session, and a stranger sees none of it.
  await two.p.reload(); await two.p.locator('#me', { hasText: 'Grace' }).waitFor(); const three = await open(); await three.p.getByRole('tab', { name: 'Your documents' }).click(); assert.equal(await three.p.locator('.set').count(), 0); assert.equal((await three.p.request.get(`${base}/api/library`)).status(), 401);
  assert.equal((await two.p.request.post(`${base}/api/account/logout`, { data: {} })).status(), 403, 'a request without the header is refused');

  // A forgotten password: the code sets a new one, signs out the other devices, and works once.
  const four = await open(), lost = 'a much longer password', use = async (c, next) => { await four.p.getByLabel('Email').fill(who.email); await four.p.getByLabel('Recovery code').fill(c); await four.p.locator('#a-pass').fill(next); await four.p.locator('#acctGo').click(); };
  await four.p.getByRole('button', { name: 'Log in' }).click(); await four.p.getByRole('button', { name: 'Forgot your password?' }).click(); await use('WRONG-WRONG-WRONG-WRONG', lost); await four.p.getByText('don’t match').waitFor();
  await use(code.toLowerCase(), lost); await four.p.getByRole('heading', { name: 'Your recovery code' }).waitFor(); assert.notEqual(await four.p.locator('#codeText').textContent(), code); await four.p.getByRole('button', { name: 'I’ve saved it' }).click(); assert.equal((await (await two.p.request.get(`${base}/api/account`)).json()).user, null);
  who.password = lost; await two.p.reload(); await two.p.getByRole('button', { name: 'Log in' }).click(); await two.p.getByLabel('Email').fill(who.email); await two.p.locator('#a-pass').fill(lost); await two.p.locator('#acctGo').click(); await two.p.locator('#me', { hasText: 'Grace' }).waitFor();

  await two.p.locator('#me').click(); await two.p.getByText('Delete my account').click(); await two.p.locator('#d-pass').fill(who.password); await two.p.getByRole('button', { name: 'Delete everything' }).click(); await two.p.getByRole('button', { name: 'Log in' }).waitFor();
  await p.reload(); await p.getByRole('button', { name: 'Log in' }).waitFor(); assert.deepEqual([...bad, ...two.bad, ...three.bad, ...four.bad], []);
});
