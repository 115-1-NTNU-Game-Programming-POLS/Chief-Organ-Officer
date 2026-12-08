import { emptyMeta, META_DEFS, metaCost, sanitizeMeta, type MetaDef, type MetaId, type MetaLevels } from '../sim/index.ts';

const KEY = 'coo.meta';

const LINES: Record<MetaDef['line'], string> = {
  immune: '功能強化',
  fitness: '馬達強化',
  alert: '品質管控',
};

const TEXT: Record<MetaId, { title: string; body: (lv: number) => string }> = {
  damage: { title: '強化標靶辨識', body: (lv) => `所有武器傷害 +${3 * lv}%` },
  area: { title: '擴大作用範圍', body: (lv) => `武器範圍 +${3 * lv}%` },
  xp: { title: '提高吸收效率', body: (lv) => `獲得的經驗值 +${4 * lv}%` },
  cooldown: { title: '縮短週轉時間', body: (lv) => `武器與勤務冷卻 -${100 - Math.round(Math.pow(0.98, lv) * 100)}%` },
  maxhp: { title: '擴充 ATP 儲備', body: (lv) => `最大 ATP +${8 * lv}` },
  speed: { title: '加快步伐', body: (lv) => `移動速度 +${2 * lv}%` },
  reroll: { title: '再折疊一次', body: (lv) => `每局可重抽 ${lv} 次升級或細胞決策的卡` },
  warning: { title: '壓力感測', body: (lv) => `借貸到期倒數提早 ${3 * lv} 秒轉為醒目警示` },
};

interface Stored {
  crystals: number;
  levels: MetaLevels;
}

function read(): Stored {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { crystals?: unknown; levels?: unknown } | null;
    const crystals = Number(raw?.crystals);
    return { crystals: Number.isFinite(crystals) ? Math.max(0, Math.floor(crystals)) : 0, levels: sanitizeMeta(raw?.levels) };
  } catch {
    return { crystals: 0, levels: emptyMeta() };
  }
}

/** Permanent upgrades and the crystals that buy them, kept in the browser's local storage. */
export class MetaStore {
  private state: Stored = read();

  get crystals(): number {
    return this.state.crystals;
  }

  get levels(): MetaLevels {
    return { ...this.state.levels };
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

  render(into: HTMLElement, onChange: () => void): void {
    into.replaceChildren();
    for (const line of Object.keys(LINES) as Array<MetaDef['line']>) {
      const group = document.createElement('div');
      group.className = 'metaLine';
      const h = document.createElement('h3');
      h.textContent = LINES[line];
      group.append(h);
      for (const def of META_DEFS.filter((d) => d.line === line)) {
        const lv = this.state.levels[def.id];
        const full = lv >= def.max;
        const cost = metaCost(lv);
        const row = document.createElement('button');
        row.className = 'metaRow';
        row.disabled = full || this.state.crystals < cost;
        const body = lv === 0 ? `下一級：${TEXT[def.id].body(1)}` : full ? TEXT[def.id].body(lv) : `${TEXT[def.id].body(lv)}　→　${TEXT[def.id].body(lv + 1)}`;
        row.innerHTML =
          `<span class="mt">${TEXT[def.id].title}<small>Lv ${lv} / ${def.max}</small></span>` +
          `<span class="mb">${body}</span>` +
          `<span class="mc">${full ? '已滿' : `${cost} 點`}</span>`;
        row.addEventListener('click', () => {
          if (this.buy(def.id)) {
            this.render(into, onChange);
            onChange();
          }
        });
        group.append(row);
      }
      into.append(group);
    }
  }

  private save(): void {
    try { localStorage.setItem(KEY, JSON.stringify(this.state)); } catch { /* storage may be blocked */ }
  }
}
