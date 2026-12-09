// Cifrado local con WebCrypto: PBKDF2-SHA256 (600k) -> AES-256-GCM
// La clave se deriva una vez por sesión; cada guardado usa un IV nuevo.
const ITER = 600_000;
const enc = new TextEncoder();
const dec = new TextDecoder();

function b64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function derive(pass, salt, iter) {
  const base = await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

/** Nueva clave (sal aleatoria) a partir de una frase de paso. */
export async function createKey(pass) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { key: await derive(pass, salt, ITER), salt: b64(salt), iter: ITER };
}

/** Reabre la clave de una caja cifrada existente. Lanza si la frase es incorrecta. */
export async function openKey(pass, box) {
  const session = { key: await derive(pass, unb64(box.salt), box.iter || ITER), salt: box.salt, iter: box.iter || ITER };
  const data = await decryptWith(session, box); // valida la frase
  return { session, data };
}

export async function encryptWith(session, obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, session.key, enc.encode(JSON.stringify(obj)));
  return { v: 1, alg: 'AES-256-GCM', kdf: 'PBKDF2-SHA256', iter: session.iter, salt: session.salt, iv: b64(iv), ct: b64(new Uint8Array(ct)) };
}

export async function decryptWith(session, box) {
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv) }, session.key, unb64(box.ct));
  return JSON.parse(dec.decode(pt));
}
