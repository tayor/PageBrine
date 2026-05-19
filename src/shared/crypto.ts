export async function sha256Hex(input: string | Blob): Promise<string> {
  const data = input instanceof Blob ? new Uint8Array(await new Response(input).arrayBuffer()) : new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", toCryptoSource(data));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function randomSalt(): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(16));
}

export async function deriveArchiveKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const baseKey = await crypto.subtle.importKey("raw", new TextEncoder().encode(passphrase), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: toCryptoSource(salt), iterations: 210000, hash: "SHA-256" },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

export async function encryptText(text: string, key: CryptoKey): Promise<{ iv: string; ciphertext: string }> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv: toCryptoSource(iv) }, key, toCryptoSource(new TextEncoder().encode(text)));
  return { iv: toBase64(iv), ciphertext: toBase64(new Uint8Array(encrypted)) };
}

export async function decryptText(payload: { iv: string; ciphertext: string }, key: CryptoKey): Promise<string> {
  const decrypted = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: toCryptoSource(fromBase64(payload.iv)) },
    key,
    toCryptoSource(fromBase64(payload.ciphertext))
  );
  return new TextDecoder().decode(decrypted);
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array {
  return Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const out = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(out).set(bytes);
  return out;
}

function toCryptoSource(bytes: Uint8Array): BufferSource {
  if (typeof Buffer !== "undefined") return Buffer.from(bytes) as unknown as BufferSource;
  return bytes as unknown as BufferSource;
}

export function bytesToBase64(bytes: Uint8Array): string {
  return toBase64(bytes);
}

export function base64ToBytes(value: string): Uint8Array {
  return fromBase64(value);
}
