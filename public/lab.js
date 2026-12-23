const $ = id => document.getElementById(id);
const el = (tag, cls = '', text = '') => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== '') n.textContent = text; return n; };
const root = document.documentElement, KEY = 'documind-theme';
try { const t = localStorage.getItem(KEY); if (t) root.dataset.theme = t; } catch { /* private window */ }
$('theme').onclick = () => {
  const now = root.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  root.dataset.theme = now === 'dark' ? 'light' : 'dark';
  try { localStorage.setItem(KEY, root.dataset.theme); } catch { /* private window */ }
};
const page = f => f.replace(/__/g, ' / ').replace('.mdx', '');
const name = r => r.heading || page(r.file);
// Several passages can share one heading, so a row leads with the passage's own first full sentence.
const opening = r => {
  const prose = r.text.split('\n').slice(1).filter(l => l.trim() && !/^\s*(```|#|<|---|import |title:)|[;{}(]\s*$|=>/.test(l)).join(' ')
    .replace(/^description: /, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[`*]/g, '');
  return (/(?:^|[.:!?)] )([A-Z][a-z' ][^]{18,110})/.exec(prose)?.[1] || r.text.split('\n').slice(1).join(' ').replace(/[`#*]/g, '').trim()).slice(0, 110) || name(r);
};

/* ---------- one question ---------- */
const COLUMNS = [
  [['keyword', 'Keyword search', 'Counts shared words, rare ones more', 5], ['lsa', 'Semantic index', 'Words that keep the same company', 5]],
  [['fused', 'Fused', 'A passage scores by its place in both lists', 8]],
  [['reranked', 'Reranked', 'Reordered by how much a sentence covers', 8]],
];
const STEPS = ['Two searches', 'Fused', 'Reranked'];
const WHY = {
  unknown_terms: a => `${Math.round(a.unknown * 100)}% of the question is words these docs never explain. The limit is ${a.limits.oovMax * 100}%.`,
  low_coverage: a => `The best sentence covers ${Math.round(a.coverage * 100)}% of the question. It needs ${a.limits.threshold * 100}%.`,
};
let board = null, trace = null, right = new Set(), run = 0;

function lines(race) {
  race.querySelector('svg')?.remove();
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), box = race.getBoundingClientRect();
  svg.setAttribute('aria-hidden', 'true');
  const at = (stage, id) => [...race.querySelectorAll(`[data-stage="${stage}"]`)].find(n => n.dataset.id === id);
  const join = (from, to, delay) => {
    for (const b of race.querySelectorAll(`[data-stage="${to}"]`)) {
      const a = at(from, b.dataset.id); if (!a) continue;
      const p = a.getBoundingClientRect(), q = b.getBoundingClientRect();
      const x1 = p.right - box.left, y1 = p.top + p.height / 2 - box.top, x2 = q.left - box.left, y2 = q.top + q.height / 2 - box.top, m = (x1 + x2) / 2;
      const path = document.createElementNS(NS, 'path');
      path.setAttribute('d', `M${x1} ${y1}C${m} ${y1} ${m} ${y2} ${x2} ${y2}`); path.setAttribute('pathLength', '1');
      path.dataset.id = b.dataset.id; if (right.has(b.dataset.id)) path.classList.add('hit');
      path.style.setProperty('--d', `${delay}s`); svg.append(path);
    }
  };
  join('keyword', 'fused', .35); join('lsa', 'fused', .35); join('fused', 'reranked', .95);
  race.append(svg);
}

function focusOn(id) {
  const race = $('race'); race.classList.toggle('focus', Boolean(id));
  race.querySelectorAll('.p,path').forEach(n => n.classList.toggle('on', n.dataset.id === id));
}

function drawRace() {
  const race = $('race'); race.replaceChildren();
  const steps = el('div', 'steps');
  STEPS.forEach((t, i) => { const b = el('button', '', t); b.type = 'button'; b.setAttribute('aria-pressed', String(i === 2)); b.onclick = () => { steps.querySelectorAll('button').forEach((x, k) => x.setAttribute('aria-pressed', String(k === i))); race.querySelectorAll('.col').forEach((c, k) => c.classList.toggle('cur', k === i)); }; steps.append(b); });
  race.append(steps);
  COLUMNS.forEach((lists, i) => {
    const col = el('div', 'col' + (i === 2 ? ' cur' : '')); col.style.setProperty('--d', `${i * .55}s`);
    for (const [stage, title, sub, depth] of lists) {
      const h = el('h4', '', title); h.append(el('span', '', sub));
      const ol = el('ol');
      const rows = trace.stages.find(s => s.id === stage).results.slice(0, depth);
      rows.forEach((r, k) => {
        const li = el('li'), b = el('button', 'p' + (right.has(r.id) ? ' hit' : '')); b.type = 'button'; b.dataset.id = r.id; b.dataset.stage = stage;
        const words = el('span', '', opening(r)); words.append(el('small', '', right.has(r.id) ? `Has the answer. ${name(r)}` : name(r)));
        b.append(el('b', '', k + 1), words);
        b.title = `${name(r)}, ${page(r.file)}`;
        b.setAttribute('aria-expanded', 'false');
        b.onpointerenter = () => focusOn(r.id); b.onpointerleave = () => focusOn(null); b.onfocus = () => focusOn(r.id); b.onblur = () => focusOn(null);
        b.onclick = () => {
          const open = li.querySelector('.peek'); race.querySelectorAll('.peek').forEach(x => { x.previousSibling.setAttribute('aria-expanded', 'false'); x.remove(); });
          if (!open) { const d = el('div', 'peek', r.text); d.tabIndex = 0; li.append(d); b.setAttribute('aria-expanded', 'true'); }
          lines(race); race.querySelectorAll('path').forEach(x => { x.style.animation = 'none'; x.style.strokeDashoffset = 0; });
        };
        li.append(b); ol.append(li);
      });
      if (!rows.length) ol.append(el('li', 'note', 'Nothing in the docs shares a word with this question.'));
      col.append(h, ol);
    }
    race.append(col);
  });
  // Entrances move the columns, so join them once they are in place.
  requestAnimationFrame(() => { const cols = race.querySelectorAll('.col'); cols.forEach(c => { c.style.animationName = 'none'; }); lines(race); cols.forEach(c => { c.style.animationName = ''; }); });
}

function drawDecision() {
  const a = trace.answer, box = $('decide'); box.replaceChildren(); box.hidden = false;
  const say = el('div'), out = el('p', 'out');
  if (a.abstained) out.textContent = 'Refuses: not in the docs.'; else { const m = el('mark', '', a.text); out.append(m); }
  say.append(out, el('p', 'why', a.abstained ? WHY[a.reason](a) : `Copied from ${a.citations[0].heading || page(a.citations[0].file)}. Nothing is generated.`));
  const side = el('div'), g = el('div', 'gauge' + (a.abstained ? '' : ' pass')), bar = el('i'), tick = el('u'), lab = el('em', '', `needs ${a.limits.threshold * 100}%`);
  bar.style.width = `${Math.min(100, a.coverage * 100)}%`; tick.style.left = lab.style.left = `${a.limits.threshold * 100}%`; g.append(bar, tick, lab);
  side.append(g, el('p', '', `The best sentence covers ${Math.round(a.coverage * 100)}% of the question.`)); box.append(say, side);
}

async function traceQuestion(q, { scroll = false } = {}) {
  const mine = ++run; $('q').value = q; $('go').disabled = true; $('status').textContent = 'Ranking 198 passages…';
  try {
    const res = await fetch(`/api/trace?q=${encodeURIComponent(q)}`);
    if (res.status === 429) throw new Error('Too many questions in a minute. Wait a little, then press Trace again.');
    if (!res.ok) throw new Error('The question could not be traced. Press Trace to try again.');
    const data = await res.json(); if (mine !== run) return;
    trace = data;
    const known = board?.questions.find(x => x.question === q); right = new Set(known?.passages || []);
    drawRace(); drawDecision();
    const found = trace.stages.map(s => s.results.findIndex(r => right.has(r.id)) + 1);
    const place = n => n ? `at ${n}` : 'nowhere in its first eight';
    $('status').textContent = known?.type === 'unanswerable' ? 'The docs do not answer this one. The right result is a refusal.'
      : !known ? 'Your own question, so there is no marked right answer. Open a passage to judge it.'
      : found[3] ? `The passage with the answer finishes at number ${found[3]}. Keyword search had it ${place(found[0])}, the semantic index ${place(found[1])}.`
      : 'The passage with the answer is not in the first eight. This is one of the known failures.';
    if (scroll) $('trace').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  } catch (e) { if (mine === run) $('status').textContent = e.message.startsWith('T') ? e.message : 'The server did not answer. Check your connection and press Trace again.'; }
  finally { if (mine === run) $('go').disabled = false; }
}
$('form').onsubmit = e => { e.preventDefault(); const q = $('q').value.trim(); if (q) traceQuestion(q); };
addEventListener('resize', () => { if (trace) { lines($('race')); $('race').querySelectorAll('path').forEach(x => { x.style.animation = 'none'; x.style.strokeDashoffset = 0; }); } });

/* ---------- scoreboard ---------- */
const cls = r => !r ? 'no' : r === 1 ? 'r1' : r <= 3 ? 'r3' : r <= 5 ? 'r5' : 'lo';
const pct = x => (x * 100).toFixed(1) + '%';
const top3 = r => r > 0 && r <= 3;
function drawBoard() {
  const A = +$('ma').value, B = +$('mb').value, only = $('diff').checked, qs = board.questions.filter(q => q.ranks);
  const t = $('tab'); t.replaceChildren();
  const head = t.createTHead().insertRow(); head.append(Object.assign(el('th', '', 'Question'), { scope: 'col' }));
  board.methods.forEach((m, i) => { const th = el('th', i === A || i === B ? 'sel' : '', m.short); th.scope = 'col'; th.append(el('small', '', pct(m.r3))); head.append(th); });
  const body = t.createTBody();
  for (const q of qs) {
    const was = top3(q.ranks[A]), is = top3(q.ranks[B]); if (only && was === is) continue;
    const tr = body.insertRow(), c0 = tr.insertCell(), b = el('button', 'qb', q.question); b.type = 'button'; b.onclick = () => traceQuestion(q.question, { scroll: true });
    if (was !== is) b.append(el('span', 'd' + (is ? '' : ' dn'), is ? 'fixed' : 'broken')); c0.append(b);
    q.ranks.forEach((r, i) => { const td = tr.insertCell(); if (i === A || i === B) td.className = 'sel'; const k = el('span', 'c ' + cls(r), r || '–'); td.append(k); });
  }
  if (!body.rows.length) { const c = body.insertRow().insertCell(); c.colSpan = 9; c.append(el('p', 'note', 'No question moves in or out of the top three between these two methods.')); }
  const up = qs.filter(q => !top3(q.ranks[A]) && top3(q.ranks[B])).length, down = qs.filter(q => top3(q.ranks[A]) && !top3(q.ranks[B])).length;
  $('verdict').textContent = A === B ? 'Choose two different methods.' : `${board.methods[A].short} to ${board.methods[B].short.toLowerCase()}: ${up} fixed, ${down} broken. Top three goes from ${pct(board.methods[A].r3)} to ${pct(board.methods[B].r3)}.${up + down && Math.abs(up - down) <= 2 ? ' That gap is within the noise for 35 questions.' : ''}`;
}

function drawFailures() {
  const qs = board.questions.filter(q => q.ranks), last = board.methods.length - 1, missed = qs.filter(q => !top3(q.ranks[last])), wrong = qs.filter(q => q.outcome === 'wrong');
  const n = o => qs.filter(q => q.outcome === o).length;
  $('failLead').textContent = `Of 35 answerable questions, Footnote answers ${n('correct')} correctly, answers ${n('wrong')} wrongly and refuses ${n('refused')}. It refused all ${board.questions.length - qs.length} questions the docs do not cover.`;
  const row = (q, ...ps) => { const li = el('li'), d = el('div'); ps.forEach(p => d.append(el('p', '', p))); const b = el('button', '', 'Trace it'); b.type = 'button'; b.setAttribute('aria-label', `Trace: ${q.question}`); b.onclick = () => traceQuestion(q.question, { scroll: true }); li.append(el('b', '', q.question), d, b); return li; };
  $('missed').replaceChildren(...missed.map(q => { const best = Math.min(...q.ranks.map(r => r || 99)); return row(q, `Expected: ${q.expected}`, `The right passage shares ${q.shared} of the question's ${q.words} words. ${q.ranks[last] ? `It finishes at number ${q.ranks[last]}.` : 'It is not in the first 20.'} ${best === 99 ? 'No method finds it.' : `The best method puts it at ${best}.`}`); }));
  $('wrong').replaceChildren(...wrong.map(q => row(q, `Expected: ${q.expected}`, `Said: ${q.said.length > 220 ? q.said.slice(0, 217) + '…' : q.said}`)));
}

const PRESETS = ['How do I make part of a route path optional?', 'Why would my static files break if I start the server from a different folder?', 'I wrote an error handler as (err, req, res) and it is being ignored. Why?', 'How do I protect against CSRF attacks?'];
$('presets').append(...PRESETS.map(q => { const b = el('button', '', q); b.type = 'button'; b.onclick = () => traceQuestion(q); return b; }));
try {
  board = await (await fetch('/board.json')).json();
  for (const id of ['ma', 'mb']) $(id).append(...board.methods.map((m, i) => Object.assign(el('option', '', m.short), { value: i })));
  $('ma').value = 0; $('mb').value = board.methods.length - 1;
  for (const id of ['ma', 'mb', 'diff']) $(id).onchange = drawBoard;
  drawBoard(); drawFailures();
} catch { $('verdict').textContent = 'The scoreboard did not load. Reload the page to try again.'; }
traceQuestion(new URLSearchParams(location.search).get('q')?.slice(0, 400) || PRESETS[1]);
