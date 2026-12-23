// A long row of standing sheets, one per passage, seen from the side and slightly above.
// Each document has its own shade, running from deep green to lime; kept passages are gold.
const mix = (a, b, k) => a.map((v, i) => Math.round(v + (b[i] - v) * k));
const RAMP = [[0, 92, 66], [0, 150, 96], [22, 199, 122], [116, 232, 158], [214, 250, 120], [116, 232, 158], [22, 199, 122], [0, 150, 96]];
const shade = k => { const p = k * (RAMP.length - 1), i = Math.min(RAMP.length - 2, p | 0); return mix(RAMP[i], RAMP[i + 1], p - i); };
const css = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`, WHITE = [255, 255, 255], DARK = [2, 40, 28];
const cache = new WeakMap();

/** Fills for a sheet of width d and slope l: lit along the edge you can see, darker towards the back. */
function fills(g, d, files) {
  const key = `${d}|${files}`, had = cache.get(g); if (had && had.key === key) return had;
  const make = c => { const f = g.createLinearGradient(0, 0, d, 0); f.addColorStop(0, css(mix(c, DARK, .3))); f.addColorStop(.6, css(c)); f.addColorStop(1, css(mix(c, WHITE, .3))); return f; };
  const set = { key, doc: Array.from({ length: files }, (_, i) => make(shade(files < 2 ? 0 : i / (files - 1)))), gold: make([255, 190, 26]), pick: make([255, 206, 48]) };
  cache.set(g, set); return set;
}

/** Draws sheets back to front. Each needs x, h, file and kind: 0 plain, 1 kept, 2 the answer. */
export function paper(g, H, list, { d, slope = .42, files, lean = () => 0 }) {
  const f = fills(g, d, files), l = d * slope; g.lineJoin = 'round';
  for (let i = list.length - 1; i >= 0; i--) {
    const s = list[i]; if (s.h < 1) continue; const b = lean(s), y = H - s.h, r = Math.min(9, s.h / 3);
    g.save(); g.translate(s.x, 0); g.beginPath(); g.moveTo(0, H + 4); g.lineTo(b * .9, y + r); g.quadraticCurveTo(b, y, b + r, y - r * slope); g.lineTo(d + b - r, y - l + r * slope); g.quadraticCurveTo(d + b, y - l, d + b * .9, y - l + r); g.lineTo(d, H + 4); g.closePath();
    g.fillStyle = s.kind === 2 ? f.pick : s.kind ? f.gold : f.doc[s.file]; g.fill(); g.strokeStyle = s.kind ? '#fff6d6' : 'rgba(255,255,255,.75)'; g.lineWidth = s.kind === 2 ? 1.6 : .8; g.stroke(); g.restore();
    s.tx = s.x + b + d * .5; s.ty = y - l * .5;
  }
}
