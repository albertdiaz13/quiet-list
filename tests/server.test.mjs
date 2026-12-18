// Server tests: accounts, owner isolation, sync, OAuth, and the MCP endpoint.
// Uses a real HTTP server with an in-memory database and invented sample data only.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { startServer } from '../server/node.js';

let base, running;
const SETUP = 'test-setup-code-not-a-real-secret';
before(async () => { running = await startServer({ port: 0, setupCode: SETUP, passwordIterations: 1000 }); base = running.url; });
after(() => { running.server.close(); running.db.close(); });

const b64url = buffer => buffer.toString('base64url');
class Browser {            // a minimal cookie-keeping client, standing in for one device
  cookie = '';
  async call(method, path, body, headers = {}) {
    const res = await fetch(base + path, { method, redirect: 'manual',
      headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(method !== 'GET' ? { 'x-quiet': '1' } : {}), ...(this.cookie ? { cookie: this.cookie } : {}), ...headers },
      body: body !== undefined ? JSON.stringify(body) : undefined });
    const set = res.headers.getSetCookie();
    if (set.length) this.cookie = set[0].split(';')[0].endsWith('=') ? '' : set[0].split(';')[0];
    return res;
  }
  async json(method, path, body, headers) { const res = await this.call(method, path, body, headers); return { status: res.status, body: res.status === 304 ? null : await res.json(), headers: res.headers }; }
  async form(path, fields) {
    return fetch(base + path, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded', origin: base, ...(this.cookie ? { cookie: this.cookie } : {}) }, body: new URLSearchParams(fields) });
  }
}
async function account(name) {
  const device = new Browser();
  const res = await device.json('POST', '/api/signup', { username: name, password: 'correct horse battery', setupCode: SETUP });
  assert.equal(res.status, 201);
  return device;
}
const op = change => ({ opId: randomUUID(), op: change });
async function firstList(device) { return (await device.json('GET', '/api/state')).body.doc.lists[0]; }

// Walks the OAuth flow the way an assistant would, and returns its tokens.
// Pass `reg` to reuse one registered app (registrations are rate-limited per address).
async function connect(device, { allowWrite = true, redirectUri = 'https://assistant.example/callback', reg = null } = {}) {
  reg ??= await (await fetch(base + '/oauth/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_name: 'Test Assistant', redirect_uris: [redirectUri] }) })).json();
  const verifier = b64url(randomBytes(32));
  const params = { response_type: 'code', client_id: reg.client_id, redirect_uri: redirectUri, code_challenge: b64url(createHash('sha256').update(verifier).digest()), code_challenge_method: 'S256', state: 'xyz', scope: 'lists:read lists:write', resource: base + '/mcp' };
  const consent = await device.call('GET', '/oauth/authorize?' + new URLSearchParams(params));
  const html = await consent.text();
  const csrf = html.match(/name="csrf" value="([0-9a-f]+)"/)?.[1];
  const decided = await device.form('/oauth/authorize', { ...params, csrf, decision: 'allow', ...(allowWrite ? { allow_write: '1' } : {}) });
  const back = new URL(decided.headers.get('location'));
  const code = back.searchParams.get('code');
  const token = await fetch(base + '/oauth/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'authorization_code', code, client_id: reg.client_id, redirect_uri: redirectUri, code_verifier: verifier }) });
  return { reg, verifier, params, code, back, html, csrf, tokens: await token.json(), tokenStatus: token.status };
}
let rpcId = 0;
async function mcp(token, method, params) {
  const res = await fetch(base + '/mcp', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ jsonrpc: '2.0', id: ++rpcId, method, params }) });
  return { status: res.status, headers: res.headers, body: res.status === 200 ? await res.json() : null };
}
const tool = async (token, name, args = {}) => (await mcp(token, 'tools/call', { name, arguments: args })).body.result;
const TOOL_NAMES = ['list_lists', 'get_list', 'list_recently_deleted', 'add_task', 'edit_task', 'complete_task', 'star_task', 'move_task', 'delete_task',
  'clear_done_tasks', 'add_step', 'edit_step', 'delete_step', 'create_list', 'edit_list', 'move_list', 'delete_list', 'restore_deleted', 'suggest_tidy_up'];

test('sign-up needs the setup code and a real password; sign-in works; secrets are not echoed', async () => {
  const d = new Browser();
  assert.equal((await d.json('POST', '/api/signup', { username: 'sam', password: 'correct horse battery', setupCode: 'wrong' })).status, 403);
  assert.equal((await d.json('POST', '/api/signup', { username: 'sam', password: 'short', setupCode: SETUP })).status, 400);
  const made = await d.json('POST', '/api/signup', { username: 'Sam', password: 'correct horse battery', setupCode: SETUP });
  assert.equal(made.status, 201);
  assert.match(made.body.recoveryCode, /^[A-Z2-9]{5}(-[A-Z2-9]{5}){3}$/);           // shown this once; tests/account.test.mjs covers it
  assert.deepEqual(made.body, { user: { username: 'sam' }, joined: null, recoveryCode: made.body.recoveryCode });
  assert.match(made.headers.getSetCookie()[0], /HttpOnly; SameSite=Lax/);
  assert.equal((await d.json('POST', '/api/signup', { username: 'sam', password: 'correct horse battery', setupCode: SETUP })).status, 409);
  const other = new Browser();
  assert.equal((await other.json('GET', '/api/state')).status, 401);
  assert.equal((await other.json('POST', '/api/login', { username: 'sam', password: 'wrong wrong wrong' })).status, 401);
  assert.equal((await other.json('POST', '/api/login', { username: 'nobody', password: 'wrong wrong wrong' })).status, 401);
  assert.equal((await other.json('POST', '/api/login', { username: 'sam', password: 'correct horse battery' })).status, 200);
  assert.equal((await other.json('GET', '/api/session')).body.user.username, 'sam');
  const stored = await running.db.get('SELECT * FROM users WHERE username = ?', 'sam');
  assert.ok(!JSON.stringify(stored).includes('correct horse'));
  const session = await running.db.get('SELECT token_hash FROM sessions LIMIT 1');
  assert.ok(!other.cookie.includes(session.token_hash), 'only a hash of the session token is stored');
  await other.json('POST', '/api/logout');
  assert.equal((await other.json('GET', '/api/state')).status, 401);
});

test('repeated wrong passwords are locked out', async () => {
  await account('locky');
  const d = new Browser();
  for (let i = 0; i < 8; i++) assert.equal((await d.json('POST', '/api/login', { username: 'locky', password: 'nope nope nope' })).status, 401);
  assert.equal((await d.json('POST', '/api/login', { username: 'locky', password: 'correct horse battery' })).status, 429);
  await running.db.run('DELETE FROM throttle');
});

test('two devices on one account see each other\'s changes; retries do not duplicate', async () => {
  const phone = await account('twodev');
  const tablet = new Browser();
  await tablet.json('POST', '/api/login', { username: 'twodev', password: 'correct horse battery' });
  const list = await firstList(phone);
  const itemId = randomUUID();
  const add = op({ type: 'add_item', listId: list.id, id: itemId, text: 'Buy stamps', top: true });
  const first = await phone.json('POST', '/api/ops', { ops: [add] });
  assert.equal(first.body.results[0].ok, true);
  const again = await phone.json('POST', '/api/ops', { ops: [add] });           // the same change, re-sent
  assert.equal(again.body.results[0].repeat, true);
  assert.equal(again.body.version, first.body.version);
  const seen = await tablet.json('GET', '/api/state');
  assert.deepEqual(seen.body.doc.lists[0].tasks.map(t => t.text), ['Buy stamps']);
  assert.equal((await tablet.json('GET', '/api/state', undefined, { 'if-none-match': `"${seen.body.version}"` })).status, 304);
  await tablet.json('POST', '/api/ops', { ops: [op({ type: 'update_item', listId: list.id, itemId, done: true })] });
  assert.equal((await phone.json('GET', '/api/state')).body.doc.lists[0].tasks[0].done, true);
  // a bad change is refused on its own and does not block the good one beside it
  const mixed = await phone.json('POST', '/api/ops', { ops: [op({ type: 'add_item', listId: 'nope', id: randomUUID(), text: 'x' }), op({ type: 'drop_everything' }), op({ type: 'add_item', listId: list.id, id: randomUUID(), text: '<b>kept as text</b>' })] });
  assert.deepEqual(mixed.body.results.map(r => r.ok), [false, false, true]);
});

test('a full account still sweeps and deletes: Recently deleted gives way, and only the lists themselves can be full', async () => {
  const phone = await account('fullhouse');
  const list = await firstList(phone);
  const long = n => `Sample task ${n} `.padEnd(1990, 'x');
  let n = 0, refusal = null;
  while (!refusal && n < 2000) {
    const sent = await phone.json('POST', '/api/ops', { ops: Array.from({ length: 60 }, () => op({ type: 'add_item', listId: list.id, id: randomUUID(), text: long(n++) })) });
    refusal = sent.body.results.find(r => !r.ok)?.error;
  }
  assert.equal(refusal, 'Your lists are full. Sweep away some done tasks, or delete what you no longer need.');
  let doc = (await phone.json('GET', '/api/state')).body.doc;
  const done = doc.lists[0].tasks.slice(0, 100).map(t => t.id);
  await phone.json('POST', '/api/ops', { ops: done.map(itemId => op({ type: 'update_item', listId: list.id, itemId, done: true })) });
  // what the refusal advises works: the sweep goes through and counts, and the room it makes can be used at once
  const swept = await phone.json('POST', '/api/ops', { ops: [op({ type: 'award_sweep', listId: list.id }), op({ type: 'clear_done', listId: list.id })] });
  assert.deepEqual(swept.body.results.map(r => r.ok), [true, true]);
  doc = swept.body.doc;
  assert.equal(doc.lists[0].tasks.filter(t => t.done).length, 0);
  assert.equal(doc.tally.swept, 100);
  assert.ok(JSON.stringify(doc).length <= 900_000);
  assert.ok(doc.trash.length > 0 && doc.trash.length < 100, 'the oldest of the sweep made room, the newest can still come back');
  const added = await phone.json('POST', '/api/ops', { ops: Array.from({ length: 20 }, () => op({ type: 'add_item', listId: list.id, id: randomUUID(), text: long(n++) })) });
  assert.ok(added.body.results.every(r => r.ok));
  assert.ok(JSON.stringify(added.body.doc).length <= 900_000);
  // deleting frees room the same way
  const gone = await phone.json('POST', '/api/ops', { ops: [op({ type: 'delete_item', listId: list.id, itemId: added.body.doc.lists[0].tasks.at(-1).id })] });
  assert.equal(gone.body.results[0].ok, true);
});

test('one account can never read or change another account\'s lists', async () => {
  const ana = await account('ana'), ben = await account('ben');
  const anaList = await firstList(ana);
  const secretId = randomUUID();
  await ana.json('POST', '/api/ops', { ops: [op({ type: 'add_item', listId: anaList.id, id: secretId, text: 'Ana only' })] });
  // Ben tries Ana's ids through every door he has
  const tries = await ben.json('POST', '/api/ops', { ops: [
    op({ type: 'add_item', listId: anaList.id, id: randomUUID(), text: 'intruder' }),
    op({ type: 'update_item', listId: anaList.id, itemId: secretId, text: 'changed' }),
    op({ type: 'delete_item', listId: anaList.id, itemId: secretId }),
    op({ type: 'delete_list', listId: anaList.id }),
  ] });
  assert.ok(tries.body.results.every(r => !r.ok));
  assert.ok(!JSON.stringify((await ben.json('GET', '/api/state')).body).includes('Ana only'));
  const benTokens = (await connect(ben)).tokens;
  assert.ok(!JSON.stringify(await tool(benTokens.access_token, 'list_lists')).includes(anaList.id));
  assert.equal((await tool(benTokens.access_token, 'get_list', { list_id: anaList.id })).isError, true);
  assert.equal((await tool(benTokens.access_token, 'add_task', { list_id: anaList.id, text: 'intruder' })).isError, true);
  assert.equal((await tool(benTokens.access_token, 'complete_task', { list_id: anaList.id, task_id: secretId })).isError, true);
  assert.deepEqual((await ana.json('GET', '/api/state')).body.doc.lists[0].tasks.map(t => [t.text, t.done]), [['Ana only', false]]);
});

test('browser API refuses cross-site and unmarked requests', async () => {
  const d = await account('csrf');
  const list = await firstList(d);
  const body = { ops: [op({ type: 'add_item', listId: list.id, id: randomUUID(), text: 'x' })] };
  assert.equal((await d.call('POST', '/api/ops', body, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await d.call('POST', '/api/ops', body, { 'x-quiet': '' })).status, 403);
  const formPost = await fetch(base + '/api/ops', { method: 'POST', headers: { 'content-type': 'text/plain', 'x-quiet': '1', cookie: d.cookie }, body: JSON.stringify(body) });
  assert.equal(formPost.status, 415);
  assert.equal((await firstList(d)).tasks.length, 0);
  const res = await d.call('GET', '/api/session');
  assert.equal(res.headers.get('access-control-allow-origin'), null);
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
});

test('MCP endpoint demands a token and advertises how to get one', async () => {
  const none = await mcp(null, 'tools/list');
  assert.equal(none.status, 401);
  assert.match(none.headers.get('www-authenticate'), /^Bearer resource_metadata=".+\/\.well-known\/oauth-protected-resource"/);
  assert.equal((await mcp('made-up-token', 'tools/list')).status, 401);
  const resource = await (await fetch(base + '/.well-known/oauth-protected-resource/mcp')).json();
  assert.equal(resource.resource, base + '/mcp');
  const meta = await (await fetch(base + '/.well-known/oauth-authorization-server')).json();
  assert.equal(meta.issuer, resource.authorization_servers[0]);
  assert.deepEqual(meta.code_challenge_methods_supported, ['S256']);
  assert.ok(meta.registration_endpoint && meta.token_endpoint && meta.authorization_endpoint);
});

test('assistant flow: connect, list, add, edit, complete; the phone sees it', async () => {
  const phone = await account('assist');
  const list = await firstList(phone);
  await phone.json('POST', '/api/ops', { ops: [op({ type: 'add_item', listId: list.id, id: randomUUID(), text: 'Label the spice jars' })] });
  const flow = await connect(phone);
  assert.equal(flow.tokenStatus, 200);
  assert.match(flow.html, /Connect Test Assistant\?/);
  assert.equal(flow.back.searchParams.get('state'), 'xyz');
  const t = flow.tokens.access_token;

  const init = await mcp(t, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
  assert.equal(init.body.result.protocolVersion, '2025-06-18');
  const tools = (await mcp(t, 'tools/list')).body.result.tools;
  assert.deepEqual(tools.map(x => x.name), TOOL_NAMES);
  assert.ok(tools.every(x => x.inputSchema.additionalProperties === false && !('scope' in x) && x.title && x.description && x.annotations));
  assert.match(tools.at(-1).description, /changes NOTHING/);
  // the app calls it Sweep, and only the owner's own sweeps earn: the connector says both, in the app's words
  const sweep = tools.find(x => x.name === 'clear_done_tasks');
  assert.equal(sweep.title, 'Sweep done tasks');
  assert.match(sweep.description, /like Sweep in the app/);
  assert.match(sweep.description, /earns nothing/);
  assert.ok(!tools.some(x => /clear done|\bitems?\b|\bto-?dos?\b/i.test(x.title + ' ' + x.description)), 'no tool speaks of "Clear done", items or to-dos');

  const lists = (await tool(t, 'list_lists')).structuredContent.lists;
  assert.deepEqual(lists.map(l => [l.name, l.open]), [['Brain dump', 1]]);
  const added = (await tool(t, 'add_task', { list_id: list.id, text: 'Book the bike tune-up' })).structuredContent.added;
  const edited = (await tool(t, 'edit_task', { list_id: list.id, task_id: added.id, text: 'Book the bike tune-up for spring' })).structuredContent.updated;
  assert.equal(edited.text, 'Book the bike tune-up for spring');
  assert.equal((await tool(t, 'complete_task', { list_id: list.id, task_id: added.id })).structuredContent.updated.done, true);
  assert.deepEqual((await tool(t, 'get_list', { list_id: list.id })).structuredContent.tasks.map(x => x.text), ['Label the spice jars']);
  assert.equal((await tool(t, 'get_list', { list_id: list.id, include_done: true })).structuredContent.tasks.length, 2);

  const onPhone = (await phone.json('GET', '/api/state')).body.doc.lists[0].tasks;
  assert.deepEqual(onPhone.map(x => [x.text, x.done]), [['Book the bike tune-up for spring', true], ['Label the spice jars', false]]);

  // no powers beyond the listed tools, and strict arguments
  assert.equal((await mcp(t, 'tools/call', { name: 'empty_trash', arguments: {} })).body.error.code, -32602);
  assert.equal((await tool(t, 'add_task', { list_id: list.id, text: 'x', extra: 1 })).isError, true);
  assert.equal((await tool(t, 'add_task', { list_id: list.id, text: '' })).isError, true);
  assert.equal((await tool(t, 'add_task', { list_id: list.id, text: 'a'.repeat(2001) })).isError, true);
  assert.equal((await mcp(t, 'resources/list')).body.error.code, -32601);

  // the owner can see and revoke the connection; the token dies at once
  const connections = (await phone.json('GET', '/api/connections')).body.connections;
  assert.deepEqual(connections.map(c => [c.name, c.canWrite, c.site]), [['Test Assistant', true, 'assistant.example']]);
  await phone.call('DELETE', '/api/connections/' + connections[0].id);
  assert.equal((await mcp(t, 'tools/list')).status, 401);
  const refresh = await fetch(base + '/oauth/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: flow.tokens.refresh_token, client_id: flow.reg.client_id }) });
  assert.equal(refresh.status, 400);
});

test('read-only approval cannot write', async () => {
  const phone = await account('readonly');
  const list = await firstList(phone);
  const { tokens } = await connect(phone, { allowWrite: false });
  assert.equal(tokens.scope, 'lists:read');
  assert.equal((await tool(tokens.access_token, 'list_lists')).isError, false);
  assert.equal((await tool(tokens.access_token, 'add_task', { list_id: list.id, text: 'nope' })).isError, true);
  assert.equal((await firstList(phone)).tasks.length, 0);
});

test('OAuth refuses the usual attacks', async () => {
  const phone = await account('oauth');
  const flow = await connect(phone);
  const tokenCall = fields => fetch(base + '/oauth/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(fields) });
  // a code works once
  assert.equal((await tokenCall({ grant_type: 'authorization_code', code: flow.code, client_id: flow.reg.client_id, redirect_uri: flow.params.redirect_uri, code_verifier: flow.verifier })).status, 400);
  // wrong PKCE verifier
  const second = await connectUntilCode(phone);
  assert.equal((await tokenCall({ ...second.exchange, code_verifier: b64url(randomBytes(32)) })).status, 400);
  assert.equal((await tokenCall(second.exchange)).status, 400, 'and the code is burnt after a failed try');
  // refresh tokens rotate
  const fresh = await tokenCall({ grant_type: 'refresh_token', refresh_token: flow.tokens.refresh_token, client_id: flow.reg.client_id });
  assert.equal(fresh.status, 200);
  assert.equal((await tokenCall({ grant_type: 'refresh_token', refresh_token: flow.tokens.refresh_token, client_id: flow.reg.client_id })).status, 400);
  assert.equal((await mcp((await fresh.json()).access_token, 'ping')).status, 200);
  // unregistered return address is shown as an error, never redirected to
  const bad = await phone.call('GET', '/oauth/authorize?' + new URLSearchParams({ ...flow.params, redirect_uri: 'https://evil.example/steal' }));
  assert.equal(bad.status, 400);
  assert.equal(bad.headers.get('location'), null);
  // PKCE is mandatory; plain is refused
  const noPkce = await phone.call('GET', '/oauth/authorize?' + new URLSearchParams({ ...flow.params, code_challenge_method: 'plain' }));
  assert.match(noPkce.headers.get('location'), /error=invalid_request/);
  // consent cannot be forged without the per-session token, or from another site
  assert.equal((await phone.form('/oauth/authorize', { ...flow.params, csrf: 'forged', decision: 'allow' })).status, 403);
  const crossSite = await fetch(base + '/oauth/authorize', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'https://evil.example', cookie: phone.cookie }, body: new URLSearchParams({ ...flow.params, csrf: flow.csrf, decision: 'allow' }) });
  assert.equal(crossSite.status, 403);
  // signed-out visitors get a sign-in page, not a consent page
  const anon = await new Browser().call('GET', '/oauth/authorize?' + new URLSearchParams(flow.params));
  const anonHtml = await anon.text();
  assert.match(anonHtml, /Sign in to Quiet List/);
  assert.doesNotMatch(anonHtml, /name="csrf"/);
  // registration only accepts https (or localhost) return addresses
  for (const uri of ['http://evil.example/cb', 'javascript:alert(1)', 'https://ok.example/cb#frag']) {
    const res = await fetch(base + '/oauth/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ redirect_uris: [uri] }) });
    assert.equal(res.status, 400, uri);
  }
  // app names are shown on the consent page as text
  const reg = await (await fetch(base + '/oauth/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_name: '<script>alert(1)</script>', redirect_uris: ['https://a.example/cb'] }) })).json();
  assert.ok(!reg.client_name.includes('<'));
  // the consent page says where to disconnect, as Settings names it, and what an assistant's sweep can never do
  assert.match(flow.html, /under Settings › Advanced › Assistants/);
  assert.match(flow.html, /add to your tasks cleared or streak/);
  // an access token is not a session, and a session is not an access token
  assert.equal((await fetch(base + '/api/state', { headers: { authorization: `Bearer ${flow.tokens.access_token}` } })).status, 401);
  assert.equal((await mcp(phone.cookie.split('=')[1], 'tools/list')).status, 401);
});
async function connectUntilCode(device) {
  const redirectUri = 'https://assistant.example/callback';
  const reg = await (await fetch(base + '/oauth/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ redirect_uris: [redirectUri] }) })).json();
  const verifier = b64url(randomBytes(32));
  const params = { response_type: 'code', client_id: reg.client_id, redirect_uri: redirectUri, code_challenge: b64url(createHash('sha256').update(verifier).digest()), code_challenge_method: 'S256' };
  const html = await (await device.call('GET', '/oauth/authorize?' + new URLSearchParams(params))).text();
  const decided = await device.form('/oauth/authorize', { ...params, csrf: html.match(/name="csrf" value="([0-9a-f]+)"/)[1], decision: 'allow', allow_write: '1' });
  const code = new URL(decided.headers.get('location')).searchParams.get('code');
  return { exchange: { grant_type: 'authorization_code', code, client_id: reg.client_id, redirect_uri: redirectUri, code_verifier: verifier } };
}

test('static app is served with a strict policy; paths cannot escape', async () => {
  const res = await fetch(base + '/');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-security-policy'), /default-src 'none'.*frame-ancestors 'none'/);
  assert.equal((await fetch(base + '/..%2fserver/app.js')).status, 404);
  assert.equal((await fetch(base + '/%2e%2e/package.json')).status, 404);
});

test('the Cloudflare migration matches the schema the tests run on', async () => {
  const { readFile } = await import('node:fs/promises');
  const { SCHEMA } = await import('../server/app.js');
  const file = await readFile(new URL('../server/migrations/0001_init.sql', import.meta.url), 'utf8');
  assert.equal(file.split('\n').slice(1).join('\n').trim(), SCHEMA.trim());
});

test('new changes sync through the server: insert position, move, bin and restore, cleared tally', async () => {
  const phone = await account('newops');
  const tablet = new Browser();
  await tablet.json('POST', '/api/login', { username: 'newops', password: 'correct horse battery' });
  const send = async (...changes) => (await phone.json('POST', '/api/ops', { ops: changes.map(op) })).body;
  const first = await firstList(phone);
  const [a, b, c, second] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
  let out = await send(
    { type: 'add_item', listId: first.id, id: a, text: 'one' },
    { type: 'add_item', listId: first.id, id: b, text: 'three' },
    { type: 'add_item', listId: first.id, id: c, text: 'two', beforeId: b },
    { type: 'add_list', id: second, name: 'Second', color: 'sky', beforeId: first.id },
  );
  assert.ok(out.results.every(r => r.ok));
  let seen = (await tablet.json('GET', '/api/state')).body.doc;
  assert.deepEqual(seen.lists.map(l => l.name), ['Second', 'Brain dump']);
  assert.deepEqual(seen.lists[1].tasks.map(t => t.text), ['one', 'two', 'three']);
  out = await send({ type: 'transfer_item', listId: first.id, itemId: c, toListId: second }, { type: 'delete_item', listId: first.id, itemId: a });
  seen = (await tablet.json('GET', '/api/state')).body.doc;
  assert.deepEqual(seen.lists[0].tasks.map(t => t.text), ['two']);
  assert.deepEqual(seen.trash.map(e => e.task.text), ['one']);
  // the other device restores it; the first device sees it back
  await tablet.json('POST', '/api/ops', { ops: [op({ type: 'restore_trash', trashId: seen.trash[0].id })] });
  seen = (await phone.json('GET', '/api/state')).body.doc;
  assert.deepEqual(seen.lists[1].tasks.map(t => t.text), ['one', 'three']);
  assert.deepEqual(seen.trash, []);
  // tasks cleared count only real sweeps, and the server decides, not the device
  await send({ type: 'award_sweep', listId: second });
  assert.equal((await tablet.json('GET', '/api/state')).body.doc.tally, undefined, 'nothing done: nothing counted');
  out = await send({ type: 'update_item', listId: second, itemId: c, done: true }, { type: 'award_clear', listId: second }, { type: 'award_clear', listId: second });
  assert.ok(out.results.every(r => r.ok), 'the old award, still sent by cached apps, is accepted');
  assert.deepEqual([(await tablet.json('GET', '/api/state')).body.doc.stats, (await tablet.json('GET', '/api/state')).body.doc.tally], [undefined, undefined], 'and finishing a list earns nothing by itself');
  await send({ type: 'award_sweep', listId: second }, { type: 'clear_done', listId: second }, { type: 'award_sweep', listId: second });
  assert.deepEqual((await tablet.json('GET', '/api/state')).body.doc.tally, { swept: 1, sweeps: 1, lists: 0 }, 'one task swept from a list with nothing open; the empty list earns nothing more');
  // another account cannot touch any of it
  const stranger = await account('newops-stranger');
  const tries = await stranger.json('POST', '/api/ops', { ops: [op({ type: 'transfer_item', listId: first.id, itemId: b, toListId: second }), op({ type: 'restore_trash', trashId: 't-' + a }), op({ type: 'award_sweep', listId: second }), op({ type: 'award_clear', listId: second }), op({ type: 'empty_trash' })] });
  assert.deepEqual(tries.body.results.map(r => r.ok), [false, true, false, false, true], 'foreign ids fail; the harmless ones act only on the stranger\'s own empty data');
  const strangers = (await stranger.json('GET', '/api/state')).body.doc;
  assert.ok(!JSON.stringify(strangers).includes('three') && strangers.stats === undefined && strangers.tally === undefined);
  assert.deepEqual((await phone.json('GET', '/api/state')).body.doc.tally, { swept: 1, sweeps: 1, lists: 0 });
});

test('tasks brought in to a list sync through the server still marked as counted, and sweeping them counts nothing', async () => {
  const phone = await account('bring-in');
  const tablet = new Browser();
  await tablet.json('POST', '/api/login', { username: 'bring-in', password: 'correct horse battery' });
  const first = await firstList(phone);
  const [open, done, mine] = [randomUUID(), randomUUID(), randomUUID()];
  const bring = op({ type: 'import_tasks', listId: first.id, tasks: [{ id: open, text: 'Sample brought in, open', done: false }, { id: done, text: 'Sample brought in, done', done: true, swept: true }] });
  let out = (await phone.json('POST', '/api/ops', { ops: [bring, op({ type: 'add_item', listId: first.id, id: mine, text: 'Sample of my own', top: true })] })).body;
  assert.ok(out.results.every(r => r.ok));
  let seen = (await tablet.json('GET', '/api/state')).body.doc;
  assert.deepEqual(seen.lists[0].tasks.map(t => [t.text, t.done, t.swept === true]), [['Sample of my own', false, false], ['Sample brought in, open', false, false], ['Sample brought in, done', true, true]]);
  // the same request again (a retry after a lost answer) adds nothing twice
  out = (await phone.json('POST', '/api/ops', { ops: [bring] })).body;
  assert.equal((await tablet.json('GET', '/api/state')).body.doc.lists[0].tasks.length, 3);
  // swept from the other device, with one of the person's own finished: only that one counts
  await tablet.json('POST', '/api/ops', { ops: [op({ type: 'update_item', listId: first.id, itemId: mine, done: true }), op({ type: 'award_sweep', listId: first.id }), op({ type: 'clear_done', listId: first.id })] });
  seen = (await phone.json('GET', '/api/state')).body.doc;
  assert.deepEqual(seen.tally, { swept: 1, sweeps: 0, lists: 0 });
  assert.deepEqual(seen.trash.map(e => [e.task.text, e.task.swept === true]).sort(), [['Sample brought in, done', true], ['Sample of my own', true]]);
});

test('the assistant connector has the everyday tools and none of the account, sharing or reward powers', async () => {
  const phone = await account('toolcheck');
  const list = await firstList(phone);
  const { tokens } = await connect(phone);
  const tools = (await mcp(tokens.access_token, 'tools/list')).body.result.tools;
  assert.deepEqual(tools.map(t => t.name), TOOL_NAMES);
  const readOnly = tools.filter(t => t.annotations.readOnlyHint).map(t => t.name);
  assert.deepEqual(readOnly, ['list_lists', 'get_list', 'list_recently_deleted']);
  assert.deepEqual(tools.filter(t => t.annotations.destructiveHint).map(t => t.name), ['delete_task', 'clear_done_tasks', 'delete_step', 'delete_list']);
  for (const name of ['empty_trash', 'restore_trash', 'award_clear', 'award_sweep', 'count_done', 'transfer_item', 'replace_all', 'import_lists', 'resolve_proposal', 'share_list', 'unlink_list']) {
    assert.equal((await mcp(tokens.access_token, 'tools/call', { name, arguments: { list_id: list.id } })).body.error.code, -32602, name);
  }
  // completing the last task through the assistant earns nothing
  const added = (await tool(tokens.access_token, 'add_task', { list_id: list.id, text: 'only one' })).structuredContent.added;
  await tool(tokens.access_token, 'complete_task', { list_id: list.id, task_id: added.id });
  assert.deepEqual([(await phone.json('GET', '/api/state')).body.doc.stats, (await phone.json('GET', '/api/state')).body.doc.tally], [undefined, undefined]);
});


// ---- sharing one list with one person ----
const login = async name => { const d = new Browser(); const r = await d.json('POST', '/api/login', { username: name, password: 'correct horse battery' }); assert.equal(r.status, 200); return d; };
const view = async device => (await device.json('GET', '/api/state')).body;
const namesOf = v => v.doc.lists.map(l => l.name);

test('share one list with one person: both edit it, everything else stays private', async () => {
  const owner = await account('share-owner');
  const first = await firstList(owner);
  const [shop, secret, t1] = [randomUUID(), randomUUID(), randomUUID()];
  await owner.json('POST', '/api/ops', { ops: [op({ type: 'add_list', id: shop, name: 'Groceries', color: 'sage' }), op({ type: 'add_list', id: secret, name: 'Private plans', color: 'rose' }),
    op({ type: 'add_item', listId: shop, id: t1, text: 'Oat milk' }), op({ type: 'add_item', listId: secret, id: randomUUID(), text: 'Surprise party' }), op({ type: 'add_item', listId: first.id, id: randomUUID(), text: 'Owner brain dump' })] });
  // invite: a one-time code, shown to the owner only
  const invite = await owner.json('POST', '/api/shares', { listId: shop });
  assert.equal(invite.status, 201);
  assert.match(invite.body.code, /^[A-Za-z0-9_-]{20,}$/);
  assert.ok(!JSON.stringify(await running.db.all('SELECT * FROM shares')).includes(invite.body.code), 'only a hash of the invitation is stored');
  assert.deepEqual((await view(owner)).doc.lists.find(l => l.id === shop).shared, { role: 'owner', pending: true });
  // anyone holding the code can see what it is for, and nothing else
  const peek = await new Browser().json('GET', '/api/invites/' + invite.body.code);
  assert.deepEqual(peek.body, { listName: 'Groceries', from: 'share-owner' });
  assert.equal((await new Browser().json('GET', '/api/invites/' + 'x'.repeat(24))).status, 404);
  // the invited person creates an account with the invitation (no setup code) and lands in the list
  const guest = new Browser();
  const joined = await guest.json('POST', '/api/signup', { username: 'share-guest', password: 'correct horse battery', inviteCode: invite.body.code });
  assert.equal(joined.status, 201);
  assert.equal(joined.body.joined, shop);
  let g = await view(guest);
  assert.deepEqual(namesOf(g), ['Brain dump', 'Groceries']);
  assert.deepEqual(g.doc.lists[1].shared, { role: 'member', with: 'share-owner' });
  assert.deepEqual(g.doc.lists[1].tasks.map(t => t.text), ['Oat milk']);
  assert.ok(!JSON.stringify(g).match(/Private plans|Surprise party|Owner brain dump/), 'the guest sees that one list only');
  assert.deepEqual((await view(owner)).doc.lists.find(l => l.id === shop).shared, { role: 'owner', with: 'share-guest' });
  // the invitation is spent
  assert.equal((await new Browser().json('POST', '/api/signup', { username: 'share-third', password: 'correct horse battery', inviteCode: invite.body.code })).status, 403);
  assert.equal(await running.db.get('SELECT COUNT(*) AS n FROM users WHERE username = ?', 'share-third').then(r => r.n), 0);
  // the guest works with tasks; the owner sees it, and the owner's version moved so their devices refresh
  const before = (await view(owner)).version;
  const t2 = randomUUID(), step = randomUUID();
  const sent = await guest.json('POST', '/api/ops', { ops: [op({ type: 'add_item', listId: shop, id: t2, text: 'Bread', top: true }), op({ type: 'update_item', listId: shop, itemId: t1, done: true }), op({ type: 'add_step', listId: shop, itemId: t2, id: step, text: 'Sourdough if they have it' })] });
  assert.deepEqual(sent.body.results.map(r => r.ok), [true, true, true]);
  let o = await view(owner);
  assert.ok(o.version > before);
  assert.deepEqual(o.doc.lists.find(l => l.id === shop).tasks.map(t => [t.text, t.done, (t.steps ?? []).length]), [['Bread', false, 1], ['Oat milk', true, 0]]);
  // and the other way round
  const guestBefore = (await view(guest)).version;
  await owner.json('POST', '/api/ops', { ops: [op({ type: 'add_item', listId: shop, id: randomUUID(), text: 'Eggs' })] });
  g = await view(guest);
  assert.ok(g.version > guestBefore, 'the guest\'s devices are told to refresh');
  assert.deepEqual(g.doc.lists[1].tasks.map(t => t.text), ['Bread', 'Oat milk', 'Eggs']);
  // what the guest may NOT do: rename, recolour or delete the list, earn from sweeping it, move tasks out, or reach any other list by id
  const tries = await guest.json('POST', '/api/ops', { ops: [
    op({ type: 'update_list', listId: shop, name: 'Mine now' }), op({ type: 'delete_list', listId: shop }), op({ type: 'award_clear', listId: shop }), op({ type: 'award_sweep', listId: shop }),
    op({ type: 'transfer_item', listId: shop, itemId: t2, toListId: g.doc.lists[0].id }), op({ type: 'transfer_item', listId: g.doc.lists[0].id, itemId: 'x', toListId: shop }),
    op({ type: 'add_item', listId: secret, id: randomUUID(), text: 'intruder' }), op({ type: 'update_item', listId: first.id, itemId: 'x', done: true }), op({ type: 'delete_list', listId: secret }),
    op({ type: 'link_list', id: secret, name: 'x', color: 'sage', owner: 'whoever' }), op({ type: 'add_proposal', proposal: {} }), op({ type: 'unlink_list', listId: shop }),
  ] });
  assert.ok(tries.body.results.every(r => !r.ok), JSON.stringify(tries.body.results.map(r => r.ok)));
  o = await view(owner);
  assert.deepEqual(namesOf(o), ['Brain dump', 'Groceries', 'Private plans']);
  assert.deepEqual(o.doc.lists.find(l => l.id === secret).tasks.map(t => t.text), ['Surprise party']);
  // a forged pointer in the guest's own document grants nothing
  await running.db.run("UPDATE docs SET json = json_set(json, '$.lists[#]', json(?)) WHERE user_id = (SELECT id FROM users WHERE username = 'share-guest')", JSON.stringify({ id: secret, name: 'forged', color: 'sage', rev: 1, tasks: [], link: 'someone' }));
  g = await view(guest);
  assert.ok(!JSON.stringify(g).includes('Surprise party') && !namesOf(g).includes('Private plans'));
  assert.equal((await guest.json('POST', '/api/ops', { ops: [op({ type: 'add_item', listId: secret, id: randomUUID(), text: 'via forged pointer' })] })).body.results[0].ok, false);
  assert.deepEqual((await view(owner)).doc.lists.find(l => l.id === secret).tasks.map(t => t.text), ['Surprise party']);
  // the guest can place the shared list among their own, and their assistant never sees it
  const moved = await guest.json('POST', '/api/ops', { ops: [op({ type: 'move_list', listId: shop, beforeId: g.doc.lists[0].id })] });
  assert.equal(moved.body.results[0].ok, true);
  assert.equal(namesOf(await view(guest))[0], 'Groceries');
  const guestTokens = (await connect(guest)).tokens.access_token;
  assert.deepEqual((await tool(guestTokens, 'list_lists')).structuredContent.lists.map(l => l.name), ['Brain dump']);
  assert.equal((await tool(guestTokens, 'get_list', { list_id: shop })).isError, true);
  assert.equal((await tool(guestTokens, 'add_task', { list_id: shop, text: 'from the guest assistant' })).isError, true);
  // a second invitation is refused while someone is in; a stranger cannot end or join the share
  assert.equal((await owner.json('POST', '/api/shares', { listId: shop })).status, 409);
  const stranger = await account('share-stranger');
  assert.equal((await stranger.json('POST', '/api/shares', { listId: shop })).status, 404);
  assert.deepEqual((await stranger.json('DELETE', '/api/shares/' + shop)).body, { ok: false });
  assert.ok(!JSON.stringify(await view(stranger)).includes('Oat milk'));
  // the owner stops sharing: the guest loses the list at once, keeps their own lists, and old ids stop working
  await owner.json('DELETE', '/api/shares/' + shop);
  g = await view(guest);
  assert.deepEqual(namesOf(g), ['Brain dump']);
  assert.equal((await guest.json('POST', '/api/ops', { ops: [op({ type: 'add_item', listId: shop, id: randomUUID(), text: 'after the end' })] })).body.results[0].ok, false);
  o = await view(owner);
  assert.equal(o.doc.lists.find(l => l.id === shop).shared, undefined);
  assert.deepEqual(o.doc.lists.find(l => l.id === shop).tasks.map(t => t.text), ['Bread', 'Oat milk', 'Eggs'], 'the list and its tasks stay with the owner');
});

test('an existing account can join; leaving and deleting behave; invitations expire', async () => {
  const owner = await account('share-o2'), friend = await account('share-f2');
  const listId = randomUUID();
  await owner.json('POST', '/api/ops', { ops: [op({ type: 'add_list', id: listId, name: 'Trip', color: 'sky' }), op({ type: 'add_item', listId, id: randomUUID(), text: 'Tickets' })] });
  const { code } = (await owner.json('POST', '/api/shares', { listId })).body;
  assert.equal((await owner.json('POST', '/api/shares/accept', { code })).status, 400, 'not your own list');
  assert.equal((await new Browser().json('POST', '/api/shares/accept', { code })).status, 401, 'joining needs an account');
  assert.equal((await friend.json('POST', '/api/shares/accept', { code })).status, 200);
  assert.equal((await friend.json('POST', '/api/shares/accept', { code })).status, 404, 'a code works once');
  assert.deepEqual(namesOf(await view(friend)), ['Brain dump', 'Trip']);
  // restoring a backup on the friend's side neither copies the shared list nor loses the link
  const backup = (await view(friend)).doc;
  await friend.json('POST', '/api/ops', { ops: [op({ type: 'replace_all', doc: backup })] });
  const after = await view(friend);
  assert.deepEqual(namesOf(after), ['Brain dump', 'Trip']);
  assert.equal(after.doc.lists[1].shared.role, 'member');
  const stored = JSON.parse((await running.db.get("SELECT json FROM docs WHERE user_id = (SELECT id FROM users WHERE username = 'share-f2')")).json);
  assert.deepEqual(stored.lists.map(l => [l.name, l.tasks.length, !!l.link]), [['Brain dump', 0, false], ['Trip', 0, true]], 'only a pointer is stored on the friend\'s side');
  // the friend leaves: owner keeps everything, and can invite again
  await friend.json('DELETE', '/api/shares/' + listId);
  assert.deepEqual(namesOf(await view(friend)), ['Brain dump']);
  assert.equal((await view(owner)).doc.lists.find(l => l.id === listId).shared, undefined);
  const again = (await owner.json('POST', '/api/shares', { listId })).body.code;
  assert.equal((await friend.json('POST', '/api/shares/accept', { code: again })).status, 200);
  // the owner deletes the shared list: it leaves the friend's view; restoring it from the bin does not re-share it
  await owner.json('POST', '/api/ops', { ops: [op({ type: 'delete_list', listId })] });
  assert.deepEqual(namesOf(await view(friend)), ['Brain dump']);
  const o = await view(owner);
  await owner.json('POST', '/api/ops', { ops: [op({ type: 'restore_trash', trashId: o.doc.trash[0].id })] });
  assert.equal((await view(owner)).doc.lists.find(l => l.name === 'Trip').shared, undefined);
  assert.deepEqual(namesOf(await view(friend)), ['Brain dump']);
  // an expired invitation is useless
  const fresh = (await owner.json('POST', '/api/shares', { listId: (await view(owner)).doc.lists.find(l => l.name === 'Trip').id })).body.code;
  await running.db.run('UPDATE shares SET invite_expires = 1 WHERE member_id IS NULL');
  assert.equal((await friend.json('POST', '/api/shares/accept', { code: fresh })).status, 404);
  assert.equal((await new Browser().json('POST', '/api/signup', { username: 'share-late', password: 'correct horse battery', inviteCode: fresh })).status, 403);
  assert.equal((await view(owner)).doc.lists.find(l => l.name === 'Trip').shared, undefined, 'an expired invitation no longer shows as pending');
});

test('assistant suggestions: queued for the owner, applied only on approval, own lists only', async () => {
  const phone = await account('tidy');
  const list = await firstList(phone);
  const [a, b, c] = [randomUUID(), randomUUID(), randomUUID()];
  await phone.json('POST', '/api/ops', { ops: [op({ type: 'add_item', listId: list.id, id: a, text: 'Buy milk' }), op({ type: 'add_item', listId: list.id, id: b, text: 'milk!!' }), op({ type: 'add_item', listId: list.id, id: c, text: 'Call the vet' })] });
  const { tokens } = await connect(phone);
  const t = tokens.access_token;
  const queued = await tool(t, 'suggest_tidy_up', { list_id: list.id, merges: [{ keep_task_id: a, duplicate_task_ids: [b], reason: 'Same errand' }], new_order: { task_ids: [c, a, b], reason: 'Calls first' } });
  assert.equal(queued.isError, false);
  assert.equal(queued.structuredContent.queued, 2);
  let v = await view(phone);
  assert.deepEqual(v.doc.lists[0].tasks.map(x => x.text), ['Buy milk', 'milk!!', 'Call the vet'], 'nothing changed');
  assert.deepEqual(v.doc.proposals.map(p => [p.kind, p.reason]), [['merge', 'Same errand'], ['reorder', 'Calls first']]);
  // nonsense is refused; a browser cannot plant a suggestion; a read-only connection cannot suggest
  assert.equal((await tool(t, 'suggest_tidy_up', { list_id: list.id })).isError, true);
  assert.equal((await tool(t, 'suggest_tidy_up', { list_id: list.id, merges: [{ keep_task_id: a, duplicate_task_ids: ['ghost'] }] })).isError, true);
  assert.equal((await tool(t, 'suggest_tidy_up', { list_id: 'nope', new_order: { task_ids: [a, b] } })).isError, true);
  assert.equal((await phone.json('POST', '/api/ops', { ops: [op({ type: 'add_proposal', proposal: v.doc.proposals[0] })] })).body.results[0].ok, false);
  const readOnly = (await connect(phone, { allowWrite: false })).tokens.access_token;
  assert.equal((await tool(readOnly, 'suggest_tidy_up', { list_id: list.id, new_order: { task_ids: [a, c] } })).isError, true);
  // the owner approves the merge and dismisses the reorder
  await phone.json('POST', '/api/ops', { ops: [op({ type: 'resolve_proposal', proposalId: v.doc.proposals[0].id, accept: true }), op({ type: 'resolve_proposal', proposalId: v.doc.proposals[1].id, accept: false })] });
  v = await view(phone);
  assert.deepEqual(v.doc.lists[0].tasks.map(x => x.text), ['Buy milk', 'Call the vet']);
  assert.equal(v.doc.proposals, undefined);
  assert.deepEqual(v.doc.trash.map(e => e.task.text), ['milk!!'], 'the merged duplicate is recoverable');
  // steps are visible to the assistant, read-only
  await phone.json('POST', '/api/ops', { ops: [op({ type: 'add_step', listId: list.id, itemId: a, id: randomUUID(), text: 'Oat, not soy' })] });
  assert.deepEqual((await tool(t, 'get_list', { list_id: list.id })).structuredContent.tasks[0].steps.map(x => [x.text, x.done, typeof x.id]), [['Oat, not soy', false, 'string']]);
});

test('the sharing migration matches the schema, and a database without the table heals itself', async () => {
  const { readFile } = await import('node:fs/promises');
  const { SCHEMA_2 } = await import('../server/app.js');
  const file = await readFile(new URL('../server/migrations/0002_shares.sql', import.meta.url), 'utf8');
  assert.equal(file.split('\n').slice(1).join('\n').trim(), SCHEMA_2.trim());
  // a server whose database predates sharing (as the deployed one does) creates the table on first use
  const { createApp, SCHEMA } = await import('../server/app.js');
  const { DatabaseSync } = await import('node:sqlite');
  const old = new DatabaseSync(':memory:'); old.exec(SCHEMA);
  const db = { get: async (q, ...p) => old.prepare(q).get(...p) ?? null, all: async (q, ...p) => old.prepare(q).all(...p), run: async (q, ...p) => ({ changes: Number(old.prepare(q).run(...p).changes) }) };
  const app = createApp({ db, assets: async () => new Response('x'), config: { setupCode: 'abc', passwordIterations: 1000 } });
  const res = await app(new Request('http://localhost/api/signup', { method: 'POST', headers: { 'content-type': 'application/json', 'x-quiet': '1' }, body: JSON.stringify({ username: 'old-db', password: 'correct horse battery', setupCode: 'abc' }) }));
  assert.equal(res.status, 201);
  const state = await app(new Request('http://localhost/api/state', { headers: { cookie: res.headers.getSetCookie()[0].split(';')[0] } }));
  assert.equal((await state.json()).doc.lists.length, 1);
  assert.equal(old.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name = 'shares'").get().n, 1);
});


// ---- an account whose stored document predates this version ----
import fixture from './fixture.cjs';
test('an account stored before this version loads byte-for-byte, syncs, and keeps everything it had', async () => {
  const d = await account('longtime');
  const user = await running.db.get('SELECT id FROM users WHERE username = ?', 'longtime');
  const old = fixture.existingData();
  const stored = JSON.stringify(old);
  await running.db.run('UPDATE docs SET version = 377, json = ? WHERE user_id = ?', stored, user.id);       // as the row was written by the old build
  const first = await d.json('GET', '/api/state');
  assert.equal(first.status, 200);
  assert.equal(first.body.version, 377);
  assert.equal(JSON.stringify(first.body.doc), stored, 'what the device receives is exactly what was stored');
  assert.equal((await running.db.get('SELECT json FROM docs WHERE user_id = ?', user.id)).json, stored, 'reading does not rewrite the row');

  // one ordinary change: completing a task. Nothing else moves.
  const list = old.lists[3], task = list.tasks[0];
  const res = await d.json('POST', '/api/ops', { baseVersion: 377, ops: [op({ type: 'update_item', listId: list.id, itemId: task.id, done: true })] });
  assert.equal(res.status, 200);
  const after = (await d.json('GET', '/api/state')).body;
  assert.equal(after.version, 378);
  const expected = structuredClone(old);
  Object.assign(expected.lists[3].tasks[0], { done: true, rev: task.rev + 1 });
  const sorted = doc => ({ ...doc, lists: doc.lists.map(l => ({ ...l, tasks: [...l.tasks].sort((a, b) => a.id.localeCompare(b.id)) })) });
  assert.deepEqual(sorted(after.doc), sorted(expected), 'every other list, task, completion state, the tally and the bin are unchanged');
  assert.equal(after.doc.lists.length, 21);
  assert.equal(after.doc.lists.reduce((n, l) => n + l.tasks.length, 0), 205);
  assert.equal(after.doc.stats.cleared, 9);
  assert.equal(after.doc.trash.length, 3);

  // the new features work on the old data, and the assistant still sees the same lists
  const stepped = await d.json('POST', '/api/ops', { baseVersion: 378, ops: [op({ type: 'add_step', listId: old.lists[0].id, itemId: old.lists[0].tasks[0].id, id: randomUUID(), text: 'A first step' })] });
  assert.equal(stepped.status, 200);
  const { tokens } = await connect(d);
  const lists = (await tool(tokens.access_token, 'list_lists')).structuredContent.lists;
  assert.equal(lists.length, 21);
  assert.deepEqual(lists.map(l => l.name), old.lists.map(l => l.name));
});

test('assistant: due dates in get_list, add_task and edit_task; bad dates refused', async () => {
  const owner = await account('due-owner');
  const { tokens } = await connect(owner);
  const token = tokens.access_token;
  const list = await firstList(owner);
  const added = JSON.parse((await tool(token, 'add_task', { list_id: list.id, text: 'Renew the sample pass', due_date: '2031-04-05' })).content[0].text).added;
  assert.deepEqual(added.due, { date: '2031-04-05' });
  const bad = await tool(token, 'add_task', { list_id: list.id, text: 'Never added', due_date: '2031-02-30x' });
  assert.equal(bad.isError, true);
  const listed = JSON.parse((await tool(token, 'get_list', { list_id: list.id })).content[0].text);
  assert.equal(listed.tasks.some(t => t.text === 'Never added'), false, 'a refused date adds nothing');
  assert.deepEqual(listed.tasks.find(t => t.id === added.id).due, { date: '2031-04-05' });
  const moved = JSON.parse((await tool(token, 'edit_task', { list_id: list.id, task_id: added.id, due_date: '2031-04-06' })).content[0].text).updated;
  assert.deepEqual(moved.due, { date: '2031-04-06' });
  assert.equal(moved.text, 'Renew the sample pass');
  const cleared = JSON.parse((await tool(token, 'edit_task', { list_id: list.id, task_id: added.id, due_date: '' })).content[0].text).updated;
  assert.equal('due' in cleared, false);
  assert.equal((await tool(token, 'edit_task', { list_id: list.id, task_id: added.id })).isError, true, 'nothing to change');
});

test('assistant: completing a repeating task brings it back on its next date', async () => {
  const owner = await account('repeat-owner');
  const { tokens } = await connect(owner);
  const token = tokens.access_token;
  const list = await firstList(owner);
  const { version } = (await owner.json('GET', '/api/state')).body;
  const id = randomUUID();
  const sent = await owner.json('POST', '/api/ops', { baseVersion: version, ops: [
    op({ type: 'add_item', listId: list.id, id, text: 'Water the sample plants' }),
    op({ type: 'set_due', listId: list.id, itemId: id, due: { date: '2031-04-05', repeat: 'week' } }),
  ] });
  assert.equal(sent.status, 200);
  const done = JSON.parse((await tool(token, 'complete_task', { list_id: list.id, task_id: id })).content[0].text);
  assert.equal(done.updated.done, false, 'it stays open');
  assert.deepEqual(done.updated.due, { date: '2031-04-12', repeat: 'week' });
  // a task without a repeat closes as before
  const plain = JSON.parse((await tool(token, 'add_task', { list_id: list.id, text: 'Sample one-off' })).content[0].text).added;
  assert.equal(JSON.parse((await tool(token, 'complete_task', { list_id: list.id, task_id: plain.id })).content[0].text).updated.done, true);
});

// ---- the assistant's everyday tools: lists, tasks, steps, dates, Recently deleted ----
const ok = async (token, name, args) => { const r = await tool(token, name, args); assert.equal(r.isError, false, `${name}: ${r.content[0].text}`); return r.structuredContent; };
const refusal = async (token, name, args) => { const r = await tool(token, name, args); assert.equal(r.isError, true, `${name} should be refused`); return r.structuredContent.error; };
const listOf = async (device, id) => (await view(device)).doc.lists.find(l => l.id === id);
let toolsApp = null;                          // one registered assistant app shared by the tests below
const connectTools = async (device, options = {}) => {
  toolsApp ??= await (await fetch(base + '/oauth/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_name: 'Tools Assistant', redirect_uris: ['https://assistant.example/callback'] }) })).json();
  return (await connect(device, { ...options, reg: toolsApp })).tokens.access_token;
};

test('assistant lists: create, rename, recolour, icon, reorder, delete to Recently deleted and restore; bad input refused', async () => {
  const owner = await account('tools-lists');
  const t = await connectTools(owner);
  const brain = await firstList(owner);
  const made = (await ok(t, 'create_list', { name: 'Groceries', color: 'sage', icon: '🛒' })).created;
  assert.deepEqual([made.name, made.color, made.icon], ['Groceries', 'sage', '🛒']);
  assert.deepEqual((await ok(t, 'list_lists')).lists.map(l => [l.name, l.color, l.icon ?? null, l.open]), [['Brain dump', 'lavender', null, 0], ['Groceries', 'sage', '🛒', 0]]);
  // without a colour it takes one nobody is using yet
  const third = (await ok(t, 'create_list', { name: 'Someday' })).created;
  assert.equal(third.color, 'peach');
  // refusals change nothing
  assert.match(await refusal(t, 'create_list', { name: 'Bad colour', color: 'blurple' }), /color must be one of: lavender, sage/);
  assert.match(await refusal(t, 'create_list', { name: 'Bad icon', icon: 'ab' }), /emoji/);
  assert.match(await refusal(t, 'create_list', { name: '   ' }), /name/);
  assert.match(await refusal(t, 'edit_list', { list_id: 'no-such-list', name: 'x' }), /List not found/);
  assert.match(await refusal(t, 'edit_list', { list_id: made.id, color: 'blurple' }), /color must be one of/);
  assert.match(await refusal(t, 'edit_list', { list_id: made.id }), /Give name, color and\/or icon/);
  assert.deepEqual(namesOf(await view(owner)), ['Brain dump', 'Groceries', 'Someday']);
  // rename, recolour, change and clear the icon: the phone sees each
  assert.deepEqual((await ok(t, 'edit_list', { list_id: made.id, name: 'Shopping', color: 'teal', icon: '🧺' })).updated, { id: made.id, name: 'Shopping', color: 'teal', icon: '🧺' });
  assert.deepEqual(await listOf(owner, made.id).then(l => [l.name, l.color, l.icon]), ['Shopping', 'teal', '🧺']);
  await ok(t, 'edit_list', { list_id: made.id, icon: '' });
  assert.equal('icon' in await listOf(owner, made.id), false);
  // reorder
  await ok(t, 'move_list', { list_id: third.id, position: 'top' });
  assert.deepEqual(namesOf(await view(owner)), ['Someday', 'Brain dump', 'Shopping']);
  await ok(t, 'move_list', { list_id: made.id, before_list_id: brain.id });
  assert.deepEqual(namesOf(await view(owner)), ['Someday', 'Shopping', 'Brain dump']);
  await ok(t, 'move_list', { list_id: third.id, position: 'bottom' });
  assert.deepEqual(namesOf(await view(owner)), ['Shopping', 'Brain dump', 'Someday']);
  assert.match(await refusal(t, 'move_list', { list_id: third.id }), /before_list_id or position/);
  assert.match(await refusal(t, 'move_list', { list_id: third.id, before_list_id: 'ghost' }), /List not found/);
  // delete: the list and its tasks go to Recently deleted, and come back
  await ok(t, 'add_task', { list_id: made.id, text: 'Oat milk' });
  const gone = await ok(t, 'delete_list', { list_id: made.id });
  assert.deepEqual(gone.deleted, { id: made.id, name: 'Shopping', tasks: 1 });
  assert.deepEqual(namesOf(await view(owner)), ['Brain dump', 'Someday']);
  const bin = (await ok(t, 'list_recently_deleted')).deleted;
  assert.deepEqual(bin, [{ trash_id: gone.trash_id, kind: 'list', name: 'Shopping', tasks: 1, days_left: 30 }]);
  assert.deepEqual((await view(owner)).doc.trash.map(e => e.id), [gone.trash_id], 'the phone sees the same bin');
  const back = (await ok(t, 'restore_deleted', { trash_id: gone.trash_id })).restored;
  assert.deepEqual([back.kind, back.name, back.color, back.tasks], ['list', 'Shopping', 'teal', 1]);
  assert.deepEqual((await listOf(owner, back.id)).tasks.map(x => x.text), ['Oat milk']);
  assert.match(await refusal(t, 'restore_deleted', { trash_id: gone.trash_id }), /Nothing with that trash_id/);
  // the last list stays; a read-only connection changes nothing
  const solo = await account('tools-solo');
  const soloToken = await connectTools(solo);
  assert.match(await refusal(soloToken, 'delete_list', { list_id: (await firstList(solo)).id }), /only list/);
  const readOnly = await connectTools(owner, { allowWrite: false });
  for (const [name, args] of [['create_list', { name: 'Nope' }], ['edit_list', { list_id: brain.id, name: 'Nope' }], ['delete_list', { list_id: third.id }], ['move_list', { list_id: third.id, position: 'top' }]]) {
    assert.match(await refusal(readOnly, name, args), /reading only/, name);
  }
  assert.deepEqual(namesOf(await view(owner)), ['Brain dump', 'Someday', 'Shopping']);
  assert.equal((await tool(readOnly, 'list_recently_deleted')).isError, false, 'reading the bin is a read');
});

test('assistant at the list limit is told the choice is the owner\'s, not told to delete one', async () => {
  const owner = await account('tools-hundred');
  const t = await connectTools(owner);
  const spare = (await ok(t, 'create_list', { name: 'Sample spare' })).created;
  const trashId = (await ok(t, 'delete_list', { list_id: spare.id })).trash_id;
  await owner.json('POST', '/api/ops', { ops: Array.from({ length: 99 }, (_, i) => op({ type: 'add_list', id: randomUUID(), name: `Sample ${i}`, color: 'sage' })) });
  assert.equal((await view(owner)).doc.lists.length, 100);
  const said = 'The owner already has 100 lists, the most there can be. Ask the owner whether to delete one; do not choose one yourself.';
  assert.equal(await refusal(t, 'create_list', { name: 'One too many' }), said);
  assert.equal(await refusal(t, 'restore_deleted', { trash_id: trashId }), said);
  // the app itself keeps the plain advice for its owner
  const direct = await owner.json('POST', '/api/ops', { ops: [op({ type: 'add_list', id: randomUUID(), name: 'One too many', color: 'sage' })] });
  assert.equal(direct.body.results[0].error, 'You can have up to 100 lists. Delete one you no longer need first.');
});

test('assistant tasks: star pins to the top, move within and across lists, delete and restore, clear done', async () => {
  const owner = await account('tools-tasks');
  const t = await connectTools(owner);
  const home = await firstList(owner);
  const other = (await ok(t, 'create_list', { name: 'Later' })).created;
  const add = async (text, listId = home.id) => (await ok(t, 'add_task', { list_id: listId, text, position: 'bottom' })).added.id;
  const [a, b, c] = [await add('Alpha'), await add('Bravo'), await add('Charlie')];
  const texts = async (listId = home.id) => (await listOf(owner, listId)).tasks.map(x => x.text);
  // star: pinned to the top, as the app does; unstarring leaves it there
  assert.equal((await ok(t, 'star_task', { list_id: home.id, task_id: c })).updated.star, true);
  assert.deepEqual(await texts(), ['Charlie', 'Alpha', 'Bravo']);
  assert.equal((await listOf(owner, home.id)).tasks[0].star, true);
  assert.equal('star' in (await ok(t, 'star_task', { list_id: home.id, task_id: c, starred: false })).updated, false);
  assert.deepEqual(await texts(), ['Charlie', 'Alpha', 'Bravo']);
  assert.equal((await ok(t, 'get_list', { list_id: home.id })).tasks.some(x => x.star), false);
  await ok(t, 'star_task', { list_id: home.id, task_id: b });
  assert.deepEqual((await ok(t, 'get_list', { list_id: home.id })).tasks.map(x => [x.text, !!x.star]), [['Bravo', true], ['Charlie', false], ['Alpha', false]]);
  // move within the list
  await ok(t, 'move_task', { list_id: home.id, task_id: a, before_task_id: b });
  assert.deepEqual(await texts(), ['Alpha', 'Bravo', 'Charlie']);
  const moved = (await ok(t, 'move_task', { list_id: home.id, task_id: a, position: 'bottom' })).moved;
  assert.deepEqual([moved.list_id, moved.position, moved.of], [home.id, 3, 3]);
  assert.deepEqual(await texts(), ['Bravo', 'Charlie', 'Alpha']);
  await ok(t, 'move_task', { list_id: home.id, task_id: a, position: 'top' });
  assert.deepEqual(await texts(), ['Alpha', 'Bravo', 'Charlie']);
  // and to another list: it lands at the top there, or at the bottom when asked
  await add('Delta', other.id);
  await ok(t, 'move_task', { list_id: home.id, task_id: a, to_list_id: other.id });
  assert.deepEqual([await texts(), await texts(other.id)], [['Bravo', 'Charlie'], ['Alpha', 'Delta']]);
  await ok(t, 'move_task', { list_id: home.id, task_id: c, to_list_id: other.id, position: 'bottom' });
  assert.deepEqual([await texts(), await texts(other.id)], [['Bravo'], ['Alpha', 'Delta', 'Charlie']]);
  assert.match(await refusal(t, 'move_task', { list_id: other.id, task_id: a }), /to_list_id, before_task_id or position/);
  assert.match(await refusal(t, 'move_task', { list_id: other.id, task_id: a, before_task_id: b }), /not a task on this list/);
  assert.match(await refusal(t, 'move_task', { list_id: other.id, task_id: a, to_list_id: 'ghost' }), /List not found/);
  assert.match(await refusal(t, 'move_task', { list_id: other.id, task_id: 'ghost', position: 'top' }), /Task not found/);
  assert.deepEqual(await texts(other.id), ['Alpha', 'Delta', 'Charlie'], 'refusals moved nothing');
  // delete goes to Recently deleted and can come back, to the top of its list
  const deleted = await ok(t, 'delete_task', { list_id: other.id, task_id: c });
  assert.deepEqual(deleted.deleted, { id: c, text: 'Charlie' });
  assert.deepEqual(await texts(other.id), ['Alpha', 'Delta']);
  const bin = (await ok(t, 'list_recently_deleted')).deleted;
  assert.deepEqual(bin.map(e => [e.trash_id, e.kind, e.text, e.from_list]), [[deleted.trash_id, 'task', 'Charlie', 'Later']]);
  const back = (await ok(t, 'restore_deleted', { trash_id: deleted.trash_id })).restored;
  assert.deepEqual([back.kind, back.list_id, back.task.text], ['task', other.id, 'Charlie']);
  assert.deepEqual(await texts(other.id), ['Charlie', 'Alpha', 'Delta']);
  assert.match(await refusal(t, 'delete_task', { list_id: other.id, task_id: 'ghost' }), /Task not found/);
  // clear done: only finished tasks, into Recently deleted
  await ok(t, 'complete_task', { list_id: other.id, task_id: a });
  await ok(t, 'complete_task', { list_id: other.id, task_id: c });
  assert.equal((await ok(t, 'clear_done_tasks', { list_id: other.id })).swept, 2);
  assert.deepEqual(await texts(other.id), ['Delta']);
  assert.deepEqual((await ok(t, 'list_recently_deleted')).deleted.map(e => e.text).sort(), ['Alpha', 'Charlie']);
  assert.equal((await ok(t, 'clear_done_tasks', { list_id: other.id })).swept, 0);
  assert.deepEqual([(await view(owner)).doc.stats, (await view(owner)).doc.tally], [undefined, undefined], 'nothing is earned and no streak counted through the assistant');
  // a new task between two others, as the app's spread inserts one
  const echo = (await ok(t, 'add_task', { list_id: other.id, text: 'Echo', position: 'bottom' })).added.id;
  await ok(t, 'add_task', { list_id: other.id, text: 'Between', before_task_id: echo });
  assert.deepEqual(await texts(other.id), ['Delta', 'Between', 'Echo']);
  assert.match(await refusal(t, 'add_task', { list_id: other.id, text: 'Lost', before_task_id: 'ghost' }), /not a task on this list/);
  assert.match(await refusal(t, 'add_task', { list_id: other.id, text: 'Lost', before_task_id: echo, position: 'top' }), /leave out position/);
  assert.match(await refusal(t, 'add_task', { list_id: home.id, text: 'Lost', before_task_id: echo }), /not a task on this list/);
  assert.deepEqual([await texts(), await texts(other.id)], [['Bravo'], ['Delta', 'Between', 'Echo']], 'refusals added nothing');
});

test('assistant steps: add up to three, tick, untick, reword and remove', async () => {
  const owner = await account('tools-steps');
  const t = await connectTools(owner);
  const list = await firstList(owner);
  const task = (await ok(t, 'add_task', { list_id: list.id, text: 'Plan the picnic' })).added.id;
  const ids = [];
  for (const text of ['Bread', 'Cheese', 'Blanket']) ids.push((await ok(t, 'add_step', { list_id: list.id, task_id: task, text })).step_id);
  assert.match(await refusal(t, 'add_step', { list_id: list.id, task_id: task, text: 'A fourth' }), /up to 3 steps/);
  assert.match(await refusal(t, 'add_step', { list_id: list.id, task_id: task, text: 'x'.repeat(201) }), /wrong length/);
  assert.deepEqual((await ok(t, 'edit_step', { list_id: list.id, task_id: task, step_id: ids[0], done: true })).updated.steps.map(s => s.done), [true, false, false]);
  await ok(t, 'edit_step', { list_id: list.id, task_id: task, step_id: ids[1], text: 'Two cheeses' });
  await ok(t, 'edit_step', { list_id: list.id, task_id: task, step_id: ids[0], done: false });
  await ok(t, 'delete_step', { list_id: list.id, task_id: task, step_id: ids[2] });
  const steps = (await ok(t, 'get_list', { list_id: list.id })).tasks[0].steps;
  assert.deepEqual(steps, [{ id: ids[0], text: 'Bread', done: false }, { id: ids[1], text: 'Two cheeses', done: false }]);
  assert.deepEqual((await listOf(owner, list.id)).tasks[0].steps.map(s => s.text), ['Bread', 'Two cheeses'], 'the phone sees the same steps');
  assert.match(await refusal(t, 'edit_step', { list_id: list.id, task_id: task, step_id: ids[2], done: true }), /Step not found/);
  assert.match(await refusal(t, 'delete_step', { list_id: list.id, task_id: task, step_id: ids[2] }), /Step not found/);
  assert.match(await refusal(t, 'edit_step', { list_id: list.id, task_id: task, step_id: ids[0] }), /done and\/or text/);
});

test('assistant dates: time, reminder and repeat, kept in step with the reminder index', async () => {
  const owner = await account('tools-dates');
  const t = await connectTools(owner);
  const list = await firstList(owner);
  const userId = (await running.db.get('SELECT id FROM users WHERE username = ?', 'tools-dates')).id;
  const reminders = async () => (await running.db.all('SELECT task_id, at FROM reminders WHERE user_id = ? AND sent = 0', userId)).map(r => [r.task_id, r.at]);
  const stored = async id => (await listOf(owner, list.id)).tasks.find(x => x.id === id).due;
  const id = (await ok(t, 'add_task', { list_id: list.id, text: 'Call the sample garage' })).added.id;
  // a time in the owner's zone becomes the right moment, and a time turns the reminder on as the app does
  const set = (await ok(t, 'edit_task', { list_id: list.id, task_id: id, due_date: '2031-07-01', due_time: '18:30', time_zone: 'Europe/London' })).updated;
  assert.deepEqual(set.due, { date: '2031-07-01', time: '18:30', remind: true });
  const at = Date.UTC(2031, 6, 1, 17, 30);
  assert.deepEqual(await stored(id), { date: '2031-07-01', time: '18:30', at, remind: true });
  assert.deepEqual(await reminders(), [[id, at]]);
  // moving only the date keeps the time, reminder and repeat, and the reminder follows
  await ok(t, 'edit_task', { list_id: list.id, task_id: id, repeat: 'month' });
  const later = (await ok(t, 'edit_task', { list_id: list.id, task_id: id, due_date: '2031-07-31' })).updated;
  assert.deepEqual(later.due, { date: '2031-07-31', time: '18:30', remind: true, repeat: 'month' });
  assert.deepEqual(await stored(id), { date: '2031-07-31', time: '18:30', at: at + 30 * 864e5, remind: true, repeat: 'month', day: 31 });
  assert.deepEqual(await reminders(), [[id, at + 30 * 864e5]]);
  // reminder off, then the time removed; the index empties
  assert.deepEqual((await ok(t, 'edit_task', { list_id: list.id, task_id: id, remind: false })).updated.due, { date: '2031-07-31', time: '18:30', repeat: 'month' });
  assert.deepEqual(await reminders(), []);
  await ok(t, 'edit_task', { list_id: list.id, task_id: id, remind: true });
  assert.equal((await reminders()).length, 1);
  assert.deepEqual((await ok(t, 'edit_task', { list_id: list.id, task_id: id, due_time: '' })).updated.due, { date: '2031-07-31', repeat: 'month' });
  assert.deepEqual(await reminders(), []);
  assert.deepEqual((await ok(t, 'edit_task', { list_id: list.id, task_id: id, repeat: '' })).updated.due, { date: '2031-07-31' });
  // refusals change nothing
  assert.match(await refusal(t, 'edit_task', { list_id: list.id, task_id: id, due_time: '09:00' }), /time_zone/);
  assert.match(await refusal(t, 'edit_task', { list_id: list.id, task_id: id, due_time: '9am', time_zone: 'UTC' }), /HH:MM/);
  assert.match(await refusal(t, 'edit_task', { list_id: list.id, task_id: id, due_time: '09:00', time_zone: 'Mars/Olympus' }), /IANA/);
  assert.match(await refusal(t, 'edit_task', { list_id: list.id, task_id: id, remind: true }), /needs a time/);
  assert.match(await refusal(t, 'edit_task', { list_id: list.id, task_id: id, repeat: 'yearly' }), /repeat must be one of/);
  assert.match(await refusal(t, 'edit_task', { list_id: list.id, task_id: id, due_date: '2031-02-30' }), /real date/);
  assert.match(await refusal(t, 'edit_task', { list_id: list.id, task_id: id, due_date: '', repeat: 'day' }), /leave out/);
  const undated = (await ok(t, 'add_task', { list_id: list.id, text: 'No date yet' })).added.id;
  assert.match(await refusal(t, 'edit_task', { list_id: list.id, task_id: undated, repeat: 'week' }), /no due date yet/);
  assert.deepEqual(await stored(id), { date: '2031-07-31' });
  // add_task takes the same fields; an empty due_date removes everything
  const weekday = (await ok(t, 'add_task', { list_id: list.id, text: 'Stand-up notes', due_date: '2031-07-04', due_time: '09:15', time_zone: 'America/New_York', remind: false, repeat: 'weekday' })).added;
  assert.deepEqual(weekday.due, { date: '2031-07-04', time: '09:15', repeat: 'weekday' });
  assert.equal((await stored(weekday.id)).at, Date.UTC(2031, 6, 4, 13, 15));
  assert.deepEqual((await ok(t, 'get_list', { list_id: list.id })).tasks.find(x => x.id === weekday.id).due, { date: '2031-07-04', time: '09:15', repeat: 'weekday' });
  assert.equal('due' in (await ok(t, 'edit_task', { list_id: list.id, task_id: weekday.id, due_date: '' })).updated, false);
  // completing the repeating task through the assistant moves its reminder on
  await ok(t, 'edit_task', { list_id: list.id, task_id: id, due_time: '07:00', time_zone: 'UTC', repeat: 'week' });
  await ok(t, 'complete_task', { list_id: list.id, task_id: id });
  assert.deepEqual(await reminders(), [[id, Date.UTC(2031, 7, 7, 7, 0)]]);
});

test('assistant and sharing: a guest\'s assistant cannot rename, delete or change a list shared with them; a shared list is not deleted from here', async () => {
  const owner = await account('tools-share-owner');
  const shared = randomUUID(), pending = randomUUID(), taskId = randomUUID();
  await owner.json('POST', '/api/ops', { ops: [op({ type: 'add_list', id: shared, name: 'Shared chores', color: 'sky' }), op({ type: 'add_list', id: pending, name: 'Invited only', color: 'rose' }),
    op({ type: 'add_item', listId: shared, id: taskId, text: 'Bins out' })] });
  const { code } = (await owner.json('POST', '/api/shares', { listId: shared })).body;
  await owner.json('POST', '/api/shares', { listId: pending });
  const guest = new Browser();
  assert.equal((await guest.json('POST', '/api/signup', { username: 'tools-share-guest', password: 'correct horse battery', inviteCode: code })).status, 201);
  const guestOwn = (await view(guest)).doc.lists[0];
  const g = await connectTools(guest);
  for (const [name, args] of [
    ['edit_list', { list_id: shared, name: 'Mine now' }], ['edit_list', { list_id: shared, color: 'rose' }], ['delete_list', { list_id: shared }], ['move_list', { list_id: shared, position: 'top' }],
    ['get_list', { list_id: shared }], ['add_task', { list_id: shared, text: 'from the guest assistant' }], ['delete_task', { list_id: shared, task_id: taskId }],
    ['star_task', { list_id: shared, task_id: taskId }], ['clear_done_tasks', { list_id: shared }], ['add_step', { list_id: shared, task_id: taskId, text: 'x' }],
    ['move_task', { list_id: shared, task_id: taskId, to_list_id: guestOwn.id }],
  ]) assert.match(await refusal(g, name, args), /shared with the owner by someone else/, name);
  const intoShared = (await ok(g, 'add_task', { list_id: guestOwn.id, text: 'Guest private task' })).added.id;
  assert.match(await refusal(g, 'move_task', { list_id: guestOwn.id, task_id: intoShared, to_list_id: shared }), /shared with the owner by someone else/);
  let real = await listOf(owner, shared);
  assert.deepEqual([real.name, real.color, real.tasks.map(x => x.text)], ['Shared chores', 'sky', ['Bins out']]);
  assert.deepEqual(namesOf(await view(guest)), ['Brain dump', 'Shared chores'], 'the guest still has the shared list');
  // the owner's assistant may rename it (the guest sees that) but not delete it while it is shared or invited
  const o = await connectTools(owner);
  await ok(o, 'edit_list', { list_id: shared, name: 'House chores' });
  assert.deepEqual(namesOf(await view(guest)), ['Brain dump', 'House chores']);
  assert.match(await refusal(o, 'delete_list', { list_id: shared }), /stop sharing/);
  assert.match(await refusal(o, 'delete_list', { list_id: pending }), /open invitation/);
  assert.deepEqual(namesOf(await view(owner)), ['Brain dump', 'House chores', 'Invited only']);
  assert.ok((await running.db.get('SELECT member_id FROM shares WHERE list_id = ?', shared)).member_id, 'sharing is untouched');
  // once sharing ends, it can go
  await owner.json('DELETE', '/api/shares/' + shared);
  assert.equal((await ok(o, 'delete_list', { list_id: shared })).deleted.name, 'House chores');
});
