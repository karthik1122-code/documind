// Headlines. Each section moves its words in its own way, taken from what a reader does with a page.
import { animate, stagger } from '/motion.js';
const EASE = [.22, 1, .36, 1], wait = ms => new Promise(r => setTimeout(r, ms)), all = list => Promise.all(list.map(a => a.finished ?? a));

/** Splits the text into words or letters, keeping the markup, and gives back a way to undo it. */
function cut(el, by) {
  const saved = [...el.childNodes].map(n => n.cloneNode(true)), parts = [];
  el.setAttribute('aria-label', el.textContent.replace(/\s+/g, ' ').trim()); if (!/^H\d$/.test(el.tagName)) el.setAttribute('role', 'text');
  const walk = node => [...node.childNodes].forEach(n => {
    if (n.nodeType === 1 && n.tagName !== 'BR') { walk(n); return; }
    if (n.nodeType !== 3) return;
    const f = document.createDocumentFragment();
    n.data.split(/(\s+)/).forEach(t => {
      if (!t.trim()) { if (t) f.append(' '); return; }
      const w = document.createElement('span'); w.className = 'w'; w.setAttribute('aria-hidden', 'true');
      if (by === 'word') { w.textContent = t; parts.push(w); } else for (const ch of t) { const s = document.createElement('span'); s.className = 'ch'; s.textContent = ch; w.append(s); parts.push(s); }
      f.append(w);
    });
    n.replaceWith(f);
  });
  walk(el);
  return { parts, done: () => { el.replaceChildren(...saved); } };
}
const gold = (w, pct) => { w.style.background = `linear-gradient(#ffd84d,#ffd84d) no-repeat 0 78%/${pct}% 62%`; };

const WAYS = {
  // First screen: a marker runs along the words and lifts off.
  async marker(el) { const { parts, done } = cut(el, 'word'); await all(parts.map(async (w, i) => { gold(w, 0); animate(w, { opacity: [0, 1] }, { duration: .2, delay: i * .085 }); await animate(w, { backgroundSize: ['0% 62%', '100% 62%'] }, { duration: .34, delay: i * .085, ease: EASE }).finished; w.style.backgroundPosition = '100% 78%'; return animate(w, { backgroundSize: ['100% 62%', '0% 62%'] }, { duration: .5, delay: .28, ease: EASE }).finished; })); done(); },
  // Answer and page together: each word turns over like a leaf.
  async leaf(el) { const { parts, done } = cut(el, 'word'); el.classList.add('deep'); await all(parts.map((w, i) => { w.style.transformOrigin = '0% 50%'; animate(w, { opacity: [0, 1] }, { duration: .18, delay: i * .1 }); return animate(w, { rotateY: [-112, 14, 0] }, { duration: .95, delay: i * .1, times: [0, .68, 1], ease: ['easeOut', 'easeInOut'] }); })); el.classList.remove('deep'); done(); },
  // 198 in, one out: a lot of letters fall through, and the right ones stay.
  async sieve(el) {
    const { parts, done } = cut(el, 'char'), box = el.getBoundingClientRect(), bits = [];
    for (let i = 0; i < 46; i++) { const b = document.createElement('span'); b.className = 'chaff'; b.setAttribute('aria-hidden', 'true'); b.textContent = 'abcdefghilmnoprstuvwy'[Math.random() * 21 | 0]; b.style.left = `${Math.random() * 96}%`; el.append(b); bits.push(animate(b, { y: [-90 - Math.random() * 60, box.height + 130], opacity: [0, .5, .5, 0], rotate: [0, (Math.random() - .5) * 220] }, { duration: 1 + Math.random() * .7, delay: Math.random() * .8, ease: 'easeIn' })); }
    await all([...bits, ...parts.map(c => { const d = .2 + Math.random() * .75; animate(c, { opacity: [0, 1] }, { duration: .1, delay: d }); return animate(c, { y: ['-1.5em', '.1em', 0] }, { duration: .62, delay: d, times: [0, .7, 1], ease: ['easeIn', 'easeOut'] }); })]); done();
  },
  // The whole manual: it starts as small print and comes up to reading size.
  async small(el) { const { parts, done } = cut(el, 'word'); await all(parts.map((w, i) => { w.style.transformOrigin = '0% 100%'; animate(w, { opacity: [0, 1] }, { duration: .3, delay: i * .05 }); return animate(w, { scale: [.13, 1], filter: ['blur(2px)', 'blur(0px)'] }, { duration: 1.15, delay: i * .05, ease: [.6, 0, .1, 1] }); })); done(); },
  // Find it. Mark it. Or say it isn't there. Each sentence does what it says.
  async acts(el) {
    const { parts, done } = cut(el, 'word'), n = parts.length, find = parts.slice(0, 2), mark = parts.slice(2, 4), gone = parts.slice(4); parts.forEach(w => { w.style.opacity = 0; });
    animate(find, { opacity: [0, 1], filter: ['blur(.2em)', 'blur(0em)'] }, { duration: .8, delay: stagger(.16) }); await wait(760);
    mark.forEach((w, i) => { w.style.opacity = 1; gold(w, 0); animate(w, { backgroundSize: ['0% 62%', '104% 62%'] }, { duration: .3, delay: i * .24, ease: 'easeOut' }); }); await wait(820);
    if (n > 4) { await animate(gone, { opacity: [0, 1] }, { duration: .25, delay: stagger(.05) }).finished; await animate(gone.slice(2), { opacity: [1, .12, .12, 1] }, { duration: 1.3, times: [0, .3, .6, 1] }).finished; }
    await wait(500); await all(mark.map(w => { w.style.backgroundPosition = '100% 78%'; return animate(w, { backgroundSize: ['104% 62%', '0% 62%'] }, { duration: .5, ease: EASE }); })); done();
  },
  // Thirty-five questions: the letters grow like the bars under them.
  async bars(el) { const { parts, done } = cut(el, 'char'); await all(parts.map(c => { const d = Math.random() * .6; c.style.transformOrigin = '50% 82%'; animate(c, { color: ['#f4c542', '#f4c542', c.closest('em') ? '#8fc0a8' : '#ffffff'] }, { duration: 1.1, delay: d, times: [0, .5, 1] }); return animate(c, { scaleY: [0, 1.22, 1], opacity: [0, 1, 1] }, { duration: .8, delay: d, times: [0, .55, 1], ease: ['easeOut', 'easeInOut'] }); })); done(); },
  // What it doesn't do yet: written too kindly, then corrected.
  async rub(el) {
    const { parts, done } = cut(el, 'char'), em = el.querySelector('em'), first = parts.filter(c => !em.contains(c)); parts.forEach(c => { c.style.opacity = 0; }); for (const c of first) { c.style.opacity = 1; await wait(32); }
    const real = [...em.childNodes]; em.replaceChildren(); const type = async t => { for (const ch of t) { em.append(ch); await wait(38); } }; em.classList.add('cur'); await type('does perfectly'); await wait(520); while (em.textContent.length > 4) { em.textContent = em.textContent.slice(0, -1); await wait(20); } em.textContent = 'does'; await wait(160); await type('n’t do yet'); await wait(700); em.classList.remove('cur'); em.replaceChildren(...real); done();
  },
  // Bring your own files: dropped in from above, one after the other.
  async tray(el) { const { parts, done } = cut(el, 'word'); await all(parts.map((w, i) => { const d = i * .16, tilt = i % 2 ? 9 : -7; animate(w, { opacity: [0, 1] }, { duration: .12, delay: d }); return animate(w, { y: ['-2.1em', 0, '-.12em', 0], rotate: [tilt * 2, tilt, tilt * .3, 0] }, { duration: .8, delay: d, times: [0, .5, .72, 1], ease: ['easeIn', 'easeOut', 'easeIn'] }); })); done(); },
  // The last line: underlined by hand.
  async under(el) { const { parts, done } = cut(el, 'word'); await animate(parts, { opacity: [0, 1] }, { duration: .4, delay: stagger(.06) }).finished; done(); el.querySelector('em')?.classList.add('pen'); },
};
/** Plays the headline's own movement. Anything without one gets the marker. */
export const headline = el => { el.style.opacity = 1; return (WAYS[el.dataset.ty] || WAYS.marker)(el); };
