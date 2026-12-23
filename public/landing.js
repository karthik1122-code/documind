import { reveal, animate, inView, still } from '/reveal.js';
const $ = id => document.getElementById(id);
const el = (tag, cls = '', text = '') => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== '') n.textContent = text; return n; };
const wait = ms => new Promise(r => setTimeout(r, still ? 0 : ms));
const page = f => f.replace(/__/g, ' / ').replace('.mdx', '');
reveal();

/* ---------- the window: the real pipeline, asked live ---------- */
const ASKS = [['Optional route paths', 'How do I make part of a route path optional?'], ['Turn on debug logs', "How do I turn on all of Express's internal debug logs?"], ['Run .ts files', 'Which Node.js version can run .ts files directly?'], ['Stop CSRF attacks', 'How do I protect against CSRF attacks?']];
const WHY = { unknown_terms: 'The question uses words these docs never explain.', low_coverage: 'No sentence covers enough of the question.' };
let turn = 0, touched = false;
async function ask(i) {
  const mine = ++turn, q = ASKS[i][1];
  [...$('asks').children].forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)));
  const a = $('a'); a.className = 'a arm'; a.replaceChildren(); $('m').textContent = ''; $('sheet').className = 'arm';
  const t0 = performance.now(), got = fetch(`/api/trace?q=${encodeURIComponent(q)}`).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(d => ({ d, ms: Math.round(performance.now() - t0) }));
  got.catch(() => {});
  for (let n = 1; n <= q.length; n += 2) { if (mine !== turn) return; $('q').textContent = q.slice(0, n + 1); await wait(24); }
  let d, ms; try { ({ d, ms } = await got); } catch { if (mine === turn) $('m').textContent = 'The live demo is busy. Open the app to ask your own question.'; return; }
  const top = d.stages[3].results, src = d.answer.abstained ? top[0] : top.find(r => r.id === d.answer.citations[0].id) || top[0];
  if (d.answer.abstained) { a.append('Not in the docs.', el('small', '', `${WHY[d.answer.reason]} The closest page is shown, unmarked.`)); } else a.append(el('mark', '', d.answer.text));
  $('m').textContent = d.answer.abstained ? `Refused in ${ms} ms` : `Copied, not generated. ${ms} ms`;
  $('file').textContent = page(src.file); $('line').textContent = '';
  const doc = await fetch(`/api/doc?file=${encodeURIComponent(src.file)}`).then(r => r.json()).catch(() => null); if (!doc || mine !== turn) return;
  const lines = doc.text.split('\n'), first = d.answer.abstained ? '' : d.answer.text.split(/(?<=[.!?])\s+/)[0];
  let at = first ? lines.findIndex(l => l.includes(first)) : -1; if (at < 0) at = Math.max(0, lines.findIndex(l => l.includes(src.text.split('\n').find(x => x.trim().length > 30 && !x.includes(' > ')) || '\0')));
  let code = false; const box = $('sheet'); box.replaceChildren(); const from = Math.max(0, at - 2);
  lines.slice(from, from + 14).forEach((l, k) => {
    if (/^\s*```/.test(l)) { code = !code; return; }
    const h = /^#+\s/.test(l), p = el('p', code ? 'code' : h ? 'h' : ''), text = code ? l : l.replace(/^#+\s/, '').replace(/`/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1'), f = first.replace(/`/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1'), i2 = f && from + k === at ? text.indexOf(f) : -1;
    if (i2 >= 0) p.append(text.slice(0, i2), el('mark', '', f), text.slice(i2 + f.length)); else p.textContent = text;
    box.append(p);
  });
  if (!d.answer.abstained) $('line').textContent = `line ${at + 1}`;
  if (!still) animate(a, { opacity: [0, 1], y: [14, 0] }, { duration: .6 });
  requestAnimationFrame(() => requestAnimationFrame(() => { a.classList.add('go'); setTimeout(() => box.classList.add('go'), 350); }));
}
ASKS.forEach(([label], i) => { const b = el('button', '', label); b.type = 'button'; b.onclick = () => { touched = true; ask(i); }; $('asks').append(b); });
(async () => { for (let i = 0; ; i = (i + 1) % ASKS.length) { await ask(i); if (still) return; await wait(6200); if (touched) return; } })();

/* ---------- card 1: the same passages before and after reranking ---------- */
(async () => {
  const d = await fetch(`/api/trace?q=${encodeURIComponent('Does Express come with a database or models layer?')}`).then(r => r.json()).catch(() => null); if (!d) return;
  const clean = r => (r.heading || page(r.file)), a = d.stages[1].results.slice(0, 5), b = d.stages[3].results, right = b[0].id;
  if (!a.some(r => r.id === right)) a[4] = b[0];
  const rows = a.map((r, i) => { const n = el('div', r.id === right ? 'hit' : ''); n.append(el('b', '', i + 1), clean(r)); n.style.top = `${10 + i * 50}px`; $('rank').append(n); return { n, to: b.findIndex(x => x.id === r.id) }; });
  rows.sort((x, y) => (x.to < 0 ? 99 : x.to) - (y.to < 0 ? 99 : y.to));
  const settle = () => rows.forEach(({ n }, i) => { const y = 10 + i * 50 - parseFloat(n.style.top); n.firstChild.textContent = i + 1; if (still) n.style.transform = `translateY(${y}px)`; else animate(n, { y }, { type: 'spring', stiffness: 130, damping: 17, delay: .5 + i * .06 }); });
  if (still) settle(); else inView($('c1'), settle, { amount: .6 });
})();
if (!still) {
  const m = document.querySelector('.mark'); m.classList.add('arm'); inView($('c2'), () => { setTimeout(() => m.classList.add('go'), 500); }, { amount: .6 });
  inView($('c3'), () => { animate('.cov i', { scaleX: [0, 1] }, { duration: 1.1, delay: .4, ease: [.22, 1, .36, 1] }); }, { amount: .6 });
}

/* ---------- the board: every answerable question, every method ---------- */
(async () => {
  const board = await fetch('/board.json').then(r => r.json()).catch(() => null); if (!board) { $('say').textContent = 'The results did not load. Reload the page to try again.'; return; }
  const qs = board.questions.filter(q => q.ranks); let now = board.methods.length - 1;
  const bars = qs.map((q, i) => { const b = el('button'); b.type = 'button'; b.style.setProperty('--d', `${i * .012}s`); const tell = () => { const r = q.ranks[now]; $('say').textContent = `${q.question} ${r === 1 ? 'Found first.' : r ? `Found at number ${r}.` : 'Not in the first 20.'}`; }; b.onpointerenter = b.onfocus = b.onclick = tell; $('grid').append(b); return b; });
  const draw = () => {
    qs.forEach((q, i) => { const r = q.ranks[now], b = bars[i]; b.style.setProperty('--h', r === 1 ? '100%' : r && r <= 3 ? '70%' : r && r <= 5 ? '44%' : r ? '20%' : '6%'); b.style.setProperty('--c', r === 1 ? '#f4c542' : r && r <= 3 ? '#b79a4c' : '#5a5341'); b.setAttribute('aria-label', `${q.question} ${r ? `Rank ${r}` : 'Not found'}`); });
    $('top1').textContent = qs.filter(q => q.ranks[now] === 1).length; $('top3').textContent = qs.filter(q => q.ranks[now] && q.ranks[now] <= 3).length;
    [...$('methods').children].forEach((b, i) => b.setAttribute('aria-pressed', String(i === now)));
  };
  board.methods.forEach((m, i) => { const b = el('button', '', m.short); b.type = 'button'; b.onclick = () => { now = i; draw(); }; $('methods').append(b); });
  [...$('methods').children].forEach((b, i) => b.setAttribute('aria-pressed', String(i === now)));
  if (still) draw(); else inView($('grid'), draw, { amount: .4 });
})();
