import { buildBm25 } from './bm25.mjs';
import { buildLsa } from './lsa.mjs';
import { buildHashIndex } from './hashvec.mjs';
import { rrf } from './hybrid.mjs';
import { buildReranker } from './rerank.mjs';

/** The eight retrieval methods compared in the README, over one set of chunks. Parts can be passed in to avoid rebuilding them. */
export function buildMethods(chunks, { lsaDim = 50, bm25s = buildBm25(chunks, { stemming: true }), lsa = buildLsa(chunks, { dim: lsaDim }) } = {}) {
  const bm25 = buildBm25(chunks), hash = buildHashIndex(chunks);
  const hybrid2 = rrf([bm25s, lsa]), hybrid3 = rrf([bm25s, lsa, hash]);
  return [
    { id: 'bm25', name: 'BM25', short: 'Keyword', searcher: bm25 },
    { id: 'bm25s', name: 'BM25 + stemming', short: 'Keyword, stemmed', searcher: bm25s },
    { id: 'hash', name: 'Hashed n-gram vectors', short: 'Hashed n-grams', searcher: hash },
    { id: 'lsa', name: `LSA (${lsa.dim} dims)`, short: 'LSA', searcher: lsa },
    { id: 'rrf2', name: 'Hybrid: BM25s + LSA (RRF)', short: 'Keyword + LSA', searcher: hybrid2 },
    { id: 'rrf3', name: 'Hybrid: BM25s + LSA + hash (RRF)', short: 'All three', searcher: hybrid3 },
    { id: 'bm25s-re', name: 'BM25s + reranker', short: 'Keyword, reranked', searcher: buildReranker(bm25s, chunks) },
    { id: 'rrf2-re', name: 'Hybrid BM25s + LSA + reranker', short: 'Shipped pipeline', searcher: buildReranker(hybrid2, chunks) },
  ];
}
