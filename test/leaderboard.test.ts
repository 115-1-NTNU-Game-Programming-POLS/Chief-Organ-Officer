import { describe, expect, it } from 'vitest';
import { BOARD_CONFIG } from '../src/net/config.ts';
import { deriveIdentity, type Identity } from '../src/net/identity.ts';
import {
  boardEnabled, byRank, cleanName, loadBoard, loadSave, nameKey, nameStatus, NAME_MAX, parseCsv, parseRows, rankRuns, runBody, runMessage, saveBody, saveMessage, sheetUrl, submitRun, submitSave, triesByName, trustedRows,
  type BoardConfig, type Fetch, type Run,
} from '../src/net/leaderboard.ts';
import { emptySave, encodeSave, type SaveData } from '../src/net/save.ts';

const CFG: BoardConfig = {
  formUrl: 'https://docs.google.com/forms/d/e/FORM/formResponse',
  entries: { name: 'entry.11', value: 'entry.22', time: 'entry.33', level: 'entry.44', mode: 'entry.55', pub: 'entry.66', sig: 'entry.77', rev: 'entry.88', save: 'entry.99' },
  sheetId: 'SHEET',
  sheetTab: '',
};

const ROUNDS = 1000;
const run = (over: Partial<Run> = {}): Run => ({ name: 'Ada', value: 1234.4, time: 512.34, level: 17, mode: '細菌感染', ...over });
const save = (crystals: number, over: Partial<SaveData> = {}): SaveData => ({ ...emptySave(), crystals, ...over });

/** What the sheet sends: a timestamp column first, the questions after it, and the empty columns Google pads the file with. */
const HEAD = '"時間戳記","暱稱","擊殺總價值","遊玩時間（秒）","職等","開局模式","公鑰","簽章","存檔版次","存檔內容","",""';
const sheet = (...rows: string[]): string => [HEAD, ...rows].join('\n');
const answer = (text: string, ok = true): Fetch => async () => ({ ok, status: ok ? 200 : 403, text: async () => text }) as Response;
const line = (cells: string[]): string => cells.map((c) => `"${c.replace(/"/g, '""')}"`).join(',');

/** The row the form would write for a run the player signed. */
async function runRow(id: Identity, r: Run, tamper: (f: string[]) => void = () => {}): Promise<string> {
  const named = { ...r, name: id.name };
  const b = runBody(named, id, await id.sign(runMessage(named)), CFG);
  const cells = ['t', b.get('entry.11')!, b.get('entry.22')!, b.get('entry.33')!, b.get('entry.44')!, b.get('entry.55')!, b.get('entry.66')!, b.get('entry.77')!, '', '', '', ''];
  tamper(cells);
  return line(cells);
}

async function saveRow(id: Identity, rev: number, data: SaveData, tamper: (f: string[]) => void = () => {}): Promise<string> {
  const text = encodeSave(data);
  const b = saveBody(id, rev, text, await id.sign(saveMessage(id.name, rev, text)), CFG);
  const cells = ['t', b.get('entry.11')!, '', '', '', '', b.get('entry.66')!, b.get('entry.77')!, b.get('entry.88')!, b.get('entry.99')!, '', ''];
  tamper(cells);
  return line(cells);
}

const player = (name: string, pass = 'correct horse'): Promise<Identity> => deriveIdentity(name, pass, ROUNDS);

describe('leaderboard', () => {
  it('ships either switched off or fully set up, never half filled in', () => {
    const filled = [BOARD_CONFIG.formUrl, BOARD_CONFIG.sheetId, ...Object.values(BOARD_CONFIG.entries)].filter((x) => x !== '').length;
    expect(filled === 0 || boardEnabled(BOARD_CONFIG)).toBe(true);
    expect(boardEnabled({ ...CFG, entries: { ...CFG.entries, sig: '' } })).toBe(false);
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
    it('gets each field under its own entry, with the numbers rounded to what the board shows, and a signature that checks out', async () => {
      const id = await player('Ada');
      const body = runBody(run(), id, 'SIG', CFG);
      expect(Object.fromEntries(body)).toEqual({
        'entry.11': 'Ada', 'entry.22': '1234', 'entry.33': '512.3', 'entry.44': '17', 'entry.55': '細菌感染', 'entry.66': id.pub, 'entry.77': 'SIG', 'entry.88': '', 'entry.99': '',
      });
      expect(runBody(run({ value: 99.5, time: 60 }), id, '', CFG).get('entry.22')).toBe('100');
      expect(runBody(run({ time: 60 }), id, '', CFG).get('entry.33')).toBe('60.0');
    });

    it('is posted without reading the answer, which the browser keeps from a page on another site', async () => {
      const id = await player('Ada');
      const calls: { url: string; init: RequestInit | undefined }[] = [];
      await submitRun(run({ name: 'someone else' }), id, CFG, async (url, init) => { calls.push({ url, init }); return {} as Response; });
      expect(calls).toHaveLength(1);
      expect(calls[0]!.url).toBe(CFG.formUrl);
      expect(calls[0]!.init?.method).toBe('POST');
      expect(calls[0]!.init?.mode).toBe('no-cors');
      const sent = calls[0]!.init!.body as URLSearchParams;
      // The run is posted under the identity's own name, whatever the run said.
      expect(sent.get('entry.11')).toBe('Ada');
      expect(sent.get('entry.22')).toBe('1234');
      expect(sent.get('entry.66')).toBe(id.pub);
      expect(sent.get('entry.77')!.length).toBeGreaterThan(40);
    });

    it('is not posted when the board is off or the network fails', async () => {
      const id = await player('Ada');
      let sent = 0;
      const spy: Fetch = async () => { sent++; return {} as Response; };
      await expect(submitRun(run(), id, { ...CFG, formUrl: '' }, spy)).rejects.toThrow();
      await expect(submitSave(save(5), 1, id, { ...CFG, sheetId: '' }, spy)).rejects.toThrow();
      expect(sent).toBe(0);
      await expect(submitRun(run(), id, CFG, async () => { throw new TypeError('offline'); })).rejects.toThrow('offline');
    });

    it('posts a save with its revision and the text that was signed', async () => {
      const id = await player('Ada');
      let body: URLSearchParams | undefined;
      await submitSave(save(77), 4, id, CFG, async (_u, init) => { body = init!.body as URLSearchParams; return {} as Response; });
      expect(body!.get('entry.88')).toBe('4');
      expect(body!.get('entry.99')).toBe(encodeSave(save(77)));
      expect(body!.get('entry.22')).toBe('');
    });
  });

  describe('reading the sheet', () => {
    it('splits quoted fields that hold commas, quotes and line breaks, and either line ending', () => {
      expect(parseCsv('a,"b,c","d""e"\r\nx,"y\nz",\n')).toEqual([['a', 'b,c', 'd"e'], ['x', 'y\nz', '']]);
      expect(parseCsv('')).toEqual([]);
      expect(parseCsv('last,row')).toEqual([['last', 'row']]);
    });

    it('finds the columns by the question titles, whatever their order or whatever else the sheet holds', () => {
      const reordered = '"簽章","職等","備註","暱稱","開局模式","遊玩時間（秒）","擊殺總價值","公鑰","存檔版次","存檔內容"\n"S","9","x","Bo","病毒感染","300.5","880","P","",""';
      expect(parseRows(reordered)).toEqual([{ name: 'Bo', pub: 'P', sig: 'S', run: { name: 'Bo', value: 880, time: 300.5, level: 9, mode: '病毒感染' } }]);
      const [r] = parseRows(sheet('"t","Ada","1,234","512.3","17","細菌感染","P","S","",""'));
      expect(r!.run).toEqual(run({ value: 1234, time: 512.3 }));
      expect(parseRows(HEAD)).toEqual([]);
    });

    it('reads a save row by its revision and text, and leaves out rows that are neither a run nor a save', () => {
      const rows = parseRows(sheet(
        '"t","Ada","","","","","P","S","3","v1.5.00.00"',
        '"t","","100","60","3","x","P","S","",""',
        '"t","NoKey","100","60","3","x","","S","",""',
        '"t","NoSig","100","60","3","x","P","","",""',
        '"t","NaN","abc","60","3","x","P","S","",""',
        '"t","Neg","-5","60","3","x","P","S","",""',
        '"t","Zero","5","0","3","x","P","S","",""',
        '"t","Big","1e999","60","3","x","P","S","",""',
        '"t","BadRev","","","","","P","S","zero","v1.5.00.00"',
        '"t","FracRev","","","","","P","S","1.5","v1.5.00.00"',
        '"t","Fine","7","60","3","共同感染","P","S","",""',
      ));
      expect(rows.map((r) => r.name)).toEqual(['Ada', 'Fine']);
      expect(rows[0]!.save).toEqual({ rev: 3, text: 'v1.5.00.00' });
    });

    it('does not carry a formula, markup or a very long name into the board', () => {
      const [r] = parseRows(sheet('"t","=IMPORTXML(1,2)<b>x</b>aaaaaaaaaaaaaaaaaaaa","5","60","3","x","P","S","",""'));
      expect(r!.name.startsWith('=')).toBe(false);
      expect(Array.from(r!.name).length).toBeLessThanOrEqual(NAME_MAX);
    });

    it('refuses a page that is not data, and a sheet missing a column', () => {
      expect(() => parseRows('<!DOCTYPE html><html>sign in</html>')).toThrow('not readable');
      expect(() => parseRows('"時間戳記","暱稱","擊殺總價值"\n"t","a","1"')).toThrow('遊玩時間');
      expect(() => parseRows('"時間戳記","暱稱","擊殺總價值","遊玩時間","職等","開局模式"\n')).toThrow('公鑰');
    });
  });

  describe('trusting rows', () => {
    it('keeps a run its owner signed and drops one whose numbers were changed after signing', async () => {
      const ada = await player('Ada');
      const honest = await runRow(ada, run());
      const edited = await runRow(ada, run({ value: 100 }), (f) => { f[2] = '999999'; });
      const rows = await trustedRows(parseRows(sheet(honest, edited)));
      expect(rows.map((r) => r.run!.value)).toEqual([1234]);
    });

    it('lets the first key to post under a nickname keep it, and ignores every other key that uses the name', async () => {
      const owner = await player('Ada', 'owners passphrase');
      const thief = await player('Ada', 'something else');
      const first = await runRow(owner, run({ value: 100 }));
      const stolen = await runRow(thief, run({ value: 9999 }));
      const later = await runRow(owner, run({ value: 300 }));
      const rows = await trustedRows(parseRows(sheet(first, stolen, later)));
      expect(rows.map((r) => r.run!.value)).toEqual([100, 300]);
      expect(rows.every((r) => r.pub === owner.pub)).toBe(true);
    });

    it('cannot be moved to another name by copying the key and signature across', async () => {
      const ada = await player('Ada');
      const copied = await runRow(ada, run(), (f) => { f[1] = 'Bo'; });
      expect(await trustedRows(parseRows(sheet(copied)))).toEqual([]);
    });

    it('drops rows with nothing signed, a malformed key, or a signature from someone else', async () => {
      const ada = await player('Ada'), bo = await player('Bo');
      const noSig = line(['t', 'Ada', '5', '60.0', '3', 'x', ada.pub, 'AAAA', '', '', '', '']);
      const shortKey = await runRow(ada, run(), (f) => { f[6] = 'AAAA'; });
      const swapped = await runRow(ada, run({ name: 'Ada' }), (f) => { f[7] = f[7]!.slice(0, 0) + 'B'.repeat(86); });
      const wrongKey = await runRow(ada, run(), (f) => { f[6] = bo.pub; });
      expect(await trustedRows(parseRows(sheet(noSig, shortKey, swapped, wrongKey)))).toEqual([]);
    });

    it('lets a squatter who posted first keep the name, so the real player has to pick another', async () => {
      const squatter = await player('Ada', 'x');
      const real = await player('Ada', 'y');
      const rows = await trustedRows(parseRows(sheet(await runRow(squatter, run({ value: 1 })), await runRow(real, run({ value: 5000 })))));
      expect(rows.map((r) => r.run!.value)).toEqual([1]);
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
    it('reads the sheet fresh and returns the ranked best run of each player, leaving out runs that are not signed', async () => {
      const ada = await player('Ada'), bo = await player('Bo', 'bo pass');
      const text = sheet(
        await runRow(ada, run({ value: 100, time: 60, level: 3 })), await runRow(bo, run({ value: 300, time: 90, level: 5 })), await runRow(ada, run({ value: 400, time: 200, level: 8 })),
        line(['t', 'Cheat', '99999', '10.0', '30', 'x', ada.pub, 'AAAA', '', '', '', '']),
      );
      let asked = '', init: RequestInit | undefined;
      const board = await loadBoard(CFG, async (url, i) => { asked = url; init = i; return answer(text)(url, i); });
      expect(board.map((r) => [r.name, r.value])).toEqual([['Ada', 400], ['Bo', 300]]);
      expect(asked).toBe(sheetUrl(CFG));
      expect(init?.cache).toBe('no-store');
    });

    it('adds the run count of the newest save signed by the owner to the uploads that came before any save kept a count', async () => {
      const ada = await player('Ada'), bo = await player('Bo', 'bo pass'), cy = await player('Cy', 'cy pass'), fake = await player('Ada', 'not ada');
      const text = sheet(
        await runRow(ada, run({ value: 100 })), await runRow(bo, run({ value: 300 })), await runRow(cy, run({ value: 50 })),
        await saveRow(ada, 1, save(10, { runs: 3 })), await saveRow(ada, 3, save(10, { runs: 12 })), await saveRow(ada, 2, save(10, { runs: 8 })),
        await saveRow(fake, 9, save(10, { runs: 999 })),
        await saveRow(bo, 1, save(10, { runs: 0 })),
        // After Ada's first counting save, an upload is already inside the count.
        await runRow(ada, run({ value: 50 })),
      );
      const board = await loadBoard(CFG, answer(text));
      expect(board.map((r) => [r.name, r.tries])).toEqual([['Bo', 1], ['Ada', 13], ['Cy', 1]]);
    });

    it('estimates the runs before the count was kept from rises in worth and from uploads, taking the larger', async () => {
      const ada = await player('Ada'), bo = await player('Bo', 'bo pass');
      const old = (crystals: number, levels = ''): SaveData => ({ ...save(crystals), levels: { ...emptySave().levels, ...(levels ? { damage: Number(levels) } : {}) } });
      const v2 = async (id: Identity, rev: number, data: SaveData): Promise<string> => saveRow(id, rev, data, (cells) => {
        // The same save written by the version before the run count: drop the last part and sign it again.
        cells[9] = cells[9]!.replace(/^v3\.(.*)\.\d+$/, 'v2.$1');
      });
      // Ada: four rises in worth (a purchase keeps the worth, so it does not count), two uploads, then 5 counted runs.
      const adaRows = [
        await v2(ada, 1, old(10)), await v2(ada, 2, old(30)), await v2(ada, 3, old(5, '1')), await v2(ada, 4, old(40, '1')), await v2(ada, 5, old(90, '1')),
        await runRow(ada, run({ value: 70 })), await runRow(ada, run({ value: 90 })),
        await saveRow(ada, 6, { ...old(120, '1'), runs: 5 }),
      ];
      // Bo: three uploads and a single save.
      const boRows = [await runRow(bo, run({ value: 1 })), await runRow(bo, run({ value: 2 })), await runRow(bo, run({ value: 3 })), await v2(bo, 1, old(60))];
      const rows = parseRows(sheet(...adaRows, ...boRows));
      const tries = triesByName(rows);
      expect(tries.get(nameKey('Ada'))).toBe(4 + 5);
      expect(tries.get(nameKey('Bo'))).toBe(3);
    });

    it('names the tab when one is set, and fails loudly when the sheet will not answer', async () => {
      expect(sheetUrl({ ...CFG, sheetTab: '表單回應 1' })).toContain('&sheet=%E8%A1%A8%E5%96%AE%E5%9B%9E%E6%87%89%201');
      expect(sheetUrl(CFG)).not.toContain('&sheet=');
      await expect(loadBoard(CFG, answer('', false))).rejects.toThrow('403');
      await expect(loadBoard({ ...CFG, sheetId: '' }, answer(''))).rejects.toThrow();
    });
  });

  describe('who holds a nickname', () => {
    it('says free for a new one, mine for the key that claimed it, and taken for any other key', async () => {
      const ada = await player('Ada', 'right'), other = await player('Ada', 'wrong');
      expect(await nameStatus(ada, CFG, answer(sheet()))).toBe('free');
      const text = sheet(await runRow(ada, run()));
      expect(await nameStatus(ada, CFG, answer(text))).toBe('mine');
      expect(await nameStatus(other, CFG, answer(text))).toBe('taken');
      expect(await nameStatus(await player('Bo'), CFG, answer(text))).toBe('free');
    });

    it('does not count an unsigned or forged row as a claim', async () => {
      const ada = await player('Ada');
      const forged = line(['t', 'Ada', '5', '60.0', '3', 'x', (await player('Ada', 'zzz')).pub, 'AAAA', '', '', '', '']);
      expect(await nameStatus(ada, CFG, answer(sheet(forged)))).toBe('free');
    });
  });

  describe('saves', () => {
    it('finds nothing for a nickname the sheet has never seen', async () => {
      const ada = await player('Ada');
      expect(await loadSave(ada, CFG, answer(sheet()))).toEqual({ kind: 'none' });
    });

    it('returns the highest revision its owner signed, and an old row posted again does not win', async () => {
      const ada = await player('Ada');
      const text = sheet(await saveRow(ada, 1, save(10)), await saveRow(ada, 3, save(300)), await saveRow(ada, 2, save(200)), await saveRow(ada, 3, save(300)));
      const found = await loadSave(ada, CFG, answer(text));
      expect(found.kind).toBe('found');
      if (found.kind === 'found') {
        expect(found.rev).toBe(3);
        expect(found.data.crystals).toBe(300);
      }
    });

    it('does not let another key overwrite a save, and tells a wrong passphrase from a new nickname', async () => {
      const ada = await player('Ada', 'right');
      const other = await player('Ada', 'wrong');
      const text = sheet(await saveRow(ada, 1, save(50)), await saveRow(other, 9, save(9999)));
      expect(await loadSave(other, CFG, answer(text))).toEqual({ kind: 'taken' });
      const mine = await loadSave(ada, CFG, answer(text));
      expect(mine.kind === 'found' && mine.data.crystals).toBe(50);
    });

    it('ignores a save whose text was edited after signing or that cannot be decoded', async () => {
      const ada = await player('Ada');
      const edited = await saveRow(ada, 5, save(1), (f) => { f[9] = encodeSave(save(100000)); });
      const junk = await (async () => {
        const text = 'not a save';
        const b = saveBody(ada, 6, text, await ada.sign(saveMessage(ada.name, 6, text)), CFG);
        return line(['t', 'Ada', '', '', '', '', b.get('entry.66')!, b.get('entry.77')!, '6', text, '', '']);
      })();
      const found = await loadSave(ada, CFG, answer(sheet(await saveRow(ada, 2, save(20)), edited, junk)));
      expect(found.kind === 'found' && found.rev).toBe(2);
    });

    it('cannot be rolled back by posting an old save again under a higher revision', async () => {
      const ada = await player('Ada');
      const old = await saveRow(ada, 1, save(10), (f) => { f[8] = '99'; });
      const found = await loadSave(ada, CFG, answer(sheet(await saveRow(ada, 2, save(500)), old)));
      expect(found.kind === 'found' && found.rev).toBe(2);
      expect(found.kind === 'found' && found.data.crystals).toBe(500);
    });

    it('keeps the save and the leaderboard on one nickname: a run claims the name for its key, saves follow', async () => {
      const ada = await player('Ada');
      const thief = await player('Ada', 'nope');
      const text = sheet(await runRow(ada, run()), await saveRow(thief, 1, save(5)));
      expect(await loadSave(thief, CFG, answer(text))).toEqual({ kind: 'taken' });
      expect(await loadSave(ada, CFG, answer(text))).toEqual({ kind: 'none' });
    });
  });
});
