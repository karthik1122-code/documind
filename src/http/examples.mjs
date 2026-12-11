// The questions the landing page runs through the real pipeline on every visit (public/landing.js: EX and QS).
// They would use 11 of a visitor's 20 questions a minute before the visitor typed anything, so they are answered
// from an in-memory cache and do not count toward the rate limit. Any other question is limited as before.
export const EXAMPLES = new Set([
  'How do I make part of a route path optional?',
  "How do I turn on all of Express's internal debug logs?",
  'Which Node.js version can run .ts files directly?',
  'What function must a template engine export so res.render can use it?',
  'How do I store user sessions in Redis?',
  'How do I protect against CSRF attacks?',
  'What is the capital of Australia?',
]);

const cache = new Map();
/** The full event list for an example question on the built-in docs, computed once per server instance. */
export async function exampleEvents(pipeline, question) {
  if (!cache.has(question)) cache.set(question, (async () => { const events = []; for await (const e of pipeline.ask(question)) events.push(e); return events; })());
  try { return await cache.get(question); } catch (e) { cache.delete(question); throw e; }
}
