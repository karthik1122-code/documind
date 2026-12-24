import { json } from './respond.mjs';
import { addressOf, databaseDown } from './steady.mjs';
import { accountRoutes } from './routes/account.routes.mjs';
import { askRoutes, traceRoutes } from './routes/ask.routes.mjs';
import { collectionsRoutes } from './routes/collections.routes.mjs';
import { infoRoutes } from './routes/info.routes.mjs';
import { staticRoutes } from './routes/static.routes.mjs';

// Each route returns true when it replied, false to pass the request on.
const ROUTES = [infoRoutes, accountRoutes, collectionsRoutes, traceRoutes, askRoutes, staticRoutes];

/** Builds the request handler used by the local server and by the Vercel functions in api/. */
export function createHandler(deps) {
  return async function handler(req, res) {
    const url = addressOf(req);
    try {
      for (const route of ROUTES) if (await route(req, res, url, deps)) return;
      json(res, 404, { error: 'not_found' });
    } catch (error) {
      const away = databaseDown(error); console.error(away ? `database unavailable: ${error.message}` : error);
      if (away && !res.headersSent) { res.setHeader('retry-after', '5'); return void json(res, 503, { error: 'try_again', message: 'The database is not answering. Try again in a moment.' }); }
      if (!res.headersSent) json(res, 500, { error: 'internal_error' }); else res.end();
    }
  };
}
