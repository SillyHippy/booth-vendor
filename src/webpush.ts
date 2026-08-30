/** Minimal Web Push (VAPID + aes128gcm) for Cloudflare Workers / Bun.
 *  No `web-push` npm package — keeps the Worker bundle small and free-tier friendly.
 */

const encoder = new TextEncoder()

function b64urlToBytes(s: string): Uint8Array {
  const pad = '='.repeat((4 - (s.length % 4)) % 4)
  const b64 = (s + pad).replace(/-/g, '+').replace(/_/g, '/')
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

function bytesToB64url(bytes: ArrayBuffer | Uint8Array): string {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  let bin = ''
  for (let i = 0; i < u8.length; i++) bin += String.fromCharCode(u8[i])
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

async function importVapidPrivate(b64: string): Promise<CryptoKey> {
  const raw = b64urlToBytes(b64)
  // PKCS8 wrap of a raw 32-byte P-256 d value is not needed — import as JWK.
  const jwk: JsonWebKey = {
    kty: 'EC',
    crv: 'P-256',
    d: bytesToB64url(raw),
    // Public x/y filled later when we have the public key; sign-only import can omit them on some runtimes.
    ext: true,
  }
  try {
    return await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
  } catch {
    // Some runtimes require x/y. Reconstruct from uncompressed public later — caller passes public.
    throw new Error('VAPID private key import failed')
  }
}

async function importVapidPrivateWithPub(privB64: string, pubUncompressed: Uint8Array): Promise<CryptoKey> {
  const d = b64urlToBytes(privB64)
  const x = pubUncompressed.slice(1, 33)
  const y = pubUncompressed.slice(33, 65)
  const jwk: JsonWebKey = {
    kty: 'EC',
    crv: 'P-256',
    d: bytesToB64url(d),
    x: bytesToB64url(x),
    y: bytesToB64url(y),
    ext: true,
  }
  return crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
}

function vapidPublicBytes(pubB64: string): Uint8Array {
  const raw = b64urlToBytes(pubB64)
  if (raw.length === 65 && raw[0] === 0x04) return raw
  throw new Error('VAPID public key must be uncompressed P-256 (65 bytes)')
}

async function jwtES256(priv: CryptoKey, header: object, payload: object): Promise<string> {
  const h = bytesToB64url(encoder.encode(JSON.stringify(header)))
  const p = bytesToB64url(encoder.encode(JSON.stringify(payload)))
  const data = encoder.encode(`${h}.${p}`)
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, priv, data)
  // WebCrypto ECDSA returns r||s (64 bytes) which is already JWT-ready
  return `${h}.${p}.${bytesToB64url(sig)}`
}

function audienceFromEndpoint(endpoint: string): string {
  const u = new URL(endpoint)
  return `${u.protocol}//${u.host}`
}

export type PushSubscriptionJSON = {
  endpoint: string
  expirationTime?: number | null
  keys: { p256dh: string; auth: string }
}

export type PushPayload = {
  title: string
  body: string
  tag?: string
  url?: string
  icon?: string
}

function asBuf(u8: Uint8Array): ArrayBuffer {
  return u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength) as ArrayBuffer
}

async function hkdf(ikm: ArrayBuffer, salt: ArrayBuffer, info: Uint8Array, length: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt, info: asBuf(info) },
    key,
    length * 8,
  )
  return new Uint8Array(bits)
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const n = parts.reduce((s, p) => s + p.length, 0)
  const out = new Uint8Array(n)
  let o = 0
  for (const p of parts) { out.set(p, o); o += p.length }
  return out
}

function u16be(n: number): Uint8Array {
  return new Uint8Array([(n >> 8) & 0xff, n & 0xff])
}

function infoKey(type: string, clientPub: Uint8Array, serverPub: Uint8Array): Uint8Array {
  // RFC 8291: "WebPush: info\0" || client_public || server_public  (type is for CEK/nonce via "aes128gcm" / "nonce")
  const prefix = encoder.encode(`Content-Encoding: ${type}\0`)
  const keyinfo = concat(encoder.encode('P-256\0'), u16be(clientPub.length), clientPub, u16be(serverPub.length), serverPub)
  // Actually RFC 8291 (aes128gcm) uses:
  //   cek_info  = "Content-Encoding: aes128gcm\0"
  //   nonce_info = "Content-Encoding: nonce\0"
  // and IKM = ecdh secret; PRK = HKDF(salt=auth_secret? no)
  // RFC 8291:
  //   auth_secret = subscription auth
  //   key_info = "WebPush: info\0" || ua_public || as_public
  //   IKM = HKDF(salt=auth_secret, ikm=ecdh, info=key_info, 32)
  //   then CEK/nonce from IKM with salt=salt
  return prefix
}

async function encryptAes128Gcm(payload: Uint8Array, sub: PushSubscriptionJSON, vapidPub: Uint8Array): Promise<Uint8Array> {
  const clientPub = b64urlToBytes(sub.keys.p256dh)
  const authSecret = b64urlToBytes(sub.keys.auth)
  const serverKeys = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])
  const serverPubRaw = new Uint8Array(await crypto.subtle.exportKey('raw', serverKeys.publicKey))
  const clientKey = await crypto.subtle.importKey('raw', asBuf(clientPub), { name: 'ECDH', namedCurve: 'P-256' }, false, [])
  const ecdhSecret = await crypto.subtle.deriveBits({ name: 'ECDH', public: clientKey }, serverKeys.privateKey, 256)

  const keyInfo = concat(encoder.encode('WebPush: info\0'), clientPub, serverPubRaw)
  const ikm = await hkdf(ecdhSecret, asBuf(authSecret), keyInfo, 32)

  const salt = crypto.getRandomValues(new Uint8Array(16))
  const cek = await hkdf(asBuf(ikm), asBuf(salt), encoder.encode('Content-Encoding: aes128gcm\0'), 16)
  const nonce = await hkdf(asBuf(ikm), asBuf(salt), encoder.encode('Content-Encoding: nonce\0'), 12)

  const aesKey = await crypto.subtle.importKey('raw', asBuf(cek), 'AES-GCM', false, ['encrypt'])
  // RFC 8188: plaintext || 0x02 delimiter for a single record
  const record = concat(payload, new Uint8Array([0x02]))
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: asBuf(nonce) }, aesKey, asBuf(record)))

  // Header: salt (16) || rs (4, 4096) || idlen (1) || keyid (server pub)
  const rs = new Uint8Array([0x00, 0x00, 0x10, 0x00])
  const idlen = new Uint8Array([serverPubRaw.length])
  return concat(salt, rs, idlen, serverPubRaw, ciphertext)
}

export async function sendWebPush(opts: {
  subscription: PushSubscriptionJSON
  payload: PushPayload
  vapidPublicKey: string
  vapidPrivateKey: string
  subject: string
}): Promise<{ ok: boolean; status: number; body: string }> {
  const vapidPub = vapidPublicBytes(opts.vapidPublicKey)
  const priv = await importVapidPrivateWithPub(opts.vapidPrivateKey, vapidPub)
  const aud = audienceFromEndpoint(opts.subscription.endpoint)
  const exp = Math.floor(Date.now() / 1000) + 12 * 60 * 60
  const token = await jwtES256(priv, { typ: 'JWT', alg: 'ES256' }, { aud, exp, sub: opts.subject })

  const body = await encryptAes128Gcm(encoder.encode(JSON.stringify(opts.payload)), opts.subscription, vapidPub)
  const res = await fetch(opts.subscription.endpoint, {
    method: 'POST',
    headers: {
      'Authorization': `vapid t=${token}, k=${opts.vapidPublicKey}`,
      'Content-Type': 'application/octet-stream',
      'Content-Encoding': 'aes128gcm',
      'TTL': '86400',
      'Urgency': 'normal',
    },
    body: asBuf(body),
  })
  const text = await res.text().catch(() => '')
  return { ok: res.status >= 200 && res.status < 300, status: res.status, body: text.slice(0, 200) }
}

void infoKey
void importVapidPrivate
