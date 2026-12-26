// The whole manual on one screen, every line of it real. Scrolling goes in until the sentence that answers is all you can see.
import { inView, still } from '/reveal.js';
import { trace } from '/trace.js';
const $ = id => document.getElementById(id), clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t, ease = t => t * t * (3 - 2 * t);
const COL = 500, WIDE = 452, LH = 20, FS = 13.2, SAY = 'Use braces to define optional segments in a route path.', ASK = 'How do I make part of a route path optional?';

export function zoom() {
  const sec = $('manual'), c = $('mn'), g = c?.getContext('2d'); if (!sec || !g) return;
  let L = [], W = 0, H = 0, D = 1, rows = 1, cols = 1, goal = null, lp = 0, last = 0, on = false, hits = 0, ready = false;
  const lay = docs => {
    const flat = docs.flatMap(d => [...d.lines.map(([n, t, k]) => ({ n, t, k, f: d.file })), { t: '', k: 0 }, { t: '', k: 0 }]), shape = Math.max(.5, W / H);
    rows = Math.ceil(Math.sqrt(flat.length * COL / LH / shape)); cols = Math.ceil(flat.length / rows);
    L = flat.map((l, i) => ({ ...l, x: Math.floor(i / rows) * COL, y: (i % rows) * LH, hit: 0 })).filter(l => l.t); goal = L.find(l => l.n === 305 && l.t.startsWith(SAY)); goal.goal = true;
  };
  const size = () => { D = Math.min(2, devicePixelRatio || 1); W = c.clientWidth; H = c.clientHeight; c.width = W * D; c.height = H * D; };
  const draw = p => {
    const small = W < 700, all = Math.min(W / (cols * COL - 48), H / (rows * LH)) * 1.02, near = small ? W / 400 : Math.min(3.7, W / 420), t = ease(clamp((p - .22) / .56)), s = Math.exp(mix(Math.log(all), Math.log(near), t));
    g.font = `500 ${FS * s}px Inter`; const hw = g.measureText(SAY).width / 2 / s; // measured at the size it is drawn, since the letters narrow as they grow
    // aim at the sentence well before arriving, so it never swings across the screen
    const pull = clamp((s - all) / (near - all)), k = 1 - Math.pow(1 - pull, 3.2) * (1 - t * .2), tx = goal.x + hw, ty = goal.y + LH / 2, cx = mix(cols * COL / 2 - 24, tx, k), cy = mix(rows * LH / 2, ty, k), ay = mix(.5, small ? .42 : .47, t);
    const X = x => (x - cx) * s + W / 2, Y = y => (y - cy) * s + H * ay, fs = FS * s, word = clamp((fs - 3.6) / 2.4), hush = clamp((s / near - .42) / .5), lit = clamp((p - .08) / .16), mark = ease(clamp((p - .8) / .13));
    g.setTransform(D, 0, 0, D, 0, 0); g.clearRect(0, 0, W, H); g.textBaseline = 'middle';
    for (const l of L) {
      const y = Y(l.y + LH / 2); if (y < -fs || y > H + fs) continue; const x = X(l.x); if (x > W || x + WIDE * s < 0) continue;
      const h = l.hit > .001 ? l.hit * lit : 0, w = Math.min(WIDE, l.t.length * FS * (l.k === 1 ? .56 : .47)) * s;
      if (h && !l.goal) { g.globalAlpha = .95 * h * (1 - hush); g.fillStyle = '#fbe08a'; g.fillRect(x - 5 * s, y - LH * s / 2, WIDE * s, LH * s + .5); }
      if (l.goal) { const a = Math.max(lit * (1 - hush), mark > 0 ? 1 : 0); if (a > .01) { g.globalAlpha = a; g.fillStyle = '#f4c542'; const full = (hw * 2 + 6) * s; g.fillRect(x - 3 * s, y - LH * s * .46, mark > 0 ? full * mark : full, LH * s * .92); } }
      const ink = l.goal ? 1 : l.k === 1 ? .5 : l.k === 2 ? .95 : .62; g.globalAlpha = l.goal ? 1 : ink * (1 - hush * (.8 + .1 * mark));
      if (word < 1) { g.fillStyle = l.k === 2 ? '#0f4a32' : l.k === 1 ? '#7fa694' : '#54776a'; g.globalAlpha *= 1 - word; const b = Math.max(.7, fs * .46); g.fillRect(x + (l.k === 1 ? (l.t.length - l.t.trimStart().length) * FS * .56 * s : 0), y - b / 2, w, b); g.globalAlpha = l.goal ? 1 : ink * (1 - hush * .82); }
      if (word > 0) { g.globalAlpha *= word; g.fillStyle = '#0f1f18'; g.font = l.k === 1 ? `400 ${fs * .92}px ui-monospace,Menlo,monospace` : `${l.k === 2 ? 600 : l.goal ? 500 : 400} ${fs * (l.k === 2 ? 1.08 : 1)}px Inter`; if (l.goal) { g.fillText(SAY, x, y); g.globalAlpha *= 1 - hush * .8; g.font = `400 ${fs}px Inter`; g.fillText(l.t.slice(SAY.length + 1), x + (hw * 2 + 5) * s, y); } else g.fillText(l.t, x, y); }
    }
    g.globalAlpha = 1; sec.dataset.at = p < .2 ? 'all' : p < .8 ? 'in' : 'found';
  };
  const go = t => { if (!on) return; const r = sec.getBoundingClientRect(), p = clamp(-r.top / Math.max(1, r.height - innerHeight)), dt = Math.min(.05, (t - last) / 1000 || .016); last = t; lp += (p - lp) * (1 - Math.pow(.0006, dt)); if (Math.abs(p - lp) < .0004) lp = p; if (ready) { for (const l of L) if (l.want && l.hit < 1) l.hit = Math.min(1, l.hit + dt * 2.2); draw(lp); } requestAnimationFrame(go); };
  let asked = false;
  const load = async () => {
    if (asked) return; asked = true;
    const d = await fetch('/pages.json').then(r => r.json()).catch(() => null); if (!d) { sec.classList.add('flat'); return; }
    $('mn-n').textContent = d.total.toLocaleString('en-IN'); await document.fonts.load('500 20px Inter').catch(() => {}); size(); lay(d.docs); ready = true; if (still) draw(1);
    // light up the passages the search really looked at
    const t = await trace(ASK).catch(() => null); if (!t) return; const best = t.stages[2].results, flat = best.map(r => ({ f: r.file.replace('.mdx', '').replace(/__/g, ' / '), t: r.text.replace(/[`*]/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\s+/g, ' ') }));
    for (const l of L) if (l.t.length > 14 && flat.some(r => r.f === l.f && r.t.includes(l.t.trim()))) { l.want = 1; hits++; }
    if (still) { L.forEach(l => { l.hit = l.want || 0; }); draw(1); }
  };
  new ResizeObserver(() => { size(); if (ready) { const docs = L.reduce((m, l) => m.set(l.f, [...(m.get(l.f) || []), [l.n, l.t, l.k]]), new Map()); const was = new Set(L.filter(l => l.want).map(l => l.f + l.n + l.t)); lay([...docs].map(([file, lines]) => ({ file, lines }))); L.forEach(l => { if (was.has(l.f + l.n + l.t)) l.want = l.hit = 1; }); draw(still ? 1 : lp); } }).observe(c);
  new IntersectionObserver(([e]) => { const was = on; on = e.isIntersecting && !still; if (e.isIntersecting) load(); if (on && !was) { last = performance.now(); requestAnimationFrame(go); } }, { rootMargin: '60% 0px' }).observe(sec);
}
