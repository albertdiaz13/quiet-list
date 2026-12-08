// Web Push with nothing but Web Crypto (Node 20+ and Cloudflare Workers).
//
//  - Message encryption: RFC 8291 ("aes128gcm" content coding, RFC 8188). The push service (Apple,
//    Google, Mozilla) only ever carries ciphertext; the browser that subscribed holds the only key.
//  - Sender identity: VAPID, RFC 8292. A short-lived ES256 token signed with the server's private
//    key, which lives in a secret (VAPID_PRIVATE) and nowhere else.

const encoder = new TextEncoder();
export const b64url = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const unb64url = text => Uint8Array.from(atob(String(text).replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((String(text).length + 3) % 4)), c => c.charCodeAt(0));
const concat = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of parts) { out.set(part, at); at += part.length; }
  return out;
};
async function hmac(key, data) {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, data));
}
// HKDF with one output block is all RFC 8291 needs (every output is 32 bytes or less).
const hkdf = async (salt, ikm, info, length) => (await hmac(await hmac(salt, ikm), concat(info, new Uint8Array([1])))).slice(0, length);

// A P-256 private key from its raw 32-byte scalar and 65-byte public point.
function privateJwk(privateRaw, publicRaw) {
  return { kty: 'EC', crv: 'P-256', d: b64url(privateRaw), x: b64url(publicRaw.slice(1, 33)), y: b64url(publicRaw.slice(33, 65)), ext: true };
}

/**
 * Encrypts one push message for one subscription (RFC 8291).
 * `local` ({ privateRaw, publicRaw }) and `salt` are only passed by tests, to replay the RFC's example.
 */
export async function encryptPayload(plaintext, { p256dh, auth }, { local = null, salt = null } = {}) {
  const uaPublic = typeof p256dh === 'string' ? unb64url(p256dh) : p256dh;
  const authSecret = typeof auth === 'string' ? unb64url(auth) : auth;
  if (uaPublic.length !== 65 || uaPublic[0] !== 4 || authSecret.length !== 16) throw Error('Bad subscription keys.');
  let asPrivate, asPublic;
  if (local) {
    asPublic = local.publicRaw;
    asPrivate = await crypto.subtle.importKey('jwk', privateJwk(local.privateRaw, local.publicRaw), { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
  } else {
    const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
    asPrivate = pair.privateKey;
    asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  }
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, asPrivate, 256));
  const ikm = await hkdf(authSecret, shared, concat(encoder.encode('WebPush: info\0'), uaPublic, asPublic), 32);
  salt ??= crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, encoder.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, encoder.encode('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const body = typeof plaintext === 'string' ? encoder.encode(plaintext) : plaintext;
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, concat(body, new Uint8Array([2]))));
  const header = new Uint8Array(21 + asPublic.length);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, 4096);          // record size
  header[20] = asPublic.length;
  header.set(asPublic, 21);
  return concat(header, cipher);
}

/** The Authorization header that identifies this server to a push service (RFC 8292). */
export async function vapidHeader(endpoint, { publicKey, privateKey, subject }, nowSeconds = Math.floor(Date.now() / 1000)) {
  const publicRaw = unb64url(publicKey), privateRaw = unb64url(privateKey);
  const key = await crypto.subtle.importKey('jwk', privateJwk(privateRaw, publicRaw), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const part = value => b64url(encoder.encode(JSON.stringify(value)));
  const unsigned = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(endpoint).origin, exp: nowSeconds + 12 * 3600, sub: subject })}`;
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, encoder.encode(unsigned));   // raw r||s, as JWS wants
  return `vapid t=${unsigned}.${b64url(signature)}, k=${publicKey}`;
}

/**
 * Sends one notification. Returns { ok, gone } where `gone` means the subscription no longer exists
 * (the person unsubscribed or reinstalled) and should be forgotten.
 */
export async function sendPush(subscription, message, vapid, { fetch: send = fetch, ttl = 86400 } = {}) {
  const body = await encryptPayload(JSON.stringify(message), subscription);
  const response = await send(subscription.endpoint, {
    method: 'POST',
    headers: {
      authorization: await vapidHeader(subscription.endpoint, vapid),
      'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream',
      ttl: String(ttl), urgency: 'high',
    },
    body,
  });
  return { ok: response.status >= 200 && response.status < 300, gone: response.status === 404 || response.status === 410, status: response.status };
}

/** Accepts only push endpoints on https, with keys of the right shape. */
export function cleanSubscription(input) {
  const endpoint = String(input?.endpoint ?? ''), p256dh = String(input?.keys?.p256dh ?? ''), auth = String(input?.keys?.auth ?? '');
  let url;
  try { url = new URL(endpoint); } catch { return null; }
  if (url.protocol !== 'https:' || endpoint.length > 1000 || ['localhost', '127.0.0.1'].includes(url.hostname)) return null;
  if (!/^[A-Za-z0-9_-]{86,88}$/.test(p256dh) || !/^[A-Za-z0-9_-]{21,24}$/.test(auth)) return null;
  try { if (unb64url(p256dh).length !== 65 || unb64url(auth).length !== 16) return null; } catch { return null; }
  return { endpoint, p256dh, auth };
}
