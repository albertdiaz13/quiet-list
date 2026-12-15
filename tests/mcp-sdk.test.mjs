// Talks to the MCP endpoint with the official MCP client library, including its own OAuth
// discovery, registration, PKCE and token exchange. This is the closest check available
// here to "a real assistant connects"; it is not a test of ChatGPT itself.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { UnauthorizedError } from '@modelcontextprotocol/sdk/client/auth.js';
import { startServer } from '../server/node.js';

let running, base, cookie;
before(async () => {
  running = await startServer({ port: 0, setupCode: 'sdk-test-code', passwordIterations: 1000 });
  base = running.url;
  const res = await fetch(base + '/api/signup', { method: 'POST', headers: { 'content-type': 'application/json', 'x-quiet': '1' }, body: JSON.stringify({ username: 'sdk-owner', password: 'correct horse battery', setupCode: 'sdk-test-code' }) });
  cookie = res.headers.getSetCookie()[0].split(';')[0];
});
after(() => { running.server.close(); running.db.close(); });

test('official MCP client: discovers OAuth, registers, gets consent, then uses every tool', async () => {
  // The library drives the flow; this object is the "assistant" side's storage and browser hand-off.
  let client_info, tokens, verifier, authorizeUrl;
  const provider = {
    redirectUrl: 'http://127.0.0.1:9/callback',
    clientMetadata: { client_name: 'SDK Assistant', redirect_uris: ['http://127.0.0.1:9/callback'], grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none' },
    clientInformation: () => client_info, saveClientInformation: info => { client_info = info; },
    tokens: () => tokens, saveTokens: t => { tokens = t; },
    codeVerifier: () => verifier, saveCodeVerifier: v => { verifier = v; },
    redirectToAuthorization: url => { authorizeUrl = url; },
  };
  const connect = async () => {
    const transport = new StreamableHTTPClientTransport(new URL(base + '/mcp'), { authProvider: provider });
    const client = new Client({ name: 'sdk-test', version: '1.0.0' });
    return { transport, client, done: client.connect(transport) };
  };

  const first = await connect();
  await assert.rejects(first.done, UnauthorizedError);            // no token yet: the library was sent to the consent page
  assert.ok(authorizeUrl, 'library built an authorization URL from the server metadata');
  assert.equal(authorizeUrl.origin, base);
  assert.equal(authorizeUrl.searchParams.get('code_challenge_method'), 'S256');

  // The owner, signed in on their own browser, approves on the consent page.
  const consent = await (await fetch(authorizeUrl, { headers: { cookie } })).text();
  const csrf = consent.match(/name="csrf" value="([0-9a-f]+)"/)[1];
  const fields = new URLSearchParams(authorizeUrl.searchParams);
  fields.set('csrf', csrf); fields.set('decision', 'allow'); fields.set('allow_write', '1');
  const approved = await fetch(base + '/oauth/authorize', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded', origin: base, cookie }, body: fields });
  const code = new URL(approved.headers.get('location')).searchParams.get('code');
  await first.transport.finishAuth(code);                          // library exchanges the code with its PKCE verifier
  assert.ok(tokens.access_token && tokens.refresh_token);

  const { client, done } = await connect();
  await done;
  assert.equal(client.getServerVersion().name, 'quiet-list');
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map(t => t.name), ['list_lists', 'get_list', 'list_recently_deleted', 'add_task', 'edit_task', 'complete_task', 'star_task', 'move_task', 'delete_task',
    'clear_done_tasks', 'add_step', 'edit_step', 'delete_step', 'create_list', 'edit_list', 'move_list', 'delete_list', 'restore_deleted', 'suggest_tidy_up']);

  const lists = (await client.callTool({ name: 'list_lists', arguments: {} })).structuredContent.lists;
  const listId = lists[0].id;
  const added = (await client.callTool({ name: 'add_task', arguments: { list_id: listId, text: 'Try the noodle place' } })).structuredContent.added;
  await client.callTool({ name: 'edit_task', arguments: { list_id: listId, task_id: added.id, text: 'Try the noodle place by the station' } });
  const open = (await client.callTool({ name: 'get_list', arguments: { list_id: listId } })).structuredContent.tasks;
  assert.deepEqual(open.map(t => t.text), ['Try the noodle place by the station']);
  await client.callTool({ name: 'complete_task', arguments: { list_id: listId, task_id: added.id } });
  assert.deepEqual((await client.callTool({ name: 'get_list', arguments: { list_id: listId } })).structuredContent.tasks, []);
  const refused = await client.callTool({ name: 'add_task', arguments: { list_id: 'not-a-list', text: 'x' } });
  assert.equal(refused.isError, true);

  // the list, step, star, move, delete and restore tools, through the same library
  const call = async (name, args) => { const r = await client.callTool({ name, arguments: args }); assert.equal(r.isError, false, `${name}: ${r.content[0].text}`); return r.structuredContent; };
  const made = (await call('create_list', { name: 'Weekend', color: 'peach', icon: '🌿' })).created;
  assert.deepEqual([made.name, made.color, made.icon], ['Weekend', 'peach', '🌿']);
  await call('edit_list', { list_id: made.id, name: 'Weekend plans', icon: '' });
  const trail = (await call('add_task', { list_id: made.id, text: 'Pick a trail', due_date: '2031-05-03', due_time: '09:30', time_zone: 'UTC', repeat: 'week' })).added;
  assert.deepEqual(trail.due, { date: '2031-05-03', time: '09:30', remind: true, repeat: 'week' });
  const second = (await call('add_task', { list_id: made.id, text: 'Fix the squeaky hinge', position: 'bottom' })).added;
  assert.equal((await call('star_task', { list_id: made.id, task_id: second.id })).updated.star, true);
  const stepId = (await call('add_step', { list_id: made.id, task_id: second.id, text: 'Find the oil' })).step_id;
  await call('edit_step', { list_id: made.id, task_id: second.id, step_id: stepId, done: true });
  let tasks = (await call('get_list', { list_id: made.id })).tasks;
  assert.deepEqual(tasks.map(t => [t.text, !!t.star, t.steps?.[0]?.done ?? null]), [['Fix the squeaky hinge', true, true], ['Pick a trail', false, null]]);
  await call('move_task', { list_id: made.id, task_id: trail.id, to_list_id: listId });
  await call('delete_task', { list_id: made.id, task_id: second.id });
  const bin = (await call('list_recently_deleted', {})).deleted;
  assert.equal(bin[0].text, 'Fix the squeaky hinge');
  await call('restore_deleted', { trash_id: bin[0].trash_id });
  await call('move_list', { list_id: made.id, position: 'top' });
  assert.deepEqual((await call('list_lists', {})).lists.map(l => [l.name, l.open]), [['Weekend plans', 1], ['Brain dump', 1]]);
  assert.equal((await call('delete_list', { list_id: made.id })).deleted.name, 'Weekend plans');
  assert.equal((await client.callTool({ name: 'delete_list', arguments: { list_id: listId } })).isError, true, 'the last list stays');
  await client.close();
});
