import { describe, expect, it } from 'vitest';
import { chooseCard, createGame, DECISIONS, DUTY_IDS, WEAPON_IDS } from '../src/sim/index.ts';
import { applyCard } from '../src/sim/progression.ts';
import { TERRAIN_KINDS } from '../src/sim/terrain.ts';
import { describeCard, LANDMARKS, REGION_TEXT, TERRAIN_LINES } from '../src/ui/text.ts';

function started(seed = 5) {
  const w = createGame(seed);
  chooseCard(w, 0);
  return w;
}

describe('card text keeps the game effect and the cell biology apart', () => {
  it('gives every weapon card an effect and a separate piece of cell knowledge that is not repeated in the effect', () => {
    const w = started();
    for (const id of WEAPON_IDS) {
      const v = describeCard({ kind: 'weapon', id, isNew: true }, w);
      expect(v.body.length).toBeGreaterThan(8);
      expect(v.fact && v.fact.length).toBeGreaterThan(8);
      expect(v.body.includes(v.fact!)).toBe(false);
    }
  });

  it('does the same for every duty card', () => {
    const w = started();
    for (const id of DUTY_IDS) {
      const v = describeCard({ kind: 'duty', id, isNew: true }, w);
      expect(v.body.length).toBeGreaterThan(8);
      expect(v.fact && v.fact.length).toBeGreaterThan(8);
      expect(v.body.includes(v.fact!)).toBe(false);
    }
  });

  it('keeps the rules free of the sentences that used to open them', () => {
    const w = started();
    // Each of these opened its description with a biology sentence before the split.
    const opening: Record<string, string> = { macrophage: '溶酶體是裝滿水解酶', complement: '泛素是細胞接在蛋白質上', cough: '囊泡與細胞膜融合後', adrenaline: '鈣離子進入粒線體' };
    for (const [id, text] of Object.entries(opening)) {
      const isDuty = id === 'cough' || id === 'adrenaline';
      const v = describeCard(isDuty ? { kind: 'duty', id: id as never, isNew: true } : { kind: 'weapon', id: id as never, isNew: true }, w);
      expect(v.body).not.toContain(text);
      expect(v.fact).toContain(text);
    }
  });

  it('keeps the numbers in the effect text, where the rules are', () => {
    const w = started();
    const v = describeCard({ kind: 'duty', id: 'adrenaline', isNew: true }, w);
    expect(v.body).toMatch(/\d+ 公尺內有 \d+ 隻/);
    expect(v.fact).not.toMatch(/\d/);
  });

  it('still carries knowledge on every life decision that has any', () => {
    const w = started();
    let withFact = 0;
    for (const d of DECISIONS) if (describeCard({ kind: 'decision', id: d.id }, w).fact) withFact++;
    expect(withFact).toBeGreaterThanOrEqual(DECISIONS.length - 3);
  });

  it('splits every event, region and landmark line into an effect and, where there is one, the biology', () => {
    for (const line of TERRAIN_LINES) expect(line.rule && line.rule.length).toBeGreaterThan(8);
    for (const r of Object.values(REGION_TEXT)) {
      expect(r.line.rule.length).toBeGreaterThan(8);
      expect(r.line.fact.length).toBeGreaterThan(8);
    }
    for (const m of LANDMARKS) {
      expect(m.line.rule && m.line.rule.length).toBeGreaterThan(8);
      expect(m.line.fact && m.line.fact.length).toBeGreaterThan(8);
    }
    expect(TERRAIN_LINES.length).toBe(TERRAIN_KINDS.length);
    expect(TERRAIN_LINES.filter((l) => l.fact).length).toBe(6);
  });

  it('applies a card and still describes it afterwards, so the pause screen and the card agree', () => {
    const w = started();
    applyCard(w, { kind: 'weapon', id: 'nets', isNew: true });
    const v = describeCard({ kind: 'weapon', id: 'nets', isNew: false }, w);
    expect(v.level).toMatch(/Lv \d → \d/);
    expect(v.fact).toBeTruthy();
  });
});
