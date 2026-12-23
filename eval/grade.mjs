import { containsEvidence } from '../src/answer.mjs';
import { tokenize } from '../src/bm25.mjs';

const f1 = (a, b) => { const A = tokenize(a, { stemming: true }), B = tokenize(b, { stemming: true }); if (!A.length || !B.length) return 0; const bag = new Map(); for (const t of B) bag.set(t, (bag.get(t) || 0) + 1); let hit = 0; for (const t of A) if (bag.get(t) > 0) { hit += 1; bag.set(t, bag.get(t) - 1); } if (!hit) return 0; const p = hit / A.length, r = hit / B.length; return 2 * p * r / (p + r); };

/** An answer counts as correct if it contains the evidence phrase, or overlaps the reference answer enough. */
export const isCorrect = (a, q) => containsEvidence(a.text, q.evidence) || f1(a.text, q.answer) >= 0.4;
