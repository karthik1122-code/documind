/** The parts that keep the server standing: odd requests, a database that goes away, and restarts. */

/** The path and query of a request. Never throws: "//" or a missing path must not be able to stop the server. */
export const addressOf = req => new URL('http://local' + (String(req.url).startsWith('/') ? req.url : '/'));

/** Postgres pool with time limits. Losing an idle connection is reported and replaced; without a listener it would end the process. */
export async function openPool(connectionString, { max = 3, tries = 3, pause = 500 } = {}) {
  const { default: pg } = await import('pg');
  const pool = new pg.Pool({ connectionString, max, connectionTimeoutMillis: 5000, idleTimeoutMillis: 30_000, query_timeout: 15_000 });
  pool.on('error', e => console.error('database connection lost:', e.message));
  // A free database can be asleep when the server starts, so give it a moment before giving up.
  for (let i = 1; ; i++) try { await pool.query('SELECT 1'); return pool; } catch (e) { if (i >= tries) { await pool.end(); throw e; } await new Promise(r => setTimeout(r, pause * i)); }
}

/** True when the database, not the request, was the problem. The visitor can simply try again. */
export const databaseDown = e => /^(08|53|57P)/.test(e?.code ?? '') || ['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', 'EPIPE'].includes(e?.code) || /connection terminated|timeout exceeded when trying to connect/i.test(e?.message ?? '');

/** On a restart or a new release: stop taking requests, finish the ones in progress, close the database, leave. */
export function closeWell(server, end = async () => {}, { signals = ['SIGTERM', 'SIGINT'], limit = 10_000, exit = process.exit } = {}) {
  let going = false;
  const leave = () => { if (going) return; going = true; setTimeout(() => exit(1), limit).unref(); server.close(async () => { try { await end(); } finally { exit(0); } }); server.closeIdleConnections?.(); };
  for (const s of signals) process.on(s, leave);
  return leave;
}
