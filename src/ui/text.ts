import type { Card, PerkId, WeaponId, World } from '../sim/index.ts';

export interface CardView {
  title: string;
  tag: string;
  body: string;
  level: string;
  icon: string;
  tone: 'weapon' | 'perk' | 'util';
}

const stroke = 'fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"';
const svg = (inner: string): string => `<svg viewBox="0 0 32 32" width="34" height="34" ${stroke}>${inner}</svg>`;

export const ICONS: Record<string, string> = {
  macrophage: svg('<path d="M7 19 C3 14 7 8 12 9 C14 4 21 5 22 10 C28 10 29 18 24 21 C23 27 14 28 11 24 C9 24 8 22 7 19 z"/><circle cx="15" cy="16" r="3.2"/>'),
  complement: svg('<path d="M21 8 a9 9 0 1 0 0 16"/><circle cx="22" cy="7" r="1.8"/><circle cx="22" cy="25" r="1.8"/><circle cx="16" cy="16" r="2"/><path d="M26 13 h3 M26 16 h4 M26 19 h3"/>'),
  inflammation: svg('<path d="M16 4 C18 10 25 12 25 20 a9 9 0 0 1 -18 0 C7 15 11 13 12 9 C14 11 15 12 17 12 C17 9 15 7 16 4 z"/><path d="M16 27 c-3 0 -5 -2 -5 -5 c0 -3 3 -4 5 -8 c2 4 5 5 5 8 c0 3 -2 5 -5 5 z"/>'),
  nets: svg('<circle cx="16" cy="16" r="3.5"/><circle cx="16" cy="16" r="9"/><path d="M16 4 V28 M4 16 H28 M7.5 7.5 L24.5 24.5 M24.5 7.5 L7.5 24.5"/>'),
  antibody: svg('<path d="M16 28 V15"/><path d="M16 15 L8 6 M16 15 L24 6"/><circle cx="8" cy="5" r="2"/><circle cx="24" cy="5" r="2"/>'),
  speed: svg('<path d="M5 22 q5 -14 22 -12 q-4 6 -10 7 q-4 1 -6 5"/><path d="M5 27 h9"/>'),
  magnet: svg('<path d="M8 6 v10 a8 8 0 0 0 16 0 V6"/><path d="M8 11 h5 M19 11 h5"/>'),
  damage: svg('<path d="M16 4 l3 8 8 1 -6 6 2 9 -7 -4 -7 4 2 -9 -6 -6 8 -1 z"/>'),
  cooldown: svg('<circle cx="16" cy="17" r="10"/><path d="M16 11 v6 l4 3 M12 4 h8"/>'),
  area: svg('<circle cx="16" cy="16" r="4"/><circle cx="16" cy="16" r="11"/>'),
  maxhp: svg('<path d="M16 27 C4 19 5 8 12 8 c3 0 4 2 4 3 c0 -1 1 -3 4 -3 c7 0 8 11 -4 19z"/>'),
  xp: svg('<path d="M5 13 l11 -6 11 6 -11 6 z"/><path d="M10 17 v6 c3 3 9 3 12 0 v-6"/>'),
  regen: svg('<path d="M16 6 v20 M6 16 h20"/>'),
  mark: svg('<circle cx="16" cy="16" r="10"/><circle cx="16" cy="16" r="3"/><path d="M16 3 v5 M16 24 v5 M3 16 h5 M24 16 h5"/>'),
  heal: svg('<rect x="6" y="6" width="20" height="20" rx="4"/><path d="M16 11 v10 M11 16 h10"/>'),
  bonus: svg('<circle cx="16" cy="16" r="11"/><path d="M12 12 c1 -3 7 -3 8 0 c1 3 -8 3 -8 8 c0 3 7 3 8 0"/>'),
};

const WEAPONS: Record<WeaponId, { title: string; body: string }> = {
  macrophage: { title: '巨噬細胞', body: '伸出偽足橫掃最近敵人所在的扇形範圍，吞噬並推開病原體。' },
  complement: { title: '補體', body: '向前方錐形範圍噴出補體蛋白，附著並標記病原體。被標記的敵人受到的傷害增加。' },
  inflammation: { title: '發炎反應', body: '定時向四周擴散紅熱的炎症波，傷害周圍所有敵人並將其推開。' },
  nets: { title: '嗜中性球網', body: '拋出由 DNA 纖維織成的捕捉網，網內敵人持續受傷並大幅減速。' },
  antibody: { title: '抗體', body: '發射 Y 形抗體，會追蹤病原體，命中時留下標記。' },
};

const PERKS: Record<PerkId, { title: string; body: string }> = {
  speed: { title: '疾行訓練', body: '移動速度 +8%。' },
  magnet: { title: '磁吸腰帶', body: '經驗結晶的吸附範圍 +30%。' },
  damage: { title: '強化訓練', body: '所有武器傷害 +10%。' },
  cooldown: { title: '快速待命', body: '武器冷卻時間縮短 7%。' },
  area: { title: '擴大警戒', body: '武器範圍 +10%。' },
  maxhp: { title: '強健體魄', body: '最大生命 +15，並同時回復相同數值。' },
  xp: { title: '勤學好問', body: '獲得的經驗值 +12%。' },
  regen: { title: '新陳代謝', body: '每秒回復 0.35 點生命。' },
  mark: { title: '識別強化', body: '標記持續時間 +30%，標記增傷 +5%。' },
};

export const WEAPON_NAMES: Record<WeaponId, string> = {
  macrophage: WEAPONS.macrophage.title, complement: WEAPONS.complement.title, inflammation: WEAPONS.inflammation.title,
  nets: WEAPONS.nets.title, antibody: WEAPONS.antibody.title,
};

export function describeCard(card: Card, w: World): CardView {
  switch (card.kind) {
    case 'weapon': {
      const owned = w.weapons.find((x) => x.id === card.id);
      const t = WEAPONS[card.id];
      return {
        title: t.title,
        tag: card.isNew ? '新武器' : '武器升級',
        body: t.body,
        level: card.isNew ? 'Lv 1' : `Lv ${owned?.level ?? 1} → ${(owned?.level ?? 1) + 1}`,
        icon: ICONS[card.id]!,
        tone: 'weapon',
      };
    }
    case 'perk': {
      const t = PERKS[card.id];
      return { title: t.title, tag: '被動能力', body: t.body, level: `Lv ${w.perkLevels[card.id]} → ${w.perkLevels[card.id] + 1}`, icon: ICONS[card.id]!, tone: 'perk' };
    }
    case 'heal':
      return { title: '急救包', body: '立即回復 40 點生命。', tag: '補給', level: '', icon: ICONS.heal!, tone: 'util' };
    case 'bonus':
      return { title: '額外養分', body: '立即獲得相當於 30% 升級所需的經驗。', tag: '補給', level: '', icon: ICONS.bonus!, tone: 'util' };
  }
}

export function formatTime(seconds: number): string {
  const s = Math.floor(seconds);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
