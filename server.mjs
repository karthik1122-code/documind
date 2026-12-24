import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { createPipeline } from './src/pipeline.mjs';
import { createGemini } from './src/providers.mjs';
import { createCollectionStore } from './src/http/collections.mjs';
import { createHandler } from './src/http/handler.mjs';
import { createAccounts } from './src/accounts/auth.mjs';
import { createMemoryStore, createPostgresStore } from './src/accounts/store.mjs';
import { closeWell } from './src/http/steady.mjs';

// Entry point: build the RAG pipeline over corpus/, then serve it. Request logic lives in src/http.
// Without GEMINI_API_KEY, answers are extractive (a cited sentence copied from the source).
const port = Number(process.env.PORT || 4180);
const llm = process.env.GEMINI_API_KEY ? createGemini() : null;
const pipeline = createPipeline({ corpusDir: new URL('./corpus', import.meta.url).pathname, llm });
const collections = createCollectionStore({ llm });

// Accounts need somewhere to live: Postgres when DATABASE_URL is set, memory on your own machine, and none on
// serverless hosting without a database, where every request can reach a different, empty server.
const store = process.env.ACCOUNTS === 'off' ? null : process.env.DATABASE_URL ? createPostgresStore({ connectionString: process.env.DATABASE_URL }) : process.env.VERCEL ? null : createMemoryStore();
const accounts = store && createAccounts({ db: store });

export const handler = createHandler({ pipeline, collections, llm, store, accounts });

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const server = createServer(handler); server.requestTimeout = 60_000; server.headersTimeout = 15_000; closeWell(server, () => store?.close?.());
  server.listen(port, () => console.log(`Footnote ready at http://localhost:${port} (${pipeline.mode})`));
}
