import {
  emptyMastery, emptyMeta, MASTERY_IDS, masteryCost, masteryMax, META_DEFS, META_LINES, META_STEP, metaCost, sanitizeMastery, sanitizeMeta,
  type MasteryId, type MasteryLevels, type MetaDef, type MetaId, type MetaLevels, type MetaLine,
} from '../sim/index.ts';
import { ICONS } from './text.ts';

const KEY = 'coo.meta';

export type StoredMeta = Stored;

/** Total levels on offer, for the progress tally. */
export const META_TOTAL = META_DEFS.reduce((sum, d) => sum + d.max, 0);

const LINES: Record<MetaLine, { name: string; note: string }> = {
  function: { name: '功能強化', note: '武器的輸出與控場' },
  metabolism: { name: '代謝強化', note: '生存、機動與回復' },
  uptake: { name: '攝取吸收', note: '經驗與養分的取得' },
  quality: { name: '品質管控', note: '只買資訊與選擇，不減免任何代價' },
};

const pct = (v: number): string => `${Math.round(v * 100)}%`;

const sign = (v: number): string => `+${pct(v)}`;

/** `label` names what changes and `value` is how much it is worth at a level, so a card can show "now to next". */
const TEXT: Record<MetaId, { title: string; icon: string; label: string; value: (lv: number) => string }> = {
  damage: { title: '強化標靶辨識', icon: 'damage', label: '所有武器傷害', value: (lv) => sign(META_STEP.damage * lv) },
  area: { title: '擴大作用範圍', icon: 'area', label: '武器作用範圍', value: (lv) => sign(META_STEP.area * lv) },
  cooldown: { title: '縮短週轉時間', icon: 'cooldown', label: '武器與勤務冷卻', value: (lv) => `-${100 - Math.round(Math.pow(1 - META_STEP.cooldown, lv) * 100)}%` },
  knock: { title: '增強推力', icon: 'push', label: '武器與勤務的擊退距離', value: (lv) => sign(META_STEP.knock * lv) },
  maxhp: { title: '擴充 ATP 儲備', icon: 'maxhp', label: '最大 ATP', value: (lv) => `+${META_STEP.maxhp * lv}` },
  speed: { title: '加快步伐', icon: 'speed', label: '移動速度', value: (lv) => sign(META_STEP.speed * lv) },
  regen: { title: '基礎代謝', icon: 'regen', label: '每秒自然回復', value: (lv) => `${(META_STEP.regen * lv).toFixed(2)} ATP` },
  levelheal: { title: '升級回補', icon: 'advance', label: '每次升級回復', value: (lv) => `${META_STEP.levelheal * lv} ATP` },
  xp: { title: '提高吸收效率', icon: 'xp', label: '獲得的經驗值', value: (lv) => sign(META_STEP.xp * lv) },
  magnet: { title: '延伸吸附範圍', icon: 'magnet', label: '經驗結晶的吸附範圍', value: (lv) => sign(META_STEP.magnet * lv) },
  gemheal: { title: '養分再利用', icon: 'heal', label: '每顆經驗結晶回復', value: (lv) => `${(META_STEP.gemheal * lv).toFixed(2)} ATP` },
  reroll: { title: '再折疊一次', icon: 'bed', label: '每局可重抽升級或決策的卡', value: (lv) => `${lv} 次` },
  warning: { title: '壓力感測', icon: 'gauge', label: '借貸到期的醒目警示提早', value: (lv) => `${META_STEP.warning * lv} 秒` },
};

interface Stored {
  crystals: number;
  levels: MetaLevels;
  mastery: MasteryLevels;
  /** Seconds of the longest run survived. A record only ever goes up, so it is merged by taking the larger, never replaced. */
  best: number;
  /** Runs finished. Like the record it only goes up, so a save from another device is merged by taking the larger. */
  runs: number;
}

type Raw = { crystals?: unknown; levels?: unknown; mastery?: unknown; best?: unknown; runs?: unknown };

const count = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, n) : 0;
};

/** Whatever was stored, or came from the cloud, as valid state. */
export function normalise(raw: Raw | null | undefined): Stored {
  return {
    crystals: Math.floor(count(raw?.crystals)), levels: sanitizeMeta(raw?.levels), mastery: sanitizeMastery(raw?.mastery), best: count(raw?.best), runs: Math.floor(count(raw?.runs)),
  };
}

function read(): Stored {
  try {
    return normalise(JSON.parse(localStorage.getItem(KEY) ?? 'null') as Raw | null);
  } catch {
    return { crystals: 0, levels: emptyMeta(), mastery: emptyMastery(), best: 0, runs: 0 };
  }
}

/** Permanent upgrades and the crystals that buy them, kept in the browser's local storage. */
export class MetaStore {
  private state: Stored = read();
  private lastBought: MetaId | null = null;

  get crystals(): number {
    return this.state.crystals;
  }

  get levels(): MetaLevels {
    return { ...this.state.levels };
  }

  get mastery(): MasteryLevels {
    return { ...this.state.mastery };
  }

  /** Seconds of the longest run survived, from this browser or any save it has loaded. */
  get best(): number {
    return this.state.best;
  }

  /** Levels bought so far, across every upgrade. */
  get owned(): number {
    return META_DEFS.reduce((sum, d) => sum + this.state.levels[d.id], 0);
  }

  /** What is stored, as the cloud keeps it. */
  snapshot(): Stored {
    return { crystals: this.state.crystals, levels: { ...this.state.levels }, mastery: { ...this.state.mastery }, best: this.state.best, runs: this.state.runs };
  }

  /** Runs finished, from this browser or any save it has loaded. */
  get runs(): number {
    return this.state.runs;
  }

  /**
   * Replaces what is stored with a save from the cloud, except the record and the run count, which keep the larger side.
   * Runs played on two devices between syncs are therefore undercounted, never counted twice.
   */
  restore(saved: Stored): void {
    const { best, runs } = this.state;
    this.state = normalise(saved);
    this.state.best = Math.max(this.state.best, best);
    this.state.runs = Math.max(this.state.runs, runs);
    this.save();
  }

  /** Counts one finished run. */
  noteRun(): void {
    this.state = read();
    this.state.runs++;
    this.save();
  }

  /** Remembers a run's length when it beats the record, and says whether it did. */
  noteBest(seconds: number): boolean {
    this.state = read();
    if (!(seconds > this.state.best)) return false;
    this.state.best = seconds;
    this.save();
    return true;
  }

  /** Returns false when the mastery is maxed out or too expensive. */
  buyMastery(id: MasteryId): boolean {
    if (!MASTERY_IDS.includes(id)) return false;
    this.state = read();
    const lv = this.state.mastery[id];
    const cost = masteryCost(lv);
    if (lv >= masteryMax(id) || this.state.crystals < cost) return false;
    this.state.crystals -= cost;
    this.state.mastery[id] = lv + 1;
    this.save();
    return true;
  }

  /** Another tab may have saved since this one loaded, so every change starts from what is stored. */
  award(amount: number): void {
    const n = Math.floor(amount);
    if (!Number.isFinite(n) || n <= 0) return;
    this.state = read();
    this.state.crystals += n;
    this.save();
  }

  /** Returns false when the upgrade is maxed out or too expensive. */
  buy(id: MetaId): boolean {
    const def = META_DEFS.find((d) => d.id === id);
    if (!def) return false;
    this.state = read();
    const lv = this.state.levels[id];
    const cost = metaCost(lv);
    if (lv >= def.max || this.state.crystals < cost) return false;
    this.state.crystals -= cost;
    this.state.levels[id] = lv + 1;
    this.save();
    return true;
  }

  /** `onChange` runs after a purchase and must call `render` again, which flashes the card that was just bought. */
  render(into: HTMLElement, onChange: () => void): void {
    const bought = this.lastBought;
    this.lastBought = null;
    into.replaceChildren();
    for (const line of META_LINES) {
      const defs = META_DEFS.filter((d) => d.line === line);
      const group = document.createElement('section');
      group.className = 'metaLine';
      group.dataset.line = line;

      const head = document.createElement('header');
      head.className = 'metaLineHead';
      const have = defs.reduce((sum, d) => sum + this.state.levels[d.id], 0);
      const all = defs.reduce((sum, d) => sum + d.max, 0);
      head.innerHTML = `<h3>${LINES[line].name}</h3><span class="mSub">${LINES[line].note}</span><span class="mTally">${have} / ${all}</span>`;
      group.append(head);

      const grid = document.createElement('div');
      grid.className = 'metaGrid';
      for (const def of defs) grid.append(this.card(def, onChange, bought === def.id));
      group.append(grid);
      into.append(group);
    }
  }

  private card(def: MetaDef, onChange: () => void, flash: boolean): HTMLButtonElement {
    const text = TEXT[def.id];
    const lv = this.state.levels[def.id];
    const full = lv >= def.max;
    const cost = metaCost(lv);
    const short = !full && this.state.crystals < cost;

    const effect = full ? `<b>${text.value(lv)}</b>` : `<span>${text.value(lv)}</span><em>→</em><b>${text.value(lv + 1)}</b>`;
    const tail = full ? '已滿級' : short ? `還差 ${cost - this.state.crystals} 點` : `${cost} 點`;
    const pips = Array.from({ length: def.max }, (_, k) => `<i${k < lv ? ' class="on"' : ''}></i>`).join('');

    const card = document.createElement('button');
    card.type = 'button';
    card.className = `metaCard${full ? ' maxed' : short ? ' short' : ' ready'}${flash ? ' bought' : ''}`;
    card.setAttribute('aria-disabled', String(full || short));
    card.innerHTML =
      `<span class="mHead"><span class="mIcon">${ICONS[text.icon] ?? ''}</span><span class="mName">${text.title}</span><span class="mLv">Lv ${lv}/${def.max}</span></span>` +
      `<span class="pips" aria-hidden="true">${pips}</span>` +
      `<span class="mEffect"><small>${text.label}</small><span class="mDelta">${effect}</span></span>` +
      `<span class="mFoot"><span class="mCost">${tail}</span></span>`;
    card.addEventListener('click', () => {
      if (!this.buy(def.id)) return;
      this.lastBought = def.id;
      onChange();
    });
    return card;
  }

  private save(): void {
    try { localStorage.setItem(KEY, JSON.stringify(this.state)); } catch { /* storage may be blocked */ }
  }
}
