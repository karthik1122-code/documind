import { tokenize } from './bm25.mjs';

/**
 * BM25 with pseudo-relevance feedback (an RM3-style relevance model), used only in eval/experiments.mjs.
 * Search once, treat the top fbDocs passages as relevant, add the fbTerms most likely terms from them to the
 * query, then search again. Defaults are the common Anserini defaults (10 docs, 10 terms, 0.5 original weight),
 * fixed before looking at results. It did not beat the shipped pipeline, so the pipeline does not use it.
 */
export function buildPrf(chunks, { k1 = 1.2, b = 0.75, fbDocs = 10, fbTerms = 10, originalWeight = 0.5 } = {}) {
  const docs = chunks.map(chunk => { const tokens = tokenize(chunk.text, { stemming: true }); const tf = new Map(); for (const t of tokens) tf.set(t, (tf.get(t) || 0) + 1); return { chunk, tf, len: tokens.length || 1 }; });
  const avgLen = docs.reduce((s, d) => s + d.len, 0) / docs.length;
  const df = new Map();
  for (const d of docs) for (const t of d.tf.keys()) df.set(t, (df.get(t) || 0) + 1);
  const N = docs.length;
  const idf = t => Math.log(1 + (N - (df.get(t) || 0) + 0.5) / ((df.get(t) || 0) + 0.5));
  const score = weights => docs.map(d => {
    let s = 0;
    for (const [t, w] of weights) { const f = d.tf.get(t); if (f) s += w * idf(t) * (f * (k1 + 1)) / (f + k1 * (1 - b + b * d.len / avgLen)); }
    return { d, score: s };
  }).filter(x => x.score > 0).sort((a, c) => c.score - a.score);

  return {
    search(query, k = 10) {
      const terms = [...new Set(tokenize(query, { stemming: true }))];
      if (!terms.length) return [];
      const original = new Map(terms.map(t => [t, 1 / terms.length]));
      const first = score(original).slice(0, fbDocs);
      if (!first.length) return [];
      const total = first.reduce((s, x) => s + x.score, 0);
      const model = new Map();
      for (const x of first) for (const [t, f] of x.d.tf) model.set(t, (model.get(t) || 0) + (x.score / total) * (f / x.d.len));
      const top = [...model].sort((a, c) => c[1] - a[1]).slice(0, fbTerms);
      const z = top.reduce((s, [, v]) => s + v, 0) || 1;
      const expanded = new Map([...original].map(([t, w]) => [t, originalWeight * w]));
      for (const [t, v] of top) expanded.set(t, (expanded.get(t) || 0) + (1 - originalWeight) * v / z);
      return score(expanded).slice(0, k).map(x => ({ chunk: x.d.chunk, score: x.score }));
    },
  };
}
