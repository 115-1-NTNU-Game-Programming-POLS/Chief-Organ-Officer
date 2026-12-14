import { afterEach, describe, expect, it } from 'vitest';
import { deriveIdentity, type Identity } from '../src/net/identity.ts';
import { QUESTIONS, type BoardConfig, type Fetch } from '../src/net/leaderboard.ts';
import { nameKey } from '../src/net/names.ts';
import { worthOf } from '../src/net/save.ts';
import { CloudSync, type RevStore } from '../src/ui/cloud.ts';
import { MetaStore } from '../src/ui/meta.ts';

const CFG: BoardConfig = {
  formUrl: 'https://docs.google.com/forms/d/e/FORM/formResponse',
  entries: { name: 'entry.1', value: 'entry.2', time: 'entry.3', level: 'entry.4', mode: 'entry.5', pub: 'entry.6', sig: 'entry.7', rev: 'entry.8', save: 'entry.9' },
  sheetId: 'SHEET',
  sheetTab: '',
};
const ORDER = Object.keys(QUESTIONS) as (keyof typeof QUESTIONS)[];

/** A form and the sheet it fills: a post adds a row, a read returns every row as CSV. With `lag` set, a read leaves out that many of the newest rows, as the real sheet does for some seconds. */
function sheetOnTheWeb(): { fetch: Fetch; rows: string[][]; lag: number } {
  const rows: string[][] = [];
  const web = { fetch: null as unknown as Fetch, rows, lag: 0 };
  const head = ['時間戳記', ...ORDER.map((k) => QUESTIONS[k])];
  const fetchFn: Fetch = async (url, init) => {
    if (init?.method === 'POST') {
      const body = init.body as URLSearchParams;
      rows.push(['t', ...ORDER.map((k) => body.get(CFG.entries[k]) ?? '')]);
      return {} as Response;
    }
    const csv = [head, ...rows.slice(0, Math.max(0, rows.length - web.lag))].map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(',')).join('\n');
    return { ok: true, status: 200, text: async () => csv } as Response;
  };
  web.fetch = fetchFn;
  return web;
}

class Memory {
  data = new Map<string, string>();
  getItem(k: string): string | null { return this.data.get(k) ?? null; }
  setItem(k: string, v: string): void { this.data.set(k, v); }
}

/** One browser: its own local storage and the revisions it has seen. */
function device(web: ReturnType<typeof sheetOnTheWeb>): { use(): void; meta: MetaStore; known: RevStore; sync: CloudSync } {
  const memory = new Memory();
  const use = (): void => { (globalThis as unknown as { localStorage: Memory }).localStorage = memory; };
  use();
  const meta = new MetaStore();
  const revs = new Map<string, number>(), texts = new Map<string, string>();
  const known: RevStore = { get: (n) => revs.get(n) ?? 0, set: (n, r) => { revs.set(n, r); }, saved: (n) => texts.get(n) ?? null, keep: (n, s) => { texts.set(n, s); } };
  return { use, meta, known, sync: new CloudSync(meta, known, CFG, web.fetch, [0]) };
}

const ID = (name: string, pass: string): Promise<Identity> => deriveIdentity(name, pass, 1000);

afterEach(() => { delete (globalThis as unknown as { localStorage?: Memory }).localStorage; });

describe('cloud save', () => {
  it('stores progress under a nickname and brings it back on another browser', async () => {
    const web = sheetOnTheWeb();
    const a = device(web);
    a.meta.award(500);
    expect(a.meta.buy('damage')).toBe(true);
    expect(a.meta.buyMastery('macrophage')).toBe(true);
    const ada = await ID('Ada', 'secret');
    expect((await a.sync.save(ada)).kind).toBe('ok');
    expect(web.rows).toHaveLength(1);

    const b = device(web);
    b.use();
    expect(b.meta.crystals).toBe(0);
    const got = await b.sync.load(await ID('ADA', 'secret'));
    expect(got.kind).toBe('ok');
    expect(b.meta.crystals).toBe(a.meta.crystals);
    expect(b.meta.levels.damage).toBe(1);
    expect(b.meta.mastery.macrophage).toBe(1);
  });

  it('numbers each save one higher, so the newest is the one that comes back', async () => {
    const web = sheetOnTheWeb();
    const a = device(web);
    const ada = await ID('Ada', 'secret');
    a.meta.award(100);
    await a.sync.save(ada);
    a.meta.award(100);
    await a.sync.save(ada);
    expect(web.rows.map((r) => r[ORDER.indexOf('rev') + 1])).toEqual(['1', '2']);
    const b = device(web);
    b.use();
    await b.sync.load(ada);
    expect(b.meta.crystals).toBe(200);
  });

  it('does not store the passphrase anywhere in what it posts', async () => {
    const web = sheetOnTheWeb();
    const a = device(web);
    a.meta.award(10);
    await a.sync.save(await ID('Ada', 'hunter2-very-secret'));
    expect(JSON.stringify(web.rows)).not.toContain('hunter2');
  });

  it('refuses a nickname that another key already owns, for both reading and writing', async () => {
    const web = sheetOnTheWeb();
    const a = device(web);
    a.meta.award(100);
    await a.sync.save(await ID('Ada', 'right'));
    const rowsBefore = web.rows.length;

    const thief = device(web);
    thief.use();
    thief.meta.award(9999);
    const wrong = await ID('Ada', 'wrong');
    const refused = await thief.sync.load(wrong);
    expect(refused.kind).toBe('fail');
    expect(refused.taken).toBe(true);
    expect((await thief.sync.save(wrong)).taken).toBe(true);
    expect(web.rows).toHaveLength(rowsBefore);
    expect(thief.meta.crystals).toBe(9999);

    a.use();
    const back = device(web);
    back.use();
    await back.sync.load(await ID('Ada', 'right'));
    expect(back.meta.crystals).toBe(100);
  });

  it('tells a new nickname from an empty cloud rather than inventing a save', async () => {
    const web = sheetOnTheWeb();
    const a = device(web);
    const res = await a.sync.load(await ID('Newcomer', 'p'));
    expect(res.kind).toBe('fail');
    expect(res.message).toContain('還沒有');
  });

  it('asks before replacing richer local progress with an older cloud save, and again before overwriting a newer cloud save', async () => {
    const web = sheetOnTheWeb();
    const a = device(web);
    const ada = await ID('Ada', 'secret');
    a.meta.award(100);
    await a.sync.save(ada);

    // The same player on a second device saves further on.
    const b = device(web);
    b.use();
    await b.sync.load(ada);
    b.meta.award(400);
    await b.sync.save(ada);

    // The first device has not seen that revision, so saving from it must ask.
    a.use();
    a.meta.award(5);
    const ask = await a.sync.save(ada);
    expect(ask.kind).toBe('confirm');
    expect(web.rows).toHaveLength(2);
    expect((await a.sync.save(ada, true)).kind).toBe('ok');
    expect(web.rows).toHaveLength(3);

    // Loading over richer local progress asks as well.
    const c = device(web);
    c.use();
    c.meta.award(100000);
    expect((await c.sync.load(ada)).kind).toBe('confirm');
    expect(c.meta.crystals).toBe(100000);
    expect((await c.sync.load(ada, true)).kind).toBe('ok');
    expect(c.meta.crystals).toBe(105);
  });

  it('survives a cloud that cannot be read or written', async () => {
    const a = device(sheetOnTheWeb());
    const down: Fetch = async () => { throw new TypeError('offline'); };
    const sync = new CloudSync(a.meta, a.known, CFG, down, [0]);
    const ada = await ID('Ada', 'p');
    expect((await sync.load(ada)).kind).toBe('fail');
    expect((await sync.save(ada)).kind).toBe('fail');
    expect(worthOf(a.meta.snapshot())).toBe(0);
  });

  it('writes a save once: the same progress is not posted again, and a new longest run alone is worth a row', async () => {
    const web = sheetOnTheWeb();
    const a = device(web);
    const ada = await ID('Ada', 'secret');
    a.meta.award(100);
    expect((await a.sync.save(ada)).kind).toBe('ok');
    const again = await a.sync.save(ada);
    expect(again.kind).toBe('ok');
    expect(again.message).toContain('已經是最新');
    expect((await a.sync.save(ada, true)).message).toContain('已經是最新');
    expect(web.rows).toHaveLength(1);

    a.meta.noteBest(1883.4);
    expect((await a.sync.save(ada)).kind).toBe('ok');
    expect(web.rows).toHaveLength(2);
  });

  it('writes once when two saves start together, as a run ending and an upload do', async () => {
    const web = sheetOnTheWeb();
    const a = device(web);
    const ada = await ID('Ada', 'secret');
    a.meta.award(100);
    const results = await Promise.all([a.sync.save(ada), a.sync.save(ada), a.sync.save(ada)]);
    expect(results.every((r) => r.kind === 'ok')).toBe(true);
    expect(web.rows).toHaveLength(1);
  });

  it('keeps one queue for loads and saves, so a load never reads half way through a save', async () => {
    const web = sheetOnTheWeb();
    const a = device(web);
    const ada = await ID('Ada', 'secret');
    a.meta.award(100);
    const [saved, loaded] = await Promise.all([a.sync.save(ada), a.sync.load(ada)]);
    expect(saved.kind).toBe('ok');
    expect(loaded.kind).toBe('ok');
    expect(a.meta.crystals).toBe(100);
  });

  it('carries the longest run to another browser without ever lowering a record held there', async () => {
    const web = sheetOnTheWeb();
    const a = device(web);
    const ada = await ID('Ada', 'secret');
    a.meta.noteBest(1883.4);
    await a.sync.save(ada);

    const b = device(web);
    b.use();
    b.meta.noteBest(1010.9);
    expect((await b.sync.load(ada)).kind).toBe('ok');
    expect(b.meta.best).toBeCloseTo(1883, 0);

    const c = device(web);
    c.use();
    c.meta.noteBest(5000);
    expect((await c.sync.load(ada, true)).kind).toBe('ok');
    expect(c.meta.best).toBe(5000);
  });

  it('carries the run count to another browser, keeping the larger count and adding new runs on top of it', async () => {
    const web = sheetOnTheWeb();
    const a = device(web);
    const ada = await ID('Ada', 'secret');
    for (let k = 0; k < 7; k++) a.meta.noteRun();
    expect((await a.sync.save(ada)).kind).toBe('ok');

    const b = device(web);
    b.use();
    b.meta.noteRun();
    expect((await b.sync.load(ada)).kind).toBe('ok');
    expect(b.meta.runs).toBe(7);
    b.meta.noteRun();
    expect(b.sync.isSynced('Ada')).toBe(false);
    expect((await b.sync.save(ada, true)).kind).toBe('ok');

    const c = device(web);
    c.use();
    for (let k = 0; k < 20; k++) c.meta.noteRun();
    expect((await c.sync.load(ada, true)).kind).toBe('ok');
    expect(c.meta.runs).toBe(20);
  });

  it('does not post the same save twice while the sheet has not shown the first one yet', async () => {
    const web = sheetOnTheWeb();
    const a = device(web);
    const ada = await ID('Ada', 'secret');
    a.meta.award(100);
    expect((await a.sync.save(ada)).kind).toBe('ok');
    a.meta.buy('damage');
    expect((await a.sync.save(ada)).kind).toBe('ok');
    expect(web.rows).toHaveLength(2);
    web.lag = 1;
    const again = await a.sync.save(ada);
    expect(again.kind).toBe('ok');
    expect(again.message).toContain('沒有重複送出');
    expect(web.rows).toHaveLength(2);
    a.meta.buy('area');
    expect((await a.sync.save(ada)).kind).toBe('ok');
    expect(web.rows).toHaveLength(3);
    expect(web.rows[2]![ORDER.indexOf('rev') + 1]).toBe('3');
  });

  it('knows when this browser holds progress the cloud does not, per nickname', async () => {
    const web = sheetOnTheWeb();
    const a = device(web);
    const ada = await ID('Ada', 'secret');
    a.meta.award(100);
    expect(a.sync.isSynced('Ada')).toBe(false);
    await a.sync.save(ada);
    expect(a.sync.isSynced('ADA')).toBe(true);
    expect(a.sync.isSynced('Bob')).toBe(false);
    a.meta.buy('damage');
    expect(a.sync.isSynced('Ada')).toBe(false);
    await a.sync.save(ada);
    expect(a.sync.isSynced('Ada')).toBe(true);
    const b = device(web);
    b.use();
    await b.sync.load(await ID('Ada', 'secret'));
    expect(b.sync.isSynced('Ada')).toBe(true);
  });

  it('keeps nicknames apart by their folded form', () => {
    expect(nameKey('ＡDA')).toBe(nameKey('ada'));
  });
});
