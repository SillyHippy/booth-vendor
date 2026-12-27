// Encrypted settings helper for standalone booth app.
// AES-256-GCM via Web Crypto, per-write unique 96-bit random IV,
// key derived from the deployment's SETTINGS_KEY with SHA-256.
// Sealed format: "v1.<ivB64>.<ctB64>" — carries no plaintext.

const VERSION = "v1";
const IV_BYTES = 12; // 96-bit IV: required uniqueness window for AES-GCM

function toB64(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

function fromB64(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function importKey(key: string): Promise<CryptoKey> {
  const material = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(key),
  );
  return crypto.subtle.importKey(
    "raw",
    material,
    { name: "AES-GCM" },
    false,
    ["encrypt", "decrypt"],
  );
}

/** Encrypt a JSON string under `key` (the deployment's SETTINGS_KEY). */
export async function sealSettings(json: string, key: string): Promise<string> {
  const cryptoKey = await importKey(key);
  const iv = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(IV_BYTES)));
  const ct = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    cryptoKey,
    new TextEncoder().encode(json),
  );
  return `${VERSION}.${toB64(iv)}.${toB64(new Uint8Array(ct))}`;
}

/** Decrypt a string produced by sealSettings. Rejects on wrong key, tampering, or malformed input. */
export async function openSettings(
  cipher: string,
  key: string,
): Promise<string> {
  const parts = cipher.split(".");
  if (parts.length !== 3 || parts[0] !== VERSION) {
    throw new Error("openSettings: malformed sealed settings string");
  }
  let iv: Uint8Array<ArrayBuffer>;
  let ct: Uint8Array<ArrayBuffer>;
  try {
    iv = fromB64(parts[1]);
    ct = fromB64(parts[2]);
  } catch {
    throw new Error("openSettings: invalid base64 in sealed settings string");
  }
  if (iv.length !== IV_BYTES) {
    throw new Error("openSettings: invalid IV length");
  }
  const cryptoKey = await importKey(key);
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv },
    cryptoKey,
    ct,
  );
  return new TextDecoder().decode(plain);
}
