// Retrieval experiments judged on the dev half only (even-numbered questions, the same split as answer-eval.mjs).
// A change is adopted only if it beats the shipped pipeline on the dev half by more than one question (one question
// is 5.6 points here, which is noise); the test half is reported but never used to choose. Run: npm run eval:experiments  (add --write to update eval/results/experiments.md)
import { readFileSync, writeFileSync } from 'node:fs';
import { loadCorpus } from '../src/corpus.mjs';
import { chunkSections } from '../src/chunk.mjs';
import { buildBm25 } from '../src/bm25.mjs';
import { buildLsa } from '../src/lsa.mjs';
import { rrf } from '../src/hybrid.mjs';
import { buildReranker } from '../src/rerank.mjs';
import { buildPrf } from '../src/prf.mjs';
import { scoreRetriever } from '../src/metrics.mjs';

const docs = loadCorpus(new URL('../corpus', import.meta.url).pathname);
const questions = JSON.parse(readFileSync(new URL('./questions.json', import.meta.url), 'utf8'));
const dev = questions.filter((q, i) => i % 2 === 0), test = questions.filter((q, i) => i % 2 === 1);
const chunks = chunkSections(docs, { maxChars: 800 });
const bm25s = buildBm25(chunks, { stemming: true }), lsa = buildLsa(chunks, { dim: 50 }), prf = buildPrf(chunks);

const variants = [
  ['Shipped: BM25s + LSA (RRF) + reranker', buildReranker(rrf([bm25s, lsa]), chunks)],
  ['BM25s + feedback (RM3 defaults), alone', prf],
  ['Feedback replaces BM25s: PRF + LSA (RRF) + reranker', buildReranker(rrf([prf, lsa]), chunks)],
  ['Feedback added: BM25s + PRF + LSA (RRF) + reranker', buildReranker(rrf([bm25s, prf, lsa]), chunks)],
  ['LSA 100 dims instead of 50: BM25s + LSA (RRF) + reranker', buildReranker(rrf([bm25s, buildLsa(chunks, { dim: 100 })]), chunks)],
  ['Unstemmed BM25 added: BM25 + BM25s + LSA (RRF) + reranker', buildReranker(rrf([buildBm25(chunks), bm25s, lsa]), chunks)],
];
const pct = x => (x * 100).toFixed(1) + '%';
const rows = variants.map(([name, s]) => { const f = s.search.bind(s); return { name, d: scoreRetriever(f, dev), t: scoreRetriever(f, test) }; });
const base = rows[0].d;
const hits = (r, k) => r.rows.filter(x => x.rank && x.rank <= k).length;
const sign = n => (n > 0 ? '+' : '') + n;
const delta = r => `${sign(hits(r, 1) - hits(base, 1))} / ${sign(hits(r, 3) - hits(base, 3))}`;
const out = [
  `Dev half: ${base.n} answerable questions. Test half: ${rows[0].t.n}. One question is worth ${pct(1 / base.n)} on dev and ${pct(1 / rows[0].t.n)} on test.`, '',
  '| Variant | dev recall@1 | dev recall@3 | dev MRR | test recall@1 | test recall@3 | test MRR | Dev change vs shipped (questions at @1 / @3) |',
  '|---|---|---|---|---|---|---|---|',
  ...rows.map((r, i) => `| ${r.name} | ${pct(r.d['recall@1'])} | ${pct(r.d['recall@3'])} | ${r.d.mrr} | ${pct(r.t['recall@1'])} | ${pct(r.t['recall@3'])} | ${r.t.mrr} | ${i === 0 ? 'baseline' : delta(r.d)} |`),
].join('\n');
console.log(out);
if (process.argv.includes('--write')) writeFileSync(new URL('./results/experiments.md', import.meta.url), '### Retrieval experiments (sections 800, judged on the dev half)\n\n' + out + '\n');
