import { MASTERY_STEP, masteryCost, masteryKind, masteryMax, type MasteryId } from '../sim/index.ts';
import type { MetaStore } from './meta.ts';

/** What a level of mastery is worth, and what the last level opens, written for the kind of skill it belongs to. */
function effect(id: MasteryId, level: number): string {
  const kind = masteryKind(id);
  const pct = (v: number): string => `${Math.round(v * 100)}%`;
  const room = level >= masteryMax(id) ? (id === 'cytokine' || id === 'cortisol' ? '，最高等級 +1' : '，每條路線多開放 1 級') : '';
  if (kind === 'weapon') return level === 0 ? '尚未精通' : `傷害 +${pct(MASTERY_STEP.weapon * level)}${room}`;
  if (kind === 'duty') return level === 0 ? '尚未精通' : `冷卻 -${pct(MASTERY_STEP.duty * level)}${room}`;
  return level === 0 ? '尚未精通' : `最高等級多開放 ${level} 級`;
}

function rule(id: MasteryId): string {
  const kind = masteryKind(id);
  if (kind === 'perk') return '每一級精通，讓這項被動能力在一局裡多升一級。';
  const gain = kind === 'weapon' ? `傷害 +${Math.round(MASTERY_STEP.weapon * 100)}%` : `冷卻 -${Math.round(MASTERY_STEP.duty * 100)}%`;
  return `每一級精通：${gain}。滿級時再多開放 1 級升級空間（${id === 'cytokine' || id === 'cortisol' ? '最高等級 +1' : '每條路線各多 1 級'}）。`;
}

/** The permanent mastery of one skill, bought with the crystals of the same wallet as the upgrades on the title screen. */
export function masteryBlock(store: MetaStore, id: MasteryId, inRun: boolean, onChange: () => void): HTMLElement {
  const level = store.mastery[id], max = masteryMax(id), full = level >= max;
  const cost = masteryCost(level), short = !full && store.crystals < cost;
  const box = document.createElement('div');
  box.className = 'tmastery';

  const head = document.createElement('div');
  head.className = 'tmasteryHead';
  head.innerHTML = `<h4>永久精通</h4><span class="mLv">Lv ${level}/${max}</span>`;

  const pips = document.createElement('span');
  pips.className = 'pips';
  pips.setAttribute('aria-hidden', 'true');
  pips.innerHTML = Array.from({ length: max }, (_, k) => `<i${k < level ? ' class="on"' : ''}></i>`).join('');

  const text = document.createElement('p');
  text.className = 'tmasteryRule';
  text.textContent = rule(id);

  const now = document.createElement('p');
  now.className = 'tmasteryNow';
  now.textContent = full ? effect(id, level) : `${effect(id, level)}　→　${effect(id, level + 1)}`;

  const buy = document.createElement('button');
  buy.type = 'button';
  buy.className = `metaCard tmasteryBuy ${full ? 'maxed' : short ? ' short' : 'ready'}`;
  buy.setAttribute('aria-disabled', String(full || short));
  buy.textContent = full ? '已滿級' : short ? `還差 ${cost - store.crystals} 點（養成點數 ${store.crystals}）` : `精通 ${cost} 點（養成點數 ${store.crystals}）`;
  buy.addEventListener('click', () => {
    if (store.buyMastery(id)) onChange();
  });

  box.append(head, pips, text, now, buy);
  if (inRun) {
    const note = document.createElement('p');
    note.className = 'tmasteryNote';
    note.textContent = '本局已經開始，精通從下一局生效。';
    box.append(note);
  }
  return box;
}
