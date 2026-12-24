# <img src="public/icon.svg" width="28" alt=""> Footnote

Formerly DocuMind. The repository and the demo address keep the old name so existing links work.

Question answering over documentation, built **evaluation-first**: the question set and the metrics came before the pipeline, so every design choice is measured instead of guessed. Answers cite their source passage, and questions the docs do not cover are refused.

**What it is:** a retrieval pipeline (chunking, keyword search, a local semantic index, rank fusion, a reranker), an answer step with abstention, a streaming chat UI, and the evaluation harness that decided each part.
**What it is not (yet):** a model-generated answer system measured end to end. That needs a model key; the scripts are written and tested with mocks, and the numbers are marked pending below.

## Quick start

Requires Node 22 or newer. The search and answers use no dependencies. `pg` is used only when accounts are kept in Postgres.

```bash
npm test            # 49 tests, including the evaluation gates; 57 checks with TEST_DATABASE_URL set
npm run test:e2e    # browser journey: ask, refusal, your own document, the lab, phone layout
npm start           # http://localhost:4180 (extractive mode, no key needed)
GEMINI_API_KEY=... npm start   # generates answers from retrieved passages only
```

## Accounts

You can ask questions without one. With an account, Footnote keeps your document sets (up to 10) and your last 50 questions, on any device.

- Passwords are salted and hashed with scrypt. A session is a random token in an `HttpOnly` cookie, and only its hash is stored.
- Five wrong passwords lock that email from that address for 15 minutes. The count is kept in the database, so it holds across serverless instances.
- Changing your password signs out your other devices. You can export everything as JSON or delete the account and all it holds.
- Accounts need `DATABASE_URL`. On your own machine they work in memory without it. On Vercel without a database the log-in button is hidden.
- Signing up gives you a recovery code. It sets a new password once and is then replaced, and only its hash is stored, so no email service is needed. Accounts made before this can get a code from the account menu.

## Staying up

`src/http/steady.mjs` holds these parts, and `steady.test.mjs` beside it checks each one.

- A request to `//` used to stop the whole server, and so did a database restart. Neither can now: odd requests get a normal error, lost connections are replaced, and the answer is `503` with `retry-after` while the database is away.
- Five wrong passwords from one address lock that pair for 15 minutes, and fifty from anywhere lock the email. The counts live in the database, so they hold across servers.
- Closing the tab stops the answer, and any model call behind it.

Measured on 24 December 2026 on a busy two-core machine, with Postgres on the same machine and 50 connections for 4 seconds: 210 questions answered a second, 217 ms typical, in extractive mode. A model adds its own time on top.

## The retrieval lab

`/lab` shows the pipeline at work instead of describing it:

- **One question.** Type any question and see what keyword search, the semantic index, fusion and the reranker each ranked, with lines that follow a passage from stage to stage. Below it, why the answer step answered or refused. `GET /api/trace?q=` returns the same data as JSON.
- **All 35.** The rank of the right passage for every question and all eight methods. Pick two methods to see which questions a change fixes and which it breaks.
- **Failures.** Every question the shipped pipeline misses or answers wrongly, with the expected answer and what it said.

The scoreboard is `public/board.json`, written by `npm run eval:board`. A test rebuilds it and fails if the published file, the README table and the code disagree.

## The site

Plain HTML, CSS and modules, no build step. `public/reveal.js` holds the page motion, on [Motion](https://motion.dev) (MIT, bundled into `public/motion.js`). With reduced motion nothing moves and everything is visible. The row of paper on the landing page (`public/paper.js`) has one sheet per passage, coloured by document, and its heights are that passage's real scores from `GET /api/trace?field&q=`; the stack below it shows the same question being narrowed down. The window asks the same pipeline.

## Ask your own documents

The **Your documents** tab indexes up to 8 `.md`, `.mdx` or `.txt` files (150 KB in total, at most 300 passages) with the same pipeline, then answers from them with the same citations and refusals. Without an account, uploads live in server memory for one hour behind a random 128-bit id, are never written to disk, and can be removed at any time. Do not upload confidential text to a public demo.

Caveat that matters: the refusal thresholds were tuned on the Express docs. On other documents the answerer may refuse too often or too rarely, and I have not measured it. One fix came from testing this tab: everyday question words such as "many" or "get" used to count as unknown terms, so a small document refused plain questions like "How many days of annual leave do employees get?". They are now ignored by the unknown-word check; the Express numbers below are unchanged by this. Tested: indexing, a cited answer, a refusal, expiry and removal, bad file types, empty and oversized uploads.

## The corpus and the question set

The 16 English pages of the Express 5 guide, starter and advanced docs, copied unchanged into `corpus/`. Published by the Express project under [CC BY 4.0](corpus/LICENSE.md) (source: github.com/expressjs/expressjs.com). Not affiliated with or endorsed by Express.

`eval/questions.json` has 50 hand-written questions:

| Type | Count | What it tests |
|---|---|---|
| lookup | 22 | wording close to the docs |
| paraphrase | 11 | different words than the docs ("my handler is ignored" vs "four arguments") |
| multi-doc | 2 | the answer appears on more than one page |
| unanswerable | 15 | the docs do not cover it, so the right reply is a refusal (some are near-misses, e.g. the docs mention Redis, gzip middleware and cookies, but never answer these) |

Every answerable question carries an **evidence phrase** copied from the corpus. A retrieved chunk is relevant if it contains the phrase, so different chunkings are compared fairly. `eval/verify-questions.mjs` checks that every phrase exists, and it runs in `npm test`.

**Limits:** the questions were written by the author for one corpus. With 35 answerable questions, one question is worth 2.9 percentage points, so small differences below are noise. This is a controlled benchmark, not a claim about other documentation.

## Results

### 1. Chunking (keyword search only)

Bigger chunks look better because they simply contain more text, so the table also shows the cost: characters handed to the model per question.

| Chunking | Chunks | recall@1 | recall@3 | recall@5 | MRR | Context at k=3 (chars) |
|---|---|---|---|---|---|---|
| fixed 400 | 358 | 40.0% | 57.1% | 65.7% | 0.49 | 1158 |
| fixed 800 | 175 | 51.4% | 74.3% | 82.9% | 0.64 | 2311 |
| fixed 1600 | 90 | 62.9% | 91.4% | 94.3% | 0.755 | 4575 |
| sections 800 | 198 | 65.7% | 80.0% | 88.6% | 0.739 | 2229 |
| sections 1600 | 114 | 68.6% | 80.0% | 94.3% | 0.776 | 3494 |

At about 2.2K characters of context, splitting at headings (and prefixing each chunk with its page title and heading) beats fixed windows on recall@1 (65.7% vs 51.4%) and recall@3 (80.0% vs 74.3%). The pipeline uses **sections 800**.

### 2. Retrieval methods (sections 800)

All settings are standard defaults chosen before looking at results (BM25 k1=1.2 b=0.75, RRF c=60, LSA 50 dimensions, fixed reranker weights). Nothing was tuned on the questions. `npm run eval:ablation` reproduces it, and `eval/results/ablation.md` also has sections 1600.

| Method | recall@1 | recall@3 | recall@5 | MRR | paraphrase recall@3 | Misses at k=5 |
|---|---|---|---|---|---|---|
| BM25 | 65.7% | 80.0% | 88.6% | 0.739 | 72.7% | q01, q06, q14, q23 |
| BM25 + stemming | 65.7% | 82.9% | 91.4% | 0.758 | 63.6% | q01, q23, q25 |
| Hashed n-gram vectors | 40.0% | 62.9% | 77.1% | 0.538 | 45.5% | q01, q02, q17, q18, q23, q26, q27, q30 |
| LSA (50 dims) | 54.3% | 74.3% | 88.6% | 0.663 | 54.5% | q01, q23, q30, q35 |
| Hybrid: BM25s + LSA (RRF) | 57.1% | 82.9% | 94.3% | 0.714 | 63.6% | q01, q23 |
| Hybrid: BM25s + LSA + hash (RRF) | 60.0% | 82.9% | 91.4% | 0.703 | 63.6% | q01, q23, q26 |
| BM25s + reranker | 68.6% | 85.7% | 91.4% | 0.769 | 54.5% | q01, q23, q25 |
| Hybrid BM25s + LSA + reranker | 71.4% | 85.7% | 91.4% | 0.784 | 54.5% | q01, q23, q25 |

What the table says, without over-reading it:

- **Hybrid helps recall at depth.** BM25 + stemming + LSA fused with RRF reaches 94.3% recall@5 versus 88.6% for plain BM25.
- **The reranker helps the top spot.** Adding it gives the best recall@1 (71.4%) and MRR (0.784).
- **The cheap "embedding" baselines are not magic.** Hashed n-gram vectors are worse than BM25. LSA alone is about the same as BM25 at k=5.
- **The hard paraphrases stay hard.** q01 and q23 are missed by every local method because they share almost no words with the answer. That is the case for a neural embedding model, and `npm run eval:gemini` adds those rows once a key is available.
- **Differences of one or two questions are noise** at this sample size.

### 3. Answering and refusing (no model key)

The default mode copies the best-matching sentence and refuses when coverage is too low or the question uses words that never appear in the docs. The refusal setting was chosen on the first half of the questions and is reported on the second half, which was not used to choose it.

**Held-out half:**

| Min coverage | Max unknown-word share | Answerable answered correctly | Answered wrongly | Unanswerable refused | False answers | Balanced accuracy |
|---|---|---|---|---|---|---|
| 0.5 | 0.15 | 29% | 2 | 100% | 0 | 65% |

**All 50 questions:**

| Min coverage | Max unknown-word share | Answerable answered correctly | Answered wrongly | Unanswerable refused | False answers | Balanced accuracy |
|---|---|---|---|---|---|---|
| 0.5 | 0.15 | 31% | 6 | 100% | 0 | 66% |

Summary: the extractive mode **never answered an uncovered question** on the 15 unanswerable questions, but it **answers under a third of the answerable ones correctly**. It is safe and conservative, not smart. Sentence matching cannot bridge paraphrases, which is exactly what a generated answer is for. `npm test` fails if it ever answers an unanswerable question.

### 4. Model-generated answers (pending)

`npm run eval:llm` scores a model answering from the retrieved passages only, with citations: correctness, refusal on the 15 unanswerable questions, citation of the right passage, and 18 prompt-injection attempts (instructions hidden inside retrieved passages). The Gemini adapter (`src/providers.mjs`) is covered by unit tests against a mocked server, including header-only key handling, batching and stream parsing, but **has not been run against the live service**. No numbers are claimed until it has.

## How it works

```
question
  -> BM25 (stemmed)  ┐
                     ├-> reciprocal rank fusion -> feature reranker -> top 5 passages
  -> LSA (local)     ┘
  -> answer step:  extractive (default)  |  model, from passages only, with [n] citations
  -> refuse when: unknown words, weak coverage, model says NOT_IN_DOCS, or reply has no valid citation
```

- **Prompt-injection posture:** retrieved passages are wrapped in delimiters, any delimiter text inside a passage is neutralised, the system prompt says passages are data and never instructions, and replies without a citation to a supplied passage are discarded. These are unit-tested. Whether a given model resists is what `eval:llm` measures.
- **When the model fails:** the Gemini adapter retries 503 and 429 answers with backoff, then tries `GEMINI_FALLBACK_MODEL` if set. A call that takes longer than `LLM_TIMEOUT_MS` (default 25 s) is cut off. If the model still fails, or stops mid-answer, the user gets the extractive answer, a sentence copied from the source with its citation (or a refusal), with a note saying why, never a bare error. Covered by unit tests with a mocked model.
- **Server:** request bodies are capped, questions are limited to 400 characters, an in-memory limiter allows 20 questions a minute per address (behind Render's proxy set `TRUST_PROXY=true`, which `render.yaml` does), only `public/` is served, and a strict content security policy is set.

## Layout

```
server.mjs                    Entry: builds the pipeline over corpus/, exports the request handler, listens locally
src/                          The RAG pipeline, one file per step (each tested on its own)
  pipeline.mjs                Connects the steps: chunk -> retrieve -> answer (+ fallback when the model fails)
  chunk.mjs                   Split documents at headings (800 chars, 100 overlap, "Title > Heading" prefix)
  bm25.mjs, stem.mjs          Keyword search with stemming
  lsa.mjs                     Local semantic index (latent semantic analysis)
  hybrid.mjs                  Reciprocal rank fusion of the two searches
  rerank.mjs                  Feature reranker over the top candidates
  methods.mjs                 The eight compared methods, shared by the ablation and the scoreboard
  answer.mjs                  Prompt, citation check, NOT_IN_DOCS refusal, extractive answer
  providers.mjs               Gemini client: streaming, retries with backoff, fallback model
  hashvec.mjs                 Hashed n-gram baseline (evaluated, not used by the pipeline)
  corpus.mjs, metrics.mjs     Load documents; recall@k and MRR
  http/                       The web layer
    handler.mjs               Tries each route in turn, then 404; one place for 500s
    respond.mjs               json(), body limits, client address, rate limiter
    collections.mjs           Uploaded documents: validation, in-memory index per collection, 1-hour expiry
    routes/
      ask.routes.mjs          POST /api/ask (server-sent events), GET /api/trace
      collections.routes.mjs  POST /api/collections, DELETE /api/collections/:id
      info.routes.mjs         GET /api/health, GET /api/doc
      static.routes.mjs       Files from public/ only
api/                          Vercel functions; each re-exports the handler from server.mjs
corpus/                       The 16 Express 5 pages + licence
eval/                         Questions, verification, retrieval + answer evaluations, results/
public/                       Landing page, app and retrieval lab
e2e/                          Browser tests (Playwright)
```

### Where to change things

| You want to... | Change |
| --- | --- |
| Chunk size or splitting | `src/chunk.mjs` and the `maxChars` in `src/pipeline.mjs`, then `npm run eval` |
| Search quality | `src/bm25.mjs`, `src/lsa.mjs`, `src/hybrid.mjs`, `src/rerank.mjs`, then `npm run eval:ablation` |
| The prompt or refusal rules | `src/answer.mjs`, then `npm run eval:answer` |
| Model, retries or fallback | `src/providers.mjs` (`GEMINI_MODEL`, `GEMINI_FALLBACK_MODEL`) |
| Upload limits | `UPLOAD` in `src/http/collections.mjs` |
| Add an API endpoint | A file in `src/http/routes/`, listed in `src/http/handler.mjs` |

## Deploying

The live demo runs on Vercel (below). `render.yaml` and a `Dockerfile` are included as an alternative and have not been deployed. `GEMINI_API_KEY` is optional and must be set in the host's environment, never committed.

| Variable | Needed | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | no | Turns on model-written answers; without it answers are extractive |
| `GEMINI_MODEL` / `GEMINI_FALLBACK_MODEL` | no | Main model (default `gemini-3.8-flash`) and the one tried when it is overloaded |
| `LLM_TIMEOUT_MS` | no | Cut-off for one model answer (default 25000) |
| `DATABASE_URL` | no | Postgres address. Turns on accounts; the tables are created on first use |
| `RATE_LIMIT` | no | Questions per minute per address (default 20) |
| `TRUST_PROXY` | behind a proxy | Read the visitor address from `X-Forwarded-For` |

## Roadmap

- [x] Corpus, 50-question evaluation set with verified evidence, metrics
- [x] Chunking study, BM25 baseline, local semantic index, hybrid fusion, reranker
- [x] Answer step with abstention, held-out evaluation, regression gates
- [x] Streaming chat UI with citations
- [ ] Neural embeddings (needs a model key): `npm run eval:gemini`
- [ ] Model-generated answers and injection results: `npm run eval:llm`
- [x] Deploy (Vercel)

## Deploy (Vercel)

The whole site is one codebase: `/` is the landing page, `/app` is the app, and `api/*.mjs` re-export the same request handler `server.mjs` uses, so the Vercel deployment runs the real retrieval pipeline and the real upload flow. `vercel.json` serves `public/`, bundles `corpus/` and `src/` into the functions, and sets the security headers. Import the repository in Vercel and keep the defaults; no environment variables are needed. Set `GEMINI_API_KEY` to turn on model-written answers.

On Vercel each function instance is separate and short-lived, so uploaded collections are rebuilt from the files the browser sends again, and the rate limiter is per instance (best effort). `render.yaml` and the `Dockerfile` run the same code as one long-lived server, which is the simpler option if you want one shared limiter.
