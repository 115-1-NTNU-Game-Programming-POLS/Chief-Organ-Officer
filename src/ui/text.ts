import { ADRENALINE_TRIGGER, BACKLASH_EVERY, CHARACTER_DEFS, MT_BOOST, BILE_WARNING, BLAST_WARNING, CAUSE, DECLINE_HEAL, CAUSE_COUNT, COUNTER, DECISION_DEF, FLOW_DURATION, FLOW_SPEED, GAS_WARNING, MEAL_DURATION, type Card, type CharacterId, type DecisionId, type DutyId, type PerkId, type WeaponId, type World } from '../sim/index.ts';

export interface CardView {
  title: string;
  tag: string;
  body: string;
  level: string;
  icon: string;
  tone: 'weapon' | 'perk' | 'util' | 'risk';
  /** One sentence of health knowledge, shown on life decisions. */
  fact?: string;
}

const stroke = 'fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"';
const svg = (inner: string): string => `<svg viewBox="0 0 32 32" width="34" height="34" ${stroke}>${inner}</svg>`;

const bigSvg = (inner: string): string => `<svg viewBox="0 0 48 64" width="54" height="72" ${stroke}>${inner}</svg>`;
const CHARACTER_ICONS: Record<string, string> = {
  kinesin: bigSvg('<circle cx="24" cy="12" r="9"/><path d="M24 21 V40"/><path d="M24 40 L15 54 M24 40 L33 54"/><ellipse cx="13" cy="57" rx="6" ry="3.5"/><ellipse cx="35" cy="57" rx="6" ry="3.5"/><path d="M20 27 h8 M20 33 h8"/>'),
  dynein: bigSvg('<circle cx="24" cy="14" r="8"/><path d="M24 22 V42"/><path d="M24 42 L12 54 M24 42 L36 54"/><ellipse cx="11" cy="57" rx="7" ry="4"/><ellipse cx="37" cy="57" rx="7" ry="4"/><ellipse cx="11" cy="57" rx="2.5" ry="1.4"/><ellipse cx="37" cy="57" rx="2.5" ry="1.4"/><path d="M16 30 h16"/>'),
};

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
  summon: svg('<circle cx="16" cy="16" r="4"/><circle cx="7" cy="9" r="2.6"/><circle cx="25" cy="9" r="2.6"/><circle cx="16" cy="27" r="2.6"/><path d="M13 13 L9 10 M19 13 L23 10 M16 20 V24"/>'),
  plug: svg('<ellipse cx="16" cy="16" rx="12" ry="9"/><ellipse cx="11" cy="14" rx="3.5" ry="2.4"/><ellipse cx="20" cy="18" rx="3.5" ry="2.4"/><ellipse cx="19" cy="12" rx="2.2" ry="1.6"/>'),
  fever: svg('<path d="M13 18 V7 a3 3 0 0 1 6 0 V18 a5 5 0 1 1 -6 0 z"/><path d="M16 12 V22"/><circle cx="16" cy="23" r="1.6"/>'),
  cough: svg('<circle cx="8" cy="16" r="2.6"/><path d="M13 16 H17"/><path d="M19 9 a9 9 0 0 1 0 14"/><path d="M24 5 a15 15 0 0 1 0 22"/>'),
  adrenaline: svg('<path d="M18 3 L8 18 H15 L13 29 L24 13 H17 z"/>'),
  present: svg('<path d="M16 16 L16 4 M16 16 L26 22 M16 16 L6 22"/><circle cx="16" cy="16" r="3"/><circle cx="16" cy="4" r="2"/><circle cx="26" cy="22" r="2"/><circle cx="6" cy="22" r="2"/>'),
  cytokine: svg('<path d="M9 21 a6 6 0 0 1 1 -11 a7 7 0 0 1 13 2 a5 5 0 0 1 0 9 z"/><path d="M17 13 l-4 6 h5 l-3 6"/>'),
  cortisol: svg('<path d="M16 4 C21 11 25 15 25 20 a9 9 0 0 1 -18 0 C7 15 11 11 16 4 z"/><path d="M12 20 a4 4 0 0 0 4 4"/>'),
  decline: svg('<circle cx="16" cy="16" r="11"/><path d="M10 10 L22 22"/>'),
  cup: svg('<path d="M7 11 h16 v7 a7 7 0 0 1 -7 7 h-2 a7 7 0 0 1 -7 -7 z"/><path d="M23 13 h2 a3 3 0 0 1 0 6 h-2 M12 4 v3 M17 4 v3"/>'),
  moon: svg('<path d="M22 5 a11 11 0 1 0 5 17 a9 9 0 0 1 -5 -17 z"/>'),
  pill: svg('<rect x="4" y="11" width="24" height="10" rx="5" transform="rotate(-35 16 16)"/><path d="M12 12 l8 8" />'),
  chat: svg('<path d="M5 8 h22 v13 h-12 l-6 5 v-5 h-4 z"/><path d="M10 13 h12 M10 17 h8"/>'),
  walk: svg('<circle cx="17" cy="6" r="2.5"/><path d="M16 10 l-3 7 4 3 -2 7 M16 10 l5 5 M13 17 l-5 2"/>'),
  doctor: svg('<path d="M9 5 v9 a6 6 0 0 0 12 0 V5 M9 5 h-2 M21 5 h2"/><path d="M15 20 v3 a4 4 0 0 0 8 0 v-3"/><circle cx="23" cy="19" r="2"/>'),
  bed: svg('<path d="M4 25 V8 M4 19 h24 v6 M4 19 v-3 h10 a4 4 0 0 1 4 3"/><circle cx="9" cy="13" r="2.5"/>'),
  drop: svg('<path d="M16 5 C21 12 24 16 24 20 a8 8 0 0 1 -16 0 C8 16 11 12 16 5 z"/><path d="M13 21 h6 M16 18 v6"/>'),
};

const WEAPONS: Record<WeaponId, { title: string; body: string }> = {
  macrophage: { title: '巨噬細胞', body: '伸出偽足橫掃最近敵人所在的扇形範圍，吞噬並推開病原體。' },
  complement: { title: '補體', body: '朝最近的敵人噴出錐形的補體蛋白，附著並標記病原體。被標記的敵人受到的傷害增加。' },
  inflammation: { title: '發炎反應', body: '定時向四周擴散紅熱的炎症波，傷害周圍所有敵人並將其推開。' },
  nets: { title: '嗜中性球網', body: '拋出由 DNA 纖維織成的捕捉網，網內敵人持續受傷並大幅減速。' },
  antibody: { title: '抗體', body: '發射 Y 形抗體，會飛向附近的敵人，命中時留下標記。' },
  cytokine: { title: '細胞激素風暴', body: '每輪先對大範圍內的敵人持續造成傷害，之後進入發炎副作用：你變慢並持續損失 ATP。等級越高，風暴與副作用都越強。' },
  cortisol: { title: '皮質醇', body: '定時對大範圍內的敵人爆發壓力反應。你短暫加速並增傷，但免疫抑制從爆發當下就開始、持續得更久：標記失效，其他武器變慢。等級越高，兩邊都越強。' },
};

interface DecisionText { title: string; body: string; fact: string; icon: string; /** Replaces the cost line when the debt number alone would mislead. */ cost?: string }

const DECISION_TEXT: Record<DecisionId, DecisionText> = {
  electrolyte: { title: '口服電解質液', body: '立即回復 40% ATP，並清除發炎副作用。', fact: '脫水時口服電解質液比運動飲料合適；有脫水徵兆、血便、高燒，或腹瀉超過 2 天（兒童 1 天）要就醫。', icon: 'drop' },
  walk: { title: '起身走走', body: '透支 -1，但 3 秒內武器與勤務都停止出手。', fact: '規律運動有助於心理健康與睡眠。', icon: 'walk' },
  sickleave: { title: '請假在家休息', body: '回復 30% ATP，之後 60 秒內受到的傷害 -20%。', fact: '感冒通常 1 到 2 週內自己好轉，期間多休息、多喝水。', icon: 'bed' },
  doctor: { title: '看醫生，不要求抗生素', body: '標記持續時間 +50%；若沒有抗體，獲得抗體 1 級。', fact: '抗生素只對細菌有效，對感冒病毒無效。抗體是身體自己製造的蛋白質，不是藥。', icon: 'doctor' },
  friend: { title: '找朋友聊聊', body: '透支 -1，回復 20% ATP，並解除免疫抑制與發炎副作用。', fact: '情緒低落時可以找朋友聊，或找諮商、打 1925 安心專線（24 小時免付費）；有立即危險請打 119 或 110。', icon: 'chat' },
  coffee: { title: '午後咖啡', body: '25 秒內敵人的移動速度降為 20%，仍會靠近，碰到仍會受傷。', fact: '咖啡因讓人暫時比較不睏，但不能取代睡眠。', icon: 'cup' },
  pushthrough: { title: '硬撐不休息', body: '90 秒內所有傷害 +40%，但抗體與發炎反應的冷卻延長 50%。', fact: '感冒主要靠休息與補水，硬撐不會好得比較快。', icon: 'bed' },
  leftover: { title: '吃室友剩的抗生素', body: '立刻清除場上所有機會菌；之後出現的機會菌血量 +50%。', fact: '抗生素只對細菌有效；別人的剩藥不一定對你的病，亂吃可能拉肚子，也會讓細菌更容易產生抗藥性。', icon: 'pill' },
  allnighter: { title: '熬夜再衝一波', body: '40 秒內獲得的經驗加倍。', fact: '睡眠不足會讓學習、專心和反應都變差，也更容易出現人為失誤。', icon: 'moon' },
  cytokine: { title: '細胞激素風暴', body: '獲得強力武器：大範圍持續傷害，但每輪之後有發炎副作用，等級越高越重。', fact: '免疫反應過頭時，大量釋放的細胞激素可能連自己的組織一起傷到。', icon: 'cytokine' },
  cortisol: { title: '皮質醇', body: '獲得強力武器：定時大範圍爆發，但爆發時就會進入免疫抑制期，讓標記失效、其他武器變慢。', fact: '短暫的壓力反應讓身體進入戒備；壓力長期不退，免疫功能會下降。', icon: 'cortisol' },
  triple: { title: '通宵三倍火力', body: '60 秒內所有傷害 ×3；結束時額外來襲一波後遺症，原本每 90 秒的反撲照常。', fact: '睡眠不足會讓學習、專心和反應都變差，也更容易出現人為失誤。', icon: 'moon' },
  rollover: { title: '借新還舊', body: '取消下一次反撲，但透支變成 1.5 倍（無條件進位）。', fact: '', icon: 'pill', cost: '透支 ×1.5' },
};

const TIER_NAMES = ['一般', '重大', '極端'] as const;

const DUTIES: Record<DutyId, { title: string; body: string }> = {
  summon: { title: '細胞激素召援', body: '細胞激素是免疫細胞求援的訊號。定時召來白血球協防約 10 秒，自動追擊附近的病原體。' },
  plug: { title: '血小板栓', body: '血小板會聚集成團堵住傷口。定時在前進方向設一道短暫的屏障，敵人無法穿過。' },
  present: { title: '抗原呈現', body: '樹突細胞把病原體的特徵展示給其他免疫細胞。定時標記附近所有敵人。' },
  fever: { title: '發燒', body: '體溫升高可能讓部分病原體較難繁殖。定時讓附近所有敵人減速數秒。' },
  cough: { title: '咳嗽反射', body: '咳嗽能把呼吸道裡的異物排出去。定時向外噴出一股氣流，推開並擊傷附近的敵人。' },
  adrenaline: { title: '腎上腺素', body: `遇到威脅時腎上腺素讓心跳與呼吸加快，身體進入戒備。${ADRENALINE_TRIGGER.radius} 公尺內有 ${ADRENALINE_TRIGGER.count} 隻以上敵人時自動施放：加速數秒，其中一小段時間無敵，施放後要等冷卻。` },
};

/** Banner text for each gut event, in the order of `TERRAIN_KINDS`. */
export const TERRAIN_LINES = [
  `用餐時間：食物抵達腸道，經驗值加倍 ${MEAL_DURATION} 秒，周圍多了一圈經驗結晶。`,
  `腸液湧動：腸壁變得滑溜，移動速度 +${Math.round((FLOW_SPEED - 1) * 100)}%，持續 ${FLOW_DURATION} 秒。`,
  `膽汁湧出：地上出現膽汁池，${BILE_WARNING} 秒後生效，你與敵人踩進去都會受傷。`,
  `發酵產氣：腸內菌群大量發酵，${GAS_WARNING} 秒後一波敵人湧入，準備好走位。`,
] as const;

/** Lines for the leftover-medicine boss, adapted from the predecessor's chapter design. */
export const BOSS_LINES = {
  intro: '阿剩：「上次你室友吃三天就好了，剩的還很新喔！」',
  guards: '阿剩：「怎麼打不掉？」（病毒要先被標記，才會受到大部分武器的傷害）',
  down: '阿剩改行，當了藥品回收站站長：「醫生開的抗生素是針對細菌感染的，照指示吃完是對的，別人的藥不要吃；我只是賣錯了地方。」',
} as const;

export const DUTY_NAMES = Object.fromEntries(Object.entries(DUTIES).map(([id, d]) => [id, d.title])) as Record<DutyId, string>;

const PERKS: Record<PerkId, { title: string; body: string }> = {
  speed: { title: '循環加速', body: '移動速度 +8%。' },
  magnet: { title: '趨化因子', body: '經驗結晶的吸附範圍 +30%。' },
  damage: { title: '免疫記憶', body: '所有武器傷害 +10%。遊戲簡化：真實的免疫記憶只對曾遇過的病原體有效。' },
  cooldown: { title: '神經反射', body: '武器冷卻時間縮短 7%。' },
  area: { title: '淋巴巡航', body: '武器範圍 +10%。' },
  maxhp: { title: '強健體魄', body: '最大 ATP +15，並同時回復相同數值。' },
  xp: { title: '胸腺教育', body: '獲得的經驗值 +12%。' },
  regen: { title: '新陳代謝', body: '每秒回復 0.35 點 ATP。' },
  mark: { title: '識別強化', body: '標記持續時間 +30%，標記增傷 +5%。' },
};

export interface BuildItem {
  icon: string;
  name: string;
  level: number;
  body: string;
  kind: 'weapon' | 'duty' | 'perk';
}

/** Everything the captain carries, for the pause screen: weapons, duties, then passive perks. */
export function buildSummary(w: World): BuildItem[] {
  const items: BuildItem[] = [];
  for (const x of w.weapons) items.push({ icon: ICONS[x.id] ?? '', name: WEAPONS[x.id].title, level: x.level, body: WEAPONS[x.id].body, kind: 'weapon' });
  for (const x of w.duties) items.push({ icon: ICONS[x.id] ?? '', name: DUTIES[x.id].title, level: x.level, body: DUTIES[x.id].body, kind: 'duty' });
  for (const [id, lv] of Object.entries(w.perkLevels)) {
    const p = PERKS[id as PerkId];
    if (p && lv > 0) items.push({ icon: ICONS[id] ?? '', name: p.title, level: lv, body: `每級：${p.body}`, kind: 'perk' });
  }
  return items;
}

export const WEAPON_NAMES: Record<WeaponId, string> = {
  macrophage: WEAPONS.macrophage.title, complement: WEAPONS.complement.title, inflammation: WEAPONS.inflammation.title,
  nets: WEAPONS.nets.title, antibody: WEAPONS.antibody.title, cytokine: WEAPONS.cytokine.title, cortisol: WEAPONS.cortisol.title,
};

const CAUSE_NAMES = ['剩藥推銷員', '傳單手', '機會菌', '感冒病毒', '後遺症', '阿剩', '飛沫帶原者', '菌落', '飛沫', '阿剩的清潔炸彈', '膽汁池'];

/** Fixed advice for causes where the counter table says nothing useful; the rest is built from `COUNTER`. */
const CAUSE_TIPS: Record<number, string> = {
  3: '感冒病毒對大部分武器免疫，要先被補體、抗體或抗原呈現標記，標記期間才會受到一般傷害。',
  4: '後遺症是透支引來的。少選會增加透支的生活抉擇；粒線體、起身走走與找朋友聊聊都能降低透支。',
  5: '阿剩的身體撞上去很痛，與他保持距離，專心躲預警圈。',
  6: '飛沫帶原者會保持距離吐飛沫，優先清掉它。',
  [CAUSE.Droplet]: '飛沫瞄準發射當下的位置，橫向移動就能躲開；直線後退通常躲不掉。',
  [CAUSE.Bomb]: `預警圈亮起 ${BLAST_WARNING} 秒後爆炸，只有圈內會受傷，看到圈就走出去。`,
  [CAUSE.Bile]: `膽汁池會在出現 ${BILE_WARNING} 秒後生效，預警期間就要走出去；敵人踩進去也會受傷，可以把敵人引進去。`,
};

export interface Investigation {
  last: string;
  main: string;
  tip: string;
}

/** The fall report's findings: what landed the last hit, what cost the most hit points, and what to try next. */
export function investigate(w: World): Investigation {
  let top = -1, total = 0;
  for (let c = 0; c < CAUSE_COUNT; c++) {
    total += w.hurtBy[c]!;
    if (top < 0 || w.hurtBy[c]! > w.hurtBy[top]!) top = c;
  }
  if (total <= 0 || top < 0) return { last: '', main: '沒有留下明確的受傷紀錄。', tip: '' };
  const share = Math.round((w.hurtBy[top]! / total) * 100);
  const counters = Object.entries(COUNTER[top] ?? {}).filter(([, k]) => (k ?? 1) > 1).map(([id]) => WEAPON_NAMES[id as WeaponId]);
  const tip = CAUSE_TIPS[top] ?? (counters.length > 0 ? `${CAUSE_NAMES[top]}怕 ${counters.join('、')}，下一局可以優先選擇或升級它們。` : '');
  return {
    last: w.lastCause >= 0 ? `最後一擊：${CAUSE_NAMES[w.lastCause]}` : '',
    main: `受傷最多：${CAUSE_NAMES[top]}（${share}%）${w.debt > 0 ? `　倒下時透支 ${w.debt}` : ''}`,
    tip: tip ? `建議：${tip}` : '',
  };
}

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
    case 'duty': {
      const owned = w.duties.find((x) => x.id === card.id);
      const t = DUTIES[card.id];
      return {
        title: t.title,
        tag: card.isNew ? '新勤務' : '勤務升級',
        body: t.body,
        level: card.isNew ? 'Lv 1' : `Lv ${owned?.level ?? 1} → ${(owned?.level ?? 1) + 1}`,
        icon: ICONS[card.id]!,
        tone: 'weapon',
      };
    }
    case 'decision': {
      const d = DECISION_DEF[card.id], t = DECISION_TEXT[card.id];
      const cost = t.cost ?? (d.debt > 0 ? `透支 +${d.debt}` : d.debt < 0 ? `透支 ${d.debt}` : '不增加透支');
      return {
        title: t.title,
        tag: `${TIER_NAMES[d.tier]}${d.field ? '・擅長' : ''}`,
        body: t.body,
        level: cost,
        icon: ICONS[t.icon]!,
        tone: d.debt > 0 || t.cost ? 'risk' : 'util',
        fact: t.fact,
      };
    }
    case 'decline':
      return { title: '婉拒', body: `不做任何決定，深呼吸一下，回復 ${Math.round(DECLINE_HEAL * 100)}% ATP。`, tag: '不選', level: '', icon: ICONS.decline!, tone: 'util' };
    case 'heal':
      return { title: '急救包', body: '立即回復 40 點 ATP。', tag: '補給', level: '', icon: ICONS.heal!, tone: 'util' };
    case 'bonus':
      return { title: '額外養分', body: '立即獲得相當於 30% 升級所需的經驗。', tag: '補給', level: '', icon: ICONS.bonus!, tone: 'util' };
  }
}

/** The first hint of a run: what the lanes on the floor do for this character. */
export function trackLine(id: CharacterId): string {
  const way = CHARACTER_DEFS[id].track > 0 ? '往細胞外圍' : '往細胞中心';
  return `地上發亮的細線是微管軌道。沿著軌道${way}走，移動 +${Math.round((MT_BOOST - 1) * 100)}%。`;
}

const delta = (m: number): string => {
  const p = Math.round((m - 1) * 100);
  return p >= 0 ? `+${p}%` : `${p}%`;
};

/** The numbers come from `CHARACTER_DEFS`, so the card cannot drift from the simulation. */
export function characterView(id: CharacterId): { name: string; latin: string; blurb: string; traits: string[]; icon: string } {
  const d = CHARACTER_DEFS[id];
  if (id === 'dynein') {
    return {
      name: '動力蛋白', latin: 'Dynein', blurb: '沿微管朝細胞中心走，把貨往內拉。',
      traits: [`移動 ${delta(d.speed)}`, `ATP 上限 ${delta(d.hp)}`, `拾取範圍 ${delta(d.magnet)}`], icon: CHARACTER_ICONS.dynein!,
    };
  }
  return {
    name: '驅動蛋白', latin: 'Kinesin', blurb: '沿微管朝細胞外圍走，把貨往外送。',
    traits: [`移動 ${delta(d.speed)}`, `ATP 上限 ${delta(d.hp)}`, `武器擊退 ${delta(d.knock)}`], icon: CHARACTER_ICONS.kinesin!,
  };
}

export function formatTime(seconds: number): string {
  const s = Math.floor(seconds);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
