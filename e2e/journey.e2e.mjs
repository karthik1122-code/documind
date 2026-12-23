// Browser journey against the real server. Run with: npm run test:e2e
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const PORT = 4900 + Math.floor(Math.random() * 90);
const BASE = `http://127.0.0.1:${PORT}`;
let server, browser;

test.before(async () => {
  server = spawn(process.execPath, ['server.mjs'], { env: { ...process.env, PORT: String(PORT), GEMINI_API_KEY: '' }, stdio: ['ignore', 'pipe', 'inherit'] });
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(`${BASE}/api/health`)).ok) break; } catch { /* starting */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  browser = await chromium.launch({ executablePath: process.env.CHROME });
});
test.after(async () => { await browser?.close(); server?.kill(); });

test('ask the Express docs: the answer is marked in the source, and an off-topic question is refused', async () => {
  const page = await browser.newPage({ viewport: { width: 1366, height: 850 } });
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${BASE}/app`);
  await page.getByRole('button', { name: /route path optional/ }).click();
  await page.locator('#ans mark').waitFor();
  assert.match(await page.locator('#ans').innerText(), /braces/i);
  await page.getByText('ANSWER', { exact: true }).first().waitFor(); // the cited passage is flagged

  await page.locator('#q').fill('How do I bake sourdough bread?');
  await page.locator('#q').press('Enter');
  await page.getByText('Not in the docs.').waitFor();
  assert.deepEqual(errors, []);
  await page.close();
});

test('paste your own document, ask a plain question, then remove it', async () => {
  const page = await browser.newPage({ viewport: { width: 1366, height: 850 } });
  await page.goto(`${BASE}/app`);
  await page.getByRole('tab', { name: 'Your documents' }).click();
  await page.getByText('Or paste text').click();
  await page.locator('#pasted').fill('# Leave policy\n## Annual leave\nEmployees get 24 days of paid annual leave each year.\n## Sick leave\nSick leave is 12 days a year.');
  await page.getByRole('button', { name: /index documents/i }).click();
  await page.locator('#indexedNote').getByText(/Indexed 1 document/).waitFor();
  await page.locator('#q').fill('How many days of annual leave do employees get?');
  await page.locator('#q').press('Enter');
  await page.locator('#ans mark').waitFor();
  assert.match(await page.locator('#ans').innerText(), /24 days/);
  await page.getByRole('button', { name: /remove my documents/i }).click();
  await page.close();
});

test('the app fits a phone screen', async () => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  for (const path of ['/', '/app', '/lab']) {
    await page.goto(BASE + path);
    assert.ok((await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 1, `${path} scrolls sideways`);
  }
  await page.close();
});

test('the lab traces a question, compares two methods and lists the failures', async () => {
  const page = await browser.newPage({ viewport: { width: 1366, height: 850 } });
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${BASE}/lab`);
  await page.locator('.race .p.hit').first().waitFor();
  assert.ok(await page.locator('.race path.hit').count() >= 2, 'the right passage is joined across stages');

  await page.getByRole('button', { name: /CSRF/ }).first().click();
  await page.getByText('Refuses: not in the docs.').waitFor();

  await page.locator('#ma').selectOption({ label: 'LSA' });
  await page.locator('#diff').check();
  const verdict = await page.locator('#verdict').innerText();
  const [fixed, broken] = [/(\d+) fixed/, /(\d+) broken/].map((r) => Number(r.exec(verdict)[1]));
  assert.equal(await page.locator('#tab tbody tr').count(), fixed + broken);

  await page.locator('#missed button').first().click();
  await page.waitForFunction(() => document.querySelector('#q').value.startsWith('My catch-all'));
  assert.deepEqual(errors, []);
  await page.close();
});

test('the field on the landing page answers, refuses, and shows the same search in the sheets', async () => {
  const page = await browser.newPage({ viewport: { width: 1366, height: 850 } });
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(BASE);
  await page.locator('#fq').fill('How do I make part of a route path optional?');
  await page.locator('#ask button').click();
  await page.locator('#note mark').getByText(/braces/i).waitFor();
  assert.deepEqual(await page.locator('#stack b').allInnerTexts(), ['198', '50', '50', '20', '5']);
  assert.equal(await page.locator('#stack .pick').count(), 4, 'the answer keeps its place on every sheet below the first');

  await page.locator('#fq').fill('How do I protect against CSRF attacks?');
  await page.locator('#fq').press('Enter');
  await page.locator('#note').getByText('Not in the docs.').waitFor();
  assert.equal(await page.locator('#stack .pick').count(), 0);
  assert.deepEqual(errors, []);
  await page.close();
});
