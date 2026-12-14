import { loadBoard, nameKey, type BoardRow } from '../net/leaderboard.ts';
import { formatTime } from './text.ts';

/** Rows listed on the board; a player below them is shown under a gap with their real place. */
const SHOWN = 50;
/** A board read this recently is reused, so reopening the panel does not ask the sheet again. */
const FRESH_MS = 15000;

/** The leaderboard table. Every name and mode is written with textContent: they come from strangers. */
export class BoardView {
  private cache: { at: number; rows: BoardRow[] } | null = null;

  private readonly body: HTMLElement;
  private readonly note: HTMLElement;

  constructor(body: HTMLElement, note: HTMLElement) {
    this.body = body;
    this.note = note;
  }

  /** The ranked board, read from the sheet unless a copy younger than FRESH_MS is held. */
  async load(force = false): Promise<BoardRow[]> {
    if (!force && this.cache && Date.now() - this.cache.at < FRESH_MS) return this.cache.rows;
    const rows = await loadBoard();
    this.cache = { at: Date.now(), rows };
    return rows;
  }

  /** Opens with `mine`, the name to mark as the player's own. */
  async show(mine: string): Promise<void> {
    this.body.replaceChildren();
    this.note.textContent = '讀取中…';
    try {
      this.draw(await this.load(), mine);
    } catch {
      this.note.textContent = '讀不到排行榜，請稍後再試。';
    }
  }

  private draw(rows: readonly BoardRow[], mine: string): void {
    this.body.replaceChildren();
    this.note.textContent = rows.length === 0 ? '還沒有人上榜，成為第一個吧。' : `共 ${rows.length} 位玩家。嘗試次數是完成的場次，12 月 14 日以前的場次由雲端紀錄推算，可能少算。`;
    const own = mine === '' ? -1 : rows.findIndex((r) => nameKey(r.name) === nameKey(mine));
    const line = (r: BoardRow, at: number): HTMLTableRowElement => {
      const tr = document.createElement('tr');
      if (at === own) tr.className = 'mine';
      for (const text of [String(at + 1), r.name, String(r.value), formatTime(r.time), String(r.level), r.mode, r.tries === null ? '—' : String(r.tries)]) {
        const td = document.createElement('td');
        td.textContent = text;
        tr.append(td);
      }
      return tr;
    };
    rows.slice(0, SHOWN).forEach((r, at) => this.body.append(line(r, at)));
    if (own >= SHOWN) {
      const gap = document.createElement('tr');
      const dots = document.createElement('td');
      dots.colSpan = 7;
      dots.textContent = '…';
      gap.append(dots);
      this.body.append(gap, line(rows[own]!, own));
    }
  }
}
