import { loadCorpus } from './corpus.mjs';
import { chunkSections } from './chunk.mjs';
import { buildBm25, tokenize } from './bm25.mjs';
import { buildLsa } from './lsa.mjs';
import { rrf } from './hybrid.mjs';
import { buildReranker } from './rerank.mjs';
import { buildAnswerer, buildPrompt, parseLlmReply } from './answer.mjs';

/** Retrieval: sections of at most 800 chars -> BM25 (stemmed) + LSA fused with RRF -> feature reranker. */
export function createPipeline({ corpusDir, docs: given, llm = null, topK = 5, maxChunks = Infinity, llmTimeoutMs = Number(process.env.LLM_TIMEOUT_MS || 25_000) } = {}) {
  const docs = given || loadCorpus(corpusDir);
  const chunks = chunkSections(docs, { maxChars: 800 });
  if (!chunks.length) throw Object.assign(new Error('no readable text in these documents'), { code: 'empty' });
  if (chunks.length > maxChunks) throw Object.assign(new Error(`these documents split into ${chunks.length} passages; the limit is ${maxChunks}`), { code: 'too_many_chunks' });
  // The stages in order, kept by name so trace() can show what each one ranked.
  const bm25s = buildBm25(chunks, { stemming: true }), lsa = buildLsa(chunks, { dim: 50 });
  const fused = rrf([bm25s, lsa]);
  const retriever = buildReranker(fused, chunks);
  // Settings chosen on the dev half of the evaluation set (see eval/results/answer-eval.md).
  const limits = { threshold: 0.5, oovMax: 0.15 };
  const extractive = buildAnswerer(chunks, limits);

  const view = r => ({ id: r.chunk.id, file: r.chunk.file, heading: r.chunk.heading, text: r.chunk.text, score: +r.score.toFixed(3) });

  return {
    mode: llm ? llm.name : 'extractive',
    docCount: docs.length,
    chunkCount: chunks.length,
    docs: docs.map(d => d.file),
    /** Full text of one indexed document, for the source reader. Null when the file is not in this pipeline. */
    doc: file => { const d = docs.find(x => x.file === file); return d ? { file: d.file, text: d.text } : null; },
    retrieve: question => retriever.search(question, topK),
    /** What every stage ranked for one question, and why the answer step answered or refused. No model is called. */
    trace(question, depth = 8) {
      const results = retriever.search(question, topK);
      const { abstained, reason = null, confidence, oov, text, citations } = extractive.answer(question, results);
      return {
        question,
        stages: [['keyword', bm25s], ['lsa', lsa], ['fused', fused], ['reranked', retriever]]
          .map(([id, s]) => ({ id, results: s.search(question, depth).map(view) })),
        answer: { abstained, reason, coverage: +confidence.toFixed(3), unknown: +oov.toFixed(3), text, citations, limits },
      };
    },
    /**
     * The same question against every passage at once, in document order: both raw scores, and which passages
     * each cut keeps. Lists hold positions in the passage order. The landing page draws its field from this.
     */
    field(question) {
      const at = new Map(chunks.map((c, i) => [c.id, i])), files = docs.map(d => d.file);
      const scores = s => { const out = new Array(chunks.length).fill(0); for (const r of s.search(question, chunks.length)) out[at.get(r.chunk.id)] = +r.score.toFixed(3); return out; };
      const first = (s, k) => s.search(question, k).map(r => at.get(r.chunk.id));
      const answer = extractive.answer(question, retriever.search(question, topK));
      return {
        files, file: chunks.map(c => files.indexOf(c.file)), heading: chunks.map(c => c.heading), words: chunks.map(c => new Set(tokenize(c.text)).size),
        keyword: scores(bm25s), meaning: scores(lsa),
        byKeyword: first(bm25s, 50), byMeaning: first(lsa, 50), joined: first(fused, 20), kept: first(retriever, topK),
        pick: answer.abstained ? null : at.get(answer.citations[0].id),
      };
    },
    /** Yields { type: 'sources' | 'delta' | 'answer', ... } events. */
    async *ask(question) {
      const results = retriever.search(question, topK);
      yield { type: 'sources', sources: results.map(view) };
      if (!llm) {
        const a = extractive.answer(question, results);
        yield { type: 'answer', ...a, mode: 'extractive' };
        return;
      }
      const { system, user, passages } = buildPrompt(question, results);
      // If the model is busy, slow or fails mid-answer, fall back to the extractive answer instead of an error:
      // the user still gets a cited sentence copied from the source, or a refusal.
      const timeout = new AbortController();
      const timer = setTimeout(() => timeout.abort(new Error('timeout')), llmTimeoutMs);
      let text = '';
      try {
        for await (const piece of llm.stream({ system, user, signal: timeout.signal })) { text += piece; yield { type: 'delta', text: piece }; }
        yield { type: 'answer', ...parseLlmReply(text, passages), mode: llm.name };
      } catch (error) {
        console.warn(`LLM failed (${error.status || error.message}); using the extractive answer.`);
        const why = timeout.signal.aborted ? 'The AI model took too long' : text ? 'The AI model stopped mid-answer' : 'The AI model is unavailable right now';
        yield { type: 'answer', ...extractive.answer(question, results), mode: 'extractive', note: `${why}, so this answer is copied from the source instead.` };
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
