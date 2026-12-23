// One request per question, shared by every part of the page that shows it.
const asked = new Map();
export function trace(q) {
  if (!asked.has(q)) {
    const from = performance.now(), got = fetch(`/api/trace?field&q=${encodeURIComponent(q)}`).then(r => { if (!r.ok) throw Object.assign(new Error('trace failed'), { status: r.status }); return r.json(); }).then(d => ({ ...d, ms: Math.round(performance.now() - from) }));
    got.catch(() => asked.delete(q)); asked.set(q, got);
  }
  return asked.get(q);
}
