// SHA-256 of "tetons"
const REQUIRED_PIN_HASH =
  "c71b5b8de66aacb706318fbd0b9abc20f47ccaa37e1935eddf6318f5be73a2be";

export async function sha256Hex(input: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(input);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function verifyPin(pin: string): Promise<boolean> {
  const hash = await sha256Hex(pin.trim());
  return hash === REQUIRED_PIN_HASH;
}

async function deriveAesKey(pin: string): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    encoder.encode(pin.trim()),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: encoder.encode("strict-tutor-key-sync-v1"),
      iterations: 100000,
      hash: "SHA-256",
    },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function fromBase64(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function encryptSecret(
  pin: string,
  plaintext: string
): Promise<{ encryptedKey: string; iv: string }> {
  const key = await deriveAesKey(pin);
  const ivBytes = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: ivBytes },
    key,
    encoded
  );
  return {
    encryptedKey: toBase64(new Uint8Array(ciphertext)),
    iv: toBase64(ivBytes),
  };
}

export async function decryptSecret(
  pin: string,
  encryptedKey: string,
  iv: string
): Promise<string> {
  const key = await deriveAesKey(pin);
  const ivBytes = new Uint8Array(fromBase64(iv));
  const cipherBytes = new Uint8Array(fromBase64(encryptedKey));
  const plainBuffer = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: ivBytes },
    key,
    cipherBytes
  );
  return new TextDecoder().decode(plainBuffer);
}
