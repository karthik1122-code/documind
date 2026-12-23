import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildBoard } from './board.mjs';

const board = buildBoard();
const saved = JSON.parse(readFileSync(new URL('../public/board.json', import.meta.url), 'utf8'));

test('the published scoreboard is what the code produces today', () => {
  assert.deepEqual(saved, JSON.parse(JSON.stringify(board)), 'run `npm run eval:board`');
});

test('the scoreboard agrees with the ablation table in the README', () => {
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  const pct = x => (x * 100).toFixed(1) + '%';
  for (const m of board.methods) assert.ok(readme.includes(`| ${m.name} | ${pct(m.r1)} | ${pct(m.r3)} | ${pct(m.r5)} | ${m.mrr} |`), m.name);
});

test('counting the per-question ranks gives the same recall as the metric', () => {
  const answerable = board.questions.filter(q => q.ranks);
  board.methods.forEach((m, i) => {
    const at3 = answerable.filter(q => q.ranks[i] && q.ranks[i] <= 3).length / answerable.length;
    assert.equal(+at3.toFixed(3), m.r3, m.name);
  });
});
