import { EnemyPortrait } from '../render/enemy-portrait.ts';
import { EnemyType, INFECTION_MIX, isBossType, type BossKind, type EnemyTypeId } from '../sim/index.ts';
import { BOSS_FIRST_HP, BOSS_GUIDES, BOSS_REWARD, ENEMY_CATALOG, laterBossHp } from './enemydata.ts';

const KIND_OF: Partial<Record<number, BossKind>> = { [EnemyType.Boss]: 'virus', [EnemyType.Prion]: 'prion', [EnemyType.Fission]: 'fission' };

type Entry = (typeof ENEMY_CATALOG)[number];
const NUMBER = new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 2 });

function element<K extends keyof HTMLElementTagNameMap>(tag: K, css = '', label?: string): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (css) el.className = css;
  if (label !== undefined) el.textContent = label;
  return el;
}

function stats(entry: Entry): HTMLElement {
  const { hp, contact, speed, radius, xp } = entry.stats;
  const section = element('section', 'enemy-stats');
  const list = element('dl', 'enemy-stat-grid');
  for (const [label, value, unit] of [
    ['生命', hp, ''], ['接觸傷害', contact, 'ATP'], ['移速', speed, '公尺／秒'], ['碰撞半徑', radius, '公尺'], ['經驗', xp, 'XP'],
  ] as const) {
    const cell = element('div');
    const readout = element('dd', '', NUMBER.format(value));
    if (unit) readout.append(element('small', '', unit));
    cell.append(element('dt', '', label), readout);
    list.append(cell);
  }
  const note = entry.id === EnemyType.Boss
    ? '生命、移速與接觸傷害隨出戰時間成長。首次登場有 ' + NUMBER.format(BOSS_FIRST_HP) + ' 點生命。'
    : entry.id === EnemyType.Fission
      ? '生命、移速與接觸傷害隨出戰時間成長。最早在第二隻 Boss 時登場，約有 ' + NUMBER.format(laterBossHp(entry.id)) + ' 點生命。每次分裂後，各隻的生命都重設為分裂前最大生命的一半，整場需要打倒的總生命約為 ' + NUMBER.format(laterBossHp(entry.id) * 2) + ' 點。'
      : isBossType(entry.id)
        ? '生命、移速與接觸傷害隨出戰時間成長。最早在第二隻 Boss 時登場，約有 ' + NUMBER.format(laterBossHp(entry.id)) + ' 點生命。'
        : '生命、移速與接觸傷害會隨出戰時間成長。';
  section.append(element('h4', '', '基礎數值'), list, element('p', 'enemy-stat-note', note));
  return section;
}

function bossStages(kind: BossKind): HTMLElement {
  const section = element('section', 'enemy-boss-guide');
  const stages = element('ol', 'enemy-phases');
  for (const [i, phase] of BOSS_GUIDES[kind].entries()) {
    const stage = element('li');
    const number = element('span', 'enemy-phase-step', String(i + 1));
    number.setAttribute('aria-hidden', 'true');
    const detail = element('div');
    detail.append(element('b', '', phase.name), element('small', '', phase.health), element('p', '', phase.behavior));
    stage.append(number, detail);
    stages.append(stage);
  }
  section.append(element('h4', '', 'Boss 階段'), stages, element('p', 'enemy-tactic', BOSS_REWARD));
  return section;
}

function tactics(entry: Entry): HTMLElement {
  const columns = element('div', 'enemy-tactics');
  const behavior = element('section');
  behavior.append(
    element('h4', '', '攻擊與行為'),
    element('p', '', entry.behavior),
    element('h4', '', '應對方式'),
    element('p', 'enemy-tactic', entry.advice),
  );
  const matchups = element('section');
  matchups.append(element('h4', '', '武器傷害倍率'));
  if (entry.matchups.length === 0) {
    matchups.append(element('p', '', '各武器的基礎傷害倍率皆為 ×1。'));
  } else {
    const list = element('ul', 'enemy-matchups');
    for (const counter of entry.matchups) {
      const row = element('li');
      const head = element('div', 'matchup-head');
      head.append(element('span', '', counter.name), element('b', counter.multiplier < 1 ? 'resisted' : 'effective', '×' + NUMBER.format(counter.multiplier)));
      row.append(head);
      if (counter.fact) row.append(element('small', 'matchup-fact', counter.fact));
      list.append(row);
    }
    matchups.append(list);
  }
  columns.append(behavior, matchups);
  return columns;
}

const GROUP_LABEL = { bacterial: `細菌類，細菌感染時更常見，且早 ${INFECTION_MIX.shift} 秒登場`, viral: `病毒類，病毒感染時更常見，且早 ${INFECTION_MIX.shift} 秒登場`, neutral: '不屬於細菌或病毒，與感染類型無關' } as const;
const BOSS_GROUP_LABEL = { bacterial: '細菌類，出場與生命不受感染類型影響', viral: '病毒類，出場時間不受感染類型影響', neutral: '不屬於細菌或病毒，與感染類型無關' } as const;

/** Bosses come on their own clock, so an infection makes none of them more common, whatever group it belongs to. */
const groupLabel = (id: number, group: keyof typeof GROUP_LABEL): string => (isBossType(id) ? BOSS_GROUP_LABEL : GROUP_LABEL)[group];

export class BestiaryView {
  private readonly list: HTMLElement;
  private readonly panel: HTMLElement;
  private readonly canvas = element('canvas', 'enemy-portrait');
  private portrait?: EnemyPortrait;
  private portraitUnavailable = false;
  private selected = ENEMY_CATALOG[0]!.id;

  constructor(list: HTMLElement, panel: HTMLElement) {
    this.list = list;
    this.panel = panel;
    this.canvas.setAttribute('aria-hidden', 'true');
    for (const [index, entry] of ENEMY_CATALOG.entries()) {
      const button = element('button', 'enemy-choice');
      button.type = 'button';
      button.id = 'enemy-entry-' + entry.id;
      button.style.setProperty('--enemy-tint', entry.color);
      button.setAttribute('role', 'tab');
      button.setAttribute('aria-controls', panel.id);
      const words = element('span');
      words.append(element('b', '', entry.name), element('small', '', entry.role));
      button.append(words, element('span', 'enemy-choice-time', entry.encounter));
      button.addEventListener('click', () => this.select(entry.id));
      button.addEventListener('keydown', (event) => {
        let next: number;
        if (event.key === 'ArrowDown' || event.key === 'ArrowRight') next = (index + 1) % ENEMY_CATALOG.length;
        else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') next = (index + ENEMY_CATALOG.length - 1) % ENEMY_CATALOG.length;
        else if (event.key === 'Home') next = 0;
        else if (event.key === 'End') next = ENEMY_CATALOG.length - 1;
        else return;
        event.preventDefault();
        const choice = ENEMY_CATALOG[next]!.id;
        this.select(choice);
        this.activeButton()?.focus();
      });
      this.list.append(button);
    }
  }

  show(): void {
    this.select(this.selected);
    this.activeButton()?.focus();
  }

  private activeButton(): HTMLElement | null {
    return this.list.querySelector('[aria-selected="true"]');
  }

  private select(id: EnemyTypeId): void {
    this.selected = id;
    const entry = ENEMY_CATALOG.find((item) => item.id === id)!;
    const idOfTab = 'enemy-entry-' + id;
    this.panel.setAttribute('aria-labelledby', idOfTab);
    for (const button of this.list.querySelectorAll<HTMLButtonElement>('.enemy-choice')) {
      const isSelected = button.id === idOfTab;
      button.setAttribute('aria-selected', String(isSelected));
      button.tabIndex = isSelected ? 0 : -1;
    }

    const hero = element('header', 'enemy-hero');
    const heading = element('div', 'enemy-heading');
    heading.append(element('p', 'enemy-role', entry.role), element('h3', '', entry.name));
    heading.append(element('p', 'enemy-encounter', (id === EnemyType.Collector ? '出現條件　' + entry.encounter : '登場　' + entry.encounter) + '　' + groupLabel(id, entry.stats.group)));
    hero.style.setProperty('--enemy-tint', entry.color);
    hero.append(heading, this.canvas);

    this.panel.replaceChildren(hero, stats(entry));
    const kind = KIND_OF[id];
    if (kind) this.panel.append(bossStages(kind));
    this.panel.append(tactics(entry));
    this.panel.scrollTop = 0;
    if (this.portraitUnavailable) return;
    try {
      this.portrait ??= new EnemyPortrait(this.canvas);
      this.portrait.show(id);
    } catch {
      this.portraitUnavailable = true;
      this.canvas.hidden = true;
    }
  }
}
