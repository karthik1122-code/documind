import { json, readJson, clientIp, limited, securityHeaders } from '../respond.mjs';
import { UPLOAD, checkFiles } from '../collections.mjs';
import { AccountError } from '../../accounts/auth.mjs';
import { LIMITS } from '../../accounts/store.mjs';

const COOKIE = 'footnote_session';
const tokenOf = req => /(?:^|;\s*)footnote_session=([\w-]{43})(?:;|$)/.exec(req.headers.cookie || '')?.[1] ?? null;
const secure = req => Boolean(process.env.VERCEL) || req.headers['x-forwarded-proto'] === 'https';
const setCookie = (req, res, token, maxAge) => res.setHeader('set-cookie', `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure(req) ? '; Secure' : ''}`);

/** Accounts, saved document sets and past questions. Off when there is no database to keep them in. */
export async function accountRoutes(req, res, url, { accounts, store, collections }) {
  const m = /^\/api\/(account|library|history)(?:\/([\w-]{1,40}))?$/.exec(url.pathname); if (!m) return false;
  const [, area, part] = m, at = `${req.method} ${area}`;
  if (!accounts) return at === 'GET account' && !part ? json(res, 200, { accounts: false, user: null }) : json(res, 404, { error: 'accounts_off' });
  // Another site can't add this header without asking first, so it can't act with your cookie.
  if (req.method !== 'GET' && req.headers['x-footnote'] !== '1') return json(res, 403, { error: 'forbidden' });
  try {
    if (at === 'GET account' && !part) return json(res, 200, { accounts: true, user: await accounts.userFrom(tokenOf(req)) });
    if (req.method !== 'GET' && limited(clientIp(req))) return json(res, 429, { error: 'rate_limited', message: 'That was a lot at once. Wait a few seconds.' });
    let body = {}; if (req.method === 'POST' || req.method === 'DELETE') { const r = await readJson(req, area === 'library' ? UPLOAD.maxBody : undefined); if (r.error) return json(res, r.status, { error: r.error, message: 'That request was too large or not valid.' }); body = r.body ?? {}; }

    if (at === 'POST account' && (part === 'signup' || part === 'login' || part === 'recover')) { const s = await accounts[part](body, clientIp(req)); setCookie(req, res, s.token, s.maxAge); return json(res, part === 'signup' ? 201 : 200, { user: s.user, recovery: s.recovery }); }
    if (at === 'POST account' && part === 'logout') { await accounts.logout(tokenOf(req)); setCookie(req, res, '', 0); return json(res, 200, { ok: true }); }

    const token = tokenOf(req), user = await accounts.userFrom(token); if (!user) return json(res, 401, { error: 'signed_out', message: 'Log in first.' });
    if (at === 'POST account' && part === 'password') { await accounts.changePassword(user.id, body, token); return json(res, 200, { ok: true }); }
    if (at === 'POST account' && part === 'code') return json(res, 200, { recovery: await accounts.renewCode(user.id, body.password) });
    if (at === 'DELETE account' && !part) { await accounts.remove(user.id, body.password); setCookie(req, res, '', 0); return json(res, 200, { ok: true }); }
    if (at === 'GET account' && part === 'export') {
      const sets = []; for (const s of await store.listSets(user.id)) sets.push(await store.getSet(user.id, s.id));
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'content-disposition': 'attachment; filename="footnote-export.json"', 'cache-control': 'no-store', ...securityHeaders }); res.end(JSON.stringify({ user, sets, questions: await store.listAsked(user.id) }, null, 2)); return true;
    }

    if (at === 'GET library' && !part) return json(res, 200, { sets: await store.listSets(user.id), most: LIMITS.sets });
    if (at === 'POST library' && !part) {
      const checked = checkFiles(Array.isArray(body.files) ? body.files : []); if (checked.error) return json(res, checked.status, checked.error);
      const files = checked.docs.map(d => ({ name: d.file, text: d.text })), name = String(body.name ?? '').trim().slice(0, 80) || files[0].name;
      const set = await store.addSet(user.id, name, files); return set ? json(res, 201, { set }) : json(res, 409, { error: 'library_full', message: `You can keep ${LIMITS.sets} sets. Remove one to save another.` });
    }
    if (at === 'GET library') {
      const set = await store.getSet(user.id, part); if (!set) return json(res, 404, { error: 'not_found', message: 'That set is gone.' });
      const { id, pipeline } = collections.create(set.files.map(f => ({ file: f.name, text: f.text }))); return json(res, 200, { set: { id: set.id, name: set.name }, files: set.files, collection: id, docs: pipeline.docs, chunks: pipeline.chunkCount });
    }
    if (at === 'DELETE library' && part) { await store.dropSet(user.id, part); return json(res, 200, { ok: true }); }

    if (at === 'GET history' && !part) return json(res, 200, { asked: await store.listAsked(user.id) });
    if (at === 'POST history' && !part) { const t = (v, n) => String(v ?? '').trim().slice(0, n); if (!t(body.question, 400)) return json(res, 400, { error: 'invalid_question' }); await store.addAsked(user.id, { question: t(body.question, 400), answer: t(body.answer, 2000), refused: Boolean(body.refused), place: t(body.place, 80) || 'Express 5 docs' }); return json(res, 201, { ok: true }); }
    if (at === 'DELETE history' && !part) { await store.clearAsked(user.id); return json(res, 200, { ok: true }); }
    return json(res, 404, { error: 'not_found' });
  } catch (e) { if (e instanceof AccountError) return json(res, e.status, { error: e.code, message: e.message }); throw e; }
}
