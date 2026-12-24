import { scrypt, randomBytes, randomUUID, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);
export class AccountError extends Error { constructor(status, code, message) { super(message); this.status = status; this.code = code; } }

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const DUMMY = `scrypt$16384$${'0'.repeat(32)}$${'0'.repeat(64)}`;
const sha = t => createHash('sha256').update(t).digest('hex');
const publicUser = u => (u ? { id: u.id, name: u.name, email: u.email } : null);

/** scrypt with a random salt, stored as "scrypt$N$salt$hash" and compared in constant time. */
export async function hashPassword(password) {
  const salt = randomBytes(16);
  return `scrypt$16384$${salt.toString('hex')}$${(await scryptAsync(password, salt, 32, { N: 16384, r: 8, p: 1 })).toString('hex')}`;
}
export async function verifyPassword(password, stored) {
  const [alg, n, salt, hash] = String(stored).split('$');
  if (alg !== 'scrypt' || !salt || !hash) return false;
  const want = Buffer.from(hash, 'hex'), got = await scryptAsync(String(password ?? ''), Buffer.from(salt, 'hex'), want.length, { N: Number(n), r: 8, p: 1 });
  return timingSafeEqual(got, want);
}

const LETTERS = 'ABCDEFGHJKMNPQRSTVWXYZ23456789';
/** Twenty letters and digits that can't be mistaken for each other: about 98 bits, so it can't be guessed. */
const newCode = () => { let s = ''; while (s.length < 20) for (const b of randomBytes(32)) if (b < 240 && s.length < 20) s += LETTERS[b % 30]; return s.match(/.{5}/g).join('-'); };
const codeHash = c => sha(`recovery|${String(c ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')}`);

/**
 * Accounts and sessions. A session is a random 32-byte token; only its SHA-256 is stored, so a leaked database
 * holds no usable session. Wrong passwords and sign-ups are counted in the store, so the limits hold across servers.
 */
export function createAccounts({ db, now = () => Date.now(), sessionDays = 30, maxFailures = 5, lockMinutes = 15, signupsPerHour = 10 }) {
  const goodPassword = p => { if (typeof p !== 'string' || p.length < 10 || p.length > 200) throw new AccountError(400, 'weak_password', 'Use at least 10 characters for the password.'); return p; };
  const open = async user => {
    const token = randomBytes(32).toString('base64url');
    await db.addSession({ hash: sha(token), user_id: user.id, expires_at: now() + sessionDays * 86400_000 }, now());
    return { token, maxAge: sessionDays * 86400, user: publicUser(user) };
  };
  return {
    async signup({ name, email, password }, ip) {
      const e = String(email ?? '').trim().toLowerCase(), n = String(name ?? '').trim();
      if (!n || n.length > 80) throw new AccountError(400, 'invalid_name', 'Enter your name.');
      if (!EMAIL.test(e)) throw new AccountError(400, 'invalid_email', 'Enter a valid email address.');
      goodPassword(password);
      if (await db.bump(`signup|${ip}`, now(), 3600_000) > signupsPerHour) throw new AccountError(429, 'signup_limited', 'Too many sign-ups from this address. Try again in an hour.');
      const recovery = newCode(), user = await db.addUser({ id: randomUUID(), name: n, email: e, password_hash: await hashPassword(password), recovery_hash: codeHash(recovery) });
      if (!user) throw new AccountError(409, 'email_taken', 'That email already has an account. Log in instead.');
      return { ...await open(user), recovery };
    },
    async login({ email, password }, ip) {
      const e = String(email ?? '').trim().toLowerCase(), key = `login|${e}|${ip}`, anywhere = `login|${e}`, window = lockMinutes * 60_000;
      // A second, higher count for the email from anywhere, because addresses can be faked.
      if (await db.count(key, now(), window) >= maxFailures || await db.count(anywhere, now(), window) >= maxFailures * 10) throw new AccountError(429, 'locked', `Too many wrong tries. Wait ${lockMinutes} minutes, then try again.`);
      const user = await db.userByEmail(e);
      // An unknown email still costs a full check, so the time taken doesn't reveal who has an account.
      if (!await verifyPassword(password, user ? user.password_hash : DUMMY) || !user) { await db.bump(key, now(), window); await db.bump(anywhere, now(), window); throw new AccountError(401, 'bad_credentials', 'That email and password don’t match.'); }
      await db.clear(key);
      return open(user);
    },
    async userFrom(token) {
      if (!token) return null;
      const s = await db.session(sha(token)); if (!s) return null;
      if (s.expires_at <= now()) { await db.dropSession(s.hash); return null; }
      return publicUser(await db.userById(s.user_id));
    },
    async logout(token) { if (token) await db.dropSession(sha(token)); },
    /** Changes the password and signs out every other device. */
    async changePassword(id, { current, next }, token) {
      const user = await db.userById(id);
      if (!user || !await verifyPassword(current, user.password_hash)) throw new AccountError(401, 'bad_credentials', 'Your current password is wrong.');
      await db.setPassword(id, await hashPassword(goodPassword(next)));
      await db.dropSessions(id, sha(token));
    },
    /** The way back in without the password. The code works once: using it sets the password, signs out every device and gives a new code. */
    async recover({ email, code, next }, ip) {
      const e = String(email ?? '').trim().toLowerCase(), key = `login|${e}|${ip}`, anywhere = `login|${e}`, window = lockMinutes * 60_000;
      if (await db.count(key, now(), window) >= maxFailures || await db.count(anywhere, now(), window) >= maxFailures * 10) throw new AccountError(429, 'locked', `Too many wrong tries. Wait ${lockMinutes} minutes, then try again.`);
      goodPassword(next);
      const recovery = newCode(), user = await db.useCode(e, codeHash(code), await hashPassword(next), codeHash(recovery));
      if (!user) { await db.bump(key, now(), window); await db.bump(anywhere, now(), window); throw new AccountError(401, 'bad_code', 'That email and recovery code don’t match.'); }
      await db.dropSessions(user.id, ''); await db.clear(key); await db.clear(anywhere);
      return { ...await open(user), recovery };
    },
    /** A fresh code, for an older account or a lost one. The last code stops working. */
    async renewCode(id, password) {
      const user = await db.userById(id);
      if (!user || !await verifyPassword(password, user.password_hash)) throw new AccountError(401, 'bad_credentials', 'That password is wrong, so your code stays the same.');
      const recovery = newCode(); await db.setCode(id, codeHash(recovery)); return recovery;
    },
    async remove(id, password) {
      const user = await db.userById(id);
      if (!user || !await verifyPassword(password, user.password_hash)) throw new AccountError(401, 'bad_credentials', 'That password is wrong, so nothing was deleted.');
      await db.dropUser(id);
    },
  };
}
