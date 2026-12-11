# What changed on the flagship-polish branch, and how to explain it

Four changes. For each: what it is, why, and the questions an interviewer is likely to ask.

## 1. Landing-page examples no longer use up the visitor's rate limit (a real bug)

**What was wrong.** The server allows 20 questions a minute per visitor (`src/http/respond.mjs`, `limited()`). The landing page runs its live demo by sending real questions to `/api/ask`: 7 for the scrolling marquee, 2 for the story section and 2 for the typed demo. That is 11 questions on every visit, before the visitor types anything. Open the landing page twice, or open it and then ask 10 questions in the app, and the visitor gets "too many requests" for their own questions.

**How I found it.** While screenshotting the app after opening the landing page, the browser console showed `429 Too Many Requests` on questions I had typed.

**The fix.** `src/http/examples.mjs` holds the fixed list of landing-page questions. In `src/http/routes/ask.routes.mjs`, if a request asks one of those exact questions on the built-in docs, the server answers it from an in-memory cache (computed once per server instance) and does not count it. Every other question goes through the limiter exactly as before.

**Tests.** `src/http/examples.test.mjs` checks two things:
- every question in `public/landing.js` is in the cached list, so the two can't drift apart;
- with the limit set to 2, the example questions can be asked 28 times without a 429, while a typed question still gets `200, 200, 429`.

The old limiter test in `server.test.mjs` used a landing question, so it now uses "How do I serve static files?".

**Likely questions.**
- *Why not just raise the limit?* That would also raise it for scripted abuse of real questions. The examples are a fixed, known list, so caching them costs nothing and keeps the limit meaningful.
- *Can someone abuse the exemption?* They only ever get the same 7 cached answers, with no pipeline work after the first request.
- *Trade-off:* the limiter check now happens after the request body is read, because the server needs the question to know if it is an example. Bodies are already capped in size, so this is cheap.

## 2. A retrieval regression gate in `npm test`

**What it is.** `eval/retrieval-gate.test.mjs` builds the shipped pipeline and runs the 35 answerable questions. It fails if fewer than 25 have the right passage at rank 1, or fewer than 32 have it in the top 5. Those are the current measured counts (71.4% and 91.4%).

**Why.** Before this, CI printed the retrieval numbers but never failed on them. Someone could change chunking or weights, make retrieval worse, and still get a green build. Now a drop of even one question fails CI.

**Proof it works.** I temporarily removed the reranker from `src/pipeline.mjs`. The gate failed with "rank-1 hits fell to 20 of 35". Then I put it back.

**CI.** `.github/workflows/test.yml` now runs `npm ci` before the tests (it used to install afterwards) and caches npm.

**Likely question.** *Isn't a hard floor brittle?* It's meant to be strict. If a change genuinely improves the system but moves one question, you update the floor in the same commit, with the new numbers. That makes every retrieval change explicit.

## 3. Query expansion experiment, honestly reported as not helping

**What I tried.** Pseudo-relevance feedback, RM3 style (`src/prf.mjs`):
1. Search once.
2. Treat the top 10 passages as relevant.
3. Weight each word in them by how often it appears, times how highly that passage ranked.
4. Add the 10 strongest words to the query at half weight.
5. Search again.

The settings (10 passages, 10 words, 0.5) are the common defaults, fixed before I looked at any results.

**How it was judged.** On the dev half only (even-numbered questions, the same split already used to pick the refusal threshold), compared with the shipped pipeline. The rule: adopt only if it beats the pipeline on dev by more than one question, because one question is 5.6 points there.

**Result.** Nothing passed:
- Feedback alone gained one question at recall@3 on dev.
- Mixing it into the pipeline lost one question at recall@1 on dev.
- On the held-out half, feedback alone lost two questions at recall@1.

So the pipeline is unchanged. The experiment stays in the repo (`npm run eval:experiments`, results in `eval/results/experiments.md`), with unit tests for the feedback code.

**Something worth saying out loud.** The same pipeline scores 55.6% recall@1 on the dev half and 88.2% on the test half. With 17 or 18 questions per half, that gap is sampling noise. It's the reason I don't trust one-question gains, and the reason the next real step is more questions, not more tuning.

**Likely questions.**
- *Why did feedback not help?* The misses are paraphrases like q01 and q23, which share almost no words with the right passage. Feedback adds words from the passages the first search found. If the first search missed, feedback amplifies the wrong passages. Bridging paraphrases needs a model that knows synonyms (neural embeddings), which is what `npm run eval:gemini` is for.
- *Why keep failed code?* So the result can be reproduced and checked, and nobody tries the same idea again blind.

## 4. README rewritten for a first-time reader

The top of the README now fits on one screen. It has:
- what DocuMind does;
- the live demo link and a screenshot;
- a results table with exact numbers and the command that produces each;
- the honest limits;
- one command that reproduces everything in about half a minute on a laptop.

Further down there is a new section on the query-expansion experiment, and a Mermaid diagram of the pipeline in place of the text sketch.

All numbers in it come from running the repo's own scripts on this branch:
- `npm test`: 41 tests passing
- `npm run eval`
- `npm run eval:ablation`
- `npm run eval:experiments`
- `npm run test:e2e`: 3 browser tests passing
