import { OVERTIME_AT, xpNeeded, type World } from '../sim/index.ts';
import { describeCard, formatTime, ICONS, WEAPON_NAMES } from './text.ts';
import { WEAPON_IDS, type WeaponId } from '../sim/index.ts';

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
  private readonly adapt = el('adapt');
  private readonly cardsTitle = el('cardsTitle');
  private readonly cardsHint = el('cardsHint');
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
    let worst = 0;
    let worstId: WeaponId = 'macrophage';
    for (const id of WEAPON_IDS) if (w.adapt[id] > worst) { worst = w.adapt[id]; worstId = id; }
    this.adapt.hidden = worst < 0.04;
    if (!this.adapt.hidden) this.adapt.textContent = `病原體正在適應「${WEAPON_NAMES[worstId]}」，傷害 -${Math.round(worst * 100)}%。換用或加入其他武器。`;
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
    if (w.choiceKind === 'opening') {
      this.cardsTitle.textContent = '選擇起始武器';
      this.cardsHint.textContent = '這是隊長的第一件武器，之後還會遇到更多。按 1、2、3 也可以。';
    } else if (w.choiceKind === 'proposal') {
      this.cardsTitle.textContent = '董事會提案';
      this.cardsHint.textContent = '每一項好處都有代價。可以婉拒。';
    } else {
      this.cardsTitle.textContent = '升級';
      this.cardsHint.textContent = '選擇一項。按 1、2、3 也可以。';
    }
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
