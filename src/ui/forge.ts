import { applyForge, bountyFor, FORGE, forgeBlock, forgeCost, forgeUnit, refundFor, type ForgeAction, type World } from '../sim/index.ts';
import { ICONS, WEAPON_NAMES } from './text.ts';

type Block = NonNullable<ReturnType<typeof forgeBlock>>;
type Group = 'refine' | 'dismantle' | 'summon' | 'supply';

const GROUPS: Record<Group, { name: string; note: string }> = {
  refine: { name: '武器淬鍊', note: '花經驗庫替單一武器加傷害，越淬越貴' },
  dismantle: { name: '拆除武器', note: `連同該武器的升級一起拆掉，返還約 ${Math.round(FORGE.refund * 100)}% 累計花費的經驗（含淬鍊），之後可用「重新選擇」換一把` },
  summon: { name: '召喚 Boss', note: '同時叫來 2 到 3 隻，全部擊敗前不能再召喚；每隻擊敗後額外加擊殺價值，不加經驗庫，風險自負' },
  supply: { name: '補給與重選', note: '回復 ATP，或重新抽一次升級卡' },
};

const REASONS: Record<Block, string> = {
  locked: '尚未達到等級上限',
  busy: '現在無法使用',
  poor: '經驗庫不足',
  maxed: '已淬鍊到上限',
  missing: '沒有這把武器',
  full: 'ATP 已滿',
  ongoing: '召喚的 Boss 尚未擊敗',
};

const pct = (v: number): string => `+${Math.round(v * 100)}%`;

interface Entry {
  group: Group;
  action: ForgeAction;
  icon: string;
  title: string;
  label: string;
  /** Text under the label: now and next for a refinement, or a plain line. */
  detail: string;
  pips?: { have: number; max: number };
  confirm?: boolean;
}

/** The endgame forge: what the experience bank buys once the level cap is reached. */
export class ForgeView {
  private armed: string | null = null;
  private readonly rows: HTMLElement;
  private readonly bank: HTMLElement;
  private readonly unit: HTMLElement;

  constructor(rows: HTMLElement, bank: HTMLElement, unit: HTMLElement) {
    this.rows = rows;
    this.bank = bank;
    this.unit = unit;
  }

  render(w: World, onRedraw: () => void): void {
    this.bank.textContent = String(Math.floor(w.bank));
    this.unit.textContent = `一級約 ${forgeUnit()} 經驗`;
    this.rows.replaceChildren();
    const entries = this.entries(w);
    for (const group of Object.keys(GROUPS) as Group[]) {
      const mine = entries.filter((e) => e.group === group);
      const section = document.createElement('section');
      section.className = 'metaLine';
      section.dataset.line = group;
      const head = document.createElement('header');
      head.className = 'metaLineHead';
      head.innerHTML = `<h3>${GROUPS[group].name}</h3><span class="mSub">${GROUPS[group].note}</span>`;
      section.append(head);
      const grid = document.createElement('div');
      grid.className = 'metaGrid';
      if (mine.length === 0) {
        const empty = document.createElement('p');
        empty.className = 'forgeEmpty';
        empty.textContent = '目前沒有可用的武器。';
        grid.append(empty);
      }
      for (const e of mine) grid.append(this.card(w, e, onRedraw));
      section.append(grid);
      this.rows.append(section);
    }
  }

  private entries(w: World): Entry[] {
    const out: Entry[] = [];
    for (const wp of w.weapons) {
      const n = w.refine[wp.id];
      out.push({
        group: 'refine', action: { kind: 'refine', weapon: wp.id }, icon: wp.id, title: WEAPON_NAMES[wp.id], label: '此武器的傷害',
        detail: `${pct(FORGE.refineStep * n)} → ${pct(FORGE.refineStep * Math.min(FORGE.refineMax, n + 1))}`, pips: { have: n, max: FORGE.refineMax },
      });
    }
    for (const wp of w.weapons) {
      out.push({
        group: 'dismantle', action: { kind: 'dismantle', weapon: wp.id }, icon: wp.id, title: WEAPON_NAMES[wp.id], label: '拆除並返還',
        detail: `${refundFor(w, wp.id)} 經驗`, confirm: true,
      });
    }
    out.push({ group: 'summon', action: { kind: 'summon' }, icon: 'doctor', title: '召喚 Boss', label: `同時出場，每隻擊敗加 ${bountyFor()} 價值`, detail: '2 到 3 隻' });
    out.push({ group: 'supply', action: { kind: 'heal' }, icon: 'heal', title: '回復 ATP', label: '一次回復', detail: `${Math.round(FORGE.healShare * 100)}% 最大 ATP` });
    out.push({ group: 'supply', action: { kind: 'redraw' }, icon: 'bonus', title: '重新選擇', label: '重新抽一次升級卡', detail: '有空位時可抽到新武器' });
    return out;
  }

  private card(w: World, e: Entry, onRedraw: () => void): HTMLButtonElement {
    const key = `${e.action.kind}:${'weapon' in e.action ? e.action.weapon : ''}`;
    const block = forgeBlock(w, e.action);
    const armed = this.armed === key;
    const cost = forgeCost(w, e.action);
    const gap = block === 'poor' ? cost - Math.floor(w.bank) : 0;
    const tail = block === 'maxed' ? '已滿級' : block === 'poor' ? `還差 ${gap} 經驗` : block !== null ? REASONS[block]
      : e.confirm ? (armed ? '再按一次確認拆除' : '點一下準備拆除') : `${cost} 經驗`;
    const pips = e.pips ? `<span class="pips" aria-hidden="true">${Array.from({ length: e.pips.max }, (_, k) => `<i${k < e.pips!.have ? ' class="on"' : ''}></i>`).join('')}</span>` : '';
    const card = document.createElement('button');
    card.type = 'button';
    card.className = `metaCard${block === 'maxed' ? ' maxed' : block !== null ? ' short' : ' ready'}${armed ? ' armed' : ''}`;
    card.setAttribute('aria-disabled', String(block !== null));
    card.innerHTML =
      `<span class="mHead"><span class="mIcon">${ICONS[e.icon] ?? ''}</span><span class="mName">${e.title}</span>${e.pips ? `<span class="mLv">${e.pips.have}/${e.pips.max}</span>` : ''}</span>` +
      pips +
      `<span class="mEffect"><small>${e.label}</small><span class="mDelta"><b>${e.detail}</b></span></span>` +
      `<span class="mFoot"><span class="mCost">${tail}</span></span>`;
    card.addEventListener('click', () => {
      if (block !== null) return;
      if (e.confirm && !armed) {
        this.armed = key;
        this.render(w, onRedraw);
        return;
      }
      this.armed = null;
      if (!applyForge(w, e.action)) return;
      if (e.action.kind === 'redraw') onRedraw();
      else this.render(w, onRedraw);
    });
    return card;
  }
}
