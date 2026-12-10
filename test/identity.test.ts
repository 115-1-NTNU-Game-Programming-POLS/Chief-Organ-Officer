import { describe, expect, it } from 'vitest';
import { deriveIdentity, fromBase64Url, KDF_ROUNDS, signingSupported, toBase64Url, verify } from '../src/net/identity.ts';

const R = 1000;

describe('identity', () => {
  it('is the same key for the same nickname and passphrase, and a different one when either changes', async () => {
    const a = await deriveIdentity('Ada', 'pass one', R);
    expect((await deriveIdentity('Ada', 'pass one', R)).pub).toBe(a.pub);
    expect((await deriveIdentity('Ada', 'pass two', R)).pub).not.toBe(a.pub);
    expect((await deriveIdentity('Bo', 'pass one', R)).pub).not.toBe(a.pub);
  });

  it('treats a nickname written in another case or width as the same nickname', async () => {
    const a = await deriveIdentity('Ada', 'p', R);
    expect((await deriveIdentity('ＡＤＡ', 'p', R)).pub).toBe(a.pub);
    expect((await deriveIdentity('  ada ', 'p', R)).pub).toBe(a.pub);
  });

  it('stretches the passphrase hard enough to slow down guessing', () => {
    expect(KDF_ROUNDS).toBeGreaterThanOrEqual(100_000);
  });

  it('signs a message that only its own public key accepts', async () => {
    const a = await deriveIdentity('Ada', 'p', R), b = await deriveIdentity('Bo', 'p', R);
    const sig = await a.sign('coo1|run|ada|5');
    expect(await verify(a.pub, 'coo1|run|ada|5', sig)).toBe(true);
    expect(await verify(a.pub, 'coo1|run|ada|6', sig)).toBe(false);
    expect(await verify(b.pub, 'coo1|run|ada|5', sig)).toBe(false);
  });

  it('answers false, and never throws, for anything malformed', async () => {
    const a = await deriveIdentity('Ada', 'p', R);
    const sig = await a.sign('m');
    for (const [pub, s] of [['', sig], [a.pub, ''], ['!!!', sig], [a.pub, '!!!'], [toBase64Url(new Uint8Array(31)), sig], [a.pub, toBase64Url(new Uint8Array(63))], [a.pub, 'A'.repeat(400)]] as const) {
      expect(await verify(pub, 'm', s)).toBe(false);
    }
  });

  it('needs both a nickname and a passphrase', async () => {
    await expect(deriveIdentity('', 'p', R)).rejects.toThrow();
    await expect(deriveIdentity(' = ', 'p', R)).rejects.toThrow();
    await expect(deriveIdentity('Ada', '', R)).rejects.toThrow();
  });

  it('round-trips base64url without padding or the characters a form would change', () => {
    const bytes = Uint8Array.from({ length: 64 }, (_, i) => (i * 37 + 250) % 256);
    const text = toBase64Url(bytes);
    expect(text).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(Array.from(fromBase64Url(text))).toEqual(Array.from(bytes));
  });

  it('reports that this runtime can sign', async () => {
    expect(await signingSupported()).toBe(true);
  });
});
