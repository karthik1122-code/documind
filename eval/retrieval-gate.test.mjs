import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createPipeline } from '../src/pipeline.mjs';
import { scoreRetriever } from '../src/metrics.mjs';

// Regression gate for retrieval in the shipped pipeline. The floors are the current measured counts
// (25 of 35 answerable questions at rank 1, 32 of 35 in the top 5), so any change that loses even one
// question fails CI and has to be justified with a new measurement.
const pipeline = createPipeline({ corpusDir: new URL('../corpus', import.meta.url).pathname, topK: 5 });
const questions = JSON.parse(readFileSync(new URL('./questions.json', import.meta.url), 'utf8'));
const r = scoreRetriever((q, k) => pipeline.retrieve(q).slice(0, k), questions);
const hits = k => r.rows.filter(x => x.rank && x.rank <= k).length;

test('retrieval keeps 25 of 35 answerable questions at rank 1', () => {
  assert.equal(r.n, 35);
  assert.ok(hits(1) >= 25, `rank-1 hits fell to ${hits(1)} of 35`);
});

test('retrieval keeps 32 of 35 answerable questions in the top 5', () => {
  assert.ok(hits(5) >= 32, `top-5 hits fell to ${hits(5)} of 35 (misses: ${r.misses.join(', ')})`);
});
