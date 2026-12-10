/**
 * The global leaderboard: a run is posted to a Google Form, the form fills a Google Sheet, and the game reads the
 * sheet back as CSV. There is no server and no anti-cheat by design, so the board is for fun only.
 * The setup steps and the rules behind the ranking are in docs/leaderboard.md.
 */
import { BOARD_CONFIG } from './config.ts';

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

export interface BoardConfig {
  /** The address the form posts to, ending in `/formResponse`. Empty leaves the board off. */
  formUrl: string;
  /** The `entry.<number>` name of each question on the form. */
  entries: Record<keyof Run, string>;
  /** The id of the sheet the form fills, and the tab to read; an empty tab reads the first one. */
  sheetId: string;
  sheetTab: string;
}

/** The title each question needs on the form: the sheet's header row is how the columns are found. */
export const QUESTIONS: Record<keyof Run, string> = { name: '暱稱', value: '擊殺總價值', time: '遊玩時間', level: '職等', mode: '開局模式' };

export const NAME_MAX = 12;
const KEYS = Object.keys(QUESTIONS) as (keyof Run)[];

export type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

export function boardEnabled(cfg: BoardConfig = BOARD_CONFIG): boolean {
  return cfg.formUrl !== '' && cfg.sheetId !== '' && KEYS.every((k) => cfg.entries[k] !== '');
}

/** Strips what a name must not carry: control and invisible characters, and a leading sign that a sheet would read as a formula. */
export function cleanName(raw: string): string {
  const flat = raw.replace(/[\p{C}\s]+/gu, ' ').trim().replace(/^[=+\-@\s]+/, '');
  return Array.from(flat).slice(0, NAME_MAX).join('').trim();
}

export function formBody(run: Run, cfg: BoardConfig = BOARD_CONFIG): URLSearchParams {
  const body = new URLSearchParams();
  body.set(cfg.entries.name, cleanName(run.name));
  body.set(cfg.entries.value, String(Math.round(run.value)));
  body.set(cfg.entries.time, (Math.round(run.time * 10) / 10).toFixed(1));
  body.set(cfg.entries.level, String(Math.round(run.level)));
  body.set(cfg.entries.mode, cleanName(run.mode));
  return body;
}

/**
 * Posts a run to the form. The browser hides the answer of a form on another site, so a resolved promise means the request
 * left, not that the form took it; `loadBoard` is how the caller checks that the run turned up.
 */
export async function submitRun(run: Run, cfg: BoardConfig = BOARD_CONFIG, doFetch: Fetch = (u, i) => fetch(u, i)): Promise<void> {
  if (!boardEnabled(cfg)) throw new Error('leaderboard is not set up');
  if (cleanName(run.name) === '') throw new Error('a run needs a name');
  await doFetch(cfg.formUrl, { method: 'POST', mode: 'no-cors', body: formBody(run, cfg) });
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

/** The rows of the sheet that hold a usable run; anything else a stranger might have posted is left out. */
export function parseRows(csv: string): Run[] {
  // A private or missing sheet answers with a web page instead of data.
  if (/^\s*</.test(csv)) throw new Error('the sheet is not readable');
  const table = parseCsv(csv);
  const head = (table[0] ?? []).map((h) => h.trim());
  const at = {} as Record<keyof Run, number>;
  for (const k of KEYS) {
    at[k] = head.findIndex((h) => h.startsWith(QUESTIONS[k]));
    if (at[k] < 0) throw new Error(`the sheet has no column "${QUESTIONS[k]}"`);
  }
  const out: Run[] = [];
  for (const r of table.slice(1)) {
    const name = cleanName(r[at.name] ?? '');
    const value = count(r[at.value]), time = count(r[at.time]), level = count(r[at.level]);
    if (name === '' || !(value >= 0) || !(time > 0) || !(level >= 0) || !Number.isFinite(value + time + level)) continue;
    out.push({ name, value: Math.round(value), time, level: Math.round(level), mode: cleanName(r[at.mode] ?? '') });
  }
  return out;
}

/** Orders two runs: the greater value first, and between equal values the shorter time. */
export const byRank = (a: Run, b: Run): number => b.value - a.value || a.time - b.time;

/** One name may appear once, with its best run: a board of one person's attempts would say little. */
export const nameKey = (name: string): string => name.normalize('NFKC').toLowerCase();

export function rankRuns(rows: readonly Run[]): Run[] {
  const seen = new Set<string>();
  const out: Run[] = [];
  for (const r of [...rows].sort(byRank)) {
    const key = nameKey(r.name);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(r);
  }
  return out;
}

/** Every player's best run, best first. */
export async function loadBoard(cfg: BoardConfig = BOARD_CONFIG, doFetch: Fetch = (u, i) => fetch(u, i)): Promise<Run[]> {
  if (!boardEnabled(cfg)) throw new Error('leaderboard is not set up');
  const res = await doFetch(sheetUrl(cfg), { cache: 'no-store' });
  if (!res.ok) throw new Error(`the sheet answered ${res.status}`);
  return rankRuns(parseRows(await res.text()));
}
