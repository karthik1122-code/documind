// Per-question results for the lab page. `npm run eval:board` rewrites public/board.json;
// eval/board.test.mjs fails if that file no longer matches what the code produces.
import { readFileSync, writeFileSync } from 'node:fs';
import { loadCorpus } from '../src/corpus.mjs';
import { chunkSections } from '../src/chunk.mjs';
import { tokenize } from '../src/bm25.mjs';
import { buildMethods } from '../src/methods.mjs';
import { createPipeline } from '../src/pipeline.mjs';
import { isRelevant, scoreRetriever } from '../src/metrics.mjs';
import { isCorrect } from './grade.mjs';

const corpusDir = new URL('../corpus', import.meta.url).pathname;
const DEPTH = 20; // the reranker reorders 20 candidates, so no method is shown deeper than that

export function buildBoard() {
  const questions = JSON.parse(readFileSync(new URL('./questions.json', import.meta.url), 'utf8'));
  const chunks = chunkSections(loadCorpus(corpusDir), { maxChars: 800 });
  const methods = buildMethods(chunks);
  const pipeline = createPipeline({ corpusDir });
  const words = t => [...new Set(tokenize(t, { stemming: true }))];

  return {
    command: 'npm run eval:board', chunks: chunks.length, depth: DEPTH,
    methods: methods.map(({ id, name, short, searcher }) => {
      const r = scoreRetriever(searcher.search.bind(searcher), questions);
      return { id, name, short, r1: r['recall@1'], r3: r['recall@3'], r5: r['recall@5'], mrr: r.mrr };
    }),
    questions: questions.map((q, i) => {
      const { answer } = pipeline.trace(q.question);
      const base = { id: q.id, type: q.type, half: i % 2 ? 'test' : 'dev', question: q.question };
      if (q.type === 'unanswerable') return { ...base, outcome: answer.abstained ? 'refused' : 'false-answer', reason: answer.reason };
      const relevant = chunks.filter(c => isRelevant(c, q.evidence));
      const inPassage = new Set(relevant.flatMap(c => words(c.text)));
      const asked = words(q.question);
      return {
        ...base, expected: q.answer, evidence: q.evidence[0], passages: relevant.map(c => c.id), file: relevant[0].file, heading: relevant[0].heading,
        ranks: methods.map(m => m.searcher.search(q.question, DEPTH).findIndex(r => isRelevant(r.chunk, q.evidence)) + 1),
        words: asked.length, shared: asked.filter(w => inPassage.has(w)).length,
        outcome: answer.abstained ? 'refused' : isCorrect(answer, q) ? 'correct' : 'wrong', reason: answer.reason, said: answer.text,
      };
    }),
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const board = buildBoard();
  if (process.argv.includes('--write')) writeFileSync(new URL('../public/board.json', import.meta.url), JSON.stringify(board) + '\n');
  const a = board.questions.filter(q => q.ranks), n = o => a.filter(q => q.outcome === o).length;
  console.log(`${a.length} answerable: ${n('correct')} answered correctly, ${n('wrong')} wrongly, ${n('refused')} refused.`);
  const held = a.filter(q => q.half === 'test');
  console.log(`Held-out half: ${held.filter(q => q.outcome === 'correct').length} of ${held.length} answered correctly.`);
}
