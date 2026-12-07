import { OVERTIME_AT, xpNeeded, type World } from '../sim/index.ts';
import { describeCard, formatTime, ICONS, WEAPON_NAMES } from './text.ts';

function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`missing #${id}`);
  return node as T;
}

export class Hud {
  private readonly root = el('hud');
  private readonly xp = this.root.querySelector<HTMLElement>('#xpbar i')!;
  private readonly hpFill = el('hpFill');
  private readonly hpText = el('hpText');
  private readonly time = el('time');
  private readonly overtime = el('overtime');
  private readonly level = el('level');
  private readonly kills = el('kills');
  private readonly chips = el('weapons');
  private readonly debug = el('debug');
  private readonly cards = el('cards');
  private readonly cardRow = this.cards.querySelector<HTMLElement>('.row')!;
  private readonly vignette = el('vignette');
  private chipKey = '';

  show(visible: boolean): void {
    this.root.hidden = !visible;
  }

  setDebug(text: string | null): void {
    this.debug.hidden = text === null;
    if (text !== null) this.debug.textContent = text;
  }

  flashHurt(): void {
    this.vignette.classList.add('hit');
    requestAnimationFrame(() => requestAnimationFrame(() => this.vignette.classList.remove('hit')));
  }

  update(w: World): void {
    const hp = Math.max(0, w.player.hp);
    this.hpFill.style.width = `${(hp / w.stats.maxHp) * 100}%`;
    this.hpText.textContent = `${Math.ceil(hp)} / ${w.stats.maxHp}`;
    this.time.textContent = formatTime(w.time);
    this.overtime.hidden = w.time < OVERTIME_AT;
    this.level.textContent = String(w.level);
    this.kills.textContent = String(w.kills);
    this.xp.style.width = `${Math.min(100, (w.xp / xpNeeded(w.level)) * 100)}%`;
    const key = w.weapons.map((x) => `${x.id}${x.level}`).join() + '|' + Object.entries(w.perkLevels).map(([k, v]) => `${k}${v}`).join();
    if (key !== this.chipKey) {
      this.chipKey = key;
      const parts: string[] = [];
      for (const x of w.weapons) parts.push(`<div class="chip" title="${WEAPON_NAMES[x.id]}">${ICONS[x.id]}<small>${x.level}</small></div>`);
      for (const [id, lv] of Object.entries(w.perkLevels)) if (lv > 0) parts.push(`<div class="chip perk">${ICONS[id]}<small>${lv}</small></div>`);
      this.chips.innerHTML = parts.join('');
    }
  }

  showCards(w: World, pick: (index: number) => void): void {
    this.cardRow.replaceChildren();
    w.choices.forEach((c, i) => {
      const v = describeCard(c, w);
      const b = document.createElement('button');
      b.className = `card ${v.tone}`;
      b.innerHTML = `<kbd>${i + 1}</kbd><div class="icon">${v.icon}</div><div class="tag">${v.tag}</div><h3>${v.title}</h3><p>${v.body}</p><div class="lv">${v.level}</div>`;
      b.addEventListener('click', () => pick(i));
      this.cardRow.append(b);
    });
    this.cards.hidden = false;
    this.cardRow.querySelector<HTMLElement>('.card')?.focus({ preventScroll: true });
  }

  hideCards(): void {
    this.cards.hidden = true;
  }

  get cardsOpen(): boolean {
    return !this.cards.hidden;
  }
}
