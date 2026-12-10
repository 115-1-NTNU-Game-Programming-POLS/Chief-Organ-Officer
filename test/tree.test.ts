import { describe, expect, it } from 'vitest';
import {
  ADVANCE_AT, ADVANCE_DEFS, chooseCard, createGame, DECISIONS, DUTY_IDS, DUTY_MODS, MAX_MODS_PER_WEAPON, MAX_WEAPONS, MODS, PERK_IDS, WEAPON_IDS, weaponSlotsUsed, type World,
} from '../src/sim/index.ts';
import { applyCard } from '../src/sim/progression.ts';
import { cardMarkup, describeCard } from '../src/ui/text.ts';
import { buildTree, type TreeNode, type TreeRoot, type TreeTab } from '../src/ui/treedata.ts';

function started(): World {
  const w = createGame(9);
  chooseCard(w, 0);
  return w;
}

const tab = (tabs: TreeTab[], id: string): TreeTab => tabs.find((t) => t.id === id)!;
const modsOf = (r: TreeRoot): TreeNode[] => r.branches.filter((b) => b.label.startsWith('改造')).flatMap((b) => b.nodes);
const routesOf = (r: TreeRoot): TreeNode[] => r.branches.filter((b) => b.label.startsWith('升級路線')).flatMap((b) => b.nodes);

describe('the skill tree between runs', () => {
  const idle = (): TreeTab[] => buildTree(createGame(9), undefined, true);
  const everything = (tabs: TreeTab[]): string[] => tabs.flatMap((t) => [t.intro, ...t.roots.flatMap((r) => [r.badge, r.tag, ...r.branches.flatMap((b) => b.nodes.map((n) => n.tag))])]);

  it('says nothing is not taken or open or locked, because no run carries anything', () => {
    const tabs = idle();
    for (const t of tabs.filter((x) => x.id !== 'overview')) expect(t.plain, t.id).toBe(true);
    for (const text of everything(tabs)) expect(text).not.toContain('未取得');
    expect(tab(tabs, 'weapons').intro).not.toMatch(/\d+ \/ \d+/);
    expect(tab(tabs, 'duties').intro).not.toMatch(/\d+ \/ \d+/);
  });

  it('still labels every weapon, duty and perk, so a node is never an empty box', () => {
    const tabs = idle();
    for (const id of ['weapons', 'duties', 'perks']) for (const r of tab(tabs, id).roots) expect(r.badge.length, `${id} ${r.key}`).toBeGreaterThan(0);
    expect(tab(tabs, 'perks').roots[0]!.badge).toMatch(/^最高 Lv \d+$/);
  });

  it('keeps the marks during a run, where what is carried matters', () => {
    const tabs = buildTree(started());
    expect(tab(tabs, 'weapons').plain).toBeFalsy();
    expect(tab(tabs, 'weapons').roots.some((r) => r.badge === '未取得')).toBe(true);
    expect(tab(tabs, 'perks').roots.some((r) => r.badge === '未取得')).toBe(true);
  });
});

describe('the skill tree', () => {
  it('lists every weapon, duty, perk, advance branch and life decision exactly once', () => {
    const tabs = buildTree(started());
    expect(tab(tabs, 'weapons').roots.map((r) => r.key).sort()).toEqual([...WEAPON_IDS].sort());
    expect(tab(tabs, 'duties').roots.map((r) => r.key).sort()).toEqual([...DUTY_IDS].sort());
    expect(tab(tabs, 'perks').roots.map((r) => r.key).sort()).toEqual([...PERK_IDS].sort());
    expect(tab(tabs, 'advance').roots.map((r) => r.key).sort()).toEqual(ADVANCE_DEFS.map((d) => d.id).sort());
    expect(tab(tabs, 'decisions').roots.map((r) => r.key).sort()).toEqual(DECISIONS.map((d) => d.id).sort());
  });

  it('shows every weapon mod and every duty mod under the thing it changes, with its direction named', () => {
    const tabs = buildTree(started());
    const weaponMods = tab(tabs, 'weapons').roots.flatMap((r) => modsOf(r).map((n) => `${r.key}:${n.title}`));
    expect(weaponMods).toHaveLength(MODS.length);
    for (const r of tab(tabs, 'weapons').roots) {
      expect(modsOf(r).length).toBe(MODS.filter((m) => m.weapon === r.key).length);
      for (const n of r.branches.flatMap((b) => b.nodes)) expect(n.tag.length).toBeGreaterThan(0);
    }
    const dutyMods = tab(tabs, 'duties').roots.flatMap(modsOf);
    expect(dutyMods).toHaveLength(DUTY_MODS.length);
  });

  it('names the orbiting weapons count, size, speed and knockback directions', () => {
    const tabs = buildTree(started());
    for (const id of ['proteasome', 'peroxisome', 'clathrin']) {
      const tags = new Set(modsOf(tab(tabs, 'weapons').roots.find((r) => r.key === id)!).map((n) => n.tag));
      for (const t of ['數量', '範圍', '速度']) expect(tags.has(t), `${id} ${t}`).toBe(true);
    }
    for (const id of ['proteasome', 'peroxisome']) {
      const tags = modsOf(tab(tabs, 'weapons').roots.find((r) => r.key === id)!).map((n) => n.tag);
      expect(tags).toContain('擊退');
    }
  });

  it('lights what the walker carries and locks what it cannot take yet', () => {
    const w = started();
    const own = w.weapons[0]!.id;
    let weapons = tab(buildTree(w), 'weapons');
    const root = weapons.roots.find((r) => r.key === own)!;
    expect(root.state).toBe('owned');
    expect(root.badge).toBe('Lv 1');
    expect(modsOf(root).every((n) => n.state === 'locked')).toBe(true);
    expect(modsOf(root)[0]!.note).toContain('Lv 2');
    expect(routesOf(root).every((n) => n.state === 'open' && n.tag.startsWith('0 / '))).toBe(true);

    w.weapons[0]!.level = 2;
    const mod = MODS.find((m) => m.weapon === own)!;
    weapons = tab(buildTree(w), 'weapons');
    expect(modsOf(weapons.roots.find((r) => r.key === own)!).every((n) => n.state === 'open')).toBe(true);
    applyCard(w, { kind: 'mod', id: mod.id });
    const nodes = modsOf(tab(buildTree(w), 'weapons').roots.find((r) => r.key === own)!);
    expect(nodes.filter((n) => n.state === 'taken')).toHaveLength(1);
    for (const m of MODS.filter((x) => x.weapon === own && x.id !== mod.id).slice(0, MAX_MODS_PER_WEAPON - 1)) applyCard(w, { kind: 'mod', id: m.id });
    const full = modsOf(tab(buildTree(w), 'weapons').roots.find((r) => r.key === own)!);
    expect(full.filter((n) => n.state === 'taken')).toHaveLength(MAX_MODS_PER_WEAPON);
    expect(full.filter((n) => n.state !== 'taken').every((n) => n.state === 'locked' && n.note!.includes(String(MAX_MODS_PER_WEAPON)))).toBe(true);
  });

  it('locks the other base weapons once the slots are full, but never the strong ones', () => {
    const w = started();
    for (const id of ['macrophage', 'complement', 'inflammation', 'nets', 'antibody', 'proteasome'] as const) {
      if (weaponSlotsUsed(w) < MAX_WEAPONS && !w.weapons.some((x) => x.id === id)) applyCard(w, { kind: 'weapon', id, isNew: true });
    }
    expect(weaponSlotsUsed(w)).toBe(MAX_WEAPONS);
    const roots = tab(buildTree(w), 'weapons').roots;
    for (const r of roots) {
      const held = w.weapons.some((x) => x.id === r.key);
      if (held) expect(r.state).toBe('owned');
      else if (r.key === 'cytokine' || r.key === 'cortisol') expect(r.state).toBe('open');
      else expect(r.state).toBe('locked');
    }
  });

  it('gives every card the cell biology before what it does', () => {
    const w = started();
    const v = describeCard({ kind: 'weapon', id: 'clathrin', isNew: true }, w);
    const html = cardMarkup(0, v);
    expect(html.indexOf('class="fact"')).toBeGreaterThan(0);
    expect(html.indexOf('class="fact"')).toBeLessThan(html.indexOf('class="rule"'));
    expect(html.indexOf('<h3>')).toBeLessThan(html.indexOf('class="fact"'));
    const bare = cardMarkup(1, describeCard({ kind: 'heal' }, w));
    expect(bare).not.toContain('class="fact"');
    expect(bare).toContain('class="rule"');
  });

  it('writes what each route gives from the stat functions, so it cannot drift', () => {
    const roots = tab(buildTree(started()), 'weapons').roots;
    const body = (key: string, title: string): string => routesOf(roots.find((r) => r.key === key)!).find((n) => n.title === title)!.body;
    expect(body('macrophage', '威力')).toContain('傷害 8 → 24');
    expect(body('clathrin', '數量')).toContain('數量 3 → 6');
    expect(body('tetherin', '半徑與持續')).toContain('持續');
  });

  it('marks the first and final advancement nodes according to the character, level and chosen path', () => {
    const w = started();
    const id = ADVANCE_DEFS.find((d) => d.character === w.character)!.id;
    const nodes = (key: string) => tab(buildTree(w), 'advance').roots.find((r) => r.key === key)!.branches[0]!.nodes;
    const otherCharacter = ADVANCE_DEFS.find((d) => d.character !== w.character)!.id;
    const otherPath = ADVANCE_DEFS.find((d) => d.character === w.character && d.id !== id)!.id;
    expect(nodes(id).map((node) => node.state)).toEqual(['locked', 'locked']);
    w.level = ADVANCE_AT[0];
    expect(nodes(id).map((node) => node.state)).toEqual(['open', 'locked']);
    expect(nodes(otherCharacter)[0]!.state).toBe('locked');
    applyCard(w, { kind: 'advance', id, tier: 1 });
    expect(nodes(otherPath)[0]!.state).toBe('locked');
    expect(nodes(id).map((node) => node.state)).toEqual(['taken', 'locked']);
    w.level = ADVANCE_AT[1];
    expect(nodes(id).map((node) => node.state)).toEqual(['taken', 'open']);
    applyCard(w, { kind: 'advance', id, tier: 2 });
    expect(nodes(id).map((node) => node.state)).toEqual(['taken', 'taken']);
  });
});
