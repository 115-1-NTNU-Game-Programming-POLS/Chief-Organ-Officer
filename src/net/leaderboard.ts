/**
 * The shared sheet: a run or a save is posted to a Google Form, the form fills a Google Sheet, and the game reads the sheet
 * back as CSV. There is no server, so every row carries the public key of its sender and a signature (see identity.ts): the
 * first valid row for a nickname claims it, and rows for that nickname signed by any other key are ignored. Nothing stops a
 * player from signing a made-up score, so the board is for fun only.
 * The setup steps and the rules behind the ranking are in docs/leaderboard.md.
 */
import { BOARD_CONFIG } from './config.ts';
import { verify, type Identity } from './identity.ts';
import { cleanName, nameKey, NAME_MAX } from './names.ts';
import { decodeSave, encodeSave, worthOf, type SaveData } from './save.ts';

export { cleanName, nameKey, NAME_MAX };

/** What one finished run puts on the board. */
export interface Run {
  name: string;
  /** The total worth of the kills, `World.killValue`. The first thing the board ranks on. */
  value: number;
  /** Seconds survived. Breaks a tie in value: the shorter run killed more efficiently. */
  time: number;
  /** The level reached (shown as the run's rank, 職等). */
  level: number;
  /** The infection announced when the run began. */
  mode: string;
}

/** Every question on the form. A run fills the first five, a save fills `rev` and `save`, and both fill `pub` and `sig`. */
export interface Fields extends Run {
  pub: string;
  sig: string;
  rev: string;
  save: string;
}

export interface BoardConfig {
  /** The address the form posts to, ending in `/formResponse`. Empty leaves the board off. */
  formUrl: string;
  /** The `entry.<number>` name of each question on the form. */
  entries: Record<keyof Fields, string>;
  /** The id of the sheet the form fills, and the tab to read; an empty tab reads the first one. */
  sheetId: string;
  sheetTab: string;
}

/** The title each question needs on the form: the sheet's header row is how the columns are found. */
export const QUESTIONS: Record<keyof Fields, string> = {
  name: '暱稱', value: '擊殺總價值', time: '遊玩時間', level: '職等', mode: '開局模式', pub: '公鑰', sig: '簽章', rev: '存檔版次', save: '存檔內容',
};

const KEYS = Object.keys(QUESTIONS) as (keyof Fields)[];

export type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

export function boardEnabled(cfg: BoardConfig = BOARD_CONFIG): boolean {
  return cfg.formUrl !== '' && cfg.sheetId !== '' && KEYS.every((k) => cfg.entries[k] !== '');
}

const wholeValue = (run: Run): string => String(Math.round(run.value));
const wholeTime = (run: Run): string => (Math.round(run.time * 10) / 10).toFixed(1);
const wholeLevel = (run: Run): string => String(Math.round(run.level));

/** The exact text a run is signed as. It names the player, so a row cannot be relabelled and posted again under another name. */
export function runMessage(run: Run): string {
  return ['coo1', 'run', nameKey(cleanName(run.name)), wholeValue(run), wholeTime(run), wholeLevel(run), cleanName(run.mode)].join('|');
}

export function saveMessage(name: string, rev: number, text: string): string {
  return ['coo1', 'save', nameKey(cleanName(name)), String(rev), text].join('|');
}

function body(cfg: BoardConfig, fields: Partial<Record<keyof Fields, string>>): URLSearchParams {
  const out = new URLSearchParams();
  for (const k of KEYS) out.set(cfg.entries[k], fields[k] ?? '');
  return out;
}

export function runBody(run: Run, id: Identity, sig: string, cfg: BoardConfig = BOARD_CONFIG): URLSearchParams {
  return body(cfg, { name: id.name, value: wholeValue(run), time: wholeTime(run), level: wholeLevel(run), mode: cleanName(run.mode), pub: id.pub, sig });
}

export function saveBody(id: Identity, rev: number, text: string, sig: string, cfg: BoardConfig = BOARD_CONFIG): URLSearchParams {
  return body(cfg, { name: id.name, pub: id.pub, sig, rev: String(rev), save: text });
}

async function post(cfg: BoardConfig, form: URLSearchParams, doFetch: Fetch): Promise<void> {
  await doFetch(cfg.formUrl, { method: 'POST', mode: 'no-cors', body: form });
}

/**
 * Posts a run to the form, signed by the player. The browser hides the answer of a form on another site, so a resolved promise
 * means the request left, not that the form took it; `loadBoard` is how the caller checks that the run turned up.
 */
export async function submitRun(run: Run, id: Identity, cfg: BoardConfig = BOARD_CONFIG, doFetch: Fetch = (u, i) => fetch(u, i)): Promise<void> {
  if (!boardEnabled(cfg)) throw new Error('leaderboard is not set up');
  const named = { ...run, name: id.name };
  await post(cfg, runBody(named, id, await id.sign(runMessage(named)), cfg), doFetch);
}

/** Posts a save as revision `rev`; the reader takes the highest revision its owner signed. */
export async function submitSave(data: SaveData, rev: number, id: Identity, cfg: BoardConfig = BOARD_CONFIG, doFetch: Fetch = (u, i) => fetch(u, i)): Promise<void> {
  if (!boardEnabled(cfg)) throw new Error('leaderboard is not set up');
  const text = encodeSave(data);
  await post(cfg, saveBody(id, rev, text, await id.sign(saveMessage(id.name, rev, text)), cfg), doFetch);
}

export function sheetUrl(cfg: BoardConfig = BOARD_CONFIG): string {
  const tab = cfg.sheetTab === '' ? '' : `&sheet=${encodeURIComponent(cfg.sheetTab)}`;
  return `https://docs.google.com/spreadsheets/d/${encodeURIComponent(cfg.sheetId)}/gviz/tq?tqx=out:csv&headers=1${tab}`;
}

/** Reads comma separated text with quoted fields, which may hold commas, quotes and line breaks. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      rows.push(row); row = [];
    } else cell += c;
  }
  if (cell !== '' || row.length > 0) { row.push(cell); rows.push(row); }
  return rows;
}

const count = (text: string | undefined): number => Number((text ?? '').replace(/,/g, '').trim() || NaN);

/** One row of the sheet that holds a run or a save, before its signature is checked. */
export interface SheetRow {
  name: string;
  pub: string;
  sig: string;
  run?: Run;
  save?: { rev: number; text: string };
}

/** The rows of the sheet that hold a usable run or save; anything else a stranger might have posted is left out. */
export function parseRows(csv: string): SheetRow[] {
  // A private or missing sheet answers with a web page instead of data.
  if (/^\s*</.test(csv)) throw new Error('the sheet is not readable');
  const table = parseCsv(csv);
  const head = (table[0] ?? []).map((h) => h.trim());
  const at = {} as Record<keyof Fields, number>;
  for (const k of KEYS) {
    at[k] = head.findIndex((h) => h.startsWith(QUESTIONS[k]));
    if (at[k] < 0) throw new Error(`the sheet has no column "${QUESTIONS[k]}"`);
  }
  const out: SheetRow[] = [];
  for (const r of table.slice(1)) {
    const name = cleanName(r[at.name] ?? '');
    const pub = (r[at.pub] ?? '').trim(), sig = (r[at.sig] ?? '').trim();
    if (name === '' || pub === '' || sig === '') continue;
    const text = (r[at.save] ?? '').trim();
    if (text !== '') {
      const rev = count(r[at.rev]);
      if (Number.isInteger(rev) && rev >= 1) out.push({ name, pub, sig, save: { rev, text } });
      continue;
    }
    const value = count(r[at.value]), time = count(r[at.time]), level = count(r[at.level]);
    if (!(value >= 0) || !(time > 0) || !(level >= 0) || !Number.isFinite(value + time + level)) continue;
    out.push({ name, pub, sig, run: { name, value: Math.round(value), time, level: Math.round(level), mode: cleanName(r[at.mode] ?? '') } });
  }
  return out;
}

const messageOf = (row: SheetRow): string => (row.save ? saveMessage(row.name, row.save.rev, row.save.text) : runMessage(row.run!));

/**
 * The rows that count, in the order the sheet holds them: each one must carry a valid signature, and the first valid row for a
 * nickname decides which key owns it, so rows for that nickname from any other key are dropped.
 */
export async function trustedRows(rows: readonly SheetRow[]): Promise<SheetRow[]> {
  const owner = new Map<string, string>();
  const out: SheetRow[] = [];
  for (const row of rows) {
    if (!(await verify(row.pub, messageOf(row), row.sig))) continue;
    const key = nameKey(row.name);
    if (!owner.has(key)) owner.set(key, row.pub);
    if (owner.get(key) === row.pub) out.push(row);
  }
  return out;
}

/** Orders two runs: the greater value first, and between equal values the shorter time. */
export const byRank = (a: Run, b: Run): number => b.value - a.value || a.time - b.time;

export function rankRuns<T extends Run>(rows: readonly T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const r of [...rows].sort(byRank)) {
    const key = nameKey(r.name);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(r);
  }
  return out;
}

async function readSheet(cfg: BoardConfig, doFetch: Fetch): Promise<SheetRow[]> {
  if (!boardEnabled(cfg)) throw new Error('leaderboard is not set up');
  const res = await doFetch(sheetUrl(cfg), { cache: 'no-store' });
  if (!res.ok) throw new Error(`the sheet answered ${res.status}`);
  return trustedRows(parseRows(await res.text()));
}

/** A player's best run on the board, with how many runs they have played. */
export interface BoardRow extends Run {
  /** Runs finished as far as the sheet can tell; null when it holds nothing to count from. */
  tries: number | null;
}

/** What the sheet says about one player's runs. */
interface Tally {
  /** Counted before the player's first save that keeps a run count: saves whose worth rose, and uploaded runs. */
  rises: number;
  uploads: number;
  worth: number;
  /** The run count in the player's newest save that keeps one, which starts from zero at the version that added it. */
  counted: { rev: number; runs: number } | null;
}

/**
 * The number of runs each player has finished, from rows whose signatures were already checked, in sheet order. Saves keep a run
 * count only from the `v3` format on, so the runs before a player's first such save are estimated from the history: growth
 * points are only ever earned by finishing a run, so each save whose worth rose over the one before stands for at least one run,
 * and so does each uploaded run. The larger of the two is a lower bound for those runs, and the count in the newest `v3` save is
 * added to it. Details in docs/leaderboard.md.
 */
export function triesByName(rows: readonly SheetRow[]): Map<string, number> {
  const tally = new Map<string, Tally>();
  for (const r of rows) {
    const key = nameKey(r.name);
    let t = tally.get(key);
    if (!t) tally.set(key, t = { rises: 0, uploads: 0, worth: 0, counted: null });
    if (r.run) {
      if (!t.counted) t.uploads++;
      continue;
    }
    const data = decodeSave(r.save!.text);
    if (!data) continue;
    if (r.save!.text.startsWith('v3.')) {
      if (r.save!.rev > (t.counted?.rev ?? 0)) t.counted = { rev: r.save!.rev, runs: data.runs };
    } else if (!t.counted) {
      const worth = worthOf(data);
      if (worth > t.worth) t.rises++;
      t.worth = worth;
    }
  }
  return new Map([...tally].map(([key, t]) => [key, Math.max(t.rises, t.uploads) + (t.counted?.runs ?? 0)]));
}

/** Every player's best run, best first, from rows whose signatures were already checked, with the runs they have finished. */
export function boardRows(rows: readonly SheetRow[]): BoardRow[] {
  const tries = triesByName(rows);
  return rankRuns(rows.flatMap((r) => {
    if (!r.run) return [];
    const n = tries.get(nameKey(r.name)) ?? 0;
    return [{ ...r.run, tries: n > 0 ? n : null }];
  }));
}

/** Every player's best run, best first. */
export async function loadBoard(cfg: BoardConfig = BOARD_CONFIG, doFetch: Fetch = (u, i) => fetch(u, i)): Promise<BoardRow[]> {
  return boardRows(await readSheet(cfg, doFetch));
}

/** Who holds a nickname on the sheet: nobody yet, this key, or another key. A run or save posted under a nickname that is not 'free' or 'mine' is never counted. */
export async function nameStatus(id: Identity, cfg: BoardConfig = BOARD_CONFIG, doFetch: Fetch = (u, i) => fetch(u, i)): Promise<'free' | 'mine' | 'taken'> {
  const first = (await readSheet(cfg, doFetch)).find((r) => nameKey(r.name) === nameKey(id.name));
  return !first ? 'free' : first.pub === id.pub ? 'mine' : 'taken';
}

/** What the sheet holds for one player: their newest save, or nothing yet, or a sign that the nickname belongs to a different key. */
export type SaveLookup = { kind: 'none' } | { kind: 'taken' } | { kind: 'found'; rev: number; data: SaveData };

export async function loadSave(id: Identity, cfg: BoardConfig = BOARD_CONFIG, doFetch: Fetch = (u, i) => fetch(u, i)): Promise<SaveLookup> {
  const key = nameKey(id.name);
  const rows = await readSheet(cfg, doFetch);
  const mine = rows.filter((r) => nameKey(r.name) === key);
  if (mine.length === 0) return { kind: 'none' };
  if (mine[0]!.pub !== id.pub) return { kind: 'taken' };
  let best: { rev: number; data: SaveData } | null = null;
  for (const r of mine) {
    const data = r.save ? decodeSave(r.save.text) : null;
    if (r.save && data && (!best || r.save.rev > best.rev)) best = { rev: r.save.rev, data };
  }
  return best ? { kind: 'found', ...best } : { kind: 'none' };
}
