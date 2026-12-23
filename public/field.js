// The field: one stalk per passage, in document order. Heights are the real scores of the question asked.
// Under it, the same search as a stack of sheets that comes apart with the scroll.
import { animate, inView, scroll, still } from '/reveal.js';
import { trace } from '/trace.js';
const $ = id => document.getElementById(id);
const el = (tag, cls = '', text = '') => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== '') n.textContent = text; return n; };
const page = f => f.replace(/__/g, ' / ').replace('.mdx', '');
const TRIES = ['How do I make part of a route path optional?', 'Which Node.js version can run .ts files directly?', 'How do I protect against CSRF attacks?'];

const box = $('field'), cv = $('stalks'), g = cv.getContext('2d'), note = $('note');
let W = 0, H = 0, S = [], data = null, answer = null, by = 'keyword', sweep = Infinity, room = 0, asking = false, mx = -1e4, seen = true, busy = 0;

/* ---------- drawing ---------- */
function size() {
  const d = Math.min(devicePixelRatio || 1, 2); W = box.clientWidth; H = box.clientHeight; cv.width = W * d; cv.height = H * d; g.setTransform(d, 0, 0, d, 0, 0);
  if (!data) return; const n = data.file.length, gap = 1.6, step = (W - (W > 700 ? 80 : 28)) / (n + gap * (data.files.length - 1)); let x = (W > 700 ? 40 : 14) + step / 2;
  S.forEach((s, i) => { if (i && data.file[i] !== data.file[i - 1]) x += gap * step; s.x = x; x += step; });
}
function aim() {
  const reach = Math.max(.22, Math.min(W > 700 ? .6 : .5, (H - room) / H - .1));
  if (!answer) { const m = Math.max(...data.words), tall = W > 700 ? .74 : .6; S.forEach((s, i) => { s.next = (.08 + tall * data.words[i] / m) * H; s.kind = 0; }); return; }
  const v = data[by], m = Math.max(...v) || 1;
  S.forEach((s, i) => { s.next = (.07 + reach * v[i] / m) * H; s.kind = i === data.pick ? 2 : data.kept.includes(i) && data.pick !== null ? 1 : 0; });
}
function draw(t) {
  g.clearRect(0, 0, W, H); const big = W > 700, ear = big ? 4.6 : 2.6, top = answer ? .34 : .62, wind = asking ? 2.4 : 1;
  for (const pass of [0, 1, 2]) {
    const stem = new Path2D(), grain = new Path2D();
    for (const s of S) {
      if (s.shown !== pass || s.h < 1) continue;
      const push = mx > -1e3 ? Math.exp(-(((s.x - mx) / 46) ** 2)) * Math.sign(s.x - mx || 1) * 26 : 0;
      const lean = still ? 0 : (Math.sin(t / 1300 + s.x / 130) * 5 + Math.sin(t / 610 + s.x / 37) * 1.8) * wind * (s.h / (H * .4)) + push * Math.min(1, s.h / 90);
      const y = H - s.h, tx = s.x + lean; s.tx = tx; s.ty = y; stem.moveTo(s.x, H); stem.quadraticCurveTo(s.x, H - s.h * .55, tx, y);
      // The ear: pairs of short strokes under the tip.
      const k = pass ? 9 : Math.min(big ? 7 : 5, s.h / 14 | 0), e = pass ? ear * 1.7 : ear;
      for (let j = 0; j < k; j++) { const yy = y + j * e * 1.05, xx = tx - lean * (yy - y) / s.h * 1.1; grain.moveTo(xx, yy + e); grain.lineTo(xx - e * .8, yy - e * .5); grain.moveTo(xx, yy + e); grain.lineTo(xx + e * .8, yy - e * .5); }
    }
    g.lineCap = 'round'; g.strokeStyle = pass ? '#a87608' : `rgba(15,74,50,${top})`; g.lineWidth = (pass === 2 ? 2.4 : pass ? 1.6 : 1.1) * (big ? 1 : .7); g.stroke(stem);
    g.strokeStyle = pass ? '#eeb21f' : `rgba(15,74,50,${top + .16})`; g.lineWidth = (pass === 2 ? 3 : pass ? 2.2 : 1) * (big ? 1 : .55); g.stroke(grain);
  }
  // The reaper's pass: stalks light up gold as the search goes over them.
  if (answer && sweep < W + 200) for (const s of S) { const a = 1 - (sweep - s.x) / (W * .14); if (a <= 0 || a > 1.02 || s.h < 1) continue; g.globalAlpha = a; g.strokeStyle = '#eeb21f'; g.lineWidth = big ? 2.6 : 1.5; g.beginPath(); g.moveTo(s.x, H); g.quadraticCurveTo(s.x, H - s.h * .55, s.tx, s.ty); g.stroke(); }
  g.globalAlpha = 1;
  const win = answer && data.pick !== null && S[data.pick];
  if (win && win.shown === 2 && !note.hidden) { const from = note.offsetTop + note.offsetHeight + 6; if (win.ty - 10 > from) { g.strokeStyle = '#0f4a32'; g.lineWidth = 1; g.setLineDash([2, 4]); g.beginPath(); g.moveTo(win.x, from); g.lineTo(win.tx, win.ty - 10); g.stroke(); g.setLineDash([]); } }
}
let last = 0;
function frame(t) {
  const dt = Math.min(2, (t - last) / 16.7 || 1); last = t;
  if (sweep < W + 200) sweep += W / 52 * dt;
  for (const s of S) { if (sweep >= s.x) { s.to = s.next; s.shown = s.kind; } s.v += ((s.to - s.h) * .05 - s.v * .2) * dt; s.h = Math.max(0, s.h + s.v * dt); }
  draw(t); if (seen && !document.hidden) requestAnimationFrame(frame); else busy = 0;
}
const run = () => { if (still) { S.forEach(s => { s.h = s.to = s.next; s.shown = s.kind; }); draw(0); } else if (!busy) { busy = 1; requestAnimationFrame(frame); } };

/* ---------- asking ---------- */
let turn = 0;
function say(...parts) { note.replaceChildren(...parts); note.hidden = false; const x = answer && data.pick !== null ? S[data.pick].x : W / 2, w = note.offsetWidth; note.style.left = `${Math.max(12, Math.min(W - w - 12, x - w / 2))}px`; }
// The card is written before the stalks move, so they can be sized to stop below it.
function fill(q) {
  const more = el('a', '', 'See every step'); more.href = `/lab?q=${encodeURIComponent(q)}`; const text = answer.text ? answer.text.replace(/`/g, '') : '';
  if (answer.abstained) say(el('b', '', 'Not in the docs.'), el('p', '', 'Some words match, but no passage answers this, so nothing turns gold.'), more);
  else say(el('small', '', `${page(data.files[data.file[data.pick]])}, ${data.heading[data.pick]}`), el('mark', '', text.length > 118 ? `${text.slice(0, 115).replace(/\s+\S*$/, '')}…` : text), more);
  note.classList.remove('go');
}
async function ask(q) {
  const mine = ++turn; asking = true; note.hidden = true; [...$('tries').children].forEach(b => b.setAttribute('aria-pressed', String(b.textContent === q)));
  let d; try { d = await trace(q); } catch (e) { if (mine !== turn) return; asking = false; note.style.opacity = 1; say(el('p', '', e.status === 429 ? 'That was a lot of questions. Wait a minute, then ask again.' : 'The search did not answer. Check your connection and ask again.')); return; }
  if (mine !== turn) return; asking = false; data = d.field; answer = d.answer; fill(q); room = note.offsetTop + note.offsetHeight; note.style.opacity = 0; aim(); sweep = still ? Infinity : -40; run(); sheets(q);
  setTimeout(() => {
    if (mine !== turn) return; note.style.opacity = 1;
    note.classList.remove('go'); requestAnimationFrame(() => requestAnimationFrame(() => note.classList.add('go')));
    if (!still) animate(note, { opacity: [0, 1], y: [14, 0] }, { duration: .6, ease: [.22, 1, .36, 1] });
    $('tip').textContent = tipText();
  }, still ? 0 : 950);
}
const tipText = () => !answer ? 'At rest, the tallest stalks use the most different words.' : by === 'keyword' ? 'Height: how well the words match. Gold: the five passages kept.' : 'Height: how close the meaning is. Gold: the five passages kept.';
$('ask').onsubmit = e => { e.preventDefault(); const q = $('fq').value.trim(); if (q) { mineNow = true; ask(q); } };
let mineNow = false;
TRIES.forEach(q => { const b = el('button', '', q); b.type = 'button'; b.setAttribute('aria-pressed', 'false'); b.onclick = () => { mineNow = true; $('fq').value = q; ask(q); }; $('tries').append(b); });
[...$('seg').children].forEach((b, i, all) => { b.onclick = () => { by = i ? 'meaning' : 'keyword'; all.forEach(x => x.setAttribute('aria-pressed', String(x === b))); if (answer) { aim(); sweep = still ? Infinity : -40; run(); $('tip').textContent = tipText(); } }; });
cv.onpointermove = e => { if (!data) return; mx = e.offsetX; let best = 0; S.forEach((s, i) => { if (Math.abs(s.x - mx) < Math.abs(S[best].x - mx)) best = i; }); $('tip').textContent = `Passage ${best + 1} of ${S.length}: ${page(data.files[data.file[best]])}, ${data.heading[best]}`; };
cv.onpointerleave = () => { mx = -1e4; $('tip').textContent = tipText(); };

/* ---------- the sheets ---------- */
const NS = 'http://www.w3.org/2000/svg', COLS = 18, SHEETS = [['all', 'passages in the docs'], ['byKeyword', 'best by words'], ['byMeaning', 'best by meaning'], ['joined', 'best of both lists'], ['kept', 'left after a second read']];
const built = SHEETS.map(([, label]) => {
  const row = el('div', 'sheet'), svg = document.createElementNS(NS, 'svg'), text = el('p'), n = el('b', '', '0'); svg.setAttribute('viewBox', '0 0 388 248'); svg.setAttribute('aria-hidden', 'true');
  text.append(n, el('span', '', label)); row.append(svg, text); $('stack').append(row); return { row, svg, n, text, cells: [] };
});
function sheets(q) {
  $('asked').textContent = q;
  built.forEach((s, k) => {
    if (!s.cells.length) data.file.forEach((_, i) => { const r = document.createElementNS(NS, 'rect'); r.setAttribute('x', 16 + i % COLS * 20); r.setAttribute('y', 16 + (i / COLS | 0) * 20); r.setAttribute('width', 15); r.setAttribute('height', 15); r.setAttribute('rx', 3); s.svg.append(r); s.cells.push(r); });
    const on = k ? new Set(data[SHEETS[k][0]]) : null; s.n.textContent = on ? on.size : data.file.length;
    s.cells.forEach((r, i) => r.setAttribute('class', i === data.pick && k ? 'pick' : !on || on.has(i) ? 'on' : ''));
  });
}
if (still) $('stack').classList.add('open'); else {
  const spread = p => { built.forEach((s, k) => { const o = Math.min(1, Math.max(0, (p - .02 - k * .11) / .3)), e = 1 - (1 - o) ** 3; s.row.style.setProperty('--k', String(k * e)); s.row.style.setProperty('--o', String(k ? Math.max(0, (o - .55) / .3) > 1 ? 1 : Math.max(0, (o - .55) / .3) : 1)); }); };
  spread(0); scroll(p => spread(p), { target: $('sift'), offset: ['start 60%', 'end end'] });
}

/* ---------- the footer: the same field, grown around the name ---------- */
(() => {
  const c = $('crop'), k = c.getContext('2d'); let on = false, going = false, grow = still ? 1 : 0;
  const paint = t => {
    const d = Math.min(devicePixelRatio || 1, 2), w = c.clientWidth, h = c.clientHeight; if (!w || !data) return;
    if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) { c.width = Math.round(w * d); c.height = Math.round(h * d); } k.setTransform(d, 0, 0, d, 0, 0); k.clearRect(0, 0, w, h); k.lineCap = 'round';
    const n = data.words.length, m = Math.max(...data.words), big = w > 700, e = big ? 4.4 : 2.4, gold = new Set(data.pick === null ? [] : data.kept);
    for (const ripe of [false, true]) {
      const stem = new Path2D(), ear = new Path2D();
      data.words.forEach((v, i) => {
        if (gold.has(i) !== ripe) return; const x = (i + .5) / n * w, g = Math.min(1, Math.max(0, grow * 1.8 - i / n * .8)), tall = (ripe ? .62 + .3 * v / m : .1 + .5 * v / m) * h * (1 - (1 - g) ** 3); if (tall < 2) return;
        const lean = still ? 0 : (Math.sin(t / 1400 + x / 140) * 5 + Math.sin(t / 640 + x / 40) * 1.6) * tall / (h * .6), y = h - tall, tx = x + lean;
        stem.moveTo(x, h); stem.quadraticCurveTo(x, h - tall * .55, tx, y);
        for (let j = 0; j < (ripe ? 9 : big ? 6 : 4); j++) { const s = ripe ? e * 1.6 : e, yy = y + j * s * 1.05, xx = tx - lean * (yy - y) / tall * 1.1; if (yy > h) break; ear.moveTo(xx - s * .8, yy - s * .5); ear.lineTo(xx, yy + s); ear.lineTo(xx + s * .8, yy - s * .5); }
      });
      k.strokeStyle = ripe ? '#d9a21b' : '#4f8a6e'; k.lineWidth = (ripe ? 2 : 1.2) * (big ? 1 : .7); k.stroke(stem); k.strokeStyle = ripe ? '#f4c542' : '#8fc0a8'; k.lineWidth = (ripe ? 2.6 : 1.2) * (big ? 1 : .6); k.stroke(ear);
    }
  };
  const tick = t => { if (!on || document.hidden) { going = false; return; } if (data) grow = Math.min(1, grow + .009); paint(t); requestAnimationFrame(tick); };
  const wake = () => { if (still) paint(0); else if (on && !going) { going = true; requestAnimationFrame(tick); } };
  new IntersectionObserver(([x]) => { on = x.isIntersecting; if (on) wake(); }, { threshold: .15 }).observe(c); document.addEventListener('visibilitychange', wake); if (still) addEventListener('resize', () => paint(0));
})();

/* ---------- start ---------- */
new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen && data) run(); }).observe(box);
document.addEventListener('visibilitychange', () => { if (!document.hidden && seen && data) run(); });
let lastW = 0; new ResizeObserver(() => { if (box.clientWidth === lastW && data) return; lastW = box.clientWidth; size(); if (data) { aim(); if (sweep === Infinity || sweep > W) S.forEach(s => { s.to = s.next; }); note.hidden = !answer; run(); } }).observe(box);
(async () => {
  let d; try { d = await trace(TRIES[0]); } catch { $('tip').textContent = 'The field did not load. You can still ask in the app.'; return; }
  if (data) return; data = d.field; S = data.file.map(() => ({ x: 0, h: 0, v: 0, to: 0, next: 0, kind: 0, shown: 0 })); size(); aim(); sheets(TRIES[0]);
  if (still) { sweep = Infinity; run(); $('fq').value = TRIES[0]; ask(TRIES[0]); return; }
  sweep = -40; run(); await new Promise(r => setTimeout(r, 2300));
  // Type the first question by itself, unless the visitor has started.
  for (let i = 1; i <= TRIES[0].length; i++) { if (mineNow || document.activeElement === $('fq')) return; $('fq').value = TRIES[0].slice(0, i); await new Promise(r => setTimeout(r, 26)); }
  if (!mineNow) ask(TRIES[0]);
})();
