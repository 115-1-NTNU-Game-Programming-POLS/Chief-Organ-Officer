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
  baton: svg('<path d="M8 25 L22 9"/><path d="M20 7 L25 12"/><path d="M6 27 L9 24"/>'),
  flashlight: svg('<path d="M6 12 h9 l3 -3 v14 l-3 -3 h-9 z"/><path d="M22 12 l6 -3 M22 16 h7 M22 20 l6 3"/>'),
  siren: svg('<path d="M10 24 v-7 a6 6 0 0 1 12 0 v7 z"/><path d="M8 27 h16"/><path d="M16 5 v3 M6 9 l2 2 M26 9 l-2 2"/>'),
  net: svg('<path d="M5 8 L16 4 L27 8 L27 22 L16 28 L5 22 z"/><path d="M5 8 L27 22 M27 8 L5 22 M16 4 V28"/>'),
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
  baton: { title: '警棍', body: '自動揮擊最近敵人所在的扇形範圍，並將敵人擊退。' },
  flashlight: { title: '手電筒', body: '向遠處照射錐形光束並標記敵人。被標記的敵人受到的傷害增加。' },
  siren: { title: '警報器', body: '定時發出環狀音波，傷害周圍所有敵人並大幅擊退。' },
  net: { title: '電擊網', body: '將電擊網拋向敵群，網內敵人持續受傷並大幅減速。' },
  antibody: { title: '抗體', body: '發射會追蹤敵人的抗體，命中時留下標記。' },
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
  baton: WEAPONS.baton.title, flashlight: WEAPONS.flashlight.title, siren: WEAPONS.siren.title,
  net: WEAPONS.net.title, antibody: WEAPONS.antibody.title,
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
      return { title: '加班津貼', body: '立即獲得相當於 30% 升級所需的經驗。', tag: '補給', level: '', icon: ICONS.bonus!, tone: 'util' };
  }
}

export function formatTime(seconds: number): string {
  const s = Math.floor(seconds);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
