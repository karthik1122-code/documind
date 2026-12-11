import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPrf } from './prf.mjs';

test('feedback terms pull in a passage that shares no words with the query', () => {
  const chunks = [
    { id: 'a', text: 'error handling middleware takes four arguments err req res next' },
    { id: 'b', text: 'error handling middleware must be defined last with four arguments' },
    { id: 'c', text: 'four arguments signature err req res next is required' },
    { id: 'd', text: 'serving static files with express static' },
  ];
  const ids = buildPrf(chunks, { fbDocs: 2, fbTerms: 5 }).search('error handling', 4).map(r => r.chunk.id);
  assert.ok(ids.includes('c'), 'passage c is reached only through expansion terms');
  assert.ok(!ids.includes('d'));
});

test('a query with only stop words returns nothing', () => {
  assert.deepEqual(buildPrf([{ id: 'a', text: 'hello world' }]).search('how do i'), []);
});
