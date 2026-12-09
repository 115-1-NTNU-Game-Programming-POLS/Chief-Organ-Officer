import {
  ADVANCE_AT, ADVANCE_DEFS, adrenaline, antibody, BASE_WEAPON_IDS, chaperone, CHARACTER_IDS, clathrin, complement, cortisol, cough, cytokine, DECISIONS, DUTY_IDS, DUTY_MODS,
  DUTY_MOD_MIN_LEVEL, fever, hasDutyMod, hasMod, inflammation, macrophage, MAX_DUTIES, MAX_DUTY_LEVEL, MAX_MODS_PER_DUTY, MAX_MODS_PER_WEAPON, MAX_PERK_LEVEL,
  MAX_WEAPON_LEVEL, MAX_WEAPONS, MOD_MIN_LEVEL, modCount, MODS, nets, peroxisome, tetherin, gbp, PERK_IDS, plug, present, proteasome, protonpump, STRONG_WEAPON_IDS, summon,
  UPGRADES_PER_DECISION, weaponSlotsUsed, type DutyId, type WeaponId, type World,
} from '../sim/index.ts';
import {
  ADVANCE_TEXT, characterView, DECISION_TEXT, decisionCost, DUTIES, DUTY_MOD_TEXT, ICONS, MOD_AXIS, MOD_TEXT, PERKS, TIER_NAMES, WEAPONS,
} from './text.ts';

export type TabId = 'overview' | 'weapons' | 'duties' | 'perks' | 'advance' | 'decisions';

export interface TreeNode {
  title: string;
  /** What kind of change this is: the axis of a mod, or the step of an advance. */
  tag: string;
  body: string;
  /** Taken, free to take now, or not yet possible (see `note`). */
  state: 'taken' | 'open' | 'locked';
  note?: string;
}

export interface TreeBranch { label: string; nodes: TreeNode[] }

export interface TreeRoot {
  key: string;
  icon: string;
  title: string;
  tag: string;
  fact?: string;
  body: string;
  /** How the numbers grow from the first level to the last. */
  growth?: string;
  badge: string;
  state: 'owned' | 'open' | 'locked';
  /** The character that owns this advancement path. */
  character?: { key: string; title: string; icon: string };
  branches: TreeBranch[];
}

export interface TreeTab { id: TabId; label: string; intro: string; lines: string[]; roots: TreeRoot[] }

const n = (x: number, digits = 1): string => String(Math.round(x * 10 ** digits) / 10 ** digits);

type Row = [label: string, at: (lv: number) => number, unit?: string, digits?: number];

const WEAPON_ROWS: Record<WeaponId, Row[]> = {
  macrophage: [['傷害', (l) => macrophage(l).dmg], ['範圍', (l) => macrophage(l).range, ' 公尺'], ['冷卻', (l) => macrophage(l).cd, ' 秒', 2]],
  complement: [['傷害', (l) => complement(l).dmg], ['射程', (l) => complement(l).range, ' 公尺'], ['標記', (l) => complement(l).mark, ' 秒'], ['冷卻', (l) => complement(l).cd, ' 秒', 2]],
  inflammation: [['傷害', (l) => inflammation(l).dmg], ['半徑', (l) => inflammation(l).radius, ' 公尺'], ['冷卻', (l) => inflammation(l).cd, ' 秒', 1]],
  nets: [['半徑', (l) => nets(l).radius, ' 公尺'], ['持續', (l) => nets(l).life, ' 秒'], ['冷卻', (l) => nets(l).cd, ' 秒']],
  antibody: [['傷害', (l) => antibody(l).dmg], ['每次發射', (l) => antibody(l).count, ' 顆', 0], ['冷卻', (l) => antibody(l).cd, ' 秒', 2]],
  proteasome: [['數量', (l) => proteasome(l).count, ' 個', 0], ['軌道半徑', (l) => proteasome(l).radius, ' 公尺'], ['傷害', (l) => proteasome(l).dmg]],
  protonpump: [['傷害', (l) => protonpump(l).dmg], ['半徑', (l) => protonpump(l).radius, ' 公尺']],
  peroxisome: [['數量', (l) => peroxisome(l).count, ' 個', 0], ['軌道半徑', (l) => peroxisome(l).radius, ' 公尺'], ['傷害', (l) => peroxisome(l).dmg]],
  clathrin: [['數量', (l) => clathrin(l).count, ' 個', 0], ['軌道半徑', (l) => clathrin(l).radius, ' 公尺'], ['傷害', (l) => clathrin(l).dmg]],
  tetherin: [['傷害', (l) => tetherin(l).dmg], ['半徑', (l) => tetherin(l).radius, ' 公尺'], ['持續', (l) => tetherin(l).life, ' 秒'], ['冷卻', (l) => tetherin(l).cd, ' 秒']],
  gbp: [['傷害', (l) => gbp(l).dmg], ['冷卻', (l) => gbp(l).cd, ' 秒', 2]],
  cytokine: [['傷害', (l) => cytokine(l).dmg], ['半徑', (l) => cytokine(l).radius, ' 公尺'], ['過度活化', (l) => cytokine(l).side, ' 秒']],
  cortisol: [['傷害', (l) => cortisol(l).dmg], ['半徑', (l) => cortisol(l).radius, ' 公尺'], ['受抑', (l) => cortisol(l).suppress, ' 秒']],
};

const DUTY_ROWS: Record<DutyId, Row[]> = {
  summon: [['囊泡', (l) => summon(l).count, ' 個', 0], ['傷害', (l) => summon(l).dmg], ['冷卻', (l) => summon(l).cd, ' 秒', 0]],
  plug: [['半徑', (l) => plug(l).radius, ' 公尺'], ['持續', (l) => plug(l).life, ' 秒'], ['強度', (l) => plug(l).hp, ' 點 / 公尺', 0], ['冷卻', (l) => plug(l).cd, ' 秒']],
  present: [['標記', (l) => present(l).mark, ' 秒'], ['冷卻', (l) => present(l).cd, ' 秒', 0]],
  fever: [['半徑', (l) => fever(l).radius, ' 公尺', 0], ['減速', (l) => fever(l).slow, ' 秒'], ['冷卻', (l) => fever(l).cd, ' 秒']],
  cough: [['傷害', (l) => cough(l).dmg, '', 0], ['半徑', (l) => cough(l).radius, ' 公尺'], ['冷卻', (l) => cough(l).cd, ' 秒', 0]],
  adrenaline: [['加速', (l) => adrenaline(l).dur, ' 秒'], ['冷卻', (l) => adrenaline(l).cd, ' 秒', 0]],
  chaperone: [['冷卻', (l) => chaperone(l).cd, ' 秒', 0]],
};

function growth(rows: Row[], last: number): string {
  const parts = rows.map(([label, at, unit = '', digits = 1]) => `${label} ${n(at(1), digits)} → ${n(at(last), digits)}${unit}`);
  return `Lv 1 → Lv ${last}：${parts.join('，')}`;
}

function weaponTab(w: World): TreeTab {
  const full = weaponSlotsUsed(w) >= MAX_WEAPONS;
  const roots: TreeRoot[] = [];
  for (const id of [...BASE_WEAPON_IDS, ...STRONG_WEAPON_IDS] as WeaponId[]) {
    const own = w.weapons.find((x) => x.id === id);
    const strong = (STRONG_WEAPON_IDS as readonly string[]).includes(id);
    const t = WEAPONS[id];
    const mods = MODS.filter((m) => m.weapon === id);
    const open = own !== undefined && own.level >= MOD_MIN_LEVEL && modCount(own) < MAX_MODS_PER_WEAPON;
    const branches: TreeBranch[] = [];
    if (mods.length > 0) {
      branches.push({
        label: `改造（Lv ${MOD_MIN_LEVEL} 起，最多 ${MAX_MODS_PER_WEAPON} 項）`,
        nodes: mods.map((m): TreeNode => {
          const taken = own !== undefined && hasMod(own, m.id);
          return {
            title: MOD_TEXT[m.id].title,
            tag: MOD_AXIS[m.axis],
            body: MOD_TEXT[m.id].body,
            state: taken ? 'taken' : open ? 'open' : 'locked',
            note: taken || open ? undefined : own === undefined ? '需要先取得這把武器' : own.level < MOD_MIN_LEVEL ? `需要武器 Lv ${MOD_MIN_LEVEL}` : `已經選滿 ${MAX_MODS_PER_WEAPON} 項`,
          };
        }),
      });
    }
    roots.push({
      key: id,
      icon: ICONS[id] ?? '',
      title: t.title,
      tag: strong ? '強力武器：只能由細胞決策取得，不占武器欄' : `武器：占 1 個武器欄`,
      fact: t.fact,
      body: t.body,
      growth: growth(WEAPON_ROWS[id], MAX_WEAPON_LEVEL),
      badge: own ? `Lv ${own.level}` : strong ? '決策卡' : full ? '欄位已滿' : '未取得',
      state: own ? 'owned' : !strong && full ? 'locked' : 'open',
      branches,
    });
  }
  return {
    id: 'weapons',
    label: '武器',
    intro: `武器欄 ${weaponSlotsUsed(w)} / ${MAX_WEAPONS}。每把武器最高 Lv ${MAX_WEAPON_LEVEL}，Lv ${MOD_MIN_LEVEL} 起可在改造卡出現時選到對應改造。點選節點查看條件。`,
    lines: [],
    roots,
  };
}

function dutyTab(w: World): TreeTab {
  const full = w.duties.length >= MAX_DUTIES;
  const roots: TreeRoot[] = DUTY_IDS.map((id) => {
    const own = w.duties.find((x) => x.id === id);
    const t = DUTIES[id];
    const mods = DUTY_MODS.filter((m) => m.duty === id);
    const open = own !== undefined && own.level >= DUTY_MOD_MIN_LEVEL && modCount(own) < MAX_MODS_PER_DUTY;
    return {
      key: id,
      icon: ICONS[id] ?? '',
      title: t.title,
      tag: '勤務：定時自動施放，占 1 個勤務欄',
      fact: t.fact,
      body: t.body,
      growth: growth(DUTY_ROWS[id], MAX_DUTY_LEVEL),
      badge: own ? `Lv ${own.level}` : full ? '欄位已滿' : '未取得',
      state: own ? 'owned' : full ? 'locked' : 'open',
      branches: [{
        label: `改造（Lv ${DUTY_MOD_MIN_LEVEL} 起，最多 ${MAX_MODS_PER_DUTY} 項）`,
        nodes: mods.map((m): TreeNode => {
          const taken = own !== undefined && hasDutyMod(own, m.id);
          return {
            title: DUTY_MOD_TEXT[m.id].title,
            tag: MOD_AXIS[m.axis],
            body: DUTY_MOD_TEXT[m.id].body,
            state: taken ? 'taken' : open ? 'open' : 'locked',
            note: taken || open ? undefined : own === undefined ? '需要先取得這項勤務' : own.level < DUTY_MOD_MIN_LEVEL ? `需要勤務 Lv ${DUTY_MOD_MIN_LEVEL}` : `已經選滿 ${MAX_MODS_PER_DUTY} 項`,
          };
        }),
      }],
    };
  });
  return {
    id: 'duties',
    label: '勤務',
    intro: `勤務欄 ${w.duties.length} / ${MAX_DUTIES}。勤務不占武器欄，由系統定時自動施放；每項最高 Lv ${MAX_DUTY_LEVEL}。`,
    lines: [],
    roots,
  };
}

function perkTab(w: World): TreeTab {
  return {
    id: 'perks',
    label: '被動',
    intro: `被動能力不占欄位，每種最高 Lv ${MAX_PERK_LEVEL}，效果逐級累加。`,
    lines: [],
    roots: PERK_IDS.map((id): TreeRoot => {
      const lv = w.perkLevels[id];
      return {
        key: id,
        icon: ICONS[id] ?? '',
        title: PERKS[id].title,
        tag: '被動能力',
        body: `每級：${PERKS[id].body}`,
        badge: lv > 0 ? `Lv ${lv} / ${MAX_PERK_LEVEL}` : '未取得',
        state: lv > 0 ? 'owned' : 'open',
        branches: [],
      };
    }),
  };
}

function advanceTab(w: World): TreeTab {
  const order = [w.character, ...CHARACTER_IDS.filter((c) => c !== w.character)];
  const roots: TreeRoot[] = [];
  for (const c of order) {
    const { name: who, icon } = characterView(c);
    for (const d of ADVANCE_DEFS.filter((x) => x.character === c)) {
      const t = ADVANCE_TEXT[d.id];
      const mine = w.branch === d.id;
      const canChoose = c === w.character && w.branch === '' && w.level >= ADVANCE_AT[0];
      const firstNote = c !== w.character ? '僅限這個角色'
        : w.branch !== '' ? '本局已選擇其他轉職'
        : `需要角色 Lv ${ADVANCE_AT[0]}`;
      roots.push({
        key: d.id,
        icon: ICONS.advance ?? '',
        title: t.title,
        tag: `${who}的分支${c === w.character ? '' : '（另一個角色）'}`,
        fact: t.fact,
        body: t.first,
        badge: mine ? (w.rank >= 2 ? '完全體' : '已轉職') : '',
        state: mine ? 'owned' : canChoose ? 'open' : 'locked',
        character: { key: c, title: who, icon },
        branches: [{
          label: `Lv ${ADVANCE_AT[0]} 轉職，Lv ${ADVANCE_AT[1]} 進階`,
          nodes: [
            { title: '轉職 I', tag: `Lv ${ADVANCE_AT[0]}`, body: t.first, state: mine ? 'taken' : canChoose ? 'open' : 'locked', note: mine || canChoose ? undefined : firstNote },
            { title: '轉職 II・完全體', tag: `Lv ${ADVANCE_AT[1]}`, body: t.second, state: mine && w.rank >= 2 ? 'taken' : mine && w.level >= ADVANCE_AT[1] ? 'open' : 'locked', note: !mine ? '先選這個分支' : w.level < ADVANCE_AT[1] ? `需要角色 Lv ${ADVANCE_AT[1]}` : undefined },
          ],
        }],
      });
    }
  }
  return {
    id: 'advance',
    label: '轉職',
    intro: `${characterView(w.character).name}在 Lv ${ADVANCE_AT[0]} 從四個分支選一個，之後不能更改；到 Lv ${ADVANCE_AT[1]} 自動進階為完全體。`,
    lines: [],
    roots,
  };
}

function decisionTab(w: World): TreeTab {
  return {
    id: 'decisions',
    label: '細胞決策',
    intro: `每 ${UPGRADES_PER_DECISION} 次升級會改成一次細胞決策，三張卡加上「婉拒」。借貸同時只能有一筆；越後面的決策越容易出現重大與極端的卡。`,
    lines: [],
    roots: DECISIONS.map((d): TreeRoot => {
      const t = DECISION_TEXT[d.id];
      return {
        key: d.id,
        icon: ICONS[t.icon] ?? '',
        title: t.title,
        tag: `${TIER_NAMES[d.tier]}${d.field ? '・擅長' : ''}`,
        fact: t.fact || undefined,
        body: `${t.body}\n${decisionCost(d.id)}`,
        badge: w.loan?.id === d.id ? '借貸中' : '',
        state: w.loan?.id === d.id ? 'owned' : 'open',
        branches: [],
      };
    }),
  };
}

function overviewTab(): TreeTab {
  return {
    id: 'overview',
    label: '總覽',
    intro: '點選分支查看技能效果與解鎖條件。',
    lines: [
      `開局從 3 把起始武器選 1 把。之後每次升級，在 3 張卡裡選 1 張：新武器、武器升級、改造、新勤務、勤務升級或被動能力。`,
      `每 ${UPGRADES_PER_DECISION} 次升級，改成一次細胞決策：回復、借貸換取週期性的好處，或取得強力武器，也可以婉拒。`,
      `武器欄 ${MAX_WEAPONS} 格，每把最高 Lv ${MAX_WEAPON_LEVEL}，Lv ${MOD_MIN_LEVEL} 起可選改造，每把最多 ${MAX_MODS_PER_WEAPON} 項。欄位滿了以後，新武器的卡就不再出現，所以要在 ${MAX_WEAPONS} 把裡取捨。強力武器不占欄位。`,
      `勤務欄 ${MAX_DUTIES} 格，每項最高 Lv ${MAX_DUTY_LEVEL}，Lv ${DUTY_MOD_MIN_LEVEL} 起可選改造，每項最多 ${MAX_MODS_PER_DUTY} 項。被動能力 ${PERK_IDS.length} 種，每種最高 Lv ${MAX_PERK_LEVEL}。`,
      `角色在 Lv ${ADVANCE_AT[0]} 轉職、Lv ${ADVANCE_AT[1]} 進階，選定後不能更改。`,
      `同一種武器打得越多，敵人對它的抵抗力越高，所以混搭不同的武器通常比只練一把更穩。`,
    ],
    roots: [],
  };
}

/** Every upgrade direction in the game, with what the walker already carries marked; a pure function of the world, so the screen cannot drift from the rules. */
export function buildTree(w: World): TreeTab[] {
  return [overviewTab(), weaponTab(w), dutyTab(w), perkTab(w), advanceTab(w), decisionTab(w)];
}
