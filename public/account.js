// Accounts: log in, sign up, saved document sets and past questions. The rest of the app works without any of it.
const $ = id => document.getElementById(id);
const send = async (path, method = 'GET', body) => {
  const res = await fetch(path, { method, headers: method === 'GET' ? {} : { 'content-type': 'application/json', 'x-footnote': '1' }, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({})); if (!res.ok) throw Object.assign(new Error(data.message || 'Something went wrong. Try again.'), { status: res.status }); return data;
};
export const account = { on: false, user: null };
let hooks = {}, mode = 'login';

const paint = () => {
  const b = $('me'); b.hidden = !account.on; b.textContent = account.user ? account.user.name.split(' ')[0] : 'Log in'; b.classList.toggle('in', Boolean(account.user));
  $('privacy').textContent = account.user
    ? 'Saved to your account until you delete it. Files are stored as text and only you can open them. Don’t upload anything confidential to a demo.'
    : 'Held in server memory for up to an hour under a private id, and never written to disk. If the server restarts, your browser sends the text again to rebuild the index. Don’t upload anything confidential to a public demo.';
};
const form = () => {
  const signup = mode === 'signup', lost = mode === 'recover'; $('acct-code').hidden = true; $('acct-in').hidden = Boolean(account.user); $('acct-me').hidden = !account.user; $('acctErr').textContent = '';
  $('accth').textContent = account.user ? account.user.name : signup ? 'Create an account' : lost ? 'Get back in' : 'Welcome back';
  $('acctp').textContent = account.user ? account.user.email : lost ? 'Use the recovery code you were given when you signed up, and choose a new password.' : 'Keep your documents and the questions you’ve asked. Asking works without an account too.';
  $('f-name').hidden = !signup; $('a-name').required = signup; $('a-pass').autocomplete = signup || lost ? 'new-password' : 'current-password'; $('a-hint').hidden = !signup && !lost; $('f-code').hidden = !lost; $('a-code').required = lost; $('a-word').textContent = lost ? 'New password' : 'Password'; $('acctLost').hidden = signup || lost;
  $('acctGo').textContent = signup ? 'Create account' : lost ? 'Set password and log in' : 'Log in'; $('acctSwap').textContent = signup ? 'I already have an account' : lost ? 'Back to log in' : 'Create an account';
};
/** Shows a recovery code. It can't be shown again, so the dialog waits for the person to say it's saved. */
const showCode = code => { $('acct-in').hidden = $('acct-me').hidden = true; $('acct-code').hidden = false; $('accth').textContent = 'Your recovery code'; $('acctp').textContent = ''; $('acctErr').textContent = ''; $('codeText').textContent = code; $('codeCopy').textContent = 'Copy the code'; $('codeCopy').focus(); };
const load = async () => {
  if (!account.user) { hooks.onAsked([]); $('saved').hidden = true; return; }
  const [{ sets }, { asked }] = await Promise.all([send('/api/library'), send('/api/history')]); hooks.onAsked(asked); drawSets(sets);
};
const drawSets = sets => {
  $('saved').hidden = !sets.length; const ul = $('sets'); ul.replaceChildren();
  for (const s of sets) {
    const li = document.createElement('li'), open = document.createElement('button'), name = document.createElement('b'), more = document.createElement('span'), del = document.createElement('button');
    open.type = del.type = 'button'; open.className = 'set'; name.textContent = s.name; more.textContent = `${s.files.length} file${s.files.length === 1 ? '' : 's'} · ${new Date(s.created).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`; open.append(name, more);
    open.onclick = async () => { open.disabled = true; try { hooks.onOpen(await send(`/api/library/${s.id}`)); } catch (e) { $('mineErr').textContent = e.message; } finally { open.disabled = false; } };
    del.className = 'x'; del.textContent = '×'; del.setAttribute('aria-label', `Delete ${s.name}`); del.onclick = async () => { if (del.dataset.sure) { await send(`/api/library/${s.id}`, 'DELETE').catch(() => {}); load(); } else { del.dataset.sure = '1'; del.textContent = 'Delete?'; setTimeout(() => { delete del.dataset.sure; del.textContent = '×'; }, 3500); } };
    li.append(open, del); ul.append(li);
  }
};
/** Keeps a set the visitor just indexed. Returns a line to show, or null when signed out. */
account.save = async files => { if (!account.user) return null; try { await send('/api/library', 'POST', { name: files.length === 1 ? files[0].name : `${files[0].name} and ${files.length - 1} more`, files }); await load(); return 'Saved to your account.'; } catch (e) { return e.message; } };
account.remember = a => { if (account.user) send('/api/history', 'POST', a).catch(() => {}); };

export async function initAccount(h) {
  hooks = h; const d = $('acct');
  const signedIn = async user => { account.user = user; paint(); form(); await load().catch(() => {}); };
  $('me').onclick = () => { form(); d.showModal(); (account.user ? $('acctOut') : $(mode === 'signup' ? 'a-name' : 'a-mail')).focus(); };
  d.addEventListener('click', e => { if (e.target === d) d.close(); }); $('acctClose').onclick = () => d.close();
  $('acctSwap').onclick = () => { mode = mode === 'login' ? 'signup' : 'login'; form(); }; $('acctLost').onclick = () => { mode = 'recover'; form(); $('a-mail').focus(); };
  $('codeCopy').onclick = async () => { try { await navigator.clipboard.writeText($('codeText').textContent); $('codeCopy').textContent = 'Copied'; } catch { getSelection().selectAllChildren($('codeText')); $('codeCopy').textContent = 'Selected, now copy it'; } };
  $('codeDone').onclick = () => { $('codeText').textContent = ''; form(); d.close(); };
  $('acct-in').onsubmit = async e => {
    e.preventDefault(); $('acctErr').textContent = ''; $('acctGo').disabled = true;
    try { const { user, recovery } = await send(`/api/account/${mode}`, 'POST', mode === 'recover' ? { email: $('a-mail').value, code: $('a-code').value, next: $('a-pass').value } : { name: $('a-name').value, email: $('a-mail').value, password: $('a-pass').value }); $('a-pass').value = $('a-code').value = ''; mode = 'login'; await signedIn(user); if (recovery) showCode(recovery); else d.close(); }
    catch (x) { $('acctErr').textContent = x.message; } finally { $('acctGo').disabled = false; }
  };
  $('acctOut').onclick = async () => { await send('/api/account/logout', 'POST', {}).catch(() => {}); await signedIn(null); d.close(); };
  $('acct-pass').onsubmit = async e => { e.preventDefault(); try { await send('/api/account/password', 'POST', { current: $('p-now').value, next: $('p-new').value }); e.target.reset(); $('acctErr').textContent = 'Password changed. Other devices were signed out.'; } catch (x) { $('acctErr').textContent = x.message; } };
  $('acct-renew').onsubmit = async e => { e.preventDefault(); try { const { recovery } = await send('/api/account/code', 'POST', { password: $('r-pass').value }); e.target.reset(); showCode(recovery); } catch (x) { $('acctErr').textContent = x.message; } };
  $('acct-del').onsubmit = async e => { e.preventDefault(); try { await send('/api/account', 'DELETE', { password: $('d-pass').value }); e.target.reset(); await signedIn(null); d.close(); } catch (x) { $('acctErr').textContent = x.message; } };
  $('askedClear').onclick = async () => { await send('/api/history', 'DELETE', {}).catch(() => {}); hooks.onAsked([]); };
  try { const a = await send('/api/account'); account.on = a.accounts; await signedIn(a.user); } catch { paint(); }
}
