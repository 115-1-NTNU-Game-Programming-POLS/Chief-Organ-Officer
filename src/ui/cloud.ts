import { BOARD_CONFIG } from '../net/config.ts';
import type { Identity } from '../net/identity.ts';
import { loadSave, submitSave, type BoardConfig, type Fetch, type SaveLookup } from '../net/leaderboard.ts';
import { nameKey } from '../net/names.ts';
import { worthOf } from '../net/save.ts';
import type { MetaStore } from './meta.ts';

/** What a cloud action came to: done, waiting for a second press, or failed. Each carries the line to show the player. */
export type Outcome = { kind: 'ok' | 'confirm' | 'fail'; message: string; /** The nickname belongs to a different key, so the passphrase just given is wrong. */ taken?: true };

/** The highest revision this browser has read or written for a nickname, so a save from another device is noticed. */
export interface RevStore {
  get(name: string): number;
  set(name: string, rev: number): void;
}

export const TAKEN = '這個暱稱已經被別人使用，或密語不正確。';

const wait = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

/**
 * Keeps the permanent progress (crystals, upgrades, masteries) in the shared sheet. The browser only ever holds one copy;
 * the sheet holds every revision, and the newest one its owner signed is the save.
 */
export class CloudSync {
  private readonly meta: MetaStore;
  private readonly known: RevStore;
  private readonly cfg: BoardConfig;
  private readonly doFetch: Fetch;
  private readonly checks: readonly number[];

  constructor(meta: MetaStore, known: RevStore, cfg: BoardConfig = BOARD_CONFIG, doFetch: Fetch = (u, i) => fetch(u, i), checks: readonly number[] = [1500, 3500, 6000]) {
    this.meta = meta;
    this.known = known;
    this.cfg = cfg;
    this.doFetch = doFetch;
    this.checks = checks;
  }

  private lookup(id: Identity): Promise<SaveLookup> {
    return loadSave(id, this.cfg, this.doFetch);
  }

  /** Replaces what this browser holds with the cloud save. Asks for a second press when that would throw away more than it brings. */
  async load(id: Identity, force = false): Promise<Outcome> {
    let found: SaveLookup;
    try { found = await this.lookup(id); } catch { return { kind: 'fail', message: '讀不到雲端存檔，請稍後再試。' }; }
    if (found.kind === 'none') return { kind: 'fail', message: '雲端還沒有這個暱稱的存檔。按「儲存存檔」就會建立。' };
    if (found.kind === 'taken') return { kind: 'fail', message: TAKEN, taken: true };
    const local = this.meta.snapshot();
    if (!force && worthOf(local) > worthOf(found.data)) return { kind: 'confirm', message: '這台的進度比雲端多，再按一次「讀取存檔」會用雲端的蓋過去。' };
    this.meta.restore(found.data);
    this.known.set(nameKey(id.name), found.rev);
    return { kind: 'ok', message: `已讀取雲端存檔（版次 ${found.rev}）。` };
  }

  /** Writes this browser's progress as the next revision and checks that the sheet shows it. */
  async save(id: Identity, force = false): Promise<Outcome> {
    let found: SaveLookup;
    try { found = await this.lookup(id); } catch { return { kind: 'fail', message: '讀不到雲端存檔，請稍後再試。' }; }
    if (found.kind === 'taken') return { kind: 'fail', message: TAKEN, taken: true };
    const rev = found.kind === 'found' ? found.rev : 0;
    const key = nameKey(id.name);
    if (!force && rev > this.known.get(key)) return { kind: 'confirm', message: `雲端有比這台更新的存檔（版次 ${rev}），再按一次「儲存存檔」會覆蓋它；想保留的話請先讀取。` };
    try {
      await submitSave(this.meta.snapshot(), rev + 1, id, this.cfg, this.doFetch);
    } catch {
      return { kind: 'fail', message: '送出失敗，請檢查網路後再試。' };
    }
    this.known.set(key, rev + 1);
    // The form answers nothing this page may read, so the sheet itself says whether the save arrived.
    for (const delay of this.checks) {
      await wait(delay);
      try {
        const now = await this.lookup(id);
        if (now.kind === 'found' && now.rev >= rev + 1) {
          return { kind: 'ok', message: `已存到雲端（版次 ${now.rev}）。` };
        }
      } catch { /* try again */ }
    }
    return { kind: 'ok', message: '已送出，但雲端還沒顯示這份存檔，稍後可以按「讀取存檔」確認。' };
  }
}
