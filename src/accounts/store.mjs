import { randomUUID } from 'node:crypto';
import { openPool } from '../http/steady.mjs';

export const LIMITS = { sets: 10, history: 50 };
const setHead = s => ({ id: s.id, name: s.name, files: s.files.map(f => f.name), created: s.created });

/** Accounts in memory: for tests and for running on your own machine. Nothing survives a restart. */
export function createMemoryStore() {
  const users = new Map(), sessions = new Map(), sets = new Map(), asked = new Map(), tries = new Map();
  const live = (key, now, window) => { const t = tries.get(key); return t && now - t.since < window ? t : null; };
  return {
    kind: 'memory',
    async addUser(u) { for (const x of users.values()) if (x.email === u.email) return null; users.set(u.id, { ...u }); return { ...u }; },
    async userByEmail(email) { for (const x of users.values()) if (x.email === email) return { ...x }; return null; },
    async userById(id) { const x = users.get(id); return x ? { ...x } : null; },
    async setPassword(id, hash) { users.get(id).password_hash = hash; },
    async setCode(id, hash) { users.get(id).recovery_hash = hash; },
    async useCode(email, code, password, nextCode) { for (const x of users.values()) if (x.email === email && x.recovery_hash === code) { x.password_hash = password; x.recovery_hash = nextCode; return { ...x }; } return null; },
    async dropUser(id) { users.delete(id); sets.delete(id); asked.delete(id); for (const [k, s] of sessions) if (s.user_id === id) sessions.delete(k); },
    async addSession(s) { sessions.set(s.hash, s); },
    async session(hash) { return sessions.get(hash) ?? null; },
    async dropSession(hash) { sessions.delete(hash); },
    async dropSessions(id, keep) { for (const [k, s] of sessions) if (s.user_id === id && k !== keep) sessions.delete(k); },
    async count(key, now, window) { return live(key, now, window)?.n ?? 0; },
    async bump(key, now, window) { const t = live(key, now, window) ?? { n: 0, since: now }; t.n++; tries.set(key, t); return t.n; },
    async clear(key) { tries.delete(key); },
    async listSets(id) { return (sets.get(id) ?? []).map(setHead).reverse(); },
    async getSet(id, setId) { return (sets.get(id) ?? []).find(s => s.id === setId) ?? null; },
    async addSet(id, name, files) { const l = sets.get(id) ?? []; if (l.length >= LIMITS.sets) return null; const s = { id: randomUUID(), name, files, created: new Date().toISOString() }; l.push(s); sets.set(id, l); return setHead(s); },
    async dropSet(id, setId) { sets.set(id, (sets.get(id) ?? []).filter(s => s.id !== setId)); },
    async listAsked(id) { return [...(asked.get(id) ?? [])].reverse(); },
    async addAsked(id, a) { asked.set(id, [...(asked.get(id) ?? []), { ...a, at: new Date().toISOString() }].slice(-LIMITS.history)); },
    async clearAsked(id) { asked.delete(id); },
  };
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS fn_users (id uuid PRIMARY KEY, name text NOT NULL, email text NOT NULL UNIQUE, password_hash text NOT NULL, created timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS fn_sessions (hash text PRIMARY KEY, user_id uuid NOT NULL REFERENCES fn_users(id) ON DELETE CASCADE, expires_at bigint NOT NULL);
CREATE TABLE IF NOT EXISTS fn_sets (id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES fn_users(id) ON DELETE CASCADE, name text NOT NULL, files jsonb NOT NULL, created timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS fn_asked (id bigserial PRIMARY KEY, user_id uuid NOT NULL REFERENCES fn_users(id) ON DELETE CASCADE, question text NOT NULL, answer text NOT NULL, refused boolean NOT NULL, place text NOT NULL, at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS fn_tries (key text PRIMARY KEY, n integer NOT NULL, since bigint NOT NULL);
ALTER TABLE fn_users ADD COLUMN IF NOT EXISTS recovery_hash text;
CREATE INDEX IF NOT EXISTS fn_sets_user ON fn_sets (user_id);
CREATE INDEX IF NOT EXISTS fn_asked_user ON fn_asked (user_id, id DESC);`;

/** The same accounts in Postgres. The tables are made on first use, so a new database needs no setup. */
export function createPostgresStore({ connectionString, pool: given }) {
  let ready;
  const start = async () => { const pool = given ?? await openPool(connectionString); await pool.query(SCHEMA); return pool; };
  const q = async (text, values) => { ready ??= start().catch(e => { ready = undefined; throw e; }); return (await (await ready).query(text, values)).rows; };
  const isId = s => /^[0-9a-f-]{36}$/.test(String(s)), row = s => s && { ...s, created: new Date(s.created).toISOString() };
  return {
    kind: 'postgres',
    async addUser(u) { return (await q('INSERT INTO fn_users (id,name,email,password_hash,recovery_hash) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (email) DO NOTHING RETURNING *', [u.id, u.name, u.email, u.password_hash, u.recovery_hash ?? null]))[0] ?? null; },
    async userByEmail(email) { return (await q('SELECT * FROM fn_users WHERE email=$1', [email]))[0] ?? null; },
    async userById(id) { return (await q('SELECT * FROM fn_users WHERE id=$1', [id]))[0] ?? null; },
    async setCode(id, hash) { await q('UPDATE fn_users SET recovery_hash=$2 WHERE id=$1', [id, hash]); },
    /** Checks the code and replaces it in one step, so the same code can't be used twice at the same moment. */
    async useCode(email, code, password, nextCode) { return (await q('UPDATE fn_users SET password_hash=$3, recovery_hash=$4 WHERE email=$1 AND recovery_hash=$2 RETURNING *', [email, code, password, nextCode]))[0] ?? null; },
    async setPassword(id, hash) { await q('UPDATE fn_users SET password_hash=$2 WHERE id=$1', [id, hash]); },
    async dropUser(id) { await q('DELETE FROM fn_users WHERE id=$1', [id]); },
    async addSession(s, now) { await q('DELETE FROM fn_sessions WHERE expires_at < $1', [now]); await q('DELETE FROM fn_tries WHERE since < $1', [now - 86400_000]); await q('INSERT INTO fn_sessions (hash,user_id,expires_at) VALUES ($1,$2,$3)', [s.hash, s.user_id, s.expires_at]); },
    async session(hash) { const s = (await q('SELECT * FROM fn_sessions WHERE hash=$1', [hash]))[0]; return s ? { ...s, expires_at: Number(s.expires_at) } : null; },
    async dropSession(hash) { await q('DELETE FROM fn_sessions WHERE hash=$1', [hash]); },
    async dropSessions(id, keep) { await q('DELETE FROM fn_sessions WHERE user_id=$1 AND hash<>$2', [id, keep]); },
    async count(key, now, window) { return (await q('SELECT n FROM fn_tries WHERE key=$1 AND since > $2', [key, now - window]))[0]?.n ?? 0; },
    async bump(key, now, window) { return (await q('INSERT INTO fn_tries (key,n,since) VALUES ($1,1,$2) ON CONFLICT (key) DO UPDATE SET n = CASE WHEN fn_tries.since > $3 THEN fn_tries.n + 1 ELSE 1 END, since = CASE WHEN fn_tries.since > $3 THEN fn_tries.since ELSE $2 END RETURNING n', [key, now, now - window]))[0].n; },
    async clear(key) { await q('DELETE FROM fn_tries WHERE key=$1', [key]); },
    async listSets(id) { return (await q('SELECT * FROM fn_sets WHERE user_id=$1 ORDER BY created DESC', [id])).map(s => setHead(row(s))); },
    async getSet(id, setId) { return isId(setId) ? row((await q('SELECT * FROM fn_sets WHERE user_id=$1 AND id=$2', [id, setId]))[0]) ?? null : null; },
    async addSet(id, name, files) { const r = await q('INSERT INTO fn_sets (id,user_id,name,files) SELECT $1,$2,$3,$4 WHERE (SELECT count(*) FROM fn_sets WHERE user_id=$2) < $5 RETURNING *', [randomUUID(), id, name, JSON.stringify(files), LIMITS.sets]); return r[0] ? setHead(row(r[0])) : null; },
    async dropSet(id, setId) { if (isId(setId)) await q('DELETE FROM fn_sets WHERE user_id=$1 AND id=$2', [id, setId]); },
    async listAsked(id) { return (await q('SELECT question,answer,refused,place,at FROM fn_asked WHERE user_id=$1 ORDER BY id DESC LIMIT $2', [id, LIMITS.history])).map(a => ({ ...a, at: new Date(a.at).toISOString() })); },
    async addAsked(id, a) { await q('INSERT INTO fn_asked (user_id,question,answer,refused,place) VALUES ($1,$2,$3,$4,$5)', [id, a.question, a.answer, a.refused, a.place]); await q('DELETE FROM fn_asked WHERE user_id=$1 AND id NOT IN (SELECT id FROM fn_asked WHERE user_id=$1 ORDER BY id DESC LIMIT $2)', [id, LIMITS.history]); },
    async clearAsked(id) { await q('DELETE FROM fn_asked WHERE user_id=$1', [id]); },
    async close() { if (ready) await (await ready).end(); },
  };
}
