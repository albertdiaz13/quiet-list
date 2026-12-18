// Store readiness on the server: deleting an account, password change, sign out everywhere, recovery codes,
// open sign-up and its limits, the schema upgrade, and the public meta and asset-link routes.
// Real HTTP servers with in-memory databases; every name and list here is invented.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, pbkdf2Sync, randomBytes, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { startServer, sqliteAdapter } from '../server/node.js';
import { createApp, addressKey, SCHEMA, SCHEMA_2, SCHEMA_3, SCHEMA_4 } from '../server/app.js';

const SETUP = 'test-setup-code-not-a-real-secret';
const PASSWORD = 'correct horse battery';
// Every table the database really has, asked of the database itself: a table added later is checked without anyone remembering to list it here.
const tablesOf = async db => (await db.all("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")).map(row => row.name);
let TABLES;
const CODE = /^[A-HJKMNP-TV-Z2-9]{5}(-[A-HJKMNP-TV-Z2-9]{5}){3}$/;

let running, base;
before(async () => {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign']);
  const vapid = { publicKey: Buffer.from(await crypto.subtle.exportKey('raw', pair.publicKey)).toString('base64url'), privateKey: (await crypto.subtle.exportKey('jwk', pair.privateKey)).d, subject: 'https://lists.example' };
  running = await startServer({ port: 0, setupCode: SETUP, passwordIterations: 1000, vapid, remindEvery: 0, pushFetch: async () => new Response(null, { status: 201 }) });
  base = running.url;
  TABLES = await tablesOf(running.db);
});
after(() => { running.server.close(); running.db.close(); });

class Browser {            // a cookie-keeping client, standing in for one device
  cookie = '';
  constructor(origin = base) { this.origin = origin; }
  async json(method, path, body, headers = {}) {
    const res = await fetch(this.origin + path, { method, redirect: 'manual',
      headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(method !== 'GET' ? { 'x-quiet': '1' } : {}), ...(this.cookie ? { cookie: this.cookie } : {}), ...headers },
      body: body !== undefined ? JSON.stringify(body) : undefined });
    const set = res.headers.getSetCookie();
    if (set.length) this.cookie = set[0].split(';')[0].endsWith('=') ? '' : set[0].split(';')[0];
    return { status: res.status, body: res.status === 304 ? null : await res.json(), headers: res.headers };
  }
}
async function account(name) {
  const device = new Browser();
  const made = await device.json('POST', '/api/signup', { username: name, password: PASSWORD, setupCode: SETUP });
  assert.equal(made.status, 201);
  device.recoveryCode = made.body.recoveryCode;
  return device;
}
async function signIn(name, password = PASSWORD) {
  const device = new Browser();
  const res = await device.json('POST', '/api/login', { username: name, password });
  device.status = res.status;
  return device;
}
const op = change => ({ opId: randomUUID(), op: change });
const ops = async (device, ...changes) => (await device.json('POST', '/api/ops', { ops: changes.map(op) })).body.results.map(r => r.ok);
const view = async device => (await device.json('GET', '/api/state')).body.doc;
const idOf = async name => (await running.db.get('SELECT id FROM users WHERE username = ?', name)).id;
const dump = async (db = running.db) => Object.fromEntries(await Promise.all(TABLES.map(async table => [table, await db.all(`SELECT * FROM ${table} ORDER BY rowid`)])));
const clearThrottle = () => running.db.run('DELETE FROM throttle');

// One list shared from `owner` to `guest`, accepted.
async function share(owner, guest, name) {
  const listId = randomUUID();
  assert.deepEqual(await ops(owner, { type: 'add_list', id: listId, name, color: 'teal' }, { type: 'add_item', listId, id: randomUUID(), text: `${name}: first task` }), [true, true]);
  const invite = await owner.json('POST', '/api/shares', { listId });
  assert.equal(invite.status, 201);
  assert.equal((await guest.json('POST', '/api/shares/accept', { code: invite.body.code })).status, 200);
  return listId;
}
// A device that allowed notifications, and a task with a reminder in the future.
async function remind(device, label) {
  const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const p256dh = Buffer.from(await crypto.subtle.exportKey('raw', pair.publicKey)).toString('base64url');
  assert.equal((await device.json('POST', '/api/push/subscribe', { endpoint: `https://push.example.net/${label}`, keys: { p256dh, auth: randomBytes(16).toString('base64url') } })).status, 200);
  const list = (await view(device)).lists[0], taskId = randomUUID();
  assert.deepEqual(await ops(device, { type: 'add_item', listId: list.id, id: taskId, text: `Reminder for ${label}` },
    { type: 'set_due', listId: list.id, itemId: taskId, due: { date: '2031-03-04', time: '09:00', at: Date.now() + 86_400_000, remind: true } }), [true, true]);
}
// An assistant connected through the consent page. `redeem: false` stops after consent, leaving an unused code behind.
// `clientId` connects through a registration that already exists (one assistant app, several people).
async function connect(device, { redeem = true, clientId = null } = {}) {
  const redirectUri = 'https://assistant.example/callback';
  const reg = clientId ? { client_id: clientId } : await (await fetch(base + '/oauth/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_name: 'Sample Assistant', redirect_uris: [redirectUri] }) })).json();
  const verifier = randomBytes(32).toString('base64url');
  const params = { response_type: 'code', client_id: reg.client_id, redirect_uri: redirectUri, code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256', state: 's', scope: 'lists:read lists:write', resource: base + '/mcp' };
  const html = await (await fetch(base + '/oauth/authorize?' + new URLSearchParams(params), { headers: { cookie: device.cookie } })).text();
  const decided = await fetch(base + '/oauth/authorize', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded', origin: base, cookie: device.cookie },
    body: new URLSearchParams({ ...params, csrf: html.match(/name="csrf" value="([0-9a-f]+)"/)[1], decision: 'allow', allow_write: '1' }) });
  const code = new URL(decided.headers.get('location')).searchParams.get('code');
  if (!redeem) return { client_id: reg.client_id };
  const tokens = await (await fetch(base + '/oauth/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'authorization_code', code, client_id: reg.client_id, redirect_uri: redirectUri, code_verifier: verifier }) })).json();
  return { ...tokens, client_id: reg.client_id };
}
const assistantLists = async token => {
  const res = await fetch(base + '/mcp', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'list_lists', arguments: {} } }) });
  return { status: res.status, body: res.status === 200 ? await res.json() : null };
};

test('a new account gets a recovery code once; only a salted hash of it is stored', async () => {
  const d = await account('newcomer');
  assert.match(d.recoveryCode, CODE);
  const row = await running.db.get('SELECT * FROM recovery WHERE user_id = ?', await idOf('newcomer'));
  assert.match(row.code_hash, /^[0-9a-f]{64}$/);
  assert.match(row.salt, /^[0-9a-f]{32}$/);
  const everything = JSON.stringify(await dump());
  assert.ok(!everything.includes(d.recoveryCode) && !everything.includes(d.recoveryCode.replaceAll('-', '')), 'the code itself is nowhere in the database');
  assert.notEqual(row.code_hash, createHash('sha256').update(d.recoveryCode).digest('hex'), 'and the hash is salted, not a plain digest');
  const other = await account('newcomer-two');
  assert.notEqual(other.recoveryCode, d.recoveryCode);
  assert.equal('recoveryCode' in (await d.json('GET', '/api/session')).body, false, 'it is never shown again');
});

test('deleting an account removes every trace of it and leaves everyone else exactly as they were', async () => {
  await clearThrottle();
  const ada = await account('ada-leaving'), ben = await account('ben-staying'), cy = await account('cy-bystander');
  const adaTablet = await signIn('ada-leaving');
  assert.equal(adaTablet.status, 200);
  const benTablet = await signIn('ben-staying');
  const adaShared = await share(ada, ben, 'Ada shares this');           // ben is a guest on ada's list
  const benShared = await share(ben, ada, 'Ben shares this');           // ada is a guest on ben's list
  const cyShared = await share(cy, ben, 'Cy shares this');              // nothing to do with ada
  const adaTask = randomUUID();
  assert.deepEqual(await ops(ada, { type: 'add_item', listId: benShared, id: adaTask, text: 'Added by ada on ben\'s list' }), [true]);
  const pendingId = randomUUID();
  await ops(ada, { type: 'add_list', id: pendingId, name: 'Ada invited nobody yet', color: 'rose' });
  const pending = await ada.json('POST', '/api/shares', { listId: pendingId });     // an invitation nobody used
  assert.equal(pending.status, 201);
  for (const [device, label] of [[ada, 'ada-phone'], [adaTablet, 'ada-tablet'], [ben, 'ben-phone'], [cy, 'cy-phone']]) await remind(device, label);
  const adaTokens = await connect(ada), cyTokens = await connect(cy);
  const unused = await connect(ada, { redeem: false });                  // approved, never collected: a row in oauth_codes
  const both = await connect(cy);                                        // one assistant app that cy and ada both connected
  await connect(ada, { clientId: both.client_id });
  const onlyHers = [adaTokens.client_id, unused.client_id];              // registrations nobody but ada ever used
  assert.equal((await ada.json('POST', '/api/push/test')).status, 200);  // leaves a counter keyed to ada's id
  assert.equal((await signIn('ada-leaving', 'not the password')).status, 401);       // and one keyed to her username
  assert.equal((await new Browser().json('POST', '/api/recover', { username: 'ada-leaving', code: 'AAAAA-AAAAA-AAAAA-AAAAA', newPassword: PASSWORD })).status, 401);
  assert.equal((await signIn('cy-bystander', 'not the password')).status, 401);
  assert.equal((await assistantLists(adaTokens.access_token)).status, 200);

  const adaId = await idOf('ada-leaving'), benId = await idOf('ben-staying'), cyId = await idOf('cy-bystander');
  const hers = {            // which rows of each table are ada's
    users: r => r.id === adaId, sessions: r => r.user_id === adaId, docs: r => r.user_id === adaId, oauth_clients: r => onlyHers.includes(r.client_id),
    oauth_codes: r => r.user_id === adaId, oauth_grants: r => r.user_id === adaId, oauth_tokens: r => r.user_id === adaId,
    throttle: r => ['login:ada-leaving', 'recover:ada-leaving', `push-test:${adaId}`].includes(r.key),
    shares: r => r.owner_id === adaId || r.member_id === adaId, push_subs: r => r.user_id === adaId, reminders: r => r.user_id === adaId, recovery: r => r.user_id === adaId,
  };
  const beforeAll = await dump();
  for (const table of TABLES) assert.equal(typeof hers[table], 'function', `the table ${table} is new here: decide what deleting an account does with it, in deleteAccount and in this test`);
  for (const table of TABLES) assert.ok(beforeAll[table].some(hers[table]), `ada has something in ${table} to begin with`);
  assert.equal(beforeAll.oauth_clients.length, 4);
  assert.equal(beforeAll.shares.filter(hers.shares).length, 3);
  assert.equal(beforeAll.throttle.filter(hers.throttle).length, 3);
  const benBefore = await view(ben);
  assert.ok(benBefore.lists.some(l => l.id === adaShared));

  const gone = await ada.json('POST', '/api/account/delete', { password: PASSWORD });
  assert.equal(gone.status, 200);
  assert.deepEqual(gone.body, { ok: true });
  assert.match(gone.headers.getSetCookie()[0], /ql_session=; .*Max-Age=0/);

  // no trace, table by table
  const afterAll = await dump();
  for (const table of TABLES) {
    for (const row of afterAll[table]) {
      const text = JSON.stringify(row);
      assert.ok(!text.includes(adaId), `${table} still mentions the deleted account: ${text.slice(0, 120)}`);
      assert.ok(!text.includes('ada-leaving'), `${table} still mentions the deleted username`);
    }
  }
  // everyone else's rows, table by table: byte for byte what they were
  for (const table of TABLES.filter(t => t !== 'docs')) {
    assert.deepEqual(afterAll[table], beforeAll[table].filter(row => !hers[table](row)), `${table}: other people's rows are untouched`);
  }
  const docOf = (all, id) => all.docs.find(r => r.user_id === id);
  assert.deepEqual(docOf(afterAll, cyId), docOf(beforeAll, cyId), 'a bystander\'s lists are untouched, version and all');
  const benDocBefore = JSON.parse(docOf(beforeAll, benId).json), benDocAfter = JSON.parse(docOf(afterAll, benId).json);
  assert.deepEqual(benDocAfter, { ...benDocBefore, lists: benDocBefore.lists.filter(l => l.id !== adaShared) }, 'ben loses only the pointer to ada\'s list');
  assert.ok(docOf(afterAll, benId).version > docOf(beforeAll, benId).version, 'and his devices are told to look again');
  assert.equal(afterAll.docs.length, beforeAll.docs.length - 1);

  // what people now see
  for (const device of [ada, adaTablet]) assert.equal((await device.json('GET', '/api/state')).status, 401);
  assert.equal((await signIn('ada-leaving')).status, 401, 'the old sign-in no longer exists');
  assert.equal((await assistantLists(adaTokens.access_token)).status, 401, 'her assistant is cut off');
  assert.equal((await fetch(base + '/oauth/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: adaTokens.refresh_token, client_id: 'x' }) })).status, 400);
  assert.equal((await fetch(base + '/api/invites/' + pending.body.code)).status, 404, 'her unused invitation is void');
  const benNow = await view(ben);
  assert.equal(benNow.lists.some(l => l.id === adaShared), false, 'ben no longer has ada\'s list');
  const kept = benNow.lists.find(l => l.id === benShared);
  assert.deepEqual(kept.tasks.map(t => t.text).sort(), ['Added by ada on ben\'s list', 'Ben shares this: first task'], 'ben keeps his own list whole, including what ada added');
  assert.equal(kept.shared, undefined, 'and it is simply no longer shared');
  assert.deepEqual(await ops(ben, { type: 'add_item', listId: adaShared, id: randomUUID(), text: 'Into the void' }), [false]);
  assert.equal((await benTablet.json('GET', '/api/state')).status, 200, 'ben\'s other device is still signed in');
  assert.deepEqual(await ops(ben, { type: 'add_item', listId: cyShared, id: randomUUID(), text: 'Still sharing with cy' }), [true]);
  assert.ok((await view(cy)).lists.find(l => l.id === cyShared).tasks.some(t => t.text === 'Still sharing with cy'), 'the unrelated share still works both ways');
  assert.equal((await assistantLists(cyTokens.access_token)).status, 200, 'the bystander\'s assistant still works');
  assert.equal((await assistantLists(both.access_token)).status, 200, 'and so does the assistant app that ada had connected too');
  assert.deepEqual(afterAll.oauth_clients.map(r => r.client_id).sort(), [cyTokens.client_id, both.client_id].sort(), 'only the registrations someone else uses are left');
  // the name is free again, and whoever takes it starts from nothing
  const reborn = await account('ada-leaving');
  assert.deepEqual((await view(reborn)).lists.map(l => [l.name, l.tasks.length]), [['Brain dump', 0]]);
  assert.notEqual(await idOf('ada-leaving'), adaId);
});

test('deletion is all or nothing: a failure part-way leaves the account, its lists and its shares exactly as they were', async () => {
  await clearThrottle();
  const owner = await account('all-or-nothing'), guest = await account('their-guest');
  const shared = await share(owner, guest, 'Shared before the failure');
  await remind(owner, 'all-or-nothing-phone');
  const beforeAll = await dump();
  await running.db.run("CREATE TRIGGER simulated_failure BEFORE DELETE ON users BEGIN SELECT RAISE(ABORT, 'simulated failure'); END");
  try {
    assert.equal((await owner.json('POST', '/api/account/delete', { password: PASSWORD })).status, 500);
  } finally { await running.db.run('DROP TRIGGER simulated_failure'); }
  assert.deepEqual(await dump(), beforeAll, 'not one row changed in any table');
  assert.equal((await owner.json('GET', '/api/state')).status, 200, 'still signed in');
  assert.ok((await view(guest)).lists.some(l => l.id === shared), 'the guest still has the shared list');
  // and it can simply be tried again
  assert.equal((await owner.json('POST', '/api/account/delete', { password: PASSWORD })).status, 200);
  assert.equal(await running.db.get('SELECT 1 AS x FROM users WHERE username = ?', 'all-or-nothing'), null);
  assert.equal((await view(guest)).lists.some(l => l.id === shared), false);
  assert.equal((await guest.json('GET', '/api/state')).status, 200);
});

test('a wrong password deletes nothing, counts toward the lockout, and the route cannot be reached from outside', async () => {
  await clearThrottle();
  const d = await account('stays-put');
  await ops(d, { type: 'add_item', listId: (await view(d)).lists[0].id, id: randomUUID(), text: 'Still here' });
  const beforeAll = await dump();
  const wrong = await d.json('POST', '/api/account/delete', { password: 'not the password' });
  assert.equal(wrong.status, 401);
  assert.match(wrong.body.error, /nothing was deleted/);
  assert.equal((await d.json('POST', '/api/account/delete', {})).status, 401, 'no password at all is a wrong password');
  const afterAll = await dump();
  for (const table of TABLES.filter(t => t !== 'throttle')) assert.deepEqual(afterAll[table], beforeAll[table], `${table} is unchanged`);
  assert.equal((await running.db.get('SELECT count FROM throttle WHERE key = ?', 'login:stays-put')).count, 2, 'both attempts were counted against the same lockout as sign-in');
  // signed out, cross-site, or without the request marker: refused before any password is looked at
  assert.equal((await new Browser().json('POST', '/api/account/delete', { password: PASSWORD })).status, 401);
  for (const path of ['/api/account/delete', '/api/account/password', '/api/account/signout-all', '/api/account/recovery', '/api/recover']) {
    assert.equal((await d.json('POST', path, { password: PASSWORD }, { origin: 'https://evil.example' })).status, 403, `${path} from another site`);
    assert.equal((await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', cookie: d.cookie }, body: '{}' })).status, 403, `${path} without the marker`);
    assert.equal((await fetch(base + path, { headers: { cookie: d.cookie } })).status, 404, `${path} does nothing on GET`);
  }
  // someone else's password does not work either, and a body cannot name the account to delete
  const other = await account('other-person');
  assert.equal((await d.json('POST', '/api/account/delete', { password: PASSWORD, username: 'other-person', userId: await idOf('other-person') })).status, 200);
  assert.equal(await running.db.get('SELECT 1 AS x FROM users WHERE username = ?', 'stays-put'), null, 'the signed-in account is the one that went');
  assert.equal((await other.json('GET', '/api/state')).status, 200, 'and never the one named in the request');
  // eight wrong tries lock deletion (and sign-in) for a while, even with the right password
  for (let i = 0; i < 8; i++) assert.equal((await other.json('POST', '/api/account/delete', { password: 'guess number ' + i })).status, 401);
  assert.equal((await other.json('POST', '/api/account/delete', { password: PASSWORD })).status, 429);
  assert.equal((await other.json('GET', '/api/state')).status, 200);
  await clearThrottle();
});

test('changing the password re-hashes it, ends every other session and keeps this one', async () => {
  await clearThrottle();
  const phone = await account('changer');
  const tablet = await signIn('changer'), laptop = await signIn('changer');
  await remind(tablet, 'changer-tablet');
  const stored = await running.db.get('SELECT pw_hash, pw_salt FROM users WHERE username = ?', 'changer');
  assert.equal((await phone.json('POST', '/api/account/password', { current: 'not the password', next: 'a brand new passphrase' })).status, 401);
  assert.equal((await phone.json('POST', '/api/account/password', { current: PASSWORD, next: 'too short' })).status, 400);
  assert.equal((await phone.json('POST', '/api/account/password', { current: PASSWORD })).status, 400);
  assert.equal((await tablet.json('GET', '/api/state')).status, 200, 'nothing changed yet');
  assert.deepEqual(await running.db.get('SELECT pw_hash, pw_salt FROM users WHERE username = ?', 'changer'), stored);
  const done = await phone.json('POST', '/api/account/password', { current: PASSWORD, next: 'a brand new passphrase' });
  assert.equal(done.status, 200);
  const now = await running.db.get('SELECT pw_hash, pw_salt FROM users WHERE username = ?', 'changer');
  assert.notEqual(now.pw_salt, stored.pw_salt, 'a new salt');
  assert.notEqual(now.pw_hash, stored.pw_hash);
  assert.ok(!JSON.stringify(now).includes('brand new'));
  assert.equal((await phone.json('GET', '/api/state')).status, 200, 'this device stays signed in');
  assert.equal((await tablet.json('GET', '/api/state')).status, 401);
  assert.equal((await laptop.json('GET', '/api/state')).status, 401);
  assert.equal((await running.db.all('SELECT 1 FROM sessions WHERE user_id = ?', await idOf('changer'))).length, 1);
  assert.equal((await running.db.all('SELECT 1 FROM push_subs WHERE user_id = ?', await idOf('changer'))).length, 0, 'signed-out devices stop getting reminders');
  assert.equal((await signIn('changer')).status, 401, 'the old password is dead');
  assert.equal((await signIn('changer', 'a brand new passphrase')).status, 200);
  await clearThrottle();
});

test('sign out everywhere ends every session of that account, this one included, and nobody else\'s', async () => {
  const phone = await account('everywhere'), tablet = await signIn('everywhere');
  const neighbour = await account('neighbour');
  await remind(tablet, 'everywhere-tablet');
  const out = await phone.json('POST', '/api/account/signout-all');
  assert.equal(out.status, 200);
  assert.match(out.headers.getSetCookie()[0], /Max-Age=0/);
  assert.equal((await tablet.json('GET', '/api/state')).status, 401);
  assert.equal((await running.db.all('SELECT 1 FROM sessions WHERE user_id = ?', await idOf('everywhere'))).length, 0);
  assert.equal((await running.db.all('SELECT 1 FROM push_subs WHERE user_id = ?', await idOf('everywhere'))).length, 0);
  assert.equal((await neighbour.json('GET', '/api/state')).status, 200);
  const back = await signIn('everywhere');
  assert.equal(back.status, 200, 'the account itself is untouched');
  assert.equal((await view(back)).lists.length, 1);
});

test('recovery: the code sets a new password once, signs in, and is replaced', async () => {
  await clearThrottle();
  const phone = await account('forgetful');
  const tablet = await signIn('forgetful');
  await remind(tablet, 'forgetful-tablet');
  // an assistant connected with the old password (which may be known to someone else, the reason to recover), and one
  // that had approved but not yet collected its code
  const assistant = await connect(phone);
  await connect(phone, { redeem: false });
  assert.equal((await assistantLists(assistant.access_token)).status, 200);
  const bystander = await connect(await account('forgetful-neighbour'));
  await ops(phone, { type: 'add_item', listId: (await view(phone)).lists[0].id, id: randomUUID(), text: 'Survives a forgotten password' });
  const fresh = new Browser();
  assert.equal((await fresh.json('POST', '/api/recover', { username: 'forgetful', code: phone.recoveryCode, newPassword: 'short' })).status, 400);
  // typed the way people type: lower case, spaces instead of hyphens
  const back = await fresh.json('POST', '/api/recover', { username: 'Forgetful', code: phone.recoveryCode.toLowerCase().replaceAll('-', ' '), newPassword: 'remembered this time' });
  assert.equal(back.status, 200);
  assert.deepEqual(back.body.user, { username: 'forgetful' });
  assert.match(back.body.recoveryCode, CODE);
  assert.notEqual(back.body.recoveryCode, phone.recoveryCode);
  assert.deepEqual((await view(fresh)).lists[0].tasks.map(t => t.text).sort(), ['Reminder for forgetful-tablet', 'Survives a forgotten password'], 'signed in, lists intact');
  assert.equal((await phone.json('GET', '/api/state')).status, 401, 'every earlier session is ended');
  assert.equal((await tablet.json('GET', '/api/state')).status, 401);
  assert.equal((await running.db.all('SELECT 1 FROM push_subs WHERE user_id = ?', await idOf('forgetful'))).length, 0);
  assert.equal((await assistantLists(assistant.access_token)).status, 401, 'assistants connected before are cut off');
  const refreshed = await fetch(base + '/oauth/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: assistant.refresh_token, client_id: assistant.client_id }) });
  assert.equal(refreshed.status, 400, 'and cannot refresh their way back in');
  for (const table of ['oauth_grants', 'oauth_tokens', 'oauth_codes']) assert.equal((await running.db.all(`SELECT 1 FROM ${table} WHERE user_id = ?`, await idOf('forgetful'))).length, 0, `no ${table} left (the approval never collected included)`);
  assert.equal((await assistantLists(bystander.access_token)).status, 200, 'someone else\'s assistant is untouched');
  assert.equal((await signIn('forgetful')).status, 401);
  assert.equal((await signIn('forgetful', 'remembered this time')).status, 200);
  // the used code is spent; the new one works
  assert.equal((await new Browser().json('POST', '/api/recover', { username: 'forgetful', code: phone.recoveryCode, newPassword: 'trying the old code' })).status, 401);
  assert.equal((await new Browser().json('POST', '/api/recover', { username: 'forgetful', code: back.body.recoveryCode, newPassword: 'and once more now' })).status, 200);
  // a signed-in owner can make a new code with the password; the previous one stops working
  const owner = await signIn('forgetful', 'and once more now');
  assert.equal((await owner.json('POST', '/api/account/recovery', { password: 'not the password' })).status, 401);
  const made = await owner.json('POST', '/api/account/recovery', { password: 'and once more now' });
  assert.equal(made.status, 200);
  assert.match(made.body.recoveryCode, CODE);
  const again = await owner.json('POST', '/api/account/recovery', { password: 'and once more now' });
  assert.equal((await new Browser().json('POST', '/api/recover', { username: 'forgetful', code: made.body.recoveryCode, newPassword: 'replaced code fails' })).status, 401);
  assert.equal((await new Browser().json('POST', '/api/recover', { username: 'forgetful', code: again.body.recoveryCode, newPassword: 'latest code works' })).status, 200);
  assert.equal((await running.db.all('SELECT 1 FROM recovery WHERE user_id = ?', await idOf('forgetful'))).length, 1, 'one code per account');
  await clearThrottle();
});

test('recovery: a wrong code, an unknown username and an account without a code look exactly the same; attempts are throttled like sign-in', async () => {
  await clearThrottle();
  const real = await account('has-a-code');
  await account('code-removed');
  await running.db.run('DELETE FROM recovery WHERE user_id = ?', await idOf('code-removed'));       // an account from before recovery codes existed
  const attempt = async (username, code = 'ABCDE-FGHJK-MNPQR-STVWX') => {
    const res = await new Browser().json('POST', '/api/recover', { username, code, newPassword: 'whatever it takes' });
    return { status: res.status, body: res.body, type: res.headers.get('content-type'), cookie: res.headers.getSetCookie() };
  };
  const wrongCode = await attempt('has-a-code'), unknown = await attempt('nobody-by-this-name'), noCode = await attempt('code-removed'), junk = await attempt('has-a-code', '!!');
  assert.equal(wrongCode.status, 401);
  assert.deepEqual(unknown, wrongCode, 'unknown username');
  assert.deepEqual(noCode, wrongCode, 'account without a code');
  assert.deepEqual(junk, wrongCode, 'a code that is not even the right shape');
  assert.deepEqual(wrongCode.cookie, []);
  // each of them was counted, by name and by address
  for (const name of ['has-a-code', 'nobody-by-this-name', 'code-removed']) assert.ok((await running.db.get('SELECT count FROM throttle WHERE key = ?', `recover:${name}`)).count >= 1);
  assert.equal((await running.db.get("SELECT count FROM throttle WHERE key LIKE 'recover-ip:%'")).count, 4);
  assert.equal(await running.db.get('SELECT 1 AS x FROM throttle WHERE key = ?', 'login:has-a-code'), null, 'recovery has its own counter, so a locked sign-in can still be recovered');
  // eight misses on one name lock that name for a while: even the right code has to wait
  for (let i = 0; i < 6; i++) assert.equal((await attempt('has-a-code')).status, 401);
  const locked = await attempt('has-a-code', real.recoveryCode);
  assert.equal(locked.status, 429);
  assert.deepEqual(await attempt('nobody-by-this-name'), wrongCode, 'other names are not locked by it');
  await running.db.run("DELETE FROM throttle WHERE key = 'recover:has-a-code'");
  // thirty misses from one address lock that address
  await running.db.run("UPDATE throttle SET count = 30 WHERE key LIKE 'recover-ip:%'");
  assert.equal((await attempt('has-a-code', real.recoveryCode)).status, 429);
  await clearThrottle();
  assert.equal((await attempt('has-a-code', real.recoveryCode)).status, 200, 'and it works again once the wait is over');
  // a sign-in locked by wrong passwords is released by a successful recovery
  const second = await account('locked-out');
  for (let i = 0; i < 8; i++) await signIn('locked-out', 'guess ' + i + ' is wrong');
  assert.equal((await signIn('locked-out')).status, 429);
  assert.equal((await new Browser().json('POST', '/api/recover', { username: 'locked-out', code: second.recoveryCode, newPassword: 'back in again now' })).status, 200);
  assert.equal((await signIn('locked-out', 'back in again now')).status, 200);
  await clearThrottle();
});

test('recovery never strands anyone: one code cannot be used twice at once, and a failure half-way leaves the code usable', async () => {
  await clearThrottle();
  // the same code arriving twice in the same instant: exactly one request wins
  const twin = await account('double-tap');
  const both = await Promise.all(['first passphrase wins', 'second passphrase wins'].map(newPassword => new Browser().json('POST', '/api/recover', { username: 'double-tap', code: twin.recoveryCode, newPassword })));
  assert.deepEqual(both.map(r => r.status).sort(), [200, 401]);
  const winner = both[0].status === 200 ? 'first passphrase wins' : 'second passphrase wins', loser = both[0].status === 200 ? 'second passphrase wins' : 'first passphrase wins';
  assert.equal((await signIn('double-tap', winner)).status, 200);
  assert.equal((await signIn('double-tap', loser)).status, 401);
  // the database failing between claiming the code and setting the password: nothing happens at all
  const d = await account('half-way');
  const before = { user: await running.db.get('SELECT * FROM users WHERE username = ?', 'half-way'), code: await running.db.get('SELECT * FROM recovery WHERE user_id = ?', await idOf('half-way')) };
  await running.db.run("CREATE TRIGGER simulated_failure BEFORE UPDATE OF pw_hash ON users BEGIN SELECT RAISE(ABORT, 'simulated failure'); END");
  try {
    assert.equal((await new Browser().json('POST', '/api/recover', { username: 'half-way', code: d.recoveryCode, newPassword: 'never gets this far' })).status, 500);
  } finally { await running.db.run('DROP TRIGGER simulated_failure'); }
  assert.deepEqual(await running.db.get('SELECT * FROM users WHERE username = ?', 'half-way'), before.user, 'the password is unchanged');
  assert.deepEqual(await running.db.get('SELECT * FROM recovery WHERE user_id = ?', await idOf('half-way')), before.code, 'and the code was not spent');
  assert.equal((await d.json('GET', '/api/state')).status, 200, 'nobody was signed out');
  assert.equal((await new Browser().json('POST', '/api/recover', { username: 'half-way', code: d.recoveryCode, newPassword: 'works the second time' })).status, 200, 'so the same code still works');
  await clearThrottle();
});

test('counters that have run out are deleted, so no address or name lingers', async () => {
  await clearThrottle();
  await running.db.run("INSERT INTO throttle (key, count, reset) VALUES ('login-ip:198.51.100.7', 3, 1000), ('login:long-gone', 2, 2000)");
  assert.equal((await signIn('nobody-at-all', 'wrong wrong wrong')).status, 401);       // any counted event tidies up
  const keys = (await running.db.all('SELECT key FROM throttle')).map(r => r.key);
  assert.ok(!keys.includes('login-ip:198.51.100.7') && !keys.includes('login:long-gone'), keys.join(', '));
  assert.ok(keys.includes('login:nobody-at-all'));
  await clearThrottle();
});

test('sign-up closed by default: setup code or invitation only, and the session says which', async () => {
  assert.deepEqual((await new Browser().json('GET', '/api/session')).body, { user: null, signupOpen: true, signup: 'code', mcpUrl: base + '/mcp' });
  assert.equal((await new Browser().json('POST', '/api/signup', { username: 'walk-in', password: PASSWORD })).status, 403);
  await clearThrottle();
  // no setup code, sign-up not open: invitation only
  const closed = await startServer({ port: 0, passwordIterations: 1000 });
  try {
    const visitor = new Browser(closed.url);
    assert.deepEqual((await visitor.json('GET', '/api/session')).body, { user: null, signupOpen: false, signup: 'invite', mcpUrl: closed.url + '/mcp' });
    assert.equal((await visitor.json('POST', '/api/signup', { username: 'walk-in', password: PASSWORD })).status, 403);
    assert.equal((await visitor.json('POST', '/api/signup', { username: 'walk-in', password: PASSWORD, setupCode: '' })).status, 403);
    assert.equal((await closed.db.all('SELECT 1 FROM users')).length, 0);
  } finally { closed.server.close(); closed.db.close(); }
  // only the exact switch value opens it
  const answer = async openSignup => {
    const db = sqliteAdapter(':memory:');
    const app = createApp({ db, assets: async () => new Response('x'), config: { openSignup, passwordIterations: 1000 } });
    const body = await (await app(new Request('http://localhost/api/session'))).json();
    db.close();
    return body.signup;
  };
  // a boolean true is what `OPEN_SIGNUP = true` in TOML or a typed dashboard variable gives: still closed, as documented
  for (const value of [undefined, '', '0', 'true', 'yes', 'on', 1, 'false', ' 1', '1 ', true, ['1'], { toString: () => '1' }]) assert.equal(await answer(value), 'invite', `OPEN_SIGNUP=${JSON.stringify(value)} leaves sign-up closed`);
  assert.equal(await answer('1'), 'open');
});

test('open sign-up: no code needed, a few accounts an hour per address, a daily cap for the whole server', async () => {
  const open = await startServer({ port: 0, passwordIterations: 1000, openSignup: '1', signupDailyCap: 8 });
  try {
    const signup = (username, ip, extra = {}) => open.app(new Request(open.url + '/api/signup', { method: 'POST', headers: { 'content-type': 'application/json', 'x-quiet': '1' }, body: JSON.stringify({ username, password: PASSWORD, ...extra }) }), { ip });
    const session = await (await open.app(new Request(open.url + '/api/session'))).json();
    assert.deepEqual(session, { user: null, signupOpen: true, signup: 'open', mcpUrl: open.url + '/mcp' });
    const first = await signup('open-one', '203.0.113.1');
    assert.equal(first.status, 201);
    assert.match((await first.json()).recoveryCode, CODE);
    assert.equal((await signup('open-one', '203.0.113.1')).status, 409);
    assert.equal((await signup('x', '203.0.113.1')).status, 400, 'the usual username and password rules still apply');
    assert.equal((await signup('open-short', '203.0.113.1', { password: 'short' })).status, 400);
    assert.equal((await signup('open-old-app', '203.0.113.1', { setupCode: 'left over from an older app' })).status, 201, 'a setup code sent by an older app is simply ignored');
    // five an hour from one address
    for (const name of ['open-three', 'open-four', 'open-five']) assert.equal((await signup(name, '203.0.113.1')).status, 201);
    const sixth = await signup('open-six', '203.0.113.1');
    assert.equal(sixth.status, 429);
    assert.match((await sixth.json()).error, /Try again in an hour/);
    assert.equal(await open.db.get('SELECT 1 AS x FROM users WHERE username = ?', 'open-six'), null);
    assert.equal((await signup('open-elsewhere', '203.0.113.2')).status, 201, 'another address is not affected');
    // the daily cap (8 here) counts everyone together
    assert.equal((await signup('open-seven', '203.0.113.3')).status, 201);
    assert.equal((await signup('open-eight', '203.0.113.4')).status, 201);
    const capped = await signup('open-nine', '203.0.113.5');
    assert.equal(capped.status, 429);
    assert.match((await capped.json()).error, /try again tomorrow/);
    assert.equal((await open.db.get('SELECT COUNT(*) AS n FROM users')).n, 8);
    // tomorrow it opens again
    await open.db.run("UPDATE throttle SET reset = 1 WHERE key = 'signup-day'");
    assert.equal((await signup('open-next-day', '203.0.113.5')).status, 201);
    // guessing which names are taken is rationed per address
    for (let i = 0; i < 10; i++) assert.equal((await signup('open-one', '203.0.113.9')).status, 409);
    assert.equal((await signup('open-one', '203.0.113.9')).status, 429);
    // accounts made here are full accounts
    const login = await open.app(new Request(open.url + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-quiet': '1' }, body: JSON.stringify({ username: 'open-one', password: PASSWORD }) }), { ip: '203.0.113.1' });
    assert.equal(login.status, 200);
  } finally { open.server.close(); open.db.close(); }
  // the cap means what it says: a whole number of accounts a day, none at all for 0 (or less), and the default of 300
  // only when the value is not a number at all
  const allows = async (signupDailyCap, cap) => {
    const db = sqliteAdapter(':memory:');
    const app = direct(createApp({ db, assets: async () => new Response('x'), config: { openSignup: '1', signupDailyCap, passwordIterations: 1000 } }), '203.0.113.20');
    if (cap > 0) await db.run("INSERT INTO throttle (key, count, reset) VALUES ('signup-day', ?, ?)", cap - 1, Math.floor(Date.now() / 1000) + 3600);
    const got = [(await app('POST', '/api/signup', { username: 'last-one-in', password: PASSWORD })).status, (await app('POST', '/api/signup', { username: 'one-too-many', password: PASSWORD })).status];
    db.close();
    assert.deepEqual(got, cap > 0 ? [201, 429] : [429, 429], `SIGNUP_DAILY_CAP=${JSON.stringify(signupDailyCap)} allows ${cap} a day`);
  };
  for (const nonsense of ['lots', '', '  ', undefined, null, 'Infinity', NaN, {}]) await allows(nonsense, 300);
  for (const none of [0, '0', '-5', -1, '0.5']) await allows(none, 0);
  await allows('2.9', 2);
  await allows(7, 7);
  await allows('40', 40);
});

// The app called directly, as if from one address (the HTTP servers above all answer from 127.0.0.1).
const direct = (app, ip) => (method, path, body, headers = {}) => app(new Request('http://localhost' + path, { method,
  headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(method !== 'GET' ? { 'x-quiet': '1' } : {}), ...headers }, body: body !== undefined ? JSON.stringify(body) : undefined }), { ip });
const cookieOf = res => res.headers.getSetCookie()[0]?.split(';')[0];
// A database that holds every statement matching `pattern` at a gate until the test opens it. It stands in for
// "the slow password hashing is still running", so a race between requests happens every time, not sometimes.
function gated(db, pattern) {
  let waiting = [], isOpen = false;
  const pass = sql => (isOpen || !pattern.test(sql) ? null : new Promise(resolve => waiting.push(resolve)));
  return {
    db: { ...db, get: async (sql, ...params) => { await pass(sql); return db.get(sql, ...params); }, run: async (sql, ...params) => { await pass(sql); return db.run(sql, ...params); } },
    waiting: () => waiting.length,
    open() { isOpen = true; for (const go of waiting.splice(0)) go(); },
  };
}
// Sends `requests` together and waits until each has either been answered or is standing at the gate.
async function burst(gate, requests) {
  let answered = 0;
  const all = requests.map(send => send().finally(() => { answered += 1; }));
  while (answered + gate.waiting() < all.length) await new Promise(resolve => setTimeout(resolve, 2));
  const atGate = gate.waiting();
  gate.open();
  const statuses = (await Promise.all(all)).map(res => res.status);
  return { atGate, made: statuses.filter(s => s === 200 || s === 201).length, refused: statuses.filter(s => s === 401).length, limited: statuses.filter(s => s === 429).length, statuses };
}
// A database that runs `action` once, right after answering the next statement matching `pattern`: whatever the
// action does lands in the middle of the request that made that statement.
function interruptible(db, pattern) {
  let action = null;
  const step = async sql => { if (action && pattern.test(sql)) { const run = action; action = null; await run(); } };
  return {
    db: { ...db, get: async (sql, ...params) => { const row = await db.get(sql, ...params); await step(sql); return row; }, run: async (sql, ...params) => { const out = await db.run(sql, ...params); await step(sql); return out; } },
    during(next) { action = next; },
  };
}
const NOTHING = async () => new Response('x');
const counters = async db => (await db.all('SELECT key, count FROM throttle ORDER BY key')).map(row => [row.key, row.count]);

test('while sign-up is open an invitation counts like any other new account, and a refusal does not use the invitation up', async () => {
  const db = sqliteAdapter(':memory:');
  const app = createApp({ db, assets: NOTHING, config: { openSignup: '1', signupDailyCap: 2, passwordIterations: 1000 } });
  const from = n => direct(app, `203.0.113.${n}`);
  const counted = async key => (await db.get('SELECT count FROM throttle WHERE key = ?', key))?.count ?? 0;
  const made = await from(1)('POST', '/api/signup', { username: 'host', password: PASSWORD });
  assert.equal(made.status, 201);
  const host = cookieOf(made);
  const invite = async name => {
    const listId = randomUUID();
    await from(1)('POST', '/api/ops', { ops: [op({ type: 'add_list', id: listId, name, color: 'teal' })] }, { cookie: host });
    return { listId, code: (await (await from(1)('POST', '/api/shares', { listId }, { cookie: host })).json()).code };
  };
  const first = await invite('First to share'), second = await invite('Second to share');
  const joined = await from(2)('POST', '/api/signup', { username: 'invited-one', password: PASSWORD, inviteCode: first.code });
  assert.equal(joined.status, 201);
  const body = await joined.json();
  assert.equal(body.joined, first.listId);
  assert.match(body.recoveryCode, CODE);
  assert.equal(await counted('signup-day'), 2, 'the invited account is one of today\'s two');
  assert.equal(await counted('signup-made:203.0.113.2'), 1, 'and one of that address\'s five an hour');
  // the day's allowance is used up: nobody else gets in today, invitation or not
  assert.equal((await from(3)('POST', '/api/signup', { username: 'walk-in', password: PASSWORD })).status, 429);
  const tomorrow = await from(4)('POST', '/api/signup', { username: 'invited-two', password: PASSWORD, inviteCode: second.code });
  assert.equal(tomorrow.status, 429);
  assert.match((await tomorrow.json()).error, /try again tomorrow/);
  assert.equal(await db.get('SELECT 1 AS x FROM users WHERE username = ?', 'invited-two'), null);
  assert.equal(await counted('signup-day'), 2, 'a refused sign-up is not counted');
  assert.equal(await counted('signup-made:203.0.113.4'), 0, 'and leaves no counter for the address behind');
  assert.equal((await from(4)('GET', `/api/invites/${second.code}`)).status, 200, 'the invitation is still good');
  await db.run("UPDATE throttle SET reset = 1 WHERE key = 'signup-day'");
  const nextDay = await from(4)('POST', '/api/signup', { username: 'invited-two', password: PASSWORD, inviteCode: second.code });
  assert.equal(nextDay.status, 201, 'and works the next day');
  assert.equal((await nextDay.json()).joined, second.listId);
  db.close();

  // one address cannot multiply itself through invitations either: five new accounts an hour, however they are made
  const chainDb = sqliteAdapter(':memory:');
  const chain = direct(createApp({ db: chainDb, assets: NOTHING, config: { openSignup: '1', signupDailyCap: 50, passwordIterations: 1000 } }), '203.0.113.60');
  let cookie = cookieOf(await chain('POST', '/api/signup', { username: 'chain-0', password: PASSWORD }));
  const statuses = [];
  for (let i = 1; i <= 6; i++) {
    const listId = (await (await chain('GET', '/api/state', undefined, { cookie })).json()).doc.lists[0].id;
    const { code } = await (await chain('POST', '/api/shares', { listId }, { cookie })).json();
    const next = await chain('POST', '/api/signup', { username: `chain-${i}`, password: PASSWORD, inviteCode: code });
    statuses.push(next.status);
    if (next.status === 201) cookie = cookieOf(next);
  }
  assert.deepEqual(statuses, [201, 201, 201, 201, 429, 429], 'the first account and four invited ones, then the hourly limit');
  assert.equal((await chainDb.get('SELECT COUNT(*) AS n FROM users')).n, 5);
  // a sign-up that makes no account gives its place back: a taken name, and an invitation someone else just used
  await chainDb.run('DELETE FROM throttle');
  const before = (await chainDb.get('SELECT COUNT(*) AS n FROM users')).n;
  assert.equal((await chain('POST', '/api/signup', { username: 'chain-0', password: PASSWORD })).status, 409);
  assert.deepEqual((await chainDb.all("SELECT key FROM throttle WHERE key LIKE 'signup-made%' OR key = 'signup-day'")), []);
  assert.equal((await chainDb.get('SELECT COUNT(*) AS n FROM users')).n, before);
  chainDb.close();

  // with sign-up closed, invitations work exactly as before and none of these counters exist
  const closedHost = await account('closed-mode-host');
  const listId = (await view(closedHost)).lists[0].id;
  const code = (await closedHost.json('POST', '/api/shares', { listId })).body.code;
  assert.equal((await new Browser().json('POST', '/api/signup', { username: 'closed-mode-guest', password: PASSWORD, inviteCode: code })).status, 201);
  assert.deepEqual(await running.db.all("SELECT key FROM throttle WHERE key LIKE 'signup-made%' OR key = 'signup-day'"), []);
});

test('sign-ups sent together are held to the limits, however slow the password hashing is', async () => {
  // one address, forty at once: five accounts
  const one = gated(sqliteAdapter(':memory:'), /^INSERT INTO users/);
  const app = createApp({ db: one.db, assets: NOTHING, config: { openSignup: '1', signupDailyCap: 10, passwordIterations: 1000 } });
  const sent = await burst(one, Array.from({ length: 40 }, (_, i) => () => direct(app, '203.0.113.50')('POST', '/api/signup', { username: `burst-${i}`, password: PASSWORD })));
  assert.equal(sent.atGate, 5, 'only five were ever on their way to an account; the rest were refused before any slow work');
  assert.deepEqual([sent.made, sent.limited], [5, 35]);
  assert.equal((await one.db.get('SELECT COUNT(*) AS n FROM users')).n, 5);
  assert.deepEqual(await counters(one.db), [['signup-day', 5], ['signup-made:203.0.113.50', 5]], 'and the counters say exactly what was made');
  // many addresses at once: the daily allowance holds too
  const sent2 = await (async () => {
    const many = gated(sqliteAdapter(':memory:'), /^INSERT INTO users/);
    const app2 = createApp({ db: many.db, assets: NOTHING, config: { openSignup: '1', signupDailyCap: 3, passwordIterations: 1000 } });
    const out = await burst(many, Array.from({ length: 12 }, (_, i) => () => direct(app2, `198.51.100.${i + 1}`)('POST', '/api/signup', { username: `crowd-${i}`, password: PASSWORD })));
    out.users = (await many.db.get('SELECT COUNT(*) AS n FROM users')).n;
    out.keys = (await counters(many.db)).filter(([key]) => key.startsWith('signup-made'));
    many.db.close();
    return out;
  })();
  assert.deepEqual([sent2.atGate, sent2.made, sent2.limited, sent2.users], [3, 3, 9, 3]);
  assert.equal(sent2.keys.length, 3, 'an address that was turned away by the daily allowance keeps its own hourly place');
  one.db.close();
  // two people asking for the same new name in the same instant: one account, one polite refusal
  const pair = gated(sqliteAdapter(':memory:'), /^INSERT INTO users/);
  const closed = direct(createApp({ db: pair.db, assets: NOTHING, config: { setupCode: SETUP, passwordIterations: 1000 } }), '203.0.113.70');
  const twins = await burst(pair, [1, 2].map(() => () => closed('POST', '/api/signup', { username: 'same-name', password: PASSWORD, setupCode: SETUP })));
  assert.equal(twins.atGate, 2);
  assert.deepEqual(twins.statuses.sort(), [201, 409]);
  assert.equal((await pair.db.get('SELECT COUNT(*) AS n FROM users')).n, 1);
  pair.db.close();
});

test('password and recovery-code guesses sent together are counted like guesses sent one by one', async () => {
  const gate = gated(sqliteAdapter(':memory:'), /^SELECT (id, username, pw_hash|u\.id AS id, r\.code_hash)/);
  const app = createApp({ db: gate.db, assets: NOTHING, config: { setupCode: SETUP, passwordIterations: 1000 } });
  const from = n => direct(app, `203.0.113.${n}`);
  const made = await from(1)('POST', '/api/signup', { username: 'burst-target', password: PASSWORD, setupCode: SETUP });
  assert.equal(made.status, 201);
  const guesses = await burst(gate, Array.from({ length: 40 }, (_, i) => () => from(80)('POST', '/api/login', { username: 'burst-target', password: `guess number ${i} is wrong` })));
  assert.equal(guesses.atGate, 8, 'eight guesses reach the password check; thirty-two are refused before it');
  assert.deepEqual([guesses.refused, guesses.limited], [8, 32]);
  assert.equal((await gate.db.get("SELECT count FROM throttle WHERE key = 'login:burst-target'")).count, 8);
  assert.equal((await from(81)('POST', '/api/login', { username: 'burst-target', password: PASSWORD })).status, 429, 'and the name is locked for a while, as after eight slow guesses');
  await gate.db.run('DELETE FROM throttle');
  // a right password is not counted: nothing is left in the table after it
  assert.equal((await from(81)('POST', '/api/login', { username: 'burst-target', password: PASSWORD })).status, 200);
  assert.deepEqual(await gate.db.all('SELECT key, count FROM throttle'), [], 'a successful sign-in leaves no counter behind');
  assert.equal((await from(81)('POST', '/api/login', { username: 'burst-target', password: 'one wrong guess here' })).status, 401);
  assert.equal((await from(81)('POST', '/api/login', { username: 'burst-target', password: PASSWORD })).status, 200);
  assert.deepEqual(await counters(gate.db), [['login-ip:203.0.113.81', 1], ['login:burst-target', 1]], 'the wrong guess stays counted');
  await gate.db.run('DELETE FROM throttle');
  // the same for recovery codes (the first gate stays open; a fresh one stands in front of it)
  const gate2 = gated(gate.db, /^SELECT u\.id AS id, r\.code_hash/);
  const app2 = createApp({ db: gate2.db, assets: NOTHING, config: { setupCode: SETUP, passwordIterations: 1000 } });
  const tries = await burst(gate2, Array.from({ length: 40 }, () => () => direct(app2, '203.0.113.90')('POST', '/api/recover', { username: 'burst-target', code: 'ABCDE-FGHJK-MNPQR-STVWX', newPassword: 'whatever it takes' })));
  assert.equal(tries.atGate, 8);
  assert.deepEqual([tries.refused, tries.limited], [8, 32]);
  gate.db.close();
});

test('a sign-in with the old password that is still in flight gets no session once the password has changed, been recovered, or the account is gone', async () => {
  for (const what of ['change', 'recover', 'delete']) {
    const plain = sqliteAdapter(':memory:');
    const hook = interruptible(plain, /^SELECT id, username, pw_hash/);
    const app = direct(createApp({ db: hook.db, assets: NOTHING, config: { setupCode: SETUP, passwordIterations: 1000 } }), '203.0.113.5');
    const name = `in-flight-${what}`;
    const made = await app('POST', '/api/signup', { username: name, password: PASSWORD, setupCode: SETUP });
    const phone = cookieOf(made), code = (await made.json()).recoveryCode;
    const id = (await plain.get('SELECT id FROM users WHERE username = ?', name)).id;
    // The late sign-in has read the account's old password hash; before it gets any further, this happens:
    let done, kept = null;
    hook.during(async () => {
      if (what === 'change') done = await app('POST', '/api/account/password', { current: PASSWORD, next: 'a brand new passphrase' }, { cookie: phone });
      if (what === 'recover') { done = await app('POST', '/api/recover', { username: name, code, newPassword: 'a brand new passphrase' }); kept = cookieOf(done); }
      if (what === 'delete') done = await app('POST', '/api/account/delete', { password: PASSWORD }, { cookie: phone });
    });
    const late = await app('POST', '/api/login', { username: name, password: PASSWORD });
    assert.equal(done.status, 200, `${what}: went through in the middle of the sign-in`);
    assert.equal(late.status, 401, `${what}: the sign-in that started with the old password is refused`);
    assert.deepEqual(late.headers.getSetCookie(), [], `${what}: and is handed no cookie`);
    const sessions = await plain.all('SELECT token_hash FROM sessions WHERE user_id = ?', id);
    if (what === 'delete') {
      assert.equal(sessions.length, 0, 'delete: no session row names the deleted account');
      for (const table of await tablesOf(plain)) assert.ok(!JSON.stringify(await plain.all(`SELECT * FROM ${table}`)).includes(id), `delete: nothing about the account is left in ${table}`);
    } else {
      assert.equal(sessions.length, 1, `${what}: the only session is the one that made the change`);
      assert.equal((await app('GET', '/api/state', undefined, { cookie: what === 'change' ? phone : kept })).status, 200);
      assert.equal((await app('POST', '/api/login', { username: name, password: 'a brand new passphrase' })).status, 200, `${what}: the new password signs in`);
    }
    plain.close();
  }
  // On a host without transactions a sign-in can land between "sessions deleted" and "account deleted". Its row goes too.
  const bare = new DatabaseSync(':memory:');
  bare.exec(SCHEMA + SCHEMA_2 + SCHEMA_3 + SCHEMA_4);
  const hook = interruptible(plainAdapter(bare), /^DELETE FROM docs WHERE user_id/);
  const app = direct(createApp({ db: hook.db, assets: NOTHING, config: { setupCode: SETUP, passwordIterations: 1000 } }), '203.0.113.6');
  const phone = cookieOf(await app('POST', '/api/signup', { username: 'no-transactions', password: PASSWORD, setupCode: SETUP }));
  let tablet;
  hook.during(async () => { tablet = await app('POST', '/api/login', { username: 'no-transactions', password: PASSWORD }); });
  assert.equal((await app('POST', '/api/account/delete', { password: PASSWORD }, { cookie: phone })).status, 200);
  assert.equal(tablet.status, 200, 'the account still existed at that instant, so the sign-in went through');
  assert.equal(bare.prepare('SELECT COUNT(*) AS n FROM sessions').get().n, 0, 'and its session went with the account');
  assert.equal((await app('GET', '/api/state', undefined, { cookie: cookieOf(tablet) })).status, 401);
  bare.close();
});

test('requests of an account still in flight while it is deleted leave nothing of it behind, and never leave someone else\'s list shared with nobody', async () => {
  const redirectUri = 'https://assistant.example/callback';
  // Each request has passed its sign-in check (or read its code or token) when the account is deleted, and then carries on.
  const cases = [
    ['a new recovery code', /^SELECT id, username, pw_hash/, (app, me) => app('POST', '/api/account/recovery', { password: PASSWORD }, { cookie: me.cookie }), 401],
    ['an invitation to one of its lists', /^SELECT member_id FROM shares/, (app, me) => app('POST', '/api/shares', { listId: me.listId }, { cookie: me.cookie }), 409],
    ['joining someone else\'s list', /^SELECT s\.list_id, s\.owner_id/, (app, me) => app('POST', '/api/shares/accept', { code: me.invite }, { cookie: me.cookie }), 409],
    ['a change that sets a reminder', /^UPDATE docs SET version = \?, json/, (app, me) => app('POST', '/api/ops', { ops: [op({ type: 'set_due', listId: me.listId, itemId: me.taskId, due: { date: '2031-03-04', time: '09:00', at: Date.now() + 86_400_000, remind: true } })] }, { cookie: me.cookie }), null],
    ['approving an assistant', /^DELETE FROM oauth_codes WHERE expires/, (app, me) => me.approve(), 401],
    ['an assistant collecting its code', /^DELETE FROM oauth_codes WHERE code_hash/, (app, me) => me.collect(), 400],
    ['an assistant refreshing its token', /^DELETE FROM oauth_tokens WHERE token_hash/, (app, me) => me.refresh(), 400],
  ];
  for (const [what, pattern, request, status] of cases) {
    const plain = sqliteAdapter(':memory:');
    const hook = interruptible(plain, pattern);
    const handler = createApp({ db: hook.db, assets: NOTHING, config: { setupCode: SETUP, passwordIterations: 1000 } });
    const app = direct(handler, '203.0.113.7');
    const form = (path, fields, cookie = '') => handler(new Request('http://localhost' + path, { method: 'POST', redirect: 'manual',
      headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'http://localhost', ...(cookie ? { cookie } : {}) }, body: new URLSearchParams(fields) }), { ip: '203.0.113.7' });
    const signUp = async name => cookieOf(await app('POST', '/api/signup', { username: name, password: PASSWORD, setupCode: SETUP }));
    const me = { cookie: await signUp('leaving-mid-request'), listId: randomUUID(), taskId: randomUUID() };
    const host = await signUp('host-of-a-list'), hostList = randomUUID();
    await app('POST', '/api/ops', { ops: [op({ type: 'add_list', id: me.listId, name: 'Mine', color: 'teal' }), op({ type: 'add_item', listId: me.listId, id: me.taskId, text: 'Remind me' })] }, { cookie: me.cookie });
    await app('POST', '/api/ops', { ops: [op({ type: 'add_list', id: hostList, name: 'Host\'s list', color: 'rose' })] }, { cookie: host });
    me.invite = (await (await app('POST', '/api/shares', { listId: hostList }, { cookie: host })).json()).code;
    // an assistant: registered, its request ready for approval, then approved, collected and refreshed as each case needs
    const client = (await (await app('POST', '/oauth/register', { client_name: 'Sample Assistant', redirect_uris: [redirectUri] })).json()).client_id;
    const verifier = randomBytes(32).toString('base64url');
    const params = { response_type: 'code', client_id: client, redirect_uri: redirectUri, code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256', state: 's', scope: 'lists:read lists:write' };
    const consent = await (await handler(new Request('http://localhost/oauth/authorize?' + new URLSearchParams(params), { headers: { cookie: me.cookie } }), { ip: '203.0.113.7' })).text();
    me.approve = () => form('/oauth/authorize', { ...params, csrf: consent.match(/name="csrf" value="([0-9a-f]+)"/)[1], decision: 'allow', allow_write: '1' }, me.cookie);
    let tokens = null;
    if (/collecting|refreshing/.test(what)) {
      const code = new URL((await me.approve()).headers.get('location')).searchParams.get('code');
      me.collect = () => form('/oauth/token', { grant_type: 'authorization_code', code, client_id: client, redirect_uri: redirectUri, code_verifier: verifier });
      if (what.includes('refreshing')) tokens = await (await me.collect()).json();
    }
    me.refresh = () => form('/oauth/token', { grant_type: 'refresh_token', refresh_token: tokens.refresh_token, client_id: client });
    const id = (await plain.get('SELECT id FROM users WHERE username = ?', 'leaving-mid-request')).id;

    let deleted;
    hook.during(async () => { deleted = await app('POST', '/api/account/delete', { password: PASSWORD }, { cookie: me.cookie }); });
    const late = await request(app, me);
    assert.equal(deleted?.status, 200, `${what}: the deletion went through in the middle of it`);
    if (status) assert.equal(late.status, status, `${what}: and it is refused`);
    for (const table of await tablesOf(plain)) {
      const rows = JSON.stringify(await plain.all(`SELECT * FROM ${table}`));
      assert.ok(!rows.includes(id) && !rows.includes('leaving-mid-request'), `${what}: nothing about the deleted account is left in ${table}`);
    }
    // the person whose invitation it was can still share their list as usual
    assert.equal((await app('POST', '/api/shares', { listId: hostList }, { cookie: host })).status, 201, `${what}: the host's list can be shared again`);
    assert.notEqual((await (await app('GET', '/api/state', undefined, { cookie: host })).json()).doc.lists.find(l => l.id === hostList).shared?.with, null);
    plain.close();
  }
});

test('names, passwords and codes must be text: anything else is refused before any work and changes nothing', async () => {
  await clearThrottle();
  const d = await account('text-only');
  const stored = await running.db.get('SELECT * FROM users WHERE username = ?', 'text-only');
  const fresh = () => new Browser();
  for (const odd of [42, true, {}, [], ['x'], { toString: 1 }, { $ne: null }]) {
    const label = JSON.stringify(odd);
    const tries = {
      'new password': await d.json('POST', '/api/account/password', { current: PASSWORD, next: odd }),
      'current password': await d.json('POST', '/api/account/password', { current: odd, next: 'a perfectly fine passphrase' }),
      'delete password': await d.json('POST', '/api/account/delete', { password: odd }),
      'recovery password': await d.json('POST', '/api/account/recovery', { password: odd }),
      'recover code': await fresh().json('POST', '/api/recover', { username: 'text-only', code: odd, newPassword: 'a perfectly fine passphrase' }),
      'recover new password': await fresh().json('POST', '/api/recover', { username: 'text-only', code: d.recoveryCode, newPassword: odd }),
      'recover username': await fresh().json('POST', '/api/recover', { username: odd, code: d.recoveryCode, newPassword: 'a perfectly fine passphrase' }),
      'sign-in password': await fresh().json('POST', '/api/login', { username: 'text-only', password: odd }),
      'sign-in username': await fresh().json('POST', '/api/login', { username: odd, password: PASSWORD }),
      'sign-up password': await fresh().json('POST', '/api/signup', { username: 'text-only-two', password: odd, setupCode: SETUP }),
      'sign-up setup code': await fresh().json('POST', '/api/signup', { username: 'text-only-two', password: PASSWORD, setupCode: odd }),
    };
    for (const [field, res] of Object.entries(tries)) assert.equal(res.status, 400, `${field} = ${label} is refused, not turned into text (and never a 500)`);
  }
  assert.deepEqual(await running.db.get('SELECT * FROM users WHERE username = ?', 'text-only'), stored, 'the password is what it was: nobody now has the password "[object Object]"');
  assert.equal(await running.db.get('SELECT 1 AS x FROM users WHERE username = ?', 'text-only-two'), null);
  assert.deepEqual(await running.db.all('SELECT key FROM throttle'), [], 'none of it was counted, because none of it reached the slow password work');
  assert.equal((await d.json('GET', '/api/state')).status, 200);
  // a code wrapped in a list used to be accepted; now only the text itself is
  assert.equal((await fresh().json('POST', '/api/recover', { username: 'text-only', code: [d.recoveryCode], newPassword: 'a perfectly fine passphrase' })).status, 400);
  assert.equal((await fresh().json('POST', '/api/recover', { username: 'text-only', code: d.recoveryCode, newPassword: 'a perfectly fine passphrase' })).status, 200);
  await clearThrottle();
});

test('when sharing ends, a guest who held nothing but that list gets a list of their own and keeps no pointer to it', async () => {
  await clearThrottle();
  const lonely = async (ownerName, guestName) => {       // a guest whose only list is the one shared with them
    const owner = await account(ownerName), guest = await account(guestName);
    const shared = await share(owner, guest, `${ownerName} shares this`);
    const own = (await view(guest)).lists.find(l => l.id !== shared).id;
    assert.deepEqual(await ops(guest, { type: 'delete_list', listId: own }), [true]);
    assert.deepEqual((await view(guest)).lists.map(l => l.id), [shared]);
    return { owner, guest, shared, ownerId: await idOf(ownerName), guestId: await idOf(guestName) };
  };
  const stored = async id => (await running.db.get('SELECT json FROM docs WHERE user_id = ?', id)).json;
  const endings = {
    'the owner deletes their account': ({ owner }) => owner.json('POST', '/api/account/delete', { password: PASSWORD }),
    'the owner stops sharing': ({ owner, shared }) => owner.json('DELETE', `/api/shares/${shared}`),
    'the guest leaves': ({ guest, shared }) => guest.json('DELETE', `/api/shares/${shared}`),
  };
  let n = 0;
  for (const [how, end] of Object.entries(endings)) {
    const pair = await lonely(`pointer-owner-${++n}`, `pointer-guest-${n}`);
    assert.ok((await stored(pair.guestId)).includes(pair.ownerId), 'to begin with the guest\'s document points at the owner');
    assert.equal((await end(pair)).status, 200, how);
    const doc = JSON.parse(await stored(pair.guestId));
    assert.deepEqual(doc.lists.map(l => [l.name, l.tasks.length, l.link]), [['Brain dump', 0, undefined]], `${how}: the guest has one empty list of their own`);
    assert.ok(!JSON.stringify(doc.lists).includes(pair.ownerId) && !JSON.stringify(doc.lists).includes('shares this'), `${how}: and no pointer, owner id or list name is left among their lists`);
    assert.deepEqual((await view(pair.guest)).lists.map(l => l.name), ['Brain dump']);
    assert.deepEqual(await ops(pair.guest, { type: 'add_item', listId: doc.lists[0].id, id: randomUUID(), text: 'Carrying on' }), [true]);
  }
  // deleting the account leaves nothing naming it anywhere, this guest's document included
  const gone = await lonely('pointer-owner-last', 'pointer-guest-last');
  await gone.owner.json('POST', '/api/account/delete', { password: PASSWORD });
  for (const [table, rows] of Object.entries(await dump())) assert.ok(!JSON.stringify(rows).includes(gone.ownerId) && !JSON.stringify(rows).includes('pointer-owner-last'), `${table} holds nothing of the deleted account`);
  await clearThrottle();
});

test('counters that have run out are cleared by the once-a-minute check too, so a quiet server does not keep addresses', async () => {
  const db = sqliteAdapter(':memory:');
  const app = createApp({ db, assets: NOTHING, config: {} });           // no reminders configured: the tidying still runs
  const soon = Math.floor(Date.now() / 1000) + 600;
  await db.run("INSERT INTO throttle (key, count, reset) VALUES ('login-ip:198.51.100.7', 3, 1000), ('signup-made:198.51.100.8', 1, 2000), ('login:still-counting', 2, ?)", soon);
  assert.deepEqual(await app.runReminders(), { sent: 0, skipped: 'not configured' });
  assert.deepEqual(await counters(db), [['login:still-counting', 2]]);
  db.close();
});

test('one IPv6 network counts as one address for every limit; an IPv4 address stands for itself', async () => {
  const net = '2001:db8:1234:5678::/64';
  for (const inside of ['2001:db8:1234:5678::1', '2001:db8:1234:5678:aaaa:bbbb:cccc:dddd', '2001:DB8:1234:5678::9', '[2001:db8:1234:5678::2]', '2001:0db8:1234:5678:0000:0000:0000:0003', '2001:db8:1234:5678::7%eth0']) assert.equal(addressKey(inside), net, inside);
  assert.equal(addressKey('2001:db8:1234:5679::1'), '2001:db8:1234:5679::/64', 'the neighbouring network is someone else');
  assert.equal(addressKey('::1'), '0:0:0:0::/64');
  for (const v4 of ['203.0.113.7', '::ffff:203.0.113.7', '::ffff:cb00:7107', '0:0:0:0:0:ffff:cb00:7107']) assert.equal(addressKey(v4), '203.0.113.7', v4);
  assert.equal(addressKey('203.0.113.8'), '203.0.113.8');
  for (const [odd, kept] of [[undefined, 'unknown'], ['', 'unknown'], ['unknown', 'unknown'], ['not an address', 'not an address'], ['1:2:3', '1:2:3'], ['a::b::c', 'a::b::c'], ['12345::1', '12345::1']]) assert.equal(addressKey(odd), kept, JSON.stringify(odd));
  assert.ok(addressKey('x'.repeat(500)).length <= 64);

  const db = sqliteAdapter(':memory:');
  const app = createApp({ db, assets: NOTHING, config: { openSignup: '1', signupDailyCap: 12, passwordIterations: 1000 } });
  const signup = (username, ip) => direct(app, ip)('POST', '/api/signup', { username, password: PASSWORD });
  const statuses = [];
  for (let i = 1; i <= 12; i++) statuses.push((await signup(`v6-${i}`, `2001:db8:1234:5678::${i.toString(16)}`)).status);
  assert.deepEqual(statuses, [201, 201, 201, 201, 201, 429, 429, 429, 429, 429, 429, 429], 'twelve addresses inside one network share that network\'s five an hour');
  assert.equal((await signup('v6-neighbour', '2001:db8:1234:5679::1')).status, 201, 'a newcomer on another network is not shut out');
  assert.equal((await signup('v4-elsewhere', '198.51.100.77')).status, 201);
  assert.deepEqual(await counters(db), [['signup-day', 7], ['signup-made:198.51.100.77', 1], ['signup-made:2001:db8:1234:5678::/64', 5], ['signup-made:2001:db8:1234:5679::/64', 1]]);
  // wrong passwords from all over one network are one address's worth of guesses
  await db.run('DELETE FROM throttle');
  const guess = i => direct(app, `2001:db8:aaaa:bbbb::${i.toString(16)}`)('POST', '/api/login', { username: `nobody-${i}`, password: 'wrong wrong wrong' });
  for (let i = 1; i <= 30; i++) assert.equal((await guess(i)).status, 401);
  assert.equal((await guess(31)).status, 429);
  db.close();
});
test('sync that names its account is refused, and changes nothing, when the browser\'s session belongs to someone else', async () => {
  const ada = await account('named-ada'), ben = await account('named-ben');
  const adaList = (await view(ada)).lists[0].id, benBefore = await ben.json('GET', '/api/state');
  // ben's session, asked for ada's lists (the app holds ada's; ben signed in by another door in the same browser)
  const look = await ben.json('GET', '/api/state', undefined, { 'x-quiet-user': 'named-ada' });
  assert.equal(look.status, 401);
  assert.deepEqual(look.body, { error: 'This browser is signed in to a different account.', otherAccount: true }, 'no lists in the answer, and the app can tell this from an ended session');
  const sent = await ben.json('POST', '/api/ops', { ops: [op({ type: 'add_item', listId: adaList, id: randomUUID(), text: 'Meant for ada' }), op({ type: 'add_list', id: randomUUID(), name: 'Also meant for ada', color: 'teal' })] }, { 'x-quiet-user': 'named-ada' });
  assert.equal(sent.status, 401);
  assert.equal(sent.body.otherAccount, true);
  assert.deepEqual(await ben.json('GET', '/api/state'), benBefore, 'ben\'s account is exactly as it was');
  // the account the session belongs to, named or not (older apps name nobody), is served as before
  assert.equal((await ben.json('GET', '/api/state', undefined, { 'x-quiet-user': 'named-ben' })).status, 200);
  assert.deepEqual((await ada.json('POST', '/api/ops', { ops: [op({ type: 'add_item', listId: adaList, id: randomUUID(), text: 'Hers' })] }, { 'x-quiet-user': 'named-ada' })).body.results.map(r => r.ok), [true]);
  // no session at all is still the plain "sign in first", so the app reads it as signed out
  const none = await new Browser().json('GET', '/api/state', undefined, { 'x-quiet-user': 'named-ada' });
  assert.deepEqual([none.status, none.body], [401, { error: 'Sign in first.' }]);
});

// The tables exactly as the deployed database has them today (migrations 0001 to 0003), frozen here on purpose.
const DEPLOYED_SCHEMA = `
CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, username TEXT UNIQUE NOT NULL, pw_hash TEXT NOT NULL, pw_salt TEXT NOT NULL, pw_iter INTEGER NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS docs (user_id TEXT PRIMARY KEY, version INTEGER NOT NULL, json TEXT NOT NULL, seen TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS oauth_clients (client_id TEXT PRIMARY KEY, name TEXT NOT NULL, redirect_uris TEXT NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS oauth_codes (code_hash TEXT PRIMARY KEY, client_id TEXT NOT NULL, user_id TEXT NOT NULL, redirect_uri TEXT NOT NULL, challenge TEXT NOT NULL, scope TEXT NOT NULL, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS oauth_grants (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, client_id TEXT NOT NULL, scope TEXT NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS oauth_tokens (token_hash TEXT PRIMARY KEY, kind TEXT NOT NULL, grant_id TEXT NOT NULL, user_id TEXT NOT NULL, scope TEXT NOT NULL, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS throttle (key TEXT PRIMARY KEY, count INTEGER NOT NULL, reset INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS shares (list_id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, member_id TEXT, invite_hash TEXT, invite_expires INTEGER, created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS shares_member ON shares (member_id);
CREATE INDEX IF NOT EXISTS shares_owner ON shares (owner_id);
CREATE TABLE IF NOT EXISTS push_subs (endpoint TEXT PRIMARY KEY, user_id TEXT NOT NULL, p256dh TEXT NOT NULL, auth TEXT NOT NULL, created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS push_subs_user ON push_subs (user_id);
CREATE TABLE IF NOT EXISTS reminders (user_id TEXT NOT NULL, task_id TEXT NOT NULL, list_id TEXT NOT NULL, at INTEGER NOT NULL, sent INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user_id, task_id, at));
CREATE INDEX IF NOT EXISTS reminders_due ON reminders (sent, at);
`;
const plainAdapter = database => ({          // the smallest host: no transactions on offer
  get: async (sql, ...params) => database.prepare(sql).get(...params) ?? null,
  all: async (sql, ...params) => database.prepare(sql).all(...params),
  run: async (sql, ...params) => ({ changes: Number(database.prepare(sql).run(...params).changes) }),
});

test('a database with today\'s deployed tables is upgraded in place: nothing lost, old account keeps working, and it can be run again', async () => {
  // the frozen statements really are what the earlier migrations created, and the new migration is only the new table
  const migration = async name => (await readFile(new URL(`../server/migrations/${name}`, import.meta.url), 'utf8')).split('\n').filter(line => !line.startsWith('--')).join('\n').trim();
  assert.equal([await migration('0001_init.sql'), await migration('0002_shares.sql'), await migration('0003_reminders.sql')].join('\n'), DEPLOYED_SCHEMA.trim());
  assert.equal((SCHEMA + SCHEMA_2 + SCHEMA_3).replace(/\n+/g, '\n').trim(), DEPLOYED_SCHEMA.trim(), 'the earlier schema constants were not edited');
  assert.equal(await migration('0004_recovery.sql'), SCHEMA_4.trim());
  assert.match(SCHEMA_4, /^\s*CREATE TABLE IF NOT EXISTS recovery \(/);
  assert.ok(!/DROP|ALTER|DELETE|UPDATE|INSERT/i.test(SCHEMA_4), 'the upgrade only ever adds');

  const old = new DatabaseSync(':memory:');
  old.exec(DEPLOYED_SCHEMA);
  const userId = randomUUID(), salt = '0f'.repeat(16), token = randomBytes(32).toString('base64url');
  const doc = { version: 2, lists: [{ id: randomUUID(), name: 'From before the upgrade', color: 'sage', rev: 3, tasks: [{ id: randomUUID(), text: 'Still here afterwards', done: false, rev: 1 }] }], stats: { cleared: 4 } };
  const hash = pbkdf2Sync(PASSWORD.normalize('NFKC'), Buffer.from(salt, 'hex'), 1000, 32, 'sha256').toString('hex');
  const future = Math.floor(Date.now() / 1000) + 86_400;
  old.prepare('INSERT INTO users VALUES (?, ?, ?, ?, ?, ?)').run(userId, 'long-time-owner', hash, salt, 1000, 1_700_000_000);
  old.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run(createHash('sha256').update(token).digest('hex'), userId, future);
  old.prepare('INSERT INTO docs VALUES (?, ?, ?, ?)').run(userId, 41, JSON.stringify(doc), '["an-earlier-change-id"]');
  old.prepare('INSERT INTO oauth_clients VALUES (?, ?, ?, ?)').run('client-1', 'Sample Assistant', '["https://assistant.example/callback"]', future);
  old.prepare('INSERT INTO oauth_grants VALUES (?, ?, ?, ?, ?)').run('grant-1', userId, 'client-1', 'lists:read lists:write', 1_700_000_100);
  old.prepare('INSERT INTO oauth_tokens VALUES (?, ?, ?, ?, ?, ?)').run('ab'.repeat(32), 'refresh', 'grant-1', userId, 'lists:read lists:write', future);
  old.prepare('INSERT INTO shares VALUES (?, ?, NULL, ?, ?, ?)').run(doc.lists[0].id, userId, 'cd'.repeat(32), future, 1_700_000_200);
  old.prepare('INSERT INTO push_subs VALUES (?, ?, ?, ?, ?)').run('https://push.example.net/old-device', userId, 'p256dh-sample', 'auth-sample', 1_700_000_300);
  old.prepare('INSERT INTO reminders VALUES (?, ?, ?, ?, 0)').run(userId, doc.lists[0].tasks[0].id, doc.lists[0].id, Date.now() + 86_400_000);
  const OLD_TABLES = old.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all().map(row => row.name);
  assert.equal(OLD_TABLES.length, 11);
  const snapshot = () => Object.fromEntries(OLD_TABLES.map(table => [table, old.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all()]));
  const beforeUpgrade = snapshot();
  assert.equal(old.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name = 'recovery'").get().n, 0);

  const config = { setupCode: 'abc', passwordIterations: 1000 };
  const app = createApp({ db: plainAdapter(old), assets: async () => new Response('x'), config });
  const cookie = `ql_session=${token}`;
  const call = (handler, method, path, body, headers = {}) => handler(new Request('http://localhost' + path, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(method !== 'GET' ? { 'x-quiet': '1' } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined }));
  // the session made before the upgrade still works, and the lists come back byte for byte
  const state = await call(app, 'GET', '/api/state', undefined, { cookie });
  assert.equal(state.status, 200);
  assert.deepEqual(await state.json(), { version: 41, doc: { ...doc, lists: [{ ...doc.lists[0], shared: { role: 'owner', pending: true } }] } });
  assert.equal(old.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'recovery'").get().n, 1, 'the new table was created on first use');
  assert.deepEqual(snapshot(), beforeUpgrade, 'every row that was there is still there, unchanged');
  assert.deepEqual(old.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name != 'recovery' ORDER BY name").all().map(r => r.sql + ';').sort(),
    DEPLOYED_SCHEMA.trim().split('\n').filter(s => s.startsWith('CREATE TABLE')).map(s => s.replace(' IF NOT EXISTS', '')).sort(), 'no existing table was altered');

  // a second start on the same database (and a third) changes nothing: the upgrade is safe to repeat
  for (let i = 0; i < 2; i++) {
    const again = createApp({ db: plainAdapter(old), assets: async () => new Response('x'), config });
    assert.equal((await call(again, 'GET', '/api/state', undefined, { cookie })).status, 200);
  }
  assert.deepEqual(snapshot(), beforeUpgrade);

  // the old account signs in with its old password and can now get a recovery code, which works
  const login = await call(app, 'POST', '/api/login', { username: 'long-time-owner', password: PASSWORD });
  assert.equal(login.status, 200);
  const fresh = login.headers.getSetCookie()[0].split(';')[0];
  const noCodeYet = await call(app, 'POST', '/api/recover', { username: 'long-time-owner', code: 'ABCDE-FGHJK-MNPQR-STVWX', newPassword: 'nothing to recover with' });
  assert.equal(noCodeYet.status, 401);
  const made = await (await call(app, 'POST', '/api/account/recovery', { password: PASSWORD }, { cookie: fresh })).json();
  assert.match(made.recoveryCode, CODE);
  const afterUse = snapshot();
  for (const table of OLD_TABLES.filter(t => !['sessions', 'throttle'].includes(t))) assert.deepEqual(afterUse[table], beforeUpgrade[table], `${table} still holds exactly the old rows`);
  assert.deepEqual(afterUse.sessions.slice(0, 1), beforeUpgrade.sessions);

  // and on this smallest host (no transactions) deletion still removes the whole account, old rows included
  const gone = await call(app, 'POST', '/api/account/delete', { password: PASSWORD }, { cookie: fresh });
  assert.equal(gone.status, 200);
  for (const table of (await tablesOf(plainAdapter(old))).filter(t => t !== 'throttle')) assert.equal(old.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n, 0, `${table} is empty after the only account is deleted`);
  assert.deepEqual(old.prepare('SELECT key FROM throttle').all().map(r => r.key), ['recover-ip:unknown'], 'only the counter for the address is left, and it names nobody');
  old.close();
});

test('the database adapters run a group of statements as one unit', async () => {
  const db = sqliteAdapter(':memory:');
  await db.run("INSERT INTO throttle (key, count, reset) VALUES ('kept', 1, 1)");
  await assert.rejects(db.batch([['DELETE FROM throttle WHERE key = ?', 'kept'], ['DELETE FROM no_such_table WHERE x = ?', 1]]));
  assert.equal((await db.all('SELECT key FROM throttle')).length, 1, 'a failure part-way undoes the statements before it');
  await db.batch([['DELETE FROM throttle WHERE key = ?', 'kept'], ['INSERT INTO throttle (key, count, reset) VALUES (?, 1, 1)', 'new']]);
  assert.deepEqual((await db.all('SELECT key FROM throttle')).map(r => r.key), ['new']);
  db.close();
});

test('meta is public and cacheable; the contact address appears only when set to something that looks like one', async () => {
  const res = await fetch(base + '/api/meta');
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { contact: null, signup: 'code' });
  assert.equal(res.headers.get('cache-control'), 'public, max-age=300');
  assert.equal(res.headers.get('set-cookie'), null);
  const metaWith = async contact => {
    const db = sqliteAdapter(':memory:');
    const app = createApp({ db, assets: async () => new Response('x'), config: { contact } });
    const body = await (await app(new Request('http://localhost/api/meta'))).json();
    db.close();
    return body.contact;
  };
  assert.equal(await metaWith('hello@quietlist.example'), 'hello@quietlist.example');
  assert.equal(await metaWith('  hello@quietlist.example '), 'hello@quietlist.example');
  for (const bad of [undefined, '', 'not an address', 'a@b', '<script>@x.example', 'two words@x.example', 'x'.repeat(250) + '@x.example']) assert.equal(await metaWith(bad), null, JSON.stringify(bad));
});

test('asset links: 404 until configured, then exactly the owner\'s JSON; nonsense is ignored', async () => {
  assert.equal((await fetch(base + '/.well-known/assetlinks.json')).status, 404);
  const links = [{ relation: ['delegate_permission/common.handle_all_urls'], target: { namespace: 'android_app', package_name: 'example.quietlist.sample', sha256_cert_fingerprints: ['AA:BB:CC'] } }];
  const serve = async assetLinks => {
    const db = sqliteAdapter(':memory:');
    const app = createApp({ db, assets: async () => new Response('asset', { headers: { 'content-type': 'text/plain' } }), config: { assetLinks } });
    const res = await app(new Request('http://localhost/.well-known/assetlinks.json'));
    const out = { status: res.status, type: res.headers.get('content-type'), text: await res.text(), nosniff: res.headers.get('x-content-type-options') };
    db.close();
    return out;
  };
  const good = await serve(JSON.stringify(links));
  assert.equal(good.status, 200);
  assert.match(good.type, /^application\/json/);
  assert.deepEqual(JSON.parse(good.text), links);
  assert.equal(good.nosniff, 'nosniff');
  assert.equal((await serve(links)).status, 200, 'an already-parsed value works too');
  for (const bad of [undefined, '', '{', '{}', '[]', '"text"', '[{"relation":"x","target":{}}]', '[{"relation":["x"]}]', JSON.stringify([{ relation: ['x'], target: { namespace: 5 } }])]) {
    assert.equal((await serve(bad)).status, 404, `ignored: ${bad}`);
  }
  // the assistant discovery documents under /.well-known are untouched by this
  assert.equal((await fetch(base + '/.well-known/oauth-authorization-server')).status, 200);
});

test('the privacy, support and delete pages are served signed out, under the same strict policy, with no inline script or style', async () => {
  for (const name of ['privacy', 'support', 'delete-account']) {
    for (const path of [`/${name}.html`, `/${name}`]) {
      const res = await fetch(base + path);
      assert.equal(res.status, 200, path);
      assert.match(res.headers.get('content-type'), /^text\/html/);
      const policy = res.headers.get('content-security-policy');
      assert.match(policy, /default-src 'none'.*script-src 'self'.*style-src 'self'.*frame-ancestors 'none'/);
      assert.ok(!policy.includes('unsafe-inline'));
      assert.equal(res.headers.get('x-frame-options'), 'DENY');
      const html = await res.text();
      assert.ok(!/<style|style=|<script(?![^>]*\ssrc=)|\son[a-z]+=/i.test(html), `${path} has no inline style, script or handler`);
      assert.ok(!/https?:\/\//.test(html), `${path} loads nothing from anywhere else`);
      assert.match(html, /<a class="back" href="\.\/" data-back/, 'a way back to the app');
    }
  }
  for (const file of ['/pages.css', '/pages.js', '/account.js']) assert.equal((await fetch(base + file)).status, 200, file);
  const worker = await (await fetch(base + '/sw.js')).text();
  for (const file of ['privacy.html', 'support.html', 'delete-account.html', 'pages.css', 'pages.js', 'account.js']) assert.ok(worker.includes(`'${file}'`), `${file} is kept for offline use`);
  // the delete page leads into the app's Account settings, and the policy says the true things
  assert.match(await (await fetch(base + '/delete-account.html')).text(), /href="\.\/\?settings=account#overview"/);
  const privacy = await (await fetch(base + '/privacy.html')).text();
  for (const fact of [/No ads, no analytics, no tracking/, /salted one-way hash/, /Apple, Google or Mozilla/, /Cloudflare/, /children under 13/, /Download a backup file/, /Contact details will be added before the public launch\./]) assert.match(privacy, fact);
  // what the pages say about counters, registrations and other devices is what the server and the app really do
  for (const fact of [/failed attempts to sign in or to use a recovery code/, /new accounts while sign-up is open to everyone, and new assistant registrations/, /by account: test notifications/,
    /the network it belongs to/, /at the latest the next time it counts anything/, /if another account connected the very same assistant app registration/]) assert.match(privacy, fact);
  assert.ok(!/counters that have run out are deleted/.test(privacy) && !/counts recent failed attempts by username and by internet address/.test(privacy), 'the two sentences that were not exactly true are gone');
  const removal = await (await fetch(base + '/delete-account.html')).text(), support = await (await fetch(base + '/support.html')).text();
  for (const fact of [/Nothing of yours is kept on the server/, /set aside on the device before the request is sent/, /Keep these lists on this device/, /Remove them from this device/]) assert.match(removal, fact);
  assert.ok(!/until you sign out there/.test(removal), 'a signed-out device has no sign-out; the page no longer says it does');
  for (const fact of [/the password cannot be recovered/, /Nothing can reach into another device and clear it/, /Remove them from this device/, /Keep these lists on this device/]) assert.match(support, fact);
  assert.ok(!/makes a new code \(it asks for your password\)/.test(support), 'no advice that needs the forgotten password');
  assert.equal((await fetch(base + '/no-such-page')).status, 404);
});

test('the help pages name what the app has now: every Settings path is one a person can follow, and nothing gone is promised', async () => {
  const app = await readFile(new URL('../dist/index.html', import.meta.url), 'utf8');
  const words = html => html.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
  // Settings' groups (h3) and what is inside them (h4 headings, buttons and rows), as a person sees them.
  const groups = [...app.matchAll(/<h3 id="[a-z-]+-title"[^>]*>(.*?)<\/h3>/g)].map(m => words(m[1]));
  const inside = new Set([...app.matchAll(/<(?:h4|button|summary)\b[^>]*>(.*?)<\/(?:h4|button|summary)>/g)].map(m => words(m[1].replace(/<small>.*?<\/small>/, ''))));
  for (const name of ['privacy', 'support', 'delete-account', 'moving-from-microsoft-to-do']) {
    const page = await readFile(new URL(`../dist/${name}.html`, import.meta.url), 'utf8');
    assert.equal(/troph/i.test(page), false, `${name}: trophies are gone from the app`);
    for (const [, path] of page.matchAll(/<span class="path">(?:Settings&nbsp;› )?(.*?)<\/span>/g)) {
      const [first, ...rest] = path.split('&nbsp;› ').map(words);
      if (!rest.length) { assert.ok(groups.includes(first) || inside.has(first), `${name}: "${first}" is in Settings`); continue; }
      assert.ok(groups.includes(first), `${name}: "${first}" is a group in Settings (${groups.join(', ')})`);
      for (const step of rest) assert.ok(inside.has(step), `${name}: "${step}" (under ${first}) is in Settings`);
    }
  }
  // What happens only on the device is said where people look for it.
  const privacy = await readFile(new URL('../dist/privacy.html', import.meta.url), 'utf8');
  for (const fact of [/Bring your lists<\/span> reads the file or text you give it right there; the file is never uploaded/, /never a task or a list’s name/]) assert.match(privacy, fact);
});
