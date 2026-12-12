import {
  ADAPT, ADVANCE_AT, ADVANCE_DEFS, BASE_WEAPON_IDS, CHARACTER_IDS, cortisol, cytokine, DECISIONS, DUTY_IDS, DUTY_MODS, DUTY_MOD_MIN_LEVEL, DUTY_TRACKS, hasDutyMod, hasMod, MAX_DUTIES,
  MAX_MODS_PER_DUTY, MAX_MODS_PER_WEAPON, MAX_PERK_LEVEL, MAX_WEAPON_LEVEL, MAX_WEAPONS, MOD_MIN_LEVEL, modCount, MODS, PERK_IDS, STRONG_WEAPON_IDS, stepsOf,
  FORGE, LEVEL_CAP, masteryRoom, UPGRADES_PER_DECISION, weaponSlotsUsed, WEAPON_TRACKS, type BaseWeaponId, type DutyId, type MasteryId, type MasteryLevels, type Steps, type TrackDef, type WeaponId, type World,
} from '../sim/index.ts';
import { MANUAL, MANUAL_ORDER } from './manual.ts';
import {
  ADVANCE_TEXT, characterView, DECISION_TEXT, decisionCost, DUTIES, DUTY_MOD_TEXT, ICONS, MOD_AXIS, MOD_TEXT, PERKS, routeRange, TIER_NAMES, trackName, WEAPONS,
} from './text.ts';

export type TabId = 'overview' | 'weapons' | 'duties' | 'perks' | 'advance' | 'decisions' | 'manual';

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
  /** Where the evidence stops, for the handbook. */
  note?: string;
  badge: string;
  state: 'owned' | 'open' | 'locked';
  /** Set when the skill can be mastered for good, see `mastery.ts`. */
  mastery?: MasteryId;
  /** The character that owns this advancement path. */
  character?: { key: string; title: string; icon: string };
  branches: TreeBranch[];
}

/** `plain` tabs are read, not earned: no taken, open or locked marks. */
export interface TreeTab { id: TabId; label: string; intro: string; lines: string[]; roots: TreeRoot[]; plain?: boolean }

const n = (x: number, digits = 1): string => String(Math.round(x * 10 ** digits) / 10 ** digits);

type Row = [label: string, at: (lv: number) => number, unit?: string, digits?: number];

/** The strong weapons still grow as a whole with their level; base weapons and duties grow along routes, see `routeBranch`. */
const STRONG_ROWS: Record<'cytokine' | 'cortisol', Row[]> = {
  cytokine: [['每擊傷害', (l) => cytokine(l).dmg], ['半徑', (l) => cytokine(l).radius, ' 公尺'], ['過度活化', (l) => cytokine(l).side, ' 秒']],
  cortisol: [['爆發傷害', (l) => cortisol(l).dmg], ['半徑', (l) => cortisol(l).radius, ' 公尺'], ['受抑', (l) => cortisol(l).suppress, ' 秒']],
};

/** One node per upgrade route: what it moves, how far it has been taken, and how far it can go. */
function routeBranch(id: BaseWeaponId | DutyId, tracks: readonly TrackDef[], own: { level: number; steps?: Steps } | undefined, what: string, room: number): TreeBranch {
  const steps = own ? stepsOf(own) : undefined;
  return {
    label: `升級路線（每張升級卡選一條路線升一級，各條上限不同）`,
    nodes: tracks.map((t): TreeNode => {
      const at = steps ? steps[t.key] : 0, max = t.max + room;
      return {
        title: trackName(id, t.key),
        tag: `${at} / ${max} 級`,
        body: routeRange(id, t.key, max),
        state: !own ? 'locked' : at >= max ? 'taken' : 'open',
        note: own ? (at >= max ? '這條路線已經升滿' : undefined) : `需要先取得這${what}`,
      };
    }),
  };
}

function growth(rows: Row[], last: number): string {
  const parts = rows.map(([label, at, unit = '', digits = 1]) => `${label} ${n(at(1), digits)} → ${n(at(last), digits)}${unit}`);
  return `Lv 1 → Lv ${last}：${parts.join('，')}`;
}

function weaponTab(w: World, m: MasteryLevels, ref: boolean): TreeTab {
  const full = weaponSlotsUsed(w) >= MAX_WEAPONS;
  const roots: TreeRoot[] = [];
  for (const id of [...BASE_WEAPON_IDS, ...STRONG_WEAPON_IDS] as WeaponId[]) {
    const own = w.weapons.find((x) => x.id === id);
    const strong = (STRONG_WEAPON_IDS as readonly string[]).includes(id);
    const t = WEAPONS[id];
    const mods = MODS.filter((m) => m.weapon === id);
    const open = own !== undefined && own.level >= MOD_MIN_LEVEL && modCount(own) < MAX_MODS_PER_WEAPON;
    const branches: TreeBranch[] = [];
    if (!strong) branches.push(routeBranch(id as BaseWeaponId, WEAPON_TRACKS[id as BaseWeaponId], own, '把武器', masteryRoom(m[id], id)));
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
      growth: strong ? growth(STRONG_ROWS[id as 'cytokine' | 'cortisol'], MAX_WEAPON_LEVEL + masteryRoom(m[id], id)) : undefined,
      mastery: id,
      badge: ref ? (strong ? '決策卡' : '武器') : own ? `Lv ${own.level}` : strong ? '決策卡' : full ? '欄位已滿' : '未取得',
      state: own ? 'owned' : !strong && full ? 'locked' : 'open',
      branches,
    });
  }
  return {
    id: 'weapons',
    label: '武器',
    intro: `${ref ? `武器欄 ${MAX_WEAPONS} 格` : `武器欄 ${weaponSlotsUsed(w)} / ${MAX_WEAPONS}`}。每把武器有幾條升級路線（威力、冷卻、範圍、數量等），升級卡每次指定一條路線升一級；取得第一次升級後（Lv ${MOD_MIN_LEVEL} 起）可在改造卡出現時選到對應改造。點選節點查看條件。`,
    lines: [],
    roots,
  };
}

function dutyTab(w: World, m: MasteryLevels, ref: boolean): TreeTab {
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
      badge: ref ? '勤務' : own ? `Lv ${own.level}` : full ? '欄位已滿' : '未取得',
      state: own ? 'owned' : full ? 'locked' : 'open',
      mastery: id,
      branches: [routeBranch(id, DUTY_TRACKS[id], own, '項勤務', masteryRoom(m[id], id)), {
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
    intro: `${ref ? `勤務欄 ${MAX_DUTIES} 格` : `勤務欄 ${w.duties.length} / ${MAX_DUTIES}`}。勤務不占武器欄，由系統定時自動施放；和武器一樣分成幾條升級路線，每張升級卡指定一條路線升一級。`,
    lines: [],
    roots,
  };
}

function perkTab(w: World, m: MasteryLevels, ref: boolean): TreeTab {
  return {
    id: 'perks',
    label: '被動',
    intro: `被動能力不占欄位，每種最高 Lv ${MAX_PERK_LEVEL}（精通可再多開放幾級），效果逐級累加。`,
    lines: [],
    roots: PERK_IDS.map((id): TreeRoot => {
      const lv = w.perkLevels[id], cap = MAX_PERK_LEVEL + masteryRoom(m[id], id);
      return {
        key: id,
        icon: ICONS[id] ?? '',
        title: PERKS[id].title,
        tag: '被動能力',
        body: `每級：${PERKS[id].body}`,
        badge: ref ? `最高 Lv ${cap}` : lv > 0 ? `Lv ${lv} / ${cap}` : '未取得',
        mastery: id,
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
    intro: `${characterView(w.character).name}在 Lv ${ADVANCE_AT[0]} 從四個分支中隨機出現的三個裡選一個，之後不能更改；到 Lv ${ADVANCE_AT[1]} 進階為完全體（該次只有一張確認卡）。`,
    lines: [],
    roots,
  };
}

function decisionTab(w: World): TreeTab {
  return {
    id: 'decisions',
    label: '細胞決策',
    intro: `每 ${UPGRADES_PER_DECISION} 次升級會改成一次細胞決策，三張卡加上「婉拒」。借貸同時只能有一筆；重大與極端的卡要到第 2 次與第 3 次細胞決策才會開始出現。`,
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
      `武器欄 ${MAX_WEAPONS} 格，每把有 3 到 4 條升級路線，升級卡每次指定一條路線升一級；取得第一次升級後可選改造，每把最多 ${MAX_MODS_PER_WEAPON} 項。欄位滿了以後，新武器的卡就不再出現，所以要在 ${MAX_WEAPONS} 把裡取捨。強力武器不占欄位，仍然整體升級，最高 Lv ${MAX_WEAPON_LEVEL}。`,
      `勤務欄 ${MAX_DUTIES} 格，每項有 1 到 4 條升級路線，升一級後（Lv ${DUTY_MOD_MIN_LEVEL} 起）可選改造，每項最多 ${MAX_MODS_PER_DUTY} 項。被動能力 ${PERK_IDS.length} 種，每種最高 Lv ${MAX_PERK_LEVEL}。`,
      `角色在 Lv ${ADVANCE_AT[0]} 轉職、Lv ${ADVANCE_AT[1]} 進階，選定後不能更改。`,
      `等級上限是 Lv ${LEVEL_CAP}。之後吸收的經驗存進經驗庫，按 G 開啟終局工坊：淬鍊單一武器的傷害、拆除武器並返還該武器已花費經驗的約 ${Math.round(FORGE.refund * 100)}%、同時召喚 2 到 3 隻 Boss（每隻額外加擊殺價值），或回復 ATP、重新選擇升級卡。`,
      `單一武器占近期傷害的比例超過 ${Math.round(ADAPT.freeShare * 100)}% 後，敵人會逐漸對它產生抵抗力，傷害最多 -${Math.round(ADAPT.maxCut * 100)}%，所以混搭不同的武器通常比只練一把更穩。`,
      `生化手冊整理細胞內各種機制的背景知識，可隨時翻閱。`,
    ],
    roots: [],
  };
}

/** Every upgrade direction in the game, with what the walker already carries marked; a pure function of the world, so the screen cannot drift from the rules. */
/** The handbook reads the same whatever the walker carries, so it cannot show which chapters matter to the current build. */
function manualTab(): TreeTab {
  return {
    id: 'manual',
    label: '生化手冊',
    intro: '細胞裡的構造很少單獨運作。這裡整理幾組常被一起討論的機制，內容依據文獻，證據的強弱與限制寫在每一則的末尾。',
    lines: [],
    plain: true,
    roots: MANUAL_ORDER.map((id): TreeRoot => ({
      key: id, icon: '', title: MANUAL[id].title, tag: MANUAL[id].tag, body: MANUAL[id].body, note: MANUAL[id].limits, badge: '', state: 'open', branches: [],
    })),
  };
}

/**
 * `mastery` is what the tree shows as the ceiling of each route; a run's own levels by default. With `reference` set no run is under way,
 * so nothing is carried: the tabs become plain, with no taken, open or locked marks and no slot counts, instead of a build that is all "not taken".
 */
export function buildTree(w: World, mastery: MasteryLevels = w.mastery, reference = false): TreeTab[] {
  const tabs = [overviewTab(), weaponTab(w, mastery, reference), dutyTab(w, mastery, reference), perkTab(w, mastery, reference), advanceTab(w), decisionTab(w), manualTab()];
  return reference ? tabs.map((t) => ({ ...t, plain: t.id !== 'overview' })) : tabs;
}
