import { cleanName, nameKey } from './names.ts';

/**
 * A player is a nickname plus a passphrase. The passphrase is stretched into an Ed25519 key that only the same nickname and
 * passphrase can make again, so every row a player posts carries the public key and a signature, and anyone reading the sheet can
 * tell which rows belong to the one who first claimed a nickname. The passphrase itself never leaves the page, and nothing is
 * stored: the sheet is public, so a weak passphrase can be guessed from the public key offline, and a forgotten one cannot be
 * recovered by anybody.
 */
export interface Identity {
  name: string;
  /** The public key, base64url. */
  pub: string;
  sign(message: string): Promise<string>;
}

/** Slows down guessing a passphrase from a public key. About a tenth of a second on a laptop. */
export const KDF_ROUNDS = 210_000;

const PKCS8_ED25519_PREFIX = Uint8Array.of(0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x04, 0x22, 0x04, 0x20);
const text = new TextEncoder();

export const toBase64Url = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export function fromBase64Url(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Whether this browser can sign: Ed25519 reached every major browser by 2025, but a page opened over plain http has no `crypto.subtle`. */
export async function signingSupported(): Promise<boolean> {
  try {
    const subtle = globalThis.crypto?.subtle;
    if (!subtle) return false;
    await subtle.importKey('raw', new Uint8Array(32), 'Ed25519', false, ['verify']);
    return true;
  } catch {
    return false;
  }
}

export async function deriveIdentity(name: string, passphrase: string, rounds = KDF_ROUNDS): Promise<Identity> {
  const subtle = globalThis.crypto.subtle;
  const clean = cleanName(name);
  if (clean === '') throw new Error('a name is needed');
  if (passphrase === '') throw new Error('a passphrase is needed');
  const base = await subtle.importKey('raw', text.encode(passphrase.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  const seed = new Uint8Array(await subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: text.encode('coo/v1/' + nameKey(clean)), iterations: rounds }, base, 256));
  const pkcs8 = new Uint8Array(PKCS8_ED25519_PREFIX.length + seed.length);
  pkcs8.set(PKCS8_ED25519_PREFIX);
  pkcs8.set(seed, PKCS8_ED25519_PREFIX.length);
  const key = await subtle.importKey('pkcs8', pkcs8, 'Ed25519', true, ['sign']);
  const pub = (await subtle.exportKey('jwk', key)).x;
  if (!pub) throw new Error('this browser does not export the public key');
  return {
    name: clean,
    pub,
    sign: async (message) => toBase64Url(new Uint8Array(await subtle.sign('Ed25519', key, text.encode(message)))),
  };
}

const publicKeys = new Map<string, Promise<CryptoKey | null>>();

function publicKey(pub: string): Promise<CryptoKey | null> {
  let key = publicKeys.get(pub);
  if (!key) {
    key = (async () => {
      try {
        const raw = fromBase64Url(pub);
        return raw.length === 32 ? await globalThis.crypto.subtle.importKey('raw', raw, 'Ed25519', false, ['verify']) : null;
      } catch {
        return null;
      }
    })();
    publicKeys.set(pub, key);
  }
  return key;
}

/** True only for a signature that this public key made over exactly this message; anything malformed is simply false. */
export async function verify(pub: string, message: string, sig: string): Promise<boolean> {
  try {
    const key = await publicKey(pub);
    if (!key) return false;
    const bytes = fromBase64Url(sig);
    return bytes.length === 64 && (await globalThis.crypto.subtle.verify('Ed25519', key, bytes, text.encode(message)));
  } catch {
    return false;
  }
}
