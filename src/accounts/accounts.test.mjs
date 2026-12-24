import test from 'node:test';
import assert from 'node:assert/strict';
import { createAccounts, verifyPassword } from './auth.mjs';
import { createMemoryStore, createPostgresStore, LIMITS } from './store.mjs';

// The same tests run on both stores. Postgres joins in when TEST_DATABASE_URL is set.
const stores = [['memory', () => createMemoryStore()]];
if (process.env.TEST_DATABASE_URL) stores.push(['postgres', () => createPostgresStore({ connectionString: process.env.TEST_DATABASE_URL })]);
const ada = () => ({ name: 'Ada', email: `ada-${Math.random().toString(36).slice(2)}@example.com`, password: 'correct horse battery' });

for (const [kind, make] of stores) test(`accounts on ${kind}`, async t => {
  const db = make(); let clock = 1e12; const acc = createAccounts({ db, now: () => clock }); t.after(() => db.close?.());
  await t.test('sign up, come back, log out', async () => {
    const who = ada(), a = await acc.signup(who, `ip-${who.email}`); assert.equal((await acc.userFrom(a.token)).name, 'Ada');
    const row = await db.userByEmail(who.email); assert.ok(!row.password_hash.includes(who.password)); assert.ok(await verifyPassword(who.password, row.password_hash));
    assert.equal(await db.session(a.token), null, 'the raw token is never stored');
    await acc.logout(a.token); assert.equal(await acc.userFrom(a.token), null);
    assert.ok((await acc.login({ ...who, email: who.email.toUpperCase() }, 'x')).token, 'capitals in the email do not matter');
    await assert.rejects(acc.signup(who, 'y'), { code: 'email_taken' });
  });
  await t.test('bad input is refused', async () => {
    await assert.rejects(acc.signup({ ...ada(), password: 'short' }, 'a'), { code: 'weak_password' }); await assert.rejects(acc.signup({ ...ada(), email: 'nope' }, 'a'), { code: 'invalid_email' }); await assert.rejects(acc.signup({ ...ada(), name: ' ' }, 'a'), { code: 'invalid_name' });
  });
  await t.test('five wrong passwords lock that email, and the lock ends', async () => {
    const who = ada(); await acc.signup(who, `ip-${who.email}`); for (let i = 0; i < 5; i++) await assert.rejects(acc.login({ ...who, password: 'wrong-password' }, 'z'), { code: 'bad_credentials' });
    await assert.rejects(acc.login(who, 'z'), { code: 'locked' }); clock += 16 * 60_000; assert.ok((await acc.login(who, 'z')).token);
  });
  await t.test('sessions end by themselves', async () => { const who = ada(), a = await acc.signup(who, `ip-${who.email}`); clock += 31 * 86400_000; assert.equal(await acc.userFrom(a.token), null); });
  await t.test('changing the password signs out other devices only', async () => {
    const who = ada(), here = await acc.signup(who, `ip-${who.email}`), there = await acc.login(who, 'q'); await assert.rejects(acc.changePassword(here.user.id, { current: 'wrong', next: 'another long one' }, here.token), { code: 'bad_credentials' });
    await acc.changePassword(here.user.id, { current: who.password, next: 'another long one' }, here.token); assert.ok(await acc.userFrom(here.token)); assert.equal(await acc.userFrom(there.token), null);
  });
  await t.test('a recovery code gets you back in once, and hands over a new one', async () => {
    const who = ada(), a = await acc.signup(who, `r-${who.email}`), there = await acc.login(who, 'q'); assert.match(a.recovery, /^([A-Z2-9]{5}-){3}[A-Z2-9]{5}$/); const row = await db.userByEmail(who.email); assert.ok(!JSON.stringify(row).includes(a.recovery));
    await assert.rejects(acc.recover({ email: who.email, code: a.recovery, next: 'short' }, 'z'), { code: 'weak_password' });
    await assert.rejects(acc.recover({ email: who.email, code: 'AAAAA-AAAAA-AAAAA-AAAAA', next: 'a brand new password' }, 'z'), { code: 'bad_code' });
    await assert.rejects(acc.recover({ email: ada().email, code: a.recovery, next: 'a brand new password' }, 'z'), { code: 'bad_code' });
    const typed = ` ${a.recovery.toLowerCase().replaceAll('-', ' ')} `, all = await Promise.allSettled(Array.from({ length: 4 }, (_, i) => acc.recover({ email: who.email, code: typed, next: `a brand new password ${i}` }, `y${i}`))), won = all.filter(r => r.status === 'fulfilled'); assert.equal(won.length, 1, 'one use, even at the same moment');
    const b = won[0].value; assert.notEqual(b.recovery, a.recovery); assert.equal((await acc.userFrom(b.token)).email, who.email); assert.equal(await acc.userFrom(there.token), null); await assert.rejects(acc.login(who, 'q2'), { code: 'bad_credentials' });
    await assert.rejects(acc.renewCode(b.user.id, 'wrong'), { code: 'bad_credentials' }); const next = `a brand new password ${all.indexOf(won[0])}`, c = await acc.renewCode(b.user.id, next); await assert.rejects(acc.recover({ email: who.email, code: b.recovery, next }, 'y9'), { code: 'bad_code' }); assert.ok((await acc.recover({ email: who.email, code: c, next }, 'y9')).token);
  });
  await t.test('guessing recovery codes locks that email', async () => {
    const who = ada(), a = await acc.signup(who, `g-${who.email}`); for (let i = 0; i < 5; i++) await assert.rejects(acc.recover({ email: who.email, code: `guess ${i}`, next: 'a brand new password' }, 'w'), { code: 'bad_code' });
    await assert.rejects(acc.recover({ email: who.email, code: a.recovery, next: 'a brand new password' }, 'w'), { code: 'locked' }); clock += 16 * 60_000; assert.ok((await acc.recover({ email: who.email, code: a.recovery, next: 'a brand new password' }, 'w')).token);
  });
  await t.test('sets and questions belong to one person, and stop at their limits', async () => {
    const a = await acc.signup(ada(), `1${Math.random()}`), b = await acc.signup(ada(), `2${Math.random()}`), files = [{ name: 'x.md', text: 'hello' }];
    const s = await db.addSet(a.user.id, 'Mine', files); assert.deepEqual((await db.getSet(a.user.id, s.id)).files, files); assert.equal(await db.getSet(b.user.id, s.id), null); await db.dropSet(b.user.id, s.id); assert.ok(await db.getSet(a.user.id, s.id));
    for (let i = 1; i < LIMITS.sets; i++) await db.addSet(a.user.id, `n${i}`, files); assert.equal(await db.addSet(a.user.id, 'one too many', files), null);
    for (let i = 0; i < LIMITS.history + 3; i++) await db.addAsked(a.user.id, { question: `q${i}`, answer: '', refused: false, place: 'docs' }); const list = await db.listAsked(a.user.id); assert.equal(list.length, LIMITS.history); assert.equal(list[0].question, `q${LIMITS.history + 2}`); assert.equal((await db.listAsked(b.user.id)).length, 0);
  });
  await t.test('deleting an account takes everything with it', async () => {
    const who = ada(), a = await acc.signup(who, `3${Math.random()}`); await db.addSet(a.user.id, 'Mine', [{ name: 'x.md', text: 'hello' }]); await assert.rejects(acc.remove(a.user.id, 'wrong'), { code: 'bad_credentials' }); await acc.remove(a.user.id, who.password); assert.equal(await acc.userFrom(a.token), null); assert.equal((await db.listSets(a.user.id)).length, 0); await assert.rejects(acc.login(who, 'w'), { code: 'bad_credentials' });
  });
});
