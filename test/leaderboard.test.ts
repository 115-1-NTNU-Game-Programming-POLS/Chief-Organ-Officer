import { describe, expect, it } from 'vitest';
import { BOARD_CONFIG } from '../src/net/config.ts';
import {
  boardEnabled, byRank, cleanName, formBody, loadBoard, NAME_MAX, parseCsv, parseRows, rankRuns, sheetUrl, submitRun,
  type BoardConfig, type Fetch, type Run,
} from '../src/net/leaderboard.ts';

const CFG: BoardConfig = {
  formUrl: 'https://docs.google.com/forms/d/e/FORM/formResponse',
  entries: { name: 'entry.11', value: 'entry.22', time: 'entry.33', level: 'entry.44', mode: 'entry.55' },
  sheetId: 'SHEET',
  sheetTab: '',
};

const run = (over: Partial<Run> = {}): Run => ({ name: 'Ada', value: 1234.4, time: 512.34, level: 17, mode: '細菌感染', ...over });

/** What the sheet sends: a timestamp column first, the questions after it, and the empty columns Google pads the file with. */
const HEAD = '"時間戳記","暱稱","擊殺總價值","遊玩時間","職等","開局模式","",""';
const sheet = (...rows: string[]): string => [HEAD, ...rows].join('\n');
const answer = (text: string, ok = true): Fetch => async () => ({ ok, status: ok ? 200 : 403, text: async () => text }) as Response;

describe('leaderboard', () => {
  it('ships either switched off or fully set up, never half filled in', () => {
    const filled = [BOARD_CONFIG.formUrl, BOARD_CONFIG.sheetId, ...Object.values(BOARD_CONFIG.entries)].filter((x) => x !== '').length;
    expect(filled === 0 || boardEnabled(BOARD_CONFIG)).toBe(true);
    expect(boardEnabled({ ...CFG, entries: { ...CFG.entries, mode: '' } })).toBe(false);
    expect(boardEnabled({ ...CFG, sheetId: '' })).toBe(false);
    expect(boardEnabled(CFG)).toBe(true);
  });

  describe('names', () => {
    it('drop control characters, collapse spaces, and cannot start like a formula', () => {
      expect(cleanName('  Ada\u0000​  Lovelace ')).toBe('Ada Lovelace');
      expect(cleanName('=SUM(A1)')).toBe('SUM(A1)');
      expect(cleanName('+@-= 小明')).toBe('小明');
      expect(cleanName('a\nb\tc')).toBe('a b c');
      expect(cleanName('   ')).toBe('');
    });

    it('keep at most NAME_MAX characters, counting a Chinese character or an emoji as one', () => {
      const long = '一二三四五六七八九十甲乙丙丁戊己';
      expect(Array.from(cleanName(long))).toHaveLength(NAME_MAX);
      expect(cleanName(long)).toBe(Array.from(long).slice(0, NAME_MAX).join(''));
      expect(Array.from(cleanName('😀'.repeat(20)))).toHaveLength(NAME_MAX);
    });
  });

  describe('the form', () => {
    it('gets each field under its own entry, with the numbers rounded to what the board shows', () => {
      const body = formBody(run(), CFG);
      expect(Object.fromEntries(body)).toEqual({ 'entry.11': 'Ada', 'entry.22': '1234', 'entry.33': '512.3', 'entry.44': '17', 'entry.55': '細菌感染' });
      expect(formBody(run({ value: 99.5, time: 60 }), CFG).get('entry.22')).toBe('100');
      expect(formBody(run({ time: 60 }), CFG).get('entry.33')).toBe('60.0');
    });

    it('is posted without reading the answer, which the browser keeps from a page on another site', async () => {
      const calls: { url: string; init: RequestInit | undefined }[] = [];
      await submitRun(run(), CFG, async (url, init) => { calls.push({ url, init }); return {} as Response; });
      expect(calls).toHaveLength(1);
      expect(calls[0]!.url).toBe(CFG.formUrl);
      expect(calls[0]!.init?.method).toBe('POST');
      expect(calls[0]!.init?.mode).toBe('no-cors');
      expect(String(calls[0]!.init?.body)).toContain('entry.22=1234');
    });

    it('is not posted when the board is off, the name is empty, or the network fails', async () => {
      let sent = 0;
      const spy: Fetch = async () => { sent++; return {} as Response; };
      await expect(submitRun(run(), { ...CFG, formUrl: '' }, spy)).rejects.toThrow();
      await expect(submitRun(run({ name: ' = ' }), CFG, spy)).rejects.toThrow();
      expect(sent).toBe(0);
      await expect(submitRun(run(), CFG, async () => { throw new TypeError('offline'); })).rejects.toThrow('offline');
    });
  });

  describe('reading the sheet', () => {
    it('splits quoted fields that hold commas, quotes and line breaks, and either line ending', () => {
      expect(parseCsv('a,"b,c","d""e"\r\nx,"y\nz",\n')).toEqual([['a', 'b,c', 'd"e'], ['x', 'y\nz', '']]);
      expect(parseCsv('')).toEqual([]);
      expect(parseCsv('last,row')).toEqual([['last', 'row']]);
    });

    it('finds the columns by the question titles, whatever their order or whatever else the sheet holds', () => {
      const reordered = '"職等","備註","暱稱","開局模式","遊玩時間（秒）","擊殺總價值"\n"9","x","Bo","病毒感染","300.5","880"';
      expect(parseRows(reordered)).toEqual([{ name: 'Bo', value: 880, time: 300.5, level: 9, mode: '病毒感染' }]);
      expect(parseRows(sheet('"2026/12/10 10:00:00","Ada","1,234","512.3","17","細菌感染","",""'))).toEqual([run({ value: 1234, time: 512.3 })]);
      expect(parseRows(HEAD)).toEqual([]);
    });

    it('leaves out rows a stranger could have posted that are not runs', () => {
      const rows = parseRows(sheet(
        '"t","","100","60","3","x","",""',
        '"t","NaN","abc","60","3","x","",""',
        '"t","Neg","-5","60","3","x","",""',
        '"t","Zero","5","0","3","x","",""',
        '"t","Big","1e999","60","3","x","",""',
        '"t","Short","5","60","3"',
        '"t","Fine","7","60","3","共同感染","",""',
      ));
      expect(rows.map((r) => r.name)).toEqual(['Short', 'Fine']);
      expect(rows[0]!.mode).toBe('');
    });

    it('does not carry a formula, markup or a very long name into the board', () => {
      const [r] = parseRows(sheet('"t","=IMPORTXML(1,2)<b>x</b>aaaaaaaaaaaaaaaaaaaa","5","60","3","x","",""'));
      expect(r!.name.startsWith('=')).toBe(false);
      expect(Array.from(r!.name).length).toBeLessThanOrEqual(NAME_MAX);
    });

    it('refuses a page that is not data, and a sheet missing a column', () => {
      expect(() => parseRows('<!DOCTYPE html><html>sign in</html>')).toThrow('not readable');
      expect(() => parseRows('"時間戳記","暱稱","擊殺總價值"\n"t","a","1"')).toThrow('遊玩時間');
    });
  });

  describe('the ranking', () => {
    it('puts the greater kill value first, and between equal values the shorter time', () => {
      const a = run({ name: 'A', value: 500, time: 300 }), b = run({ name: 'B', value: 500, time: 200 }), c = run({ name: 'C', value: 900, time: 999 });
      expect(rankRuns([a, b, c]).map((r) => r.name)).toEqual(['C', 'B', 'A']);
      expect([a, b].sort(byRank).map((r) => r.name)).toEqual(['B', 'A']);
      // Level and mode never decide the order.
      expect(rankRuns([run({ name: 'X', value: 5, time: 9, level: 99 }), run({ name: 'Y', value: 6, time: 9, level: 1 })]).map((r) => r.name)).toEqual(['Y', 'X']);
    });

    it('lists each name once with its best run, ignoring case and width', () => {
      const ranked = rankRuns([
        run({ name: 'ada', value: 100, time: 50 }), run({ name: 'ADA', value: 300, time: 80 }), run({ name: 'Ａda', value: 300, time: 60 }), run({ name: 'Bo', value: 200, time: 10 }),
      ]);
      expect(ranked.map((r) => [r.name, r.value, r.time])).toEqual([['Ａda', 300, 60], ['Bo', 200, 10]]);
    });

    it('does not change the rows it is given', () => {
      const rows = [run({ name: 'A', value: 1 }), run({ name: 'B', value: 2 })];
      rankRuns(rows);
      expect(rows.map((r) => r.name)).toEqual(['A', 'B']);
    });
  });

  describe('loading', () => {
    it('reads the sheet fresh and returns the ranked best run of each player', async () => {
      let asked = '', init: RequestInit | undefined;
      const text = sheet('"t","Ada","100","60","3","細菌感染","",""', '"t","Bo","300","90","5","病毒感染","",""', '"t","Ada","400","200","8","共同感染","",""');
      const board = await loadBoard(CFG, async (url, i) => { asked = url; init = i; return answer(text)(url, i); });
      expect(board.map((r) => [r.name, r.value])).toEqual([['Ada', 400], ['Bo', 300]]);
      expect(asked).toBe(sheetUrl(CFG));
      expect(init?.cache).toBe('no-store');
    });

    it('names the tab when one is set, and fails loudly when the sheet will not answer', async () => {
      expect(sheetUrl({ ...CFG, sheetTab: '表單回應 1' })).toContain('&sheet=%E8%A1%A8%E5%96%AE%E5%9B%9E%E6%87%89%201');
      expect(sheetUrl(CFG)).not.toContain('&sheet=');
      await expect(loadBoard(CFG, answer('', false))).rejects.toThrow('403');
      await expect(loadBoard({ ...CFG, sheetId: '' }, answer(''))).rejects.toThrow();
    });
  });
});
