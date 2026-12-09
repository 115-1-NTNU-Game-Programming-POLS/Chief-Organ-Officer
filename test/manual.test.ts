import { describe, expect, it } from 'vitest';
import { BASE_WEAPON_IDS, chooseCard, createGame, DECISIONS, DUTY_IDS, MODS, STRONG_WEAPON_IDS, SYNERGY_IDS, type BaseWeaponId, type World } from '../src/sim/index.ts';
import { SYNERGY_MEMBERS } from '../src/sim/synergy.ts';
import { applyCard } from '../src/sim/progression.ts';
import { MANUAL, MANUAL_ORDER } from '../src/ui/manual.ts';
import { DECISION_TEXT, describeCard, DUTIES, DUTY_MOD_TEXT, MOD_TEXT, PERKS, WEAPONS } from '../src/ui/text.ts';
import { buildTree, type TreeNode, type TreeRoot, type TreeTab } from '../src/ui/treedata.ts';

const started = (): World => { const w = createGame(9); chooseCard(w, 0); return w; };

const manualTexts = (): string[] => MANUAL_ORDER.flatMap((id) => [MANUAL[id].title, MANUAL[id].tag, MANUAL[id].body, MANUAL[id].limits]);

/** What a reader of the handbook should find for each member: a word that says what that part does. */
const FUNCTION: Record<BaseWeaponId, RegExp> = {
  macrophage: /消化隔間|分解/,
  complement: /標籤/,
  inflammation: /鈣/,
  nets: /雙層膜/,
  antibody: /E3/,
  proteasome: /桶/,
  protonpump: /氫離子泵/,
  peroxisome: /過氧化氫/,
  clathrin: /外被蛋白/,
  tetherin: /釘/,
  gbp: /GTP/,
};

const BANNED = [
  ...BASE_WEAPON_IDS.map((id) => WEAPONS[id].title),
  ...STRONG_WEAPON_IDS.map((id) => WEAPONS[id].title),
  '溶酶', '泛素', '自噬', '蛋白酶體', '質子', '過氧化物酶', '網格蛋白', 'tetherin', 'gbp', '發炎體', '整合壓力',
];

const HINTS = ['協同', '聯動', '連攜', '組合技', '搭配效果', '羈絆', '質變', '隱藏', '解鎖效果', '配成一組', '特定組合', '特定搭配', '武器搭配', '武器組合'];

function everyNodeText(tab: TreeTab): string[] {
  const nodes = (r: TreeRoot): TreeNode[] => r.branches.flatMap((b) => b.nodes);
  return [tab.label, tab.intro, ...tab.lines, ...tab.roots.flatMap((r) => [r.title, r.tag, r.body, r.fact ?? '', r.growth ?? '', r.note ?? '', ...r.branches.map((b) => b.label), ...nodes(r).flatMap((n) => [n.title, n.tag, n.body, n.note ?? ''])])];
}

describe('the handbook', () => {
  it('is the last tab of the skill tree and reads the same whatever the walker carries', () => {
    const w = started();
    const tabs = buildTree(w);
    expect(tabs[tabs.length - 1]!.id).toBe('manual');
    expect(tabs[tabs.length - 1]!.label).toBe('生化手冊');
    const before = JSON.stringify(tabs[tabs.length - 1]);
    for (const id of SYNERGY_MEMBERS.chain) if (!w.weapons.some((x) => x.id === id)) applyCard(w, { kind: 'weapon', id, isNew: true });
    expect(JSON.stringify(buildTree(w)[tabs.length - 1])).toBe(before);
  });

  it('has exactly one chapter for each weapon combination, in a fixed reading order', () => {
    expect([...MANUAL_ORDER].sort()).toEqual([...SYNERGY_IDS].sort());
    expect(new Set(MANUAL_ORDER).size).toBe(MANUAL_ORDER.length);
    const root = buildTree(started()).find((t) => t.id === 'manual')!.roots;
    expect(root.map((r) => r.key)).toEqual([...MANUAL_ORDER]);
    for (const r of root) { expect(r.body.length).toBeGreaterThan(40); expect(r.note!.length).toBeGreaterThan(10); }
  });

  it('never names a weapon of the game, only what the part does', () => {
    for (const text of manualTexts()) {
      for (const bad of BANNED) expect(text.toLowerCase().includes(bad.toLowerCase()), `"${bad}" in: ${text.slice(0, 30)}`).toBe(false);
    }
  });

  it('explains every part of its combination by what that part does', () => {
    for (const id of SYNERGY_IDS) {
      const text = `${MANUAL[id].title}${MANUAL[id].body}`;
      for (const member of SYNERGY_MEMBERS[id]) expect(FUNCTION[member].test(text), `${id} should explain ${member}`).toBe(true);
    }
  });

  it('says what the evidence cannot show, in every chapter', () => {
    for (const id of SYNERGY_IDS) expect(MANUAL[id].limits).toMatch(/仍|尚未|不|多數|主要/);
  });

  it('does not use game words in the handbook, and no other screen hints that combinations exist', () => {
    for (const text of manualTexts()) for (const h of HINTS) expect(text.includes(h), `${h} in handbook`).toBe(false);
    const w = started();
    const tabs = buildTree(w).filter((t) => t.id !== 'manual');
    const texts: string[] = tabs.flatMap(everyNodeText);
    for (const id of [...BASE_WEAPON_IDS, ...STRONG_WEAPON_IDS]) texts.push(WEAPONS[id].title, WEAPONS[id].body, WEAPONS[id].fact);
    for (const id of DUTY_IDS) texts.push(DUTIES[id].title, DUTIES[id].body, DUTIES[id].fact);
    for (const m of MODS) texts.push(MOD_TEXT[m.id].title, MOD_TEXT[m.id].body);
    for (const m of Object.values(DUTY_MOD_TEXT)) texts.push(m.title, m.body);
    for (const p of Object.values(PERKS)) texts.push(p.title, p.body);
    for (const d of DECISIONS) texts.push(DECISION_TEXT[d.id].title, DECISION_TEXT[d.id].body, DECISION_TEXT[d.id].fact);
    for (const id of BASE_WEAPON_IDS) {
      const v = describeCard({ kind: 'weapon', id, isNew: true }, w);
      texts.push(v.title, v.tag, v.body, v.level);
    }
    for (const text of texts) for (const h of HINTS) expect(text.includes(h), `"${h}" in: ${text.slice(0, 40)}`).toBe(false);
  });

  it('shows no taken, open or locked marks on the handbook', () => {
    expect(buildTree(started()).find((t) => t.id === 'manual')!.plain).toBe(true);
  });
});
