// End-to-end smoke check against an already-running copy (used for the local Cloudflare Workers
// runtime: `npx wrangler dev --local`). Creates a throwaway sample account.
//   BASE=http://127.0.0.1:8799 SETUP_CODE=... node tests/worker-smoke.mjs
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';

const base = process.env.BASE, setupCode = process.env.SETUP_CODE;
const name = 'smoke-' + randomBytes(4).toString('hex');
const password = 'correct horse battery';
const json = { 'content-type': 'application/json', 'x-quiet': '1' };
const cookieOf = res => res.headers.getSetCookie()[0].split(';')[0];

let res = await fetch(base + '/');
assert.equal(res.status, 200);
assert.match(res.headers.get('content-security-policy') || '', /default-src 'none'/);
for (const file of ['/app.js', '/sw.js', '/manifest.webmanifest', '/icons/icon-192.png', '/fonts/bricolage-grotesque-latin.woff2']) assert.equal((await fetch(base + file)).status, 200, file);

res = await fetch(base + '/api/signup', { method: 'POST', headers: json, body: JSON.stringify({ username: name, password, setupCode }) });
assert.equal(res.status, 201);
const phone = cookieOf(res);
res = await fetch(base + '/api/login', { method: 'POST', headers: json, body: JSON.stringify({ username: name, password }) });
const tablet = cookieOf(res);
assert.equal((await fetch(base + '/api/login', { method: 'POST', headers: json, body: JSON.stringify({ username: name, password: 'wrong wrong wrong' }) })).status, 401);

const state = async cookie => (await fetch(base + '/api/state', { headers: { cookie } })).json();
const list = (await state(phone)).doc.lists[0];
const itemId = randomUUID();
res = await fetch(base + '/api/ops', { method: 'POST', headers: { ...json, cookie: phone }, body: JSON.stringify({ ops: [{ opId: randomUUID(), op: { type: 'add_item', listId: list.id, id: itemId, text: 'Buy stamps', top: true } }] }) });
assert.equal((await res.json()).results[0].ok, true);
assert.deepEqual((await state(tablet)).doc.lists[0].tasks.map(t => t.text), ['Buy stamps']);
assert.equal((await fetch(base + '/api/state')).status, 401);
// sync names the account it holds: asked for someone else's lists, this session is refused and nothing is changed
res = await fetch(base + '/api/state', { headers: { cookie: phone, 'x-quiet-user': 'someone-else' } });
assert.deepEqual([res.status, (await res.json()).otherAccount], [401, true]);
res = await fetch(base + '/api/ops', { method: 'POST', headers: { ...json, cookie: phone, 'x-quiet-user': 'someone-else' }, body: JSON.stringify({ ops: [{ opId: randomUUID(), op: { type: 'add_item', listId: list.id, id: randomUUID(), text: 'Not for this account' } }] }) });
assert.equal(res.status, 401);
assert.equal((await fetch(base + '/api/state', { headers: { cookie: phone, 'x-quiet-user': name } })).status, 200);
assert.deepEqual((await state(phone)).doc.lists[0].tasks.map(t => t.text), ['Buy stamps']);

assert.equal((await fetch(base + '/mcp', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status, 401);
const redirectUri = 'https://assistant.example/callback';
const reg = await (await fetch(base + '/oauth/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_name: 'Smoke Assistant', redirect_uris: [redirectUri] }) })).json();
const verifier = randomBytes(32).toString('base64url');
const params = { response_type: 'code', client_id: reg.client_id, redirect_uri: redirectUri, code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256', state: 's', resource: base + '/mcp' };
const consent = await (await fetch(base + '/oauth/authorize?' + new URLSearchParams(params), { headers: { cookie: phone } })).text();
const csrf = consent.match(/name="csrf" value="([0-9a-f]+)"/)[1];
res = await fetch(base + '/oauth/authorize', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded', origin: new URL(base).origin, cookie: phone }, body: new URLSearchParams({ ...params, csrf, decision: 'allow', allow_write: '1' }) });
const code = new URL(res.headers.get('location')).searchParams.get('code');
const tokens = await (await fetch(base + '/oauth/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'authorization_code', code, client_id: reg.client_id, redirect_uri: redirectUri, code_verifier: verifier }) })).json();
const call = async (toolName, args) => (await (await fetch(base + '/mcp', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${tokens.access_token}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: toolName, arguments: args } }) })).json()).result;
assert.equal((await call('list_lists', {})).structuredContent.lists[0].open, 1);
const added = (await call('add_task', { list_id: list.id, text: 'From the assistant' })).structuredContent.added;
await call('edit_task', { list_id: list.id, task_id: added.id, text: 'From the assistant, edited' });
await call('complete_task', { list_id: list.id, task_id: itemId });
assert.deepEqual((await state(tablet)).doc.lists[0].tasks.map(t => [t.text, t.done]), [['From the assistant, edited', false], ['Buy stamps', true]]);

// steps, suggestions and sharing in this runtime (the sharing table is created on first use if the database predates it)
const post = (cookie, path, body) => fetch(base + path, { method: 'POST', headers: { ...json, cookie }, body: JSON.stringify(body) });
const ops = async (cookie, ...list) => (await (await post(cookie, '/api/ops', { ops: list.map(op => ({ opId: randomUUID(), op })) })).json()).results;
const stepId = randomUUID();
assert.equal((await ops(phone, { type: 'add_step', listId: list.id, itemId: added.id, id: stepId, text: 'A first step' }))[0].ok, true);
assert.deepEqual((await call('get_list', { list_id: list.id })).structuredContent.tasks.find(t => t.id === added.id).steps.map(s => s.text), ['A first step']);
const extra = (await call('add_task', { list_id: list.id, text: 'from the assistant, edited' })).structuredContent.added;
const suggested = await call('suggest_tidy_up', { list_id: list.id, merges: [{ keep_task_id: added.id, duplicate_task_ids: [extra.id], reason: 'Same task' }] });
assert.equal(suggested.structuredContent.queued, 1);
let doc = (await state(phone)).doc;
assert.equal(doc.proposals.length, 1);
assert.equal(doc.lists[0].tasks.length, 3, 'suggesting changed nothing');
assert.equal((await ops(phone, { type: 'resolve_proposal', proposalId: doc.proposals[0].id, accept: true }))[0].ok, true);
doc = (await state(tablet)).doc;
assert.equal(doc.lists[0].tasks.length, 2);
assert.equal('proposals' in doc, false);

const sharedId = randomUUID(), privateId = randomUUID();
await ops(phone, { type: 'add_list', id: sharedId, name: 'Shared sample', color: 'teal' }, { type: 'add_list', id: privateId, name: 'Private sample', color: 'rose' });
res = await post(phone, '/api/shares', { listId: sharedId });
assert.equal(res.status, 201);
const invite = await res.json();
assert.equal((await (await fetch(base + '/api/invites/' + invite.code)).json()).listName, 'Shared sample');
const guestName = 'smoke-guest-' + randomBytes(4).toString('hex');
res = await fetch(base + '/api/signup', { method: 'POST', headers: json, body: JSON.stringify({ username: guestName, password, inviteCode: invite.code }) });
assert.equal(res.status, 201);
const guest = cookieOf(res);
assert.deepEqual((await state(guest)).doc.lists.map(l => l.name).filter(n => /sample/.test(n)), ['Shared sample'], 'the guest gets the shared list and not the private one');
const guestTask = randomUUID();
assert.equal((await ops(guest, { type: 'add_item', listId: sharedId, id: guestTask, text: 'From the guest', top: true }))[0].ok, true);
assert.deepEqual((await state(phone)).doc.lists.find(l => l.id === sharedId).tasks.map(t => t.text), ['From the guest']);
assert.equal((await ops(guest, { type: 'update_list', listId: sharedId, name: 'Taken over' }))[0].ok, false);
assert.equal((await ops(guest, { type: 'add_item', listId: privateId, id: randomUUID(), text: 'Sneaking in' }))[0].ok, false);
assert.equal((await fetch(base + '/api/invites/' + invite.code)).status >= 400, true, 'a used invitation is spent');
res = await fetch(base + '/api/shares/' + sharedId, { method: 'DELETE', headers: { ...json, cookie: phone } });
assert.equal(res.status, 200);
assert.equal((await state(guest)).doc.lists.some(l => l.id === sharedId), false, 'after sharing ends the guest no longer has the list');
assert.deepEqual((await state(phone)).doc.lists.find(l => l.id === sharedId).tasks.map(t => t.text), ['From the guest'], 'and the owner keeps every task');

// round 5: icons, due dates through the assistant, and reminders (the cron handler runs in this runtime too)
assert.equal((await ops(phone, { type: 'update_list', listId: privateId, icon: '🌱', color: 'plum' }))[0].ok, true);
const remindAt = Date.now() + 1500, dueTask = randomUUID();
assert.deepEqual((await ops(phone, { type: 'add_item', listId: list.id, id: dueTask, text: 'Sample reminder' },
  { type: 'set_due', listId: list.id, itemId: dueTask, due: { date: '2031-01-01', time: '09:00', at: remindAt, remind: true } })).map(r => r.ok), [true, true]);
assert.deepEqual((await call('get_list', { list_id: list.id })).structuredContent.tasks.find(t => t.id === dueTask).due, { date: '2031-01-01', time: '09:00', remind: true });
const key = (await (await fetch(base + '/api/push/key')).json()).key;
if (key) {
  const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const p256dh = Buffer.from(await crypto.subtle.exportKey('raw', pair.publicKey)).toString('base64url');
  res = await post(phone, '/api/push/subscribe', { endpoint: 'https://push.invalid/smoke-device', keys: { p256dh, auth: randomBytes(16).toString('base64url') } });
  assert.equal(res.status, 200);
}
await new Promise(r => setTimeout(r, 2000));
res = await fetch(base + '/__scheduled?cron=*+*+*+*+*');
console.log(`reminder key configured: ${!!key}; scheduled handler answered ${res.status}`);

// round 8: the public pages and routes, a recovery code, password change, recovery, and deleting an account
// (the deletion is one D1 batch here, which only this runtime exercises)
for (const page of ['/privacy.html', '/support.html', '/delete-account.html', '/privacy']) {
  res = await fetch(base + page);                                 // the asset store may answer page.html by redirecting to /page
  assert.equal(res.status, 200, page);
  assert.match(res.headers.get('content-security-policy') || '', /default-src 'none'/, page);
  assert.match(await res.text(), /data-back/, page);
}
for (const file of ['/account.js', '/pages.css', '/pages.js']) assert.equal((await fetch(base + file)).status, 200, file);
res = await fetch(base + '/api/meta');
assert.deepEqual(Object.keys(await res.json()).sort(), ['contact', 'signup']);
assert.match(res.headers.get('cache-control') || '', /max-age=300/);
const links = await fetch(base + '/.well-known/assetlinks.json');
if (links.status === 200) assert.ok(Array.isArray(await links.json())); else assert.equal(links.status, 404);
const session = await (await fetch(base + '/api/session')).json();
assert.ok(['open', 'code', 'invite'].includes(session.signup) && session.signupOpen === (session.signup !== 'invite'));

const leaver = 'smoke-leaver-' + randomBytes(4).toString('hex');
res = await fetch(base + '/api/signup', { method: 'POST', headers: json, body: JSON.stringify({ username: leaver, password, setupCode }) });
assert.equal(res.status, 201);
let leaving = cookieOf(res);
const firstCode = (await res.json()).recoveryCode;
assert.match(firstCode, /^[A-Z2-9]{5}(-[A-Z2-9]{5}){3}$/);
const leaverList = (await state(leaving)).doc.lists[0];
await ops(leaving, { type: 'add_item', listId: leaverList.id, id: randomUUID(), text: 'Soon to be deleted' });
const leaverShare = randomUUID();
await ops(leaving, { type: 'add_list', id: leaverShare, name: 'Leaver shares this', color: 'sky' });
const firstLink = await (await post(leaving, '/api/shares', { listId: leaverShare })).json();
res = await post(leaving, '/api/shares', { listId: leaverShare });         // a fresh link replaces the unused one, in place
assert.equal(res.status, 201);
const leaverInvite = await res.json();
assert.ok(leaverInvite.code !== firstLink.code && (await fetch(base + '/api/invites/' + firstLink.code)).status === 404, 'the first link no longer works');
assert.equal((await post(phone, '/api/shares/accept', { code: leaverInvite.code })).status, 200);
assert.equal((await state(phone)).doc.lists.some(l => l.id === leaverShare), true);
// an account request naming a different account than the browser's session is refused, and changes nothing
res = await fetch(base + '/api/account/delete', { method: 'POST', headers: { ...json, cookie: leaving, 'x-quiet-user': name }, body: JSON.stringify({ password }) });
assert.deepEqual([res.status, (await res.json()).otherAccount], [401, true]);
assert.equal((await fetch(base + '/api/state', { headers: { cookie: phone } })).status, 200, 'the account it named is untouched');
assert.equal((await fetch(base + '/api/state', { headers: { cookie: leaving } })).status, 200, 'and so is the signed-in one');
// an assistant connected by the leaver, and refreshed once: recovery will cut it off
const form = { 'content-type': 'application/x-www-form-urlencoded' };
const leaverVerifier = randomBytes(32).toString('base64url');
const leaverParams = { ...params, code_challenge: createHash('sha256').update(leaverVerifier).digest('base64url') };
const leaverConsent = await (await fetch(base + '/oauth/authorize?' + new URLSearchParams(leaverParams), { headers: { cookie: leaving } })).text();
res = await fetch(base + '/oauth/authorize', { method: 'POST', redirect: 'manual', headers: { ...form, origin: new URL(base).origin, cookie: leaving },
  body: new URLSearchParams({ ...leaverParams, csrf: leaverConsent.match(/name="csrf" value="([0-9a-f]+)"/)[1], decision: 'allow', allow_write: '1' }) });
const leaverGrant = await (await fetch(base + '/oauth/token', { method: 'POST', headers: form, body: new URLSearchParams({ grant_type: 'authorization_code', code: new URL(res.headers.get('location')).searchParams.get('code'), client_id: reg.client_id, redirect_uri: redirectUri, code_verifier: leaverVerifier }) })).json();
const refreshed = await (await fetch(base + '/oauth/token', { method: 'POST', headers: form, body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: leaverGrant.refresh_token, client_id: reg.client_id }) })).json();
const asLeaverAssistant = token => fetch(base + '/mcp', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }) });
assert.equal((await asLeaverAssistant(refreshed.access_token)).status, 200, 'a refreshed token works');
res = await post(leaving, '/api/account/password', { current: password, next: 'a second smoke passphrase' });
assert.equal(res.status, 200);
assert.equal((await fetch(base + '/api/login', { method: 'POST', headers: json, body: JSON.stringify({ username: leaver, password }) })).status, 401, 'the old password is dead');
res = await fetch(base + '/api/recover', { method: 'POST', headers: json, body: JSON.stringify({ username: leaver, code: firstCode, newPassword: 'a third smoke passphrase' }) });
assert.equal(res.status, 200);
assert.equal((await fetch(base + '/api/state', { headers: { cookie: leaving } })).status, 401, 'recovery ends the earlier session');
assert.equal((await asLeaverAssistant(refreshed.access_token)).status, 401, 'and the assistant connected before it');
assert.equal((await fetch(base + '/oauth/token', { method: 'POST', headers: form, body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refreshed.refresh_token, client_id: reg.client_id }) })).status, 400);
assert.equal((await call('list_lists', {})).structuredContent.lists.length > 0, true, 'another account\'s assistant keeps working');
leaving = cookieOf(res);
assert.notEqual((await res.json()).recoveryCode, firstCode);
assert.match((await (await post(leaving, '/api/account/recovery', { password: 'a third smoke passphrase' })).json()).recoveryCode, /^[A-Z2-9]{5}(-[A-Z2-9]{5}){3}$/);
assert.equal((await fetch(base + '/api/recover', { method: 'POST', headers: json, body: JSON.stringify({ username: leaver, code: firstCode, newPassword: 'trying a spent code' }) })).status, 401);
assert.equal((await post(leaving, '/api/account/delete', { password: 'not the password' })).status, 401);
// a password or code that is not text is refused outright (400, never a 500, and never turned into text)
assert.equal((await post(leaving, '/api/account/delete', { password: { toString: 1 } })).status, 400);
assert.equal((await fetch(base + '/api/recover', { method: 'POST', headers: json, body: JSON.stringify({ username: leaver, code: { toString: 1 }, newPassword: 'never gets this far' }) })).status, 400);
assert.equal((await fetch(base + '/api/state', { headers: { cookie: leaving } })).status, 200, 'a wrong password deletes nothing');
res = await post(leaving, '/api/account/delete', { password: 'a third smoke passphrase' });
assert.equal(res.status, 200);
assert.deepEqual(await res.json(), { ok: true });
assert.equal((await fetch(base + '/api/state', { headers: { cookie: leaving } })).status, 401);
assert.equal((await fetch(base + '/api/login', { method: 'POST', headers: json, body: JSON.stringify({ username: leaver, password: 'a third smoke passphrase' }) })).status, 401, 'the account is gone');
doc = (await state(phone)).doc;
assert.equal(doc.lists.some(l => l.id === leaverShare), false, 'the list it shared is gone from the other account');
assert.ok(doc.lists.some(l => l.id === privateId) && doc.lists.some(l => l.id === list.id), 'and that account\'s own lists are all still there');
assert.equal((await fetch(base + '/api/state', { headers: { cookie: tablet } })).status, 200);

const t0 = Date.now();
await fetch(base + '/api/login', { method: 'POST', headers: json, body: JSON.stringify({ username: name, password }) });
console.log(`smoke ok against ${base} (sign-in took ${Date.now() - t0} ms)`);
