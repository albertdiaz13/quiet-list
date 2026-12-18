// Reminders: Web Push encryption (RFC 8291), sender identity (RFC 8292), and the reminder index
// following task changes. A fake push service stands in for Apple/Google/Mozilla; sample data only.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { startServer } from '../server/node.js';
import { encryptPayload, vapidHeader, cleanSubscription, b64url, unb64url } from '../server/push.js';

const enc = new TextEncoder();
async function hmac(key, data) { const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']); return new Uint8Array(await crypto.subtle.sign('HMAC', k, data)); }
const cat = (...p) => { const o = new Uint8Array(p.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of p) { o.set(x, i); i += x.length; } return o; };
const hkdf = async (salt, ikm, info, n) => (await hmac(await hmac(salt, ikm), cat(info, new Uint8Array([1])))).slice(0, n);

// The browser's side: a key pair and auth secret, and the decryption a real browser would do.
async function fakeBrowser() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const publicRaw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  const auth = crypto.getRandomValues(new Uint8Array(16));
  return {
    keys: { p256dh: b64url(publicRaw), auth: b64url(auth) },
    async decrypt(body) {
      body = new Uint8Array(body);
      const salt = body.slice(0, 16), idlen = body[20], asPublic = body.slice(21, 21 + idlen), cipher = body.slice(21 + idlen);
      const asKey = await crypto.subtle.importKey('raw', asPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
      const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: asKey }, pair.privateKey, 256));
      const ikm = await hkdf(auth, shared, cat(enc.encode('WebPush: info\0'), publicRaw, asPublic), 32);
      const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16), nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
      const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']), cipher));
      assert.equal(plain[plain.length - 1], 2, 'last-record delimiter');
      return JSON.parse(new TextDecoder().decode(plain.slice(0, -1)));
    },
  };
}
async function vapidKeys() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
  return { publicKey: b64url(await crypto.subtle.exportKey('raw', pair.publicKey)), privateKey: jwk.d, subject: 'https://lists.example', verifyKey: pair.publicKey };
}

test('encryption reproduces the worked example in RFC 8291, appendix A', async () => {
  const out = await encryptPayload(unb64url('V2hlbiBJIGdyb3cgdXAsIEkgd2FudCB0byBiZSBhIHdhdGVybWVsb24'), {
    p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg',
  }, {
    local: { privateRaw: unb64url('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw'), publicRaw: unb64url('BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8') },
    salt: unb64url('DGv6ra1nlYgDCS1FRnbzlw'),
  });
  assert.equal(b64url(out), 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
});

test('a fresh message decrypts in the browser; the VAPID token is signed and short-lived', async () => {
  const browser = await fakeBrowser(), vapid = await vapidKeys();
  assert.deepEqual(await browser.decrypt(await encryptPayload(JSON.stringify({ body: 'Water the plants' }), browser.keys)), { body: 'Water the plants' });
  const header = await vapidHeader('https://push.example.net/send/abc', vapid, 1_000_000);
  const [, token, key] = header.match(/^vapid t=([^,]+), k=(.+)$/);
  assert.equal(key, vapid.publicKey);
  const [h, p, sig] = token.split('.');
  const claims = JSON.parse(new TextDecoder().decode(unb64url(p)));
  assert.deepEqual(claims, { aud: 'https://push.example.net', exp: 1_000_000 + 12 * 3600, sub: 'https://lists.example' });
  assert.equal(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, vapid.verifyKey, unb64url(sig), enc.encode(`${h}.${p}`)), true);
});

test('subscriptions must be https push endpoints with well-formed keys', async () => {
  const { keys } = await fakeBrowser();
  assert.ok(cleanSubscription({ endpoint: 'https://push.example.net/x', keys }));
  for (const endpoint of ['http://push.example.net/x', 'https://localhost/x', 'javascript:alert(1)', '']) assert.equal(cleanSubscription({ endpoint, keys }), null);
  assert.equal(cleanSubscription({ endpoint: 'https://push.example.net/x', keys: { ...keys, auth: 'short' } }), null);
});

/* ---------- through the server ---------- */
let running, base, vapid;
const delivered = [];                      // what the fake push service received
let pushStatus = 201;
before(async () => {
  vapid = await vapidKeys();
  running = await startServer({ port: 0, setupCode: 'push-test-setup', passwordIterations: 1000, vapid, remindEvery: 0,
    pushFetch: async (url, init) => { delivered.push({ url, headers: init.headers, body: init.body }); return new Response(null, { status: pushStatus }); } });
  base = running.url;
});
after(() => { running.server.close(); running.db.close(); });
class Device {
  cookie = '';
  async json(method, path, body) {
    const res = await fetch(base + path, { method, headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(method !== 'GET' ? { 'x-quiet': '1' } : {}), ...(this.cookie ? { cookie: this.cookie } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
    const set = res.headers.getSetCookie(); if (set.length) this.cookie = set[0].split(';')[0];
    return { status: res.status, body: await res.json().catch(() => null) };
  }
}
async function person(name) {
  const d = new Device();
  assert.equal((await d.json('POST', '/api/signup', { username: name, password: 'correct horse battery', setupCode: 'push-test-setup' })).status, 201);
  return d;
}
const op = change => ({ opId: randomUUID(), op: change });
const remindersOf = () => running.db.all('SELECT task_id, at, sent FROM reminders ORDER BY at');

test('a task with a time and "remind me" is sent once, at that time, only to its owner', async () => {
  const ana = await person('ana-push'), ben = await person('ben-push');
  assert.equal((await ana.json('GET', '/api/push/key')).body.key, vapid.publicKey);
  const anaPhone = await fakeBrowser(), benPhone = await fakeBrowser();
  assert.equal((await ana.json('POST', '/api/push/subscribe', { endpoint: 'https://push.example.net/ana', keys: anaPhone.keys })).status, 200);
  assert.equal((await ben.json('POST', '/api/push/subscribe', { endpoint: 'https://push.example.net/ben', keys: benPhone.keys })).status, 200);
  assert.equal((await ana.json('POST', '/api/push/subscribe', { endpoint: 'http://evil.example/x', keys: anaPhone.keys })).status, 400);

  const list = (await ana.json('GET', '/api/state')).body.doc.lists[0];
  const id = randomUUID(), at = Date.now() + 60_000;
  await ana.json('POST', '/api/ops', { ops: [op({ type: 'add_item', listId: list.id, id, text: 'Call the plumber' }),
    op({ type: 'set_due', listId: list.id, itemId: id, due: { date: '2030-01-01', time: '09:00', at, remind: true } })] });
  assert.deepEqual((await remindersOf()).map(r => [r.task_id, r.at, r.sent]), [[id, at, 0]]);

  delivered.length = 0;
  assert.deepEqual(await running.app.runReminders(at - 1000), { sent: 0 }, 'not yet');
  assert.deepEqual(await running.app.runReminders(at + 1000), { sent: 1 });
  assert.equal(delivered.length, 1);
  assert.equal(delivered[0].url, 'https://push.example.net/ana');
  assert.equal(delivered[0].headers['content-encoding'], 'aes128gcm');
  assert.match(delivered[0].headers.authorization, /^vapid t=.+, k=/);
  assert.deepEqual(await anaPhone.decrypt(delivered[0].body), { title: list.name, body: 'Call the plumber', listId: list.id, taskId: id });
  assert.deepEqual(await running.app.runReminders(at + 61_000), { sent: 0 }, 'never twice');
});

test('the index follows edits: moved, done, removed and deleted tasks change or cancel their reminder', async () => {
  const cy = await person('cy-push');
  const phone = await fakeBrowser();
  await cy.json('POST', '/api/push/subscribe', { endpoint: 'https://push.example.net/cy', keys: phone.keys });
  const list = (await cy.json('GET', '/api/state')).body.doc.lists[0];
  const [a, b, c] = [randomUUID(), randomUUID(), randomUUID()], t = Date.now() + 3600_000;
  const due = at => ({ date: '2030-01-01', time: '10:00', at, remind: true });
  await cy.json('POST', '/api/ops', { ops: [a, b, c].flatMap((id, i) => [op({ type: 'add_item', listId: list.id, id, text: 'Sample ' + i }), op({ type: 'set_due', listId: list.id, itemId: id, due: due(t + i) })]) });
  const mine = async () => (await running.db.all('SELECT task_id, at FROM reminders r JOIN users u ON u.id = r.user_id WHERE u.username = ? AND sent = 0 ORDER BY at', 'cy-push')).map(r => [r.task_id, r.at]);
  assert.deepEqual(await mine(), [[a, t], [b, t + 1], [c, t + 2]]);
  await cy.json('POST', '/api/ops', { ops: [op({ type: 'set_due', listId: list.id, itemId: a, due: due(t + 50) }), op({ type: 'update_item', listId: list.id, itemId: b, done: true }), op({ type: 'set_due', listId: list.id, itemId: c, due: { date: '2030-01-01' } })] });
  assert.deepEqual(await mine(), [[a, t + 50]], 'moved; done and date-only tasks have none');
  await cy.json('POST', '/api/ops', { ops: [op({ type: 'delete_item', listId: list.id, itemId: a })] });
  assert.deepEqual(await mine(), []);
  // tasks brought in from another app that carry a reminder (a backup's, say) get theirs at once
  const e = randomUUID();
  await cy.json('POST', '/api/ops', { ops: [op({ type: 'import_tasks', listId: list.id, tasks: [{ id: e, text: 'Sample e', done: false, due: due(t + 70) }] })] });
  assert.deepEqual(await mine(), [[e, t + 70]]);
  await cy.json('POST', '/api/ops', { ops: [op({ type: 'delete_item', listId: list.id, itemId: e })] });
  // a task changed after its row was written is not announced: the server re-reads it before sending
  const d = randomUUID();
  await cy.json('POST', '/api/ops', { ops: [op({ type: 'add_item', listId: list.id, id: d, text: 'Sample d' }), op({ type: 'set_due', listId: list.id, itemId: d, due: due(t + 99) })] });
  const user = await running.db.get('SELECT id FROM users WHERE username = ?', 'cy-push');
  const { doc } = JSON.parse(JSON.stringify({ doc: JSON.parse((await running.db.get('SELECT json FROM docs WHERE user_id = ?', user.id)).json) }));
  doc.lists[0].tasks.find(x => x.id === d).done = true;
  await running.db.run('UPDATE docs SET json = ? WHERE user_id = ?', JSON.stringify(doc), user.id);
  delivered.length = 0;
  assert.deepEqual(await running.app.runReminders(t + 200), { sent: 0 });
  assert.equal(delivered.length, 0);
});

test('a gone device is forgotten; tests are throttled; nothing works signed out', async () => {
  const di = await person('di-push');
  const phone = await fakeBrowser();
  await di.json('POST', '/api/push/subscribe', { endpoint: 'https://push.example.net/di', keys: phone.keys });
  delivered.length = 0;
  assert.deepEqual((await di.json('POST', '/api/push/test')).body, { sent: 1 });
  assert.equal((await phone.decrypt(delivered[0].body)).title, 'Quiet List');
  pushStatus = 410;
  assert.deepEqual((await di.json('POST', '/api/push/test')).body, { sent: 0 });
  pushStatus = 201;
  assert.equal(await running.db.get('SELECT 1 AS x FROM push_subs WHERE endpoint = ?', 'https://push.example.net/di'), null);
  for (let i = 0; i < 8; i++) await di.json('POST', '/api/push/test');
  assert.equal((await di.json('POST', '/api/push/test')).status, 429);
  const stranger = new Device();
  assert.equal((await stranger.json('POST', '/api/push/subscribe', { endpoint: 'https://push.example.net/s', keys: phone.keys })).status, 401);
  assert.equal((await stranger.json('POST', '/api/push/test')).status, 401);
});
