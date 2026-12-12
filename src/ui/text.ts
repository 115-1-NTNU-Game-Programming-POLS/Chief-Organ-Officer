import { INFECTION_MIX, masteryRoom, SPEC, ENEMY_DEFS, EnemyType, isBossType, FISSION, PRION, type BossKind, type InfectionId, CHAPERONE_REFOLD, CLATHRIN_COAT_SLOW, ORBIT_SHOVE, isStrong, MAX_WEAPONS, weaponSlotsUsed, ADRENALINE_TRIGGER, MACROPHAGE_NOVA, MACROPHAGE_SHOVE, PEROXISOME_HEAL, PROTEASOME_MARKED, protonpump, PUMP_BURST, PUMP_SLOW, CLEAR_RADIUS, IRON_LOCK_DAMAGE, LOAN_EFFECT, LOAN_EXTEND, OVERDRIVE_DAMAGE, SURGE_XP, LOAN_REFUND, LOAN_SIZES, CHARACTER_DEFS, CORTEX_GUARD, ER_XP_BONUS, LANDMARK_HEAL, REGION, MT_BOOST, BILE_WARNING, BLAST_WARNING, CAUSE, DECLINE_HEAL, CAUSE_COUNT, COUNTER, DECISION_DEF, FLOW_DURATION, FLOW_SPEED, GAS_WARNING, ADVANCE_AT, ADVANCE_DEF, MAX_MODS_PER_DUTY, MAX_MODS_PER_WEAPON, MEAL_DURATION, MODS, DUTY_MODS, hasDutyMod, hasMod, modCount, type AdvanceId, type BaseWeaponId, type Card, type CharacterId, type FamilyId, type DecisionId, type DutyId, type DutyModId, type ModDef, type ModId, type PerkId, type Steps, type TrackKey, type WeaponId, type World, DUTY_TRACKS, WEAPON_TRACKS, adrenaline, antibody, chaperone, clathrin, complement, cough, fever, gbp, inflammation, macrophage, nets, peroxisome, plug, present, proteasome, stepsOf, summon, tetherin } from '../sim/index.ts';

export interface CardView {
  title: string;
  tag: string;
  body: string;
  level: string;
  icon: string;
  tone: 'weapon' | 'perk' | 'util' | 'risk';
  /** The cell biology behind the card, shown on its own background so it is not mistaken for a rule. */
  fact?: string;
}

/** A line of dialogue: what it means for play, and the cell biology behind it. Each part gets its own background. */
export interface Line {
  rule?: string;
  fact?: string;
}

const stroke = 'fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"';
const svg = (inner: string): string => `<svg viewBox="0 0 32 32" width="34" height="34" ${stroke}>${inner}</svg>`;

const bigSvg = (inner: string): string => `<svg viewBox="0 0 48 64" width="54" height="72" ${stroke}>${inner}</svg>`;
const CHARACTER_ICONS: Record<string, string> = {
  kinesin: bigSvg('<circle cx="24" cy="19" r="15"/><path d="M24 34 V46"/><path d="M24 46 L16 55 M24 46 L32 55"/><ellipse cx="14" cy="58" rx="6" ry="3.5"/><ellipse cx="34" cy="58" rx="6" ry="3.5"/>'),
  rnap: bigSvg('<path d="M3 52 H45"/><ellipse cx="24" cy="38" rx="15" ry="11"/><path d="M24 27 q-5 -7 3 -12 q8 -5 4 -12"/><circle cx="24" cy="38" r="4"/>'),
  dnap: bigSvg('<path d="M3 46 H45 M3 56 H45"/><ellipse cx="24" cy="36" rx="15" ry="11"/><circle cx="24" cy="51" r="13"/><circle cx="24" cy="51" r="6"/>'),
  dynein: bigSvg('<circle cx="24" cy="19" r="15"/><path d="M24 34 V46"/><path d="M24 46 L13 54 M24 46 L35 54"/><ellipse cx="11" cy="57" rx="7" ry="4"/><ellipse cx="37" cy="57" rx="7" ry="4"/><ellipse cx="11" cy="57" rx="2.5" ry="1.4"/><ellipse cx="37" cy="57" rx="2.5" ry="1.4"/>'),
};

export const ICONS: Record<string, string> = {
  macrophage: svg('<circle cx="16" cy="16" r="11"/><circle cx="12" cy="13" r="1.8"/><circle cx="20" cy="12" r="1.8"/><circle cx="15" cy="20" r="1.8"/><circle cx="21" cy="19" r="1.3"/>'),
  complement: svg('<circle cx="8" cy="16" r="4.5"/><path d="M12.5 16 H16"/><circle cx="20" cy="16" r="1.6"/><circle cx="24" cy="11" r="1.6"/><circle cx="24" cy="21" r="1.6"/><circle cx="27" cy="16" r="1.6"/>'),
  inflammation: svg('<circle cx="16" cy="16" r="3"/><path d="M9 9 a10 10 0 0 0 0 14 M23 9 a10 10 0 0 1 0 14"/><path d="M4.5 5.5 a16 16 0 0 0 0 21 M27.5 5.5 a16 16 0 0 1 0 21"/>'),
  nets: svg('<circle cx="16" cy="16" r="12"/><circle cx="16" cy="16" r="8" stroke-dasharray="3 3"/><circle cx="14" cy="15" r="1.5"/><circle cx="19" cy="17.5" r="1.5"/>'),
  antibody: svg('<circle cx="23" cy="9" r="4.2"/><circle cx="15" cy="16" r="3.2"/><circle cx="9" cy="22" r="2.4"/><circle cx="5" cy="27" r="1.6"/><path d="M20 12 L17.5 14 M12.6 18.6 L10.8 20.2"/>'),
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
  plug: svg('<circle cx="16" cy="16" r="11"/><path d="M7 10 L25 22 M7 22 L25 10 M5 16 H27"/>'),
  fever: svg('<circle cx="7" cy="16" r="3"/><path d="M13 10 a8 8 0 0 1 0 12 M18 6 a14 14 0 0 1 0 20 M23 3 a20 20 0 0 1 0 26"/>'),
  cough: svg('<path d="M3 23 H11 M21 23 H29"/><path d="M11 23 a5 5 0 0 1 10 0"/><circle cx="16" cy="13" r="1.4"/><circle cx="10.5" cy="9" r="1.2"/><circle cx="21.5" cy="9" r="1.2"/><circle cx="16" cy="5.5" r="1.2"/>'),
  adrenaline: svg('<ellipse cx="16" cy="16" rx="12" ry="8"/><path d="M8 16 q2 -5 4 0 t4 0 t4 0 t4 0"/>'),
  chaperone: svg('<path d="M16 3 L27 8 V17 Q27 25 16 29 Q5 25 5 17 V8 Z"/><path d="M12 16 q4 -6 8 0"/><circle cx="16" cy="20" r="1.6"/>'),
  present: svg('<path d="M16 16 L16 4 M16 16 L26 22 M16 16 L6 22"/><circle cx="16" cy="16" r="3"/><circle cx="16" cy="4" r="2"/><circle cx="26" cy="22" r="2"/><circle cx="6" cy="22" r="2"/>'),
  cytokine: svg('<circle cx="16" cy="16" r="3"/><circle cx="16" cy="5.5" r="2.4"/><circle cx="25" cy="10.7" r="2.4"/><circle cx="25" cy="21.3" r="2.4"/><circle cx="16" cy="26.5" r="2.4"/><circle cx="7" cy="21.3" r="2.4"/><circle cx="7" cy="10.7" r="2.4"/><path d="M16 8 V13 M23 12 L18.6 14.5 M23 20 L18.6 17.5 M16 24 V19 M9 20 L13.4 17.5 M9 12 L13.4 14.5"/>'),
  cortisol: svg('<circle cx="16" cy="16" r="11"/><path d="M13 11 V21 M19 11 V21"/>'),
  advance: svg('<path d="M7 14 L16 5 L25 14"/><path d="M7 22 L16 13 L25 22"/><path d="M16 27 V16"/>'),
  decline: svg('<circle cx="16" cy="16" r="11"/><path d="M10 10 L22 22"/>'),
  cup: svg('<rect x="7" y="14" width="18" height="13" rx="3"/><path d="M11 14 V10 a5 5 0 0 1 10 0 V14"/><circle cx="16" cy="21" r="1.8"/>'),
  moon: svg('<path d="M6 27 V5 M26 27 V5"/><path d="M3 16 H29 M23 10 L29 16 L23 22"/>'),
  push: svg('<path d="M5 8 L15 16 L5 24 z M16 8 L26 16 L16 24 z"/>'),
  gauge: svg('<path d="M5 25 a11 11 0 1 1 22 0"/><path d="M16 25 L22 12"/>'),
  bin: svg('<path d="M8 8 h16 l-2 18 h-12 z"/><path d="M5 8 h22 M13 4 h6"/><path d="M13 14 V22 M19 14 V22"/>'),
  engulf: svg('<circle cx="16" cy="16" r="12"/><circle cx="16" cy="16" r="8" stroke-dasharray="3 3"/><rect x="11" y="13.5" width="10" height="5" rx="2.5"/>'),
  chat: svg('<path d="M8 6 C3 13 3 20 10 27 M24 6 C29 13 29 20 22 27"/><circle cx="16" cy="16" r="4"/><path d="M12 22 q4 3 8 0"/>'),
  walk: svg('<path d="M6 27 V5 M26 27 V5"/><path d="M6 11 H26 M6 21 H26"/>'),
  proteasome: svg('<ellipse cx="16" cy="7.5" rx="7" ry="2.4"/><ellipse cx="16" cy="12.5" rx="7" ry="2.4"/><ellipse cx="16" cy="17.5" rx="7" ry="2.4"/><ellipse cx="16" cy="22.5" rx="7" ry="2.4"/><path d="M9 7.5 V22.5 M23 7.5 V22.5"/><path d="M5 27 a13 5 0 0 0 22 0"/>'),
  peroxisome: svg('<circle cx="16" cy="16" r="4.5"/><path d="M13.5 14.5 h5 M13.5 17.5 h5"/><circle cx="16" cy="16" r="11.5" stroke-dasharray="4 4"/><circle cx="16" cy="4.5" r="2.6"/><circle cx="26" cy="22" r="2.6"/><circle cx="6" cy="22" r="2.6"/>'),
  clathrin: svg('<circle cx="16" cy="16" r="2.2"/><path d="M16 13.8 V8.5 Q16 5.5 20.5 4"/><path d="M16 13.8 V8.5 Q16 5.5 20.5 4" transform="rotate(120 16 16)"/><path d="M16 13.8 V8.5 Q16 5.5 20.5 4" transform="rotate(240 16 16)"/>'),
  protonpump: svg('<circle cx="16" cy="16" r="12"/><circle cx="16" cy="16" r="7.5" stroke-dasharray="2 3"/><path d="M16 21.5 V10.5 M11.5 15 L16 10.5 L20.5 15"/>'),
  tetherin: svg('<path d="M3 26 H29"/><circle cx="16" cy="10" r="5.5"/><path d="M16 15.5 V26"/><path d="M12.5 26 q3.5 -4 7 0"/><path d="M10.5 12 L5 8 M21.5 12 L27 8" stroke-dasharray="2 2"/>'),
  gbp: svg('<rect x="8.5" y="12" width="15" height="8" rx="4"/><circle cx="16" cy="16" r="12" stroke-dasharray="3 3"/><path d="M16 4 V8 M16 24 V28 M4 16 H8 M24 16 H28"/>'),
  doctor: svg('<circle cx="22" cy="10" r="4.5"/><circle cx="14" cy="17" r="3.4"/><circle cx="8" cy="23" r="2.4"/><path d="M19 13 L16.5 15 M11.8 19.5 L9.5 21.5"/>'),
  bed: svg('<path d="M25 11 a9.5 9.5 0 1 0 2 8"/><path d="M27 5 V11 H21"/>'),
  drop: svg('<path d="M16 5 L25 10 V21 L16 26 L7 21 V10 z"/><path d="M16 5 V14 L7 21 M16 14 L25 21"/>'),
};

export const WEAPONS: Record<WeaponId, { title: string; body: string; fact: string }> = {
  macrophage: { title: '溶酶體', body: '把它甩向最近的敵人，在扇形範圍內分解並推開它們。', fact: '溶酶體是裝滿水解酶的胞器，能分解被送來的物質。' },
  complement: { title: '泛素標記', body: '朝最近的敵人噴出錐形的泛素，附著並標記它們。被標記的敵人受到的傷害增加。', fact: '泛素是細胞接在蛋白質上的小標籤。' },
  inflammation: { title: '鈣離子波', body: '定時向四周擴散鈣離子波，傷害周圍所有敵人並將其推開。', fact: '鈣離子訊號在細胞裡常以波的形式擴散。' },
  nets: { title: '自噬體', body: '拋出自噬體，範圍內的敵人持續受傷並大幅減速。', fact: '自噬體是雙層膜的囊泡，能把細胞質裡的東西包起來，也能包住入侵的細菌。' },
  antibody: { title: '泛素連接酶', body: '發射連接酶，會飛向附近的敵人，命中時留下泛素標記。', fact: '泛素連接酶負責讓泛素接上特定的目標。' },
  proteasome: { title: '蛋白酶體', body: `數個桶狀的蛋白酶體環繞著你旋轉，碰到的敵人受傷並被彈開；被標記的敵人受到的傷害 ×${PROTEASOME_MARKED}。等級越高，數量越多。`, fact: '蛋白酶體是桶狀的蛋白質複合體，會分解被泛素標記的蛋白質。' },
  protonpump: { title: '質子幫浦', body: `在腳下形成持續的酸性區，範圍內的敵人每 ${protonpump(1).cd} 秒受傷一次，入侵細菌受傷更重。你走到哪裡，酸性區就跟到哪裡。`, fact: '液泡型 ATP 酶（V-ATPase）會把質子打進溶酶體等胞器，使內部變酸。' },
  peroxisome: { title: '過氧化物酶體', body: '數個過氧化物酶體組成的護盾環繞著你旋轉：擋下出芽病毒射來的出芽顆粒，碰到的敵人受到輕微傷害並被推開。等級越高，護盾越多。', fact: '過氧化物酶體含有過氧化氫酶，能把過氧化氫分解成水和氧。' },
  clathrin: { title: '網格蛋白籠', body: '數個三腳架狀的網格蛋白在較遠的軌道上緩慢環繞，傷害很低，但碰到的敵人會被遠遠推開，讓敵人難以靠近。等級越高，數量越多。', fact: '網格蛋白是三腳架狀的分子，許多個可以組裝成籠狀的外被，包在正在形成的囊泡外面。' },
  tetherin: { title: 'Tetherin', body: '朝附近的病毒類敵人擲出拴鏈：拴鏈範圍內的病毒無法移動，出芽病毒也射不出顆粒，並持續受到輕微傷害，出芽病毒受傷更重。巨型病毒不會被拴住，細菌與其他敵人不受影響。只在病毒感染時會出現在起始武器裡。', fact: 'Tetherin（BST-2）是細胞表面的蛋白質，會把剛出芽的有套膜病毒拴在細胞膜上，使它無法離開。' },
  gbp: { title: 'GBP', body: '發射會自動追蹤的 GBP 外被，優先打向附近生命最多的敵人，單發傷害高，沙門氏菌受傷更重。', fact: 'GBP（guanylate-binding protein）是細胞受干擾素刺激後製造的蛋白質，會聚集在進入細胞質的細菌表面形成外被，並啟動細胞死亡訊號。' },
  cytokine: { title: '發炎體', body: '每輪先對大範圍內的敵人持續造成傷害，之後進入發炎體過度活化：你變慢並持續損失 ATP。等級越高，爆發與反噬都越強。', fact: '發炎體是會引發發炎訊號的蛋白質複合體。' },
  cortisol: { title: '整合壓力反應', fact: '整合壓力反應會讓細胞大幅降低蛋白質合成。', body: '定時對大範圍內的敵人爆發壓力反應。你短暫加速並增傷，但蛋白質合成受抑從爆發當下就開始、持續得更久：標記失效，其他武器變慢。等級越高，兩邊都越強。' },
};

interface DecisionText { title: string; body: string; fact: string; icon: string; /** Replaces the cost line when the card borrows nothing but still has a price. */ cost?: string }

/** The sentence that says how much ATP each periodic effect of a loan card pays back. */
const pulseHeal = (id: DecisionId): string => `每次發動時，你也回復 ${Math.round(LOAN_SIZES[DECISION_DEF[id].loan!].pulse * 100)}% ATP。`;

export const DECISION_TEXT: Record<DecisionId, DecisionText> = {
  electrolyte: { title: '分解葡萄糖', body: '立即回復 40% ATP，並解除發炎體過度活化。', fact: '糖解一個葡萄糖淨得約 2 個 ATP；經過細胞呼吸完全氧化後，教科書估計約可得 30 到 32 個。', icon: 'drop' },
  walk: { title: '檢查點暫停', body: '立即還清借貸，扣押的 ATP 全數歸還、不會有聚集體來襲，但 3 秒內武器與勤務都停止出手。', fact: '細胞週期檢查點在 DNA 受損時可以讓細胞週期暫停，留出時間讓修復機制運作。', icon: 'walk' },
  sickleave: { title: '自噬回收', body: '回復 30% ATP，之後 60 秒內受到的傷害 -20%。', fact: '養分不足等壓力下，細胞會增加自噬：把受損的胞器與蛋白質包進囊泡，送到溶酶體分解，再回收其中的原料。', icon: 'bed' },
  doctor: { title: '補充泛素', body: '標記持續時間 +50%；若沒有泛素連接酶且武器欄未滿，獲得泛素連接酶 1 級。', fact: '泛素是細胞接在其他蛋白質上的小標籤；一串泛素通常會讓蛋白質被送去蛋白酶體分解。', icon: 'doctor' },
  friend: { title: '伴護蛋白協助', body: '立即還清借貸，回復 20% ATP，並解除蛋白質合成受抑與發炎體過度活化。', fact: '分子伴護蛋白（例如 Hsp70）幫助蛋白質折疊成正確的形狀；Hsp70 靠 ATP 的結合與水解運作。', icon: 'chat' },
  coffee: { title: '鎖住鐵離子', body: `借貸期間每 ${DECISION_DEF.coffee.every} 秒，入侵細菌停止移動 ${LOAN_EFFECT.coffee} 秒並多受 ${Math.round((IRON_LOCK_DAMAGE - 1) * 100)}% 傷害；已經貼在身邊的仍會碰傷你。${pulseHeal('coffee')}`, fact: '宿主會用轉鐵蛋白、乳鐵蛋白與鐵蛋白把鐵綁起來，限制細菌生長所需的養分。', icon: 'cup' },
  pushthrough: { title: '加速蛋白質合成', body: `借貸期間每 ${DECISION_DEF.pushthrough.every} 秒，你造成的所有傷害 +${Math.round((OVERDRIVE_DAMAGE - 1) * 100)}%，持續 ${LOAN_EFFECT.pushthrough} 秒。${pulseHeal('pushthrough')}`, fact: '蛋白質合成量超過內質網的折疊能力時，未折疊的蛋白質會堆積，引發內質網壓力。', icon: 'push' },
  leftover: { title: '強制自噬清除', body: `借貸期間每 ${DECISION_DEF.leftover.every} 秒，清除 ${CLEAR_RADIUS} 公尺內所有入侵細菌（等待重組的不限距離也一併清除），第一次在拿到時立刻發生。${pulseHeal('leftover')}`, fact: '自噬能把侵入細胞質的細菌包起來分解；但有些細菌（例如志賀氏菌、李斯特菌）會用特定蛋白躲過自噬，所以自噬清不掉每一種入侵者。', icon: 'engulf' },
  allnighter: { title: '略過檢查點', body: `借貸期間每 ${DECISION_DEF.allnighter.every} 秒，獲得的經驗 ×${SURGE_XP}，持續 ${LOAN_EFFECT.allnighter} 秒。${pulseHeal('allnighter')}`, fact: '檢查點的功能是在 DNA 受損時讓細胞週期暫停、留出修復時間；略過它，就沒有這段修復時間。', icon: 'moon' },
  cytokine: { title: '啟動發炎體', body: '獲得強力武器：大範圍持續傷害，但每輪之後有發炎體過度活化，等級越高越重。', fact: '發炎體是蛋白質複合體，活化後會促成發炎性細胞激素的釋放，也可能引發細胞焦亡，一種會讓細胞自己死亡的發炎反應。', icon: 'cytokine' },
  cortisol: { title: '啟動整合壓力反應', body: '獲得強力武器：定時大範圍爆發，但爆發時蛋白質合成就暫停，讓標記失效、其他武器變慢。', fact: '壓力下，細胞會讓 eIF2α 被磷酸化，整體蛋白質合成因此降低，但壓力因子 ATF4 反而照常製造。', icon: 'cortisol' },
  triple: { title: '全面超載', body: `借貸期間每 ${DECISION_DEF.triple.every} 秒，你造成的所有傷害 ×3，持續 ${LOAN_EFFECT.triple} 秒。${pulseHeal('triple')}`, fact: '蛋白質折疊出錯時會聚成聚集體；當伴護蛋白與蛋白酶體應付不來，動力蛋白可以沿微管把它們運到細胞核旁的聚集小體。', icon: 'gauge' },
  rollover: { title: '暫緩降解', body: `把目前的借貸延長 ${LOAN_EXTEND} 秒，週期效果繼續；每筆借貸只能延長一次。`, fact: '', icon: 'bin', cost: '借貸 +60 秒，受傷放大更久' },
};

export const TIER_NAMES = ['一般', '重大', '極端'] as const;

/** The line under a life decision card: what it borrows, or the price it carries instead. */
export function decisionCost(id: DecisionId): string {
  const d = DECISION_DEF[id], t = DECISION_TEXT[id];
  const sz = d.loan === undefined ? null : LOAN_SIZES[d.loan];
  return t.cost ?? (sz ? `借貸：扣押 ${Math.round(sz.held * 100)}% ATP・受傷 ×${sz.amp}・${sz.secs} 秒・到期歸還 ${Math.round(LOAN_REFUND * 100)}%` : '不借貸');
}

export const DUTIES: Record<DutyId, { title: string; body: string; fact: string }> = {
  summon: { title: '囊泡增援', body: '定時召來囊泡協防約 10 秒，自動追擊附近的敵人。', fact: '驅動蛋白與動力蛋白會沿微管把囊泡與胞器運往不同方向。' },
  plug: { title: '肌動蛋白網', body: '定時在前進方向織出一道屏障，敵人無法穿過，貼著屏障的敵人會被纏住，減速並持續受到輕微傷害；但被擠在屏障上的敵人越多，屏障磨損得越快，撐不住就會裂開。', fact: '細胞膜內側有一層肌動蛋白纖維織成的薄網，幫助細胞維持形狀。' },
  present: { title: '抗原呈現', body: '定時標記附近所有敵人。', fact: 'MHC 第一類分子會把細胞內蛋白質的片段展示在細胞表面，讓 T 細胞辨認受感染的細胞。' },
  fever: { title: '干擾素', body: '定時讓附近所有敵人減速數秒。', fact: '受病毒感染的細胞會分泌干擾素，讓自己與鄰近的細胞啟動抗病毒基因，抑制病毒複製。' },
  cough: { title: '胞吐', body: '定時向外噴出內容物，推開並擊傷附近的敵人。', fact: '囊泡與細胞膜融合後，就能把內容物釋放到細胞外。' },
  adrenaline: { title: '粒線體衝刺', body: `${ADRENALINE_TRIGGER.radius} 公尺內有 ${ADRENALINE_TRIGGER.count} 隻以上敵人時自動施放：加速數秒，其中一小段時間無敵，施放後要等冷卻。`, fact: '鈣離子進入粒線體，會活化幾種代謝酵素，幫助生產 ATP。' },
  chaperone: { title: '分子伴侶', body: '定時在身上張開一道護罩，擋下之後的一次傷害，破掉後才開始重新計時。', fact: '分子伴侶（例如熱休克蛋白）會幫助細胞裡的蛋白質摺疊正確，避免蛋白質摺錯後聚成一團。' },
};

/** Banner text for each gut event, in the order of `TERRAIN_KINDS`. */
export const TERRAIN_LINES: readonly Line[] = [
  { rule: `養分湧入：經驗值加倍 ${MEAL_DURATION} 秒，周圍多了一圈經驗結晶。`, fact: '葡萄糖經細胞膜上的轉運蛋白進入細胞。' },
  { rule: `細胞質流動：移動速度 +${Math.round((FLOW_SPEED - 1) * 100)}%，持續 ${FLOW_DURATION} 秒。`, fact: '大型細胞裡馬達蛋白會推著細胞質一起流動。' },
  { rule: `氧化壓力區：${BILE_WARNING} 秒後生效，你與敵人踩進去都會受傷。`, fact: '局部的活性氧濃度升高；過多的活性氧會損傷蛋白質、脂質與 DNA。' },
  { rule: `病毒附著：多個病毒顆粒附著在細胞膜表面，${GAS_WARNING} 秒後一波敵人湧入，準備好走位。` },
  {
    rule: `細胞毒殺：${SPEC.pore.warn} 秒後巨環落下，環內的敵人幾乎全滅（Boss 只受一小部分傷害），環內擊殺的經驗加倍；你站在環內會損失 ${Math.round(SPEC.pore.hit * 100)}% ATP，但不會因此倒下。`,
    fact: '殺手淋巴球貼上被感染的細胞後，釋放穿孔素在膜上組成奈米尺度的孔（畫面中放大了許多倍），顆粒酶再促使細胞自我毀滅。',
  },
  {
    rule: `有絲分裂：${SPEC.spindle.warn} 秒後紡錘體成形。撿起染色體可換取經驗，敵人撿到會回復生命（Boss 不會全滿）、各項數值 ×1.5，且可疊加。轉動的微管會傷到你與敵人。`,
    fact: '分裂時微管在兩極之間形成紡錘體，染色體排在中間，再被拉往兩端。',
  },
  {
    rule: `組織受壓：${SPEC.press.warn} 秒後，偽足會依序垂直砸落。前端撞擊會扣 ${Math.round(SPEC.press.crush * 100)}% ATP。收回前出現橘色反向箭紋，留在範圍內會被拖向細胞膜並損失 ${Math.round(SPEC.press.pullHit * 100)}% ATP。落地與拖拽各最多扣一次。`,
    fact: '免疫細胞會用富含肌動蛋白的突起壓在目標細胞上，實驗中這股力量讓殺傷更有效率。',
  },
];

/** Lines for the giant virus. The tip in `guards` is a game rule, not a medical claim. */
export const BOSS_PHASES = ['囊泡轟炸', '潛伏病毒護衛', '細菌大軍'] as const;
export const BOSS_LINES = {
  intro: '偵測到巨型病毒，它已經在細胞裡搭起病毒工廠。',
  guards: '潛伏病毒趕來護衛：它們會躲過偵測，要先被標記，才會受到大部分武器的傷害。',
  down: '巨型病毒被清除了。',
} as const;

export const BOSS_NAMES: Record<BossKind, string> = { virus: '巨型病毒', prion: '普利昂蛋白', fission: '巨型桿菌' };
export const BOSS_KIND_PHASES: Record<BossKind, readonly string[]> = {
  virus: BOSS_PHASES,
  prion: ['單次衝撞', '連續衝撞', '錯誤摺疊擴散'],
  fission: ['完整菌體', '一分為二', '再分為四'],
};
/** Said the first time each later boss turns up in a run; the rule is the game's, the fact is checked in docs/factcheck.md. */
export const BOSS_INTRO: Record<Exclude<BossKind, 'virus'>, Line> = {
  prion: {
    rule: '普利昂蛋白出現了：它停下來閃光時，會沿著畫出的通道衝過來，往兩側讓開。',
    fact: '普利昂是錯誤摺疊的蛋白質，會誘導同一種正常蛋白質也摺錯，並聚集成類澱粉纖維。',
  },
  fission: {
    rule: `巨型桿菌出現了：生命剩一半時會分裂成兩隻，再分裂一次就是四隻；它閃光時，扇形範圍內會被鞭毛掃到；尚未分裂時，每第 ${FISSION.spinEvery} 次改為掃整圈。`,
    fact: '細菌以二分裂繁殖：FtsZ 蛋白在細胞中央圍成環，帶動隔膜生成，把細胞一分為二。',
  },
};

export const LANDMARKS: readonly { name: string; gain: string; line: Line }[] = [
  { name: '高爾基體包裝站', gain: '一圈經驗結晶（至少半級）', line: { rule: '高爾基體包裝站：你得到一圈經驗結晶。', fact: '高爾基體接收內質網送來的蛋白質，修飾與分類後再以囊泡送往目的地。' } },
  { name: '溶酶體回收站', gain: `回復 ${Math.round(LANDMARK_HEAL * 100)}% ATP`, line: { rule: `溶酶體回收站：你回復了 ${Math.round(LANDMARK_HEAL * 100)}% ATP。`, fact: '溶酶體含有水解酶，把大分子分解成可以再利用的小分子。' } },
  { name: '內質網伴護站', gain: '還清借貸', line: { rule: '內質網伴護站：你的借貸立即還清（沒有借貸時改為回復 15% ATP）。', fact: '內質網腔內的伴護蛋白（例如 BiP）協助新合成的蛋白質摺疊。' } },
];

export const LANDMARK_ICONS = [
  svg('<path d="M4 10q12 15 24 0M6 16q10 13 20 0M9 22q7 8 14 0"/>'),
  svg('<circle cx="12" cy="14" r="6"/><circle cx="23" cy="11" r="3.5"/><circle cx="22" cy="22" r="5"/><circle cx="9" cy="24" r="2.5"/>'),
  svg('<path d="M3 9c7-8 18 8 26 0M3 16c7-8 18 8 26 0M3 23c7-8 18 8 26 0"/><circle cx="9" cy="5" r="1"/><circle cx="20" cy="9" r="1"/>'),
] as const;

export const INFECTION_TEXT: Record<InfectionId, { label: string; fact: string }> = {
  bacterial: { label: '細菌感染', fact: '有些細菌會住進宿主細胞內繁殖，例如李斯特菌與沙門氏菌。' },
  viral: { label: '病毒感染', fact: '病毒不是細胞，只能在宿主細胞內複製。' },
  mixed: { label: '共同感染', fact: '病毒與細菌可同時或先後感染，例如流感後繼發細菌性肺炎。' },
};

/** Region labels and the line shown the first time the walker enters one; the effects are game rules, the sentences about structures are checked in factcheck.md. */
export const REGION_TEXT = {
  [REGION.perinuclear]: {
    label: `核周區　經驗 +${Math.round(ER_XP_BONUS * 100)}%`,
    line: { rule: `進入核周區：這裡拾取的經驗值 +${Math.round(ER_XP_BONUS * 100)}%。`, fact: '粗糙內質網表面附著核糖體，合成要分泌、嵌入細胞膜或送往溶酶體等胞器的蛋白質。' } satisfies Line,
  },
  [REGION.cortex]: {
    label: `皮層區　受到的傷害 -${Math.round(CORTEX_GUARD * 100)}%`,
    line: { rule: `進入皮層區：這裡受到的傷害 -${Math.round(CORTEX_GUARD * 100)}%。`, fact: '肌動蛋白皮層位於細胞膜內側，提供機械強度，並產生張力來決定與改變細胞形狀。' } satisfies Line,
  },
} as const;

/** The enemies that spawn at random, by group; the boss and the loan backlash come on their own clocks and are not part of an infection. */
function spawning(group: 'bacterial' | 'viral'): string[] {
  const names: string[] = [];
  ENEMY_DEFS.forEach((d, i) => {
    if (d.group === group && !isBossType(i)) names.push(CAUSE_NAMES[i]!);
  });
  return names;
}

/** The infection of a run: a fact about the kind of invader first, then the rule that follows from it. */
export function infectionView(id: InfectionId): { label: string; fact: string; rule: string } {
  const t = INFECTION_TEXT[id];
  if (id === 'mixed') return { label: t.label, fact: t.fact, rule: '這一局細菌與病毒都有，比例如常。' };
  const own = id === 'bacterial' ? '細菌類' : '病毒類', other = id === 'bacterial' ? '病毒類' : '細菌類';
  const names = spawning(id).join('、');
  const tough = id === 'bacterial' ? `細菌類敵人的生命也多出 ${Math.round((INFECTION_MIX.bacterialHp - 1) * 100)}%。` : '';
  return { label: t.label, fact: t.fact, rule: `${names}會比平常多、也來得早；${other}的入侵者會少很多。${tough}${own}敵人的剋星最值得準備。` };
}

export const FIRST_LANDMARK_LINE = '地圖上出現了發亮的胞器站，走過去就能領取獎勵，箭頭指向最近的一座。';

export const DUTY_NAMES = Object.fromEntries(Object.entries(DUTIES).map(([id, d]) => [id, d.title])) as Record<DutyId, string>;

export const PERKS: Record<PerkId, { title: string; body: string }> = {
  speed: { title: '步頻加快', body: '移動速度 +10%，受傷後的保護時間 +0.15 秒。' },
  magnet: { title: '受體感應', body: '經驗結晶的吸附範圍 +30%，每撿起一顆結晶回復 0.02 點 ATP。' },
  damage: { title: '催化效率', body: '所有武器傷害 +10%。' },
  cooldown: { title: '快速週轉', body: '武器冷卻時間縮短 7%。' },
  area: { title: '擴散加強', body: '武器範圍 +10%。' },
  maxhp: { title: 'ATP 儲備', body: '最大 ATP +15，並同時回復相同數值。' },
  xp: { title: '養分吸收', body: '獲得的經驗值 +12%。' },
  regen: { title: '新陳代謝', body: '每秒回復 0.35 點 ATP。' },
  mark: { title: '標記強化', body: '標記持續時間 +50%，標記增傷 +15%，被標記的敵人移動速度 -7%。' },
};

export interface BuildItem {
  icon: string;
  name: string;
  level: number;
  body: string;
  kind: 'weapon' | 'duty' | 'perk';
}

/** Everything the walker carries, for the pause screen: weapons, duties, then passive perks. */
export function buildSummary(w: World): BuildItem[] {
  const items: BuildItem[] = [];
  for (const x of w.weapons) {
    const taken = MODS.filter((m) => m.weapon === x.id && hasMod(x, m.id)).map((m) => MOD_TEXT[m.id].title);
    items.push({ icon: ICONS[x.id] ?? '', name: WEAPONS[x.id].title, level: x.level, body: taken.length > 0 ? `改造：${taken.join('、')}` : WEAPONS[x.id].body, kind: 'weapon' });
  }
  for (const x of w.duties) {
    const taken = DUTY_MODS.filter((m) => m.duty === x.id && hasDutyMod(x, m.id)).map((m) => DUTY_MOD_TEXT[m.id].title);
    items.push({ icon: ICONS[x.id] ?? '', name: DUTIES[x.id].title, level: x.level, body: taken.length > 0 ? `改造：${taken.join('、')}` : DUTIES[x.id].body, kind: 'duty' });
  }
  for (const [id, lv] of Object.entries(w.perkLevels)) {
    const p = PERKS[id as PerkId];
    if (p && lv > 0) items.push({ icon: ICONS[id] ?? '', name: p.title, level: lv, body: `每級：${p.body}`, kind: 'perk' });
  }
  return items;
}

export const WEAPON_NAMES: Record<WeaponId, string> = {
  macrophage: WEAPONS.macrophage.title, complement: WEAPONS.complement.title, inflammation: WEAPONS.inflammation.title,
  nets: WEAPONS.nets.title, antibody: WEAPONS.antibody.title, proteasome: WEAPONS.proteasome.title, protonpump: WEAPONS.protonpump.title, peroxisome: WEAPONS.peroxisome.title, clathrin: WEAPONS.clathrin.title, tetherin: WEAPONS.tetherin.title, gbp: WEAPONS.gbp.title, cytokine: WEAPONS.cytokine.title, cortisol: WEAPONS.cortisol.title,
};

/** What one upgrade route is called, and the numbers it moves: each entry reads a stat off the steps, so the card shows the real change. */
export const TRACK_NAME: Record<TrackKey, string> = { dmg: '威力', rate: '冷卻', reach: '範圍', count: '數量', span: '持續', tough: '強度' };
export interface TrackShow { label: string; at: (s: Steps) => number; unit?: string; digits?: number }
type ShowTable = Partial<Record<TrackKey, { name?: string; show: TrackShow[] }>>;
const sh = (label: string, at: (s: Steps) => number, unit = '', digits = 1): TrackShow => ({ label, at, unit, digits });

export const TRACK_SHOW: Record<BaseWeaponId | DutyId, ShowTable> = {
  macrophage: { dmg: { show: [sh('傷害', (s) => macrophage(s).dmg)] }, rate: { show: [sh('冷卻', (s) => macrophage(s).cd, ' 秒', 2)] }, reach: { show: [sh('範圍', (s) => macrophage(s).range, ' 公尺')] } },
  complement: {
    dmg: { show: [sh('傷害', (s) => complement(s).dmg)] }, rate: { show: [sh('冷卻', (s) => complement(s).cd, ' 秒', 2)] },
    reach: { name: '射程', show: [sh('射程', (s) => complement(s).range, ' 公尺')] }, span: { name: '標記時間', show: [sh('標記', (s) => complement(s).mark, ' 秒')] },
  },
  inflammation: { dmg: { show: [sh('傷害', (s) => inflammation(s).dmg)] }, rate: { show: [sh('冷卻', (s) => inflammation(s).cd, ' 秒')] }, reach: { name: '半徑', show: [sh('半徑', (s) => inflammation(s).radius, ' 公尺')] } },
  nets: {
    dmg: { show: [sh('每次傷害', (s) => nets(s).dmg)] }, rate: { show: [sh('冷卻', (s) => nets(s).cd, ' 秒')] },
    reach: { name: '半徑', show: [sh('半徑', (s) => nets(s).radius, ' 公尺')] }, span: { name: '存續', show: [sh('存續', (s) => nets(s).life, ' 秒')] },
  },
  antibody: {
    dmg: { show: [sh('傷害', (s) => antibody(s).dmg)] }, rate: { show: [sh('冷卻', (s) => antibody(s).cd, ' 秒', 2)] },
    count: { show: [sh('每次發射', (s) => antibody(s).count, ' 顆', 0)] }, reach: { name: '穿透', show: [sh('穿透', (s) => antibody(s).pierce, ' 隻', 0)] },
  },
  proteasome: { dmg: { show: [sh('傷害', (s) => proteasome(s).dmg)] }, count: { show: [sh('數量', (s) => proteasome(s).count, ' 個', 0)] }, reach: { name: '軌道', show: [sh('軌道半徑', (s) => proteasome(s).radius, ' 公尺')] } },
  protonpump: { dmg: { show: [sh('傷害', (s) => protonpump(s).dmg)] }, rate: { name: '節奏', show: [sh('間隔', (s) => protonpump(s).cd, ' 秒', 2)] }, reach: { name: '半徑', show: [sh('半徑', (s) => protonpump(s).radius, ' 公尺')] } },
  peroxisome: { dmg: { show: [sh('傷害', (s) => peroxisome(s).dmg)] }, count: { show: [sh('數量', (s) => peroxisome(s).count, ' 個', 0)] }, reach: { name: '軌道', show: [sh('軌道半徑', (s) => peroxisome(s).radius, ' 公尺')] } },
  clathrin: { dmg: { show: [sh('傷害', (s) => clathrin(s).dmg)] }, count: { show: [sh('數量', (s) => clathrin(s).count, ' 個', 0)] }, reach: { name: '軌道', show: [sh('軌道半徑', (s) => clathrin(s).radius, ' 公尺')] } },
  tetherin: {
    dmg: { show: [sh('傷害', (s) => tetherin(s).dmg)] }, rate: { show: [sh('冷卻', (s) => tetherin(s).cd, ' 秒')] },
    reach: { name: '半徑與持續', show: [sh('半徑', (s) => tetherin(s).radius, ' 公尺'), sh('持續', (s) => tetherin(s).life, ' 秒')] }, count: { show: [sh('每次拴住', (s) => tetherin(s).count, ' 處', 0)] },
  },
  gbp: { dmg: { show: [sh('傷害', (s) => gbp(s).dmg)] }, rate: { show: [sh('冷卻', (s) => gbp(s).cd, ' 秒', 2)] }, count: { show: [sh('每次發射', (s) => gbp(s).count, ' 顆', 0)] } },
  summon: { dmg: { show: [sh('傷害', (s) => summon(s).dmg)] }, rate: { show: [sh('冷卻', (s) => summon(s).cd, ' 秒', 0)] }, count: { name: '囊泡數', show: [sh('囊泡', (s) => summon(s).count, ' 個', 0)] } },
  plug: {
    rate: { show: [sh('冷卻', (s) => plug(s).cd, ' 秒')] }, reach: { name: '半徑', show: [sh('半徑', (s) => plug(s).radius, ' 公尺')] },
    span: { name: '存續', show: [sh('存續', (s) => plug(s).life, ' 秒')] }, tough: { name: '強度', show: [sh('強度', (s) => plug(s).hp, ' 點 / 公尺', 0)] },
  },
  present: { rate: { show: [sh('冷卻', (s) => present(s).cd, ' 秒')] }, reach: { name: '半徑', show: [sh('半徑', (s) => present(s).radius, ' 公尺', 0)] }, span: { name: '標記時間', show: [sh('標記', (s) => present(s).mark, ' 秒')] } },
  fever: { rate: { show: [sh('冷卻', (s) => fever(s).cd, ' 秒')] }, reach: { name: '半徑', show: [sh('半徑', (s) => fever(s).radius, ' 公尺', 0)] }, span: { name: '減速時間', show: [sh('減速', (s) => fever(s).slow, ' 秒')] } },
  cough: { dmg: { show: [sh('傷害', (s) => cough(s).dmg, '', 0)] }, rate: { show: [sh('冷卻', (s) => cough(s).cd, ' 秒')] }, reach: { name: '半徑', show: [sh('半徑', (s) => cough(s).radius, ' 公尺')] } },
  adrenaline: { rate: { show: [sh('冷卻', (s) => adrenaline(s).cd, ' 秒')] }, span: { name: '加速時間', show: [sh('加速', (s) => adrenaline(s).dur, ' 秒')] } },
  chaperone: { rate: { show: [sh('冷卻', (s) => chaperone(s).cd, ' 秒', 0)] } },
};

export const trackName = (id: BaseWeaponId | DutyId, key: TrackKey): string => TRACK_SHOW[id][key]?.name ?? TRACK_NAME[key];

const fmt = (x: number, digits = 1): string => String(Math.round(x * 10 ** digits) / 10 ** digits);

/** One step on a route, as the numbers it moves: `傷害 8 → 12`. */
export function stepChange(id: BaseWeaponId | DutyId, key: TrackKey, from: Steps): string {
  const next = { ...from, [key]: from[key] + 1 };
  return (TRACK_SHOW[id][key]?.show ?? []).map((t) => `${t.label} ${fmt(t.at(from), t.digits)} → ${fmt(t.at(next), t.digits)}${t.unit ?? ''}`).join('，');
}

/** What a route gives from its first step to its last, for the skill tree. */
export function routeRange(id: BaseWeaponId | DutyId, key: TrackKey, max: number): string {
  const lo = { ...stepsOf({ level: 1 }) }, hi = { ...lo, [key]: max };
  return (TRACK_SHOW[id][key]?.show ?? []).map((t) => `${t.label} ${fmt(t.at(lo), t.digits)} → ${fmt(t.at(hi), t.digits)}${t.unit ?? ''}`).join('，');
}

/** Steps and ceiling of one route of an owned item, for the `Lv` line of a card. */
export function routeLevel(id: BaseWeaponId | DutyId, key: TrackKey, item: { level: number; steps?: Steps } | undefined, room = 0): string {
  const tracks = (id in WEAPON_TRACKS ? WEAPON_TRACKS[id as BaseWeaponId] : DUTY_TRACKS[id as DutyId]);
  const at = item ? stepsOf(item)[key] : 0;
  return `${trackName(id, key)} ${at} → ${at + 1} / ${tracks.find((t) => t.key === key)!.max + room}`;
}

export const MOD_AXIS: Record<ModDef['axis'], string> = {
  damage: '傷害', range: '範圍', count: '數量', pierce: '穿透', speed: '速度', shape: '形狀', effect: '特效', knock: '擊退',
};

export const MOD_TEXT: Record<ModId, { title: string; body: string }> = {
  'macrophage.acid': { title: '強酸環境', body: '傷害 +40%。' },
  'macrophage.reach': { title: '遠端釋放', body: '範圍 +35%。' },
  'macrophage.ring': { title: '環形釋放', body: `改成貼身的一整圈，四面八方都打，範圍縮短為 ${MACROPHAGE_NOVA.range * 100}%，擊退距離 ×${MACROPHAGE_NOVA.knock}；此時雙向釋放無作用。` },
  'macrophage.twin': { title: '雙向釋放', body: '同時朝相反方向再釋放一次。' },
  'macrophage.rapid': { title: '快速循環', body: '冷卻時間縮短 25%。' },
  'complement.fan': { title: '分叉標記', body: '同時朝兩側各多噴一束，共三束。' },
  'complement.long': { title: '長程標記', body: '射程 +40%。' },
  'complement.wide': { title: '寬幅附著', body: '扇形角度加寬 80%。' },
  'complement.deep': { title: '深度標記', body: '標記時間 +80%，傷害 +25%。' },
  'complement.rapid': { title: '快速循環', body: '冷卻時間縮短 25%。' },
  'inflammation.echo': { title: '回波', body: '緊接著再擴散一圈更大的波，傷害為原本的 60%。' },
  'inflammation.broad': { title: '擴大波幅', body: '半徑 +35%。' },
  'inflammation.surge': { title: '強訊號', body: '傷害 +40%，擊退 +50%。' },
  'inflammation.lull': { title: '滯留抑制', body: '被波掃到的敵人減速 2 秒。' },
  'inflammation.rapid': { title: '快速循環', body: '冷卻時間縮短 25%。' },
  'nets.twin': { title: '雙重包裹', body: '一次投出兩個自噬體，落在不同的敵群上。' },
  'nets.big': { title: '大型自噬體', body: '範圍 +40%。' },
  'nets.lasting': { title: '緩慢降解', body: '持續時間 +60%。' },
  'nets.digest': { title: '強力降解', body: '每次傷害變成 2.5 倍。' },
  'nets.rapid': { title: '快速循環', body: '冷卻時間縮短 25%。' },
  'antibody.volley': { title: '齊射', body: '每次多發射 2 顆。' },
  'antibody.pierce': { title: '穿透', body: '每顆可多穿透 2 隻敵人。' },
  'antibody.heavy': { title: '重鏈', body: '傷害 +50%。' },
  'antibody.swift': { title: '高速', body: '冷卻時間縮短 25%，飛行速度 +30%。' },
  'antibody.burst': { title: '連鎖爆裂', body: '命中時對周圍的敵人造成 50% 傷害。' },
  'macrophage.shove': { title: '重擊', body: `擊退距離 ×${MACROPHAGE_SHOVE.knock}，被推開的敵人減速 ${MACROPHAGE_SHOVE.slow} 秒。` },
  'proteasome.heavy': { title: '重型複合體', body: '傷害 +50%。' },
  'proteasome.wide': { title: '外擴軌道', body: '環繞半徑與蛋白酶體本身的大小各 +35%。' },
  'proteasome.swarm': { title: '更多複合體', body: '多環繞 2 個蛋白酶體。' },
  'proteasome.swift': { title: '高速旋轉', body: '轉速 +40%。' },
  'proteasome.counter': { title: '逆向外環', body: '外側多一圈朝相反方向旋轉的蛋白酶體，數量比內圈少 1 個（至少 2 個）。' },
  'proteasome.recoil': { title: '反衝力', body: `擊退距離 ×${ORBIT_SHOVE.knock}，被彈開的敵人減速 ${ORBIT_SHOVE.slow} 秒。` },
  'peroxisome.bash': { title: '護盾衝撞', body: `擊退距離 ×${ORBIT_SHOVE.knock}，被彈開的敵人減速 ${ORBIT_SHOVE.slow} 秒。` },
  'clathrin.heavy': { title: '加粗重鏈', body: '傷害 +50%。' },
  'clathrin.wide': { title: '外擴籠架', body: '環繞半徑與網格蛋白本身的大小各 +35%。' },
  'clathrin.swarm': { title: '更多三腳架', body: '多環繞 2 個網格蛋白。' },
  'clathrin.swift': { title: '高速旋轉', body: '轉速 +40%。' },
  'clathrin.coat': { title: '包覆', body: `被推開的敵人減速 ${CLATHRIN_COAT_SLOW} 秒。` },
  'peroxisome.heavy': { title: '高活性氧化酶', body: '碰撞傷害 +60%。' },
  'peroxisome.wide': { title: '外擴護盾', body: '環繞半徑與護盾本身的大小各 +35%。' },
  'peroxisome.swarm': { title: '更多過氧化物酶體', body: '多環繞 2 個護盾。' },
  'peroxisome.swift': { title: '高速運轉', body: '轉速 +40%。' },
  'peroxisome.catalase': { title: '過氧化氫酶', body: `每擋下一顆出芽顆粒，回復 ${PEROXISOME_HEAL} 點 ATP。` },
  'protonpump.strong': { title: '強質子梯度', body: '傷害 +50%。' },
  'protonpump.wide': { title: '擴大酸性區', body: '半徑 +35%。' },
  'protonpump.rapid': { title: '加快泵送', body: '作用間隔縮短 25%。' },
  'protonpump.sticky': { title: '黏稠酸液', body: `區內的敵人在每次作用後減速 ${PUMP_SLOW} 秒。` },
  'protonpump.burst': { title: '酸性爆發', body: `每第 ${PUMP_BURST.every} 次作用改成一次爆發：範圍 ×${PUMP_BURST.radius}，傷害 ×${PUMP_BURST.damage}。` },
  'tetherin.heavy': { title: '強力拴鏈', body: '每次傷害 +60%。' },
  'tetherin.wide': { title: '擴大拴鏈範圍', body: '半徑 +40%。' },
  'tetherin.twin': { title: '多重拴鏈', body: '每次多拴住 2 處。' },
  'tetherin.rapid': { title: '快速循環', body: '冷卻時間縮短 25%。' },
  'tetherin.long': { title: '穩固拴鏈', body: '持續時間 +70%。' },
  'gbp.heavy': { title: '密集外被', body: '傷害 +50%。' },
  'gbp.volley': { title: '多點結合', body: '每次多發射 2 顆，各自找不同的目標。' },
  'gbp.swift': { title: '快速組裝', body: '冷卻時間縮短 25%。' },
  'gbp.rupture': { title: '破膜', body: '命中時對周圍的敵人造成 50% 傷害。' },
  'gbp.pierce': { title: '穿透外被', body: '每顆可多穿透 2 隻敵人。' },
};

export const ADVANCE_TEXT: Record<AdvanceId, { title: string; first: string; second: string; fact: string }> = {
  k1: {
    title: '驅動蛋白-1　貨運型',
    first: '最大 ATP +15%，經驗結晶的吸附範圍 +50%。',
    second: '最大 ATP 再 +10%，吸附範圍再 +50%，經驗獲得 +10%。',
    fact: '驅動蛋白-1 是典型的驅動蛋白，把膜包的胞器、囊泡與粒線體往微管正端運送。',
  },
  k3: {
    title: '驅動蛋白-3　長程快跑型',
    first: '移動 +10%，沿微管走的加速再 +15 個百分點。',
    second: '移動再 +6%，沿微管的加速再 +10 個百分點。',
    fact: '驅動蛋白-3 家族的馬達（例如 KIF1A）速度快、一次能走很遠，幫忙把突觸囊泡的前驅物從細胞本體運往神經末梢。',
  },
  k5: {
    title: '驅動蛋白-5　滑移型',
    first: '每 6 秒把 7 公尺內的敵人向外推開 3.5 公尺，並讓他們減速 1 秒（Boss 不受影響）。',
    second: '改為每 4.5 秒、9 公尺內、推開 4.5 公尺；武器擊退 +15%。',
    fact: '驅動蛋白-5（例如 Eg5）形成四聚體，把方向相反的微管交聯並推開，幫助建立紡錘體。',
  },
  k14: {
    title: '驅動蛋白-14　回返型',
    first: '微管軌道往兩個方向走都能加速，移動 +4%。',
    second: '沿微管的加速再 +10 個百分點。',
    fact: '驅動蛋白-14 是唯一一個通常朝微管負端移動的驅動蛋白家族（例如 Ncd），其餘大多朝正端走。',
  },
  'd.bicd2': {
    title: '動力蛋白＋BICD2　高爾基運輸型',
    first: '最大 ATP +20%，每秒回復 0.6 點 ATP。',
    second: '最大 ATP 再 +15%，每秒再回復 0.6 點。',
    fact: '單獨的動力蛋白很難長距離前進；和動力蛋白激活蛋白與轉接蛋白 BICD2 結合後才能持續走遠，BICD2 會把它接到來自高爾基體的囊泡（透過 Rab6）。',
  },
  'd.hook3': {
    title: '動力蛋白＋HOOK3　內體運輸型',
    first: '移動 +8%，沿微管走的加速再 +12 個百分點，武器擊退 +25%。',
    second: '移動再 +4%，沿微管的加速再 +8 個百分點。',
    fact: '轉接蛋白 HOOK3 能讓一個動力蛋白激活蛋白帶上兩個動力蛋白，使複合體走得更快、力量更大；它也負責把動力蛋白接到早期內體。',
  },
  'd.aggresome': {
    title: '動力蛋白　聚集體搬運型',
    first: '對蛋白質聚集體的傷害 +40%，借貸到期時來襲的聚集體減少 25%（四捨五入，至少 1 個）。',
    second: '傷害再 +30%，到期的聚集體再減少 15%。',
    fact: '細胞處理不了的錯誤折疊蛋白會被運到細胞核旁的聚集小體（aggresome），這個過程需要動力蛋白。',
  },
  'd.cortex': {
    title: '動力蛋白　皮層拉動型',
    first: '每 7 秒把 9 公尺內的敵人向你拉近 3 公尺並暈眩 1.5 秒，暈眩中的敵人不移動、不攻擊，碰到你也不會造成傷害（Boss 不受影響）。',
    second: '改為每 5 秒、11 公尺內、拉近 4.5 公尺，暈眩 2.5 秒；武器範圍 +10%。',
    fact: '固定在細胞皮層的動力蛋白會拉住伸到皮層的星狀微管，這個拉力幫助決定紡錘體的位置。',
  },
  'r.pol1': {
    title: 'RNA 聚合酶 I　核仁型',
    first: '經驗獲得 +12%，經驗結晶的吸附範圍 +40%。',
    second: '經驗獲得再 +10%，吸附範圍再 +40%，最大 ATP +8%。',
    fact: '真核細胞的 RNA 聚合酶 I 在核仁轉錄核糖體 RNA 的基因，核糖體 RNA 是核糖體的主要成分。',
  },
  'r.pol2': {
    title: 'RNA 聚合酶 II　訊息型',
    first: '移動 +8%，持續合成的加速上限再 +10 個百分點。',
    second: '移動再 +4%，上限再 +8 個百分點。',
    fact: 'RNA 聚合酶 II 轉錄蛋白質編碼基因，產物經過加工後成為訊息 RNA，再被轉譯成蛋白質。',
  },
  'r.pol3': {
    title: 'RNA 聚合酶 III　小分子型',
    first: '新生鏈的留存時間 +40%、半徑 +20%，受傷後多保留 50% 的累積速度。',
    second: '新生鏈的留存時間再 +40%、半徑再 +20%，受傷後再多保留 50%。',
    fact: 'RNA 聚合酶 III 轉錄轉運 RNA 與 5S 核糖體 RNA 等小型 RNA 的基因。',
  },
  'r.mito': {
    title: 'RNA 聚合酶　粒線體型',
    first: '最大 ATP +8%，每秒回復 0.8 點 ATP。',
    second: '最大 ATP 再 +8%，每秒再回復 0.6 點。',
    fact: '粒線體有自己的 DNA，由專屬的粒線體 RNA 聚合酶轉錄。',
  },
  'p.alpha': {
    title: 'DNA 聚合酶 α　起始型',
    first: '所有傷害 +10%，武器與勤務的範圍 +8%。',
    second: '傷害再 +6%，範圍再 +6%。',
    fact: 'DNA 聚合酶 α 與引子酶組成複合體，合成起始 DNA 複製用的短引子，之後由其他聚合酶接手。',
  },
  'p.delta': {
    title: 'DNA 聚合酶 δ　滯後鏈型',
    first: '最大 ATP +18%，每秒回復 0.4 點 ATP。',
    second: '最大 ATP 再 +12%，每秒再回復 0.4 點。',
    fact: 'DNA 聚合酶 δ 主要負責合成複製時的滯後鏈，也參與 DNA 的修復。',
  },
  'p.eps': {
    title: 'DNA 聚合酶 ε　前導鏈型',
    first: '持續合成的加速上限再 +10 個百分點，新生鏈的留存時間 +40%、半徑 +20%。',
    second: '上限再 +8 個百分點，新生鏈的留存時間再 +40%、半徑再 +20%。',
    fact: 'DNA 聚合酶 ε 主要負責合成複製時的前導鏈，也就是跟著複製叉移動方向連續合成的那一條。',
  },
  'p.beta': {
    title: 'DNA 聚合酶 β　鹼基修復型',
    first: '對蛋白質聚集體的傷害 +40%，借貸到期時來襲的聚集體減少 25%（四捨五入，至少 1 個）。',
    second: '傷害再 +30%，到期的聚集體再減少 15%。',
    fact: 'DNA 聚合酶 β 參與鹼基切除修復，在受損的鹼基被移除之後，補上缺少的核苷酸。',
  },
};

export const DUTY_MOD_TEXT: Record<DutyModId, { title: string; body: string }> = {
  'summon.swarm': { title: '囊泡群', body: '每次多召來 3 個囊泡。' },
  'summon.durable': { title: '長效囊泡', body: '協防時間 +60%。' },
  'summon.heavy': { title: '滿載貨物', body: '囊泡的傷害 +60%。' },
  'plug.twin': { title: '雙面織網', body: '在前進方向的前後各織出一道屏障。' },
  'plug.broad': { title: '寬幅織網', body: '屏障半徑 +50%。' },
  'plug.lasting': { title: '穩定纖維', body: '屏障持續時間 +70%。' },
  'present.wide': { title: '廣域呈現', body: '標記範圍的半徑 +50%。' },
  'present.long': { title: '持久展示', body: '標記時間 +80%。' },
  'present.rapid': { title: '快速循環', body: '冷卻時間縮短 25%。' },
  'fever.wide': { title: '擴散訊號', body: '範圍的半徑 +40%。' },
  'fever.deep': { title: '持續抑制', body: '減速時間 +60%。' },
  'fever.rapid': { title: '快速循環', body: '冷卻時間縮短 25%。' },
  'cough.wide': { title: '大量釋放', body: '範圍的半徑 +40%。' },
  'cough.heavy': { title: '濃縮內容物', body: '傷害 +60%。' },
  'cough.surge': { title: '高壓噴出', body: '擊退 +80%。' },
  'adrenaline.long': { title: '持續供能', body: '加速時間 +60%。' },
  'adrenaline.eager': { title: '提早反應', body: `只要 ${ADRENALINE_TRIGGER.count - 1} 隻敵人貼近就施放。` },
  'adrenaline.rapid': { title: '快速循環', body: '冷卻時間縮短 25%。' },
  'chaperone.double': { title: '雙重護罩', body: '最多同時持有 2 道護罩，各自要等冷卻才補回。' },
  'chaperone.refold': { title: '重新摺疊', body: `護罩破掉時回復 ${CHAPERONE_REFOLD * 100}% ATP。` },
  'chaperone.rapid': { title: '快速循環', body: '冷卻時間縮短 25%。' },
};

export const modTitle = (id: ModId): string => MOD_TEXT[id].title;

export const CAUSE_NAMES = ['活性氧', '病毒顆粒', '入侵細菌', '潛伏病毒', '蛋白質聚集體', '巨型病毒', '出芽病毒', '病毒工廠', '李斯特菌', '輔助病毒', '結核分枝桿菌', '沙門氏菌', '普利昂蛋白', '巨型桿菌', '出芽顆粒', '巨型病毒的囊泡炸彈與雷射', '氧化壓力區', '大型事件'];

const PKR_FACT = '病毒的雙股 RNA 會啟動 PKR，使 eIF2α 磷酸化而暫停細胞製造蛋白質。';

/** Why each pairing in `COUNTER` holds, in the same shape as the table; the sources and their limits are in docs/factcheck.md. */
export const COUNTER_FACT: ReadonlyArray<Partial<Record<WeaponId, string>>> = [
  { peroxisome: '過氧化氫酶把過氧化氫分解成水和氧，是細胞自身的抗氧化防線。' },
  {
    antibody: '被抗體包覆的無套膜病毒進入細胞後，TRIM21（一種泛素連接酶）會引導它被蛋白酶體分解。',
    proteasome: '進入細胞的抗體包覆病毒，最後由蛋白酶體分解。',
    cortisol: PKR_FACT,
  },
  {
    macrophage: '溶酶體內含水解酶且偏酸，可分解吞噬體送來的細菌。',
    protonpump: '質子幫浦讓吞噬體變酸，有助於抑制或殺死細菌。',
    nets: '自噬體能把入侵細胞質的細菌包起來，送去分解。',
    complement: '進入細胞質的細菌被泛素標記後，會被自噬受體辨認並送去分解。',
  },
  {},
  {
    nets: 'p62、NBR1 等受體會認出泛素標記的聚集體，把它們連到自噬體上。',
    complement: '聚集體通常帶著泛素標記，自噬受體靠它辨認。',
    proteasome: '蛋白酶體只能分解攤開的單條蛋白質，處理不了大型聚集體。',
  },
  {},
  { cortisol: PKR_FACT, tetherin: 'Tetherin 會把剛出芽的有套膜病毒拴在細胞膜上，使它無法離開。' },
  { cortisol: PKR_FACT },
  {
    macrophage: '李斯特菌會穿破吞噬體逃進細胞質，所以溶酶體不容易處理它。',
    complement: '野生型李斯特菌靠 ActA 蛋白躲開泛素標記；缺少 ActA 的菌株會被標記。',
  },
  {},
  {
    macrophage: '結核分枝桿菌會阻止吞噬體與溶酶體融合，躲開溶酶體的分解。',
    protonpump: '結核分枝桿菌的吞噬體很難變酸，因為它把質子幫浦（V-ATPase）擋在吞噬體外。',
    complement: '結核分枝桿菌弄破吞噬體後會被泛素標記，自噬受體再把它送進自噬體。',
    nets: '自噬體能包住被標記的結核分枝桿菌並分解它，但只有一部分菌被處理到。',
  },
  {
    complement: '進入細胞質的沙門氏菌會被泛素標記，自噬受體 NDP52 再把它送去分解。',
    nets: '自噬體能把細胞質裡被標記的沙門氏菌包起來，限制它在細胞質增殖。',
    gbp: 'GBP1 會包覆進入細胞質的沙門氏菌，啟動細胞死亡訊號並抑制它增殖。',
  },
  {},
  {},
];

/** Fixed advice for causes where the counter table says nothing useful; the rest is built from `COUNTER`. */
const CAUSE_TIPS: Record<number, string> = {
  3: '潛伏病毒會躲過偵測，對大部分武器免疫，要先被泛素標記、泛素連接酶或抗原呈現標記，標記期間才會受到一般傷害。',
  4: '蛋白質聚集體多半是借貸到期引來的，普利昂蛋白每次衝撞後也會留下。借貸提早還清，到期就不會有聚集體來襲：粒線體休息點、檢查點暫停與伴護蛋白協助都能還清借貸。',
  5: '巨型病毒的身體撞上去很痛，與它保持距離，專心躲預警圈。',
  6: '出芽病毒會保持距離射出顆粒，優先清掉它。',
  8: '李斯特菌會先停下來蓄力、閃白光，接著朝你當下的位置衝刺；看到它閃光就橫向移動，擊退武器與屏障也能擋住它。',
  9: '輔助病毒本身不太危險，但它周圍的敵人會變快；它會躲在後面，優先清掉它。',
  10: '結核分枝桿菌又慢又耐打，而且會躲開溶酶體與酸；邊退邊用泛素標記、自噬體收拾它，別只靠溶酶體與質子幫浦。',
  11: '沙門氏菌會一直分裂，放著不管會越積越多；範圍武器、泛素標記、自噬體與 GBP 都能對付它。',
  [EnemyType.Prion]: `普利昂蛋白停下來閃光的 ${PRION.aim} 秒內，通道已經鎖定：往兩側走出通道就好，往後退會被追上。它衝完一輪會停下來休息 ${PRION.rest} 秒，那是反擊的時機。`,
  [EnemyType.Fission]: `巨型桿菌閃光 ${FISSION.aim} 秒後會朝閃光時的方向掃出扇形，離開扇形或拉開距離就躲得掉；未分裂時每第 ${FISSION.spinEvery} 次改為全圓橫掃，只能靠距離躲開。分裂之後數量變多，範圍武器比單體武器有效。`,
  [CAUSE.Droplet]: '出芽顆粒瞄準發射當下的位置，橫向移動就能躲開；直線後退通常躲不掉。',
  [CAUSE.Bomb]: `巨型病毒的預警圈亮起 ${BLAST_WARNING} 秒後爆炸，只有圈內會受傷；前方排成一列的圈別往前衝，雷射的直線預警則往兩側移動就能躲開。`,
  [CAUSE.Spectacle]: '大型事件都有預警：細胞毒殺的巨環與組織受壓的通道會先畫出來，看到就走出去；有絲分裂的微管會轉動，貼著中線撿染色體時要留意光束的位置。',
  [CAUSE.Bile]: `氧化壓力區會在出現 ${BILE_WARNING} 秒後生效，預警期間就要走出去；敵人踩進去也會受傷（免疫細胞也會利用活性氧殺死入侵的微生物），可以把敵人引進去。`,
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
  const tip = CAUSE_TIPS[top] ?? (counters.length > 0 ? `${CAUSE_NAMES[top]}怕${counters.join('、')}，下一局可以優先選擇或升級它們。` : '');
  return {
    last: w.lastCause >= 0 ? `最後一擊：${CAUSE_NAMES[w.lastCause]}` : '',
    main: `受傷最多：${CAUSE_NAMES[top]}（${share}%）${w.loan ? `　倒下時仍有借貸（扣押 ${w.loan.held} ATP）` : ''}`,
    tip: tip ? `建議：${tip}` : '',
  };
}

export const decisionTitle = (id: DecisionId): string => DECISION_TEXT[id].title;

/** The inside of a card button: the cell biology comes first, then what the card does in the game, then its price. */
export function cardMarkup(index: number, v: CardView): string {
  return `<kbd>${index + 1}</kbd><div class="icon">${v.icon}</div><div class="tag">${v.tag}</div><h3>${v.title}</h3>${v.fact ? `<div class="fact">${v.fact}</div>` : ''}<p class="rule">${v.body}</p><div class="lv">${v.level}</div>`;
}

export function describeCard(card: Card, w: World): CardView {
  switch (card.kind) {
    case 'weapon': {
      const owned = w.weapons.find((x) => x.id === card.id);
      const t = WEAPONS[card.id];
      if (!card.isNew && card.track && !isStrong(card.id)) {
        const id = card.id as BaseWeaponId;
        return {
          title: t.title,
          tag: `武器升級・${trackName(id, card.track)}`,
          body: stepChange(id, card.track, owned ? stepsOf(owned) : stepsOf({ level: 1 })),
          level: routeLevel(id, card.track, owned, masteryRoom(w.mastery[id], id)),
          icon: ICONS[card.id]!,
          tone: 'weapon',
          fact: t.fact,
        };
      }
      return {
        title: t.title,
        tag: card.isNew ? `新武器 ${weaponSlotsUsed(w) + (isStrong(card.id) ? 0 : 1)}/${MAX_WEAPONS}` : '武器升級',
        body: t.body,
        level: card.isNew ? 'Lv 1' : `Lv ${owned?.level ?? 1} → ${(owned?.level ?? 1) + 1}`,
        icon: ICONS[card.id]!,
        tone: 'weapon',
        fact: t.fact,
      };
    }
    case 'mod': {
      const def = MODS.find((m) => m.id === card.id)!;
      const own = w.weapons.find((x) => x.id === def.weapon);
      const have = own ? modCount(own) : 0;
      return {
        title: MOD_TEXT[card.id].title,
        tag: `改造・${MOD_AXIS[def.axis]}`,
        body: `${WEAPONS[def.weapon].title}：${MOD_TEXT[card.id].body}`,
        level: `改造 ${have} → ${have + 1} / ${MAX_MODS_PER_WEAPON}`,
        icon: ICONS[def.weapon]!,
        tone: 'weapon',
      };
    }
    case 'dutymod': {
      const def = DUTY_MODS.find((m) => m.id === card.id)!;
      const own = w.duties.find((x) => x.id === def.duty);
      const have = own ? modCount(own) : 0;
      return {
        title: DUTY_MOD_TEXT[card.id].title,
        tag: `改造・${MOD_AXIS[def.axis]}`,
        body: `${DUTIES[def.duty].title}：${DUTY_MOD_TEXT[card.id].body}`,
        level: `改造 ${have} → ${have + 1} / ${MAX_MODS_PER_DUTY}`,
        icon: ICONS[def.duty]!,
        tone: 'weapon',
      };
    }
    case 'advance': {
      const t = ADVANCE_TEXT[card.id];
      return {
        title: t.title,
        tag: card.tier === 1 ? '轉職 I' : '轉職 II・完全體',
        body: card.tier === 1 ? t.first : t.second,
        level: card.tier === 1 ? `Lv ${ADVANCE_AT[0]} 轉職，選定後不能更改` : `Lv ${ADVANCE_AT[1]} 進階`,
        icon: ICONS.advance!,
        tone: 'util',
        fact: t.fact,
      };
    }
    case 'perk': {
      const t = PERKS[card.id];
      return { title: t.title, tag: '被動能力', body: t.body, level: `Lv ${w.perkLevels[card.id]} → ${w.perkLevels[card.id] + 1}`, icon: ICONS[card.id]!, tone: 'perk' };
    }
    case 'duty': {
      const owned = w.duties.find((x) => x.id === card.id);
      const t = DUTIES[card.id];
      if (!card.isNew && card.track) {
        return {
          title: t.title,
          tag: `勤務升級・${trackName(card.id, card.track)}`,
          body: stepChange(card.id, card.track, owned ? stepsOf(owned) : stepsOf({ level: 1 })),
          level: routeLevel(card.id, card.track, owned, masteryRoom(w.mastery[card.id], card.id)),
          icon: ICONS[card.id]!,
          tone: 'weapon',
          fact: t.fact,
        };
      }
      return {
        title: t.title,
        tag: card.isNew ? '新勤務' : '勤務升級',
        body: t.body,
        level: card.isNew ? 'Lv 1' : `Lv ${owned?.level ?? 1} → ${(owned?.level ?? 1) + 1}`,
        icon: ICONS[card.id]!,
        tone: 'weapon',
        fact: t.fact,
      };
    }
    case 'decision': {
      const d = DECISION_DEF[card.id], t = DECISION_TEXT[card.id];
      const sz = d.loan === undefined ? null : LOAN_SIZES[d.loan];
      const cost = decisionCost(card.id);
      return {
        title: t.title,
        tag: `${TIER_NAMES[d.tier]}${d.field ? '・擅長' : ''}`,
        body: t.body,
        level: cost,
        icon: ICONS[t.icon]!,
        tone: sz || t.cost ? 'risk' : 'util',
        fact: t.fact,
      };
    }
    case 'decline':
      return { title: '婉拒', body: `不做決定，讓細胞穩住片刻，回復 ${Math.round(DECLINE_HEAL * 100)}% ATP。`, tag: '不選', level: '', icon: ICONS.decline!, tone: 'util' };
    case 'heal':
      return { title: 'ATP 補給', body: '立即回復 40 點 ATP。', tag: '補給', level: '', icon: ICONS.heal!, tone: 'util' };
    case 'bonus':
      return { title: '額外養分', body: '立即獲得相當於 30% 升級所需的經驗。', tag: '補給', level: '', icon: ICONS.bonus!, tone: 'util' };
  }
}

/** The first hint of a run: what the lanes on the floor, or the walker's own build-up, do for this character. */
export function trackLine(id: CharacterId): string {
  const d = CHARACTER_DEFS[id];
  if (d.run) {
    const keeps = d.run.keep >= 1 ? '受傷不會中斷累積。' : '受傷會中斷累積。';
    return `不停下來地移動會累積加速，${d.run.ramp} 秒後多出 +${Math.round(d.run.boost * 100)}%，停下就會迅速消退，${keeps}走過的地方會留下新生鏈，踩進去的敵人減速。`;
  }
  const way = d.track > 0 ? '往細胞外圍' : '往細胞中心';
  return `地上發亮的細線是微管軌道。沿著軌道${way}走，移動 +${Math.round((MT_BOOST - 1) * 100)}%。`;
}

const delta = (m: number): string => {
  const p = Math.round((m - 1) * 100);
  return p > 0 ? `+${p}%` : p === 0 ? '±0%' : `${p}%`;
};

/** The two families shown on the first step of the character screen. */
export function familyView(id: FamilyId): { name: string; latin: string; blurb: string; icon: string } {
  return id === 'motor'
    ? { name: '馬達蛋白', latin: 'Motor proteins', blurb: '沿微管軌道行走，朝對的方向走就會加速。', icon: CHARACTER_ICONS.kinesin! }
    : { name: '核酸聚合酶', latin: 'Polymerases', blurb: '沿模板連續合成，不停下來就越走越快，走過的路上留下新生鏈。', icon: CHARACTER_ICONS.dnap! };
}

/** The numbers come from `CHARACTER_DEFS`, so the card cannot drift from the simulation. */
export function characterView(id: CharacterId): { name: string; latin: string; blurb: string; traits: string[]; icon: string; family: FamilyId } {
  const d = CHARACTER_DEFS[id];
  const run = d.run ? `連續移動 ${d.run.ramp} 秒達 +${Math.round(d.run.boost * 100)}%` : '';
  const trail = d.trail ? `新生鏈留存 ${d.trail.life} 秒` : '';
  switch (id) {
    case 'dynein':
      return {
        name: '動力蛋白', latin: 'Dynein', blurb: '沿微管朝細胞中心走，把貨往內拉。', family: d.family,
        traits: [`移動 ${delta(d.speed)}`, `ATP 上限 ${delta(d.hp)}`, `吸附範圍 ${delta(d.magnet)}`], icon: CHARACTER_ICONS.dynein!,
      };
    case 'rnap':
      return {
        name: 'RNA 聚合酶', latin: 'RNA polymerase', blurb: '以 DNA 為模板合成 RNA，起步快，但受傷就要重新累積。', family: d.family,
        traits: [`移動 ${delta(d.speed)}`, `ATP 上限 ${delta(d.hp)}`, `吸附範圍 ${delta(d.magnet)}`, run, trail], icon: CHARACTER_ICONS.rnap!,
      };
    case 'dnap':
      return {
        name: 'DNA 聚合酶', latin: 'DNA polymerase', blurb: '以 DNA 為模板複製 DNA，累積得慢，但有校對，受傷也不會中斷。', family: d.family,
        traits: [`移動 ${delta(d.speed)}`, `ATP 上限 ${delta(d.hp)}`, `武器擊退 ${delta(d.knock)}`, run, trail], icon: CHARACTER_ICONS.dnap!,
      };
    default:
      return {
        name: '驅動蛋白', latin: 'Kinesin', blurb: '沿微管朝細胞外圍走，把貨往外送。', family: d.family,
        traits: [`移動 ${delta(d.speed)}`, `ATP 上限 ${delta(d.hp)}`, `武器擊退 ${delta(d.knock)}`], icon: CHARACTER_ICONS.kinesin!,
      };
  }
}

export function formatTime(seconds: number): string {
  const s = Math.floor(seconds);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
