import {
  BACTERIA_REFORM_DELAY, BLAST_WARNING, BOSS_EVERY, BOSS_FIRST_AT, FISSION, PRION, type BossKind, BOSS_PHASE_HP, BOSS_VICTORY_HEAL, bossHpFactor, bossVolleySize,
  COLONY_CELLS, COLONY_FIRST_AT, COUNTER, ENEMY_DEFS, EnemyType, HELPER_BOOST, HELPER_FIRST_AT, HELPER_MAX, HELPER_RADIUS,
  HELPER_RANGE_MAX, HELPER_RANGE_MIN, INVADER_FIRST_AT, LATENT_FIRST_AT, LISTERIA_EVERY, LISTERIA_FIRST_AT, LISTERIA_LUNGE, LISTERIA_WIND,
  MTB_FIRST_AT, REFORM_SPAWN_HP_FACTOR, SALMONELLA_COPY_HP, SALMONELLA_EVERY, SALMONELLA_FIRST_AT, SALMONELLA_MAX, SHOT_DAMAGE, SHOT_SPEED, SNEEZER_EVERY, SNEEZER_FIRST_AT, SNEEZER_RANGE_MAX, SNEEZER_RANGE_MIN,
  VIRION_FIRST_AT, WEAPON_IDS, type EnemyTypeId,
} from '../sim/index.ts';
import { hpScale } from '../sim/difficulty.ts';
import { BOSS_KIND_PHASES, BOSS_PHASES, CAUSE_NAMES, COUNTER_FACT, formatTime, WEAPON_NAMES } from './text.ts';

type EnemyInfo = {
  role: string;
  color: string;
  firstAt?: number;
  behavior: string;
  advice: string;
};

const PERCENT = (factor: number): number => Math.round(factor * 100);

const INFO: Record<EnemyTypeId, EnemyInfo> = {
  [EnemyType.Salesman]: {
    role: '群聚近戰', color: '#ef8ea7', firstAt: 0,
    behavior: '從四周成群靠近，碰到角色時扣除 ATP。',
    advice: '保持移動，趁敵群聚在一起時以溶酶體或其他範圍武器清出退路。',
  },
  [EnemyType.Flyer]: {
    role: '快速近戰', color: '#ebbf73', firstAt: VIRION_FIRST_AT,
    behavior: '體型小、追擊快。病毒工廠被擊敗後也會釋出一群病毒顆粒。',
    advice: '提早轉向，留出與下一群敵人的間距。泛素連接酶對它有傷害加成。',
  },
  [EnemyType.Opportunist]: {
    role: '重組', color: '#c3a5f4', firstAt: INVADER_FIRST_AT,
    behavior: `第一次被單體攻擊擊敗後，${BACTERIA_REFORM_DELAY} 秒後會以 ${PERCENT(REFORM_SPAWN_HP_FACTOR)}% 生命重組。被範圍傷害擊敗時不會重組。`,
    advice: '用質子幫浦或自噬體以範圍傷害擊敗，就不會重組；溶酶體與泛素標記對它傷害較高，但單體擊敗後仍會重組，避免走回原路時又碰上一批。',
  },
  [EnemyType.Virus]: {
    role: '標記解盾', color: '#bdcbd9', firstAt: LATENT_FIRST_AT,
    behavior: '未被標記時免疫一般傷害。發炎體與整合壓力反應仍能對未標記的潛伏病毒造成一半傷害。',
    advice: '先用泛素標記、泛素連接酶或抗原呈現讓它露出破綻，再用其他武器輸出。',
  },
  [EnemyType.Collector]: {
    role: '借貸反撲', color: '#f2cf77',
    behavior: '借貸到期時成群來襲。出現數量依借貸規模而異，大額借貸可能引來更耐打的聚集體。普利昂蛋白每次衝刺結束，也會在終點留下較弱的聚集體。',
    advice: '在到期前用粒線體休息點或其他還款方式還清。若已來襲，自噬體有額外傷害。',
  },
  [EnemyType.Boss]: {
    role: 'Boss', color: '#f5b178', firstAt: BOSS_FIRST_AT,
    behavior: `巨型病毒會持續投放囊泡炸彈，也會鎖定位置射出雷射。血量降到門檻時召出護衛，後續變體的生命和攻擊會提高，通常相隔 ${BOSS_EVERY / 60} 分鐘登場。`,
    advice: '和本體保持距離，看到預警圈就走出去。先準備能標記潛伏病毒的武器，以免第二階段被護衛堵住。',
  },
  [EnemyType.Prion]: {
    role: 'Boss', color: '#e889d0', firstAt: BOSS_FIRST_AT + BOSS_EVERY,
    behavior: `錯誤摺疊的蛋白質。它會追著你走，停下來閃光 ${PRION.aim} 秒鎖定一條通道，接著以每秒 ${PRION.dashSpeed} 公尺衝過你站的位置再多衝 ${PRION.overshoot} 公尺，終點留下蛋白質聚集體。生命越低，一輪衝撞的次數越多，最後還會讓身邊的敵人錯誤摺疊而變強。第二隻 Boss 起，三種 Boss 隨機登場，但不會連續兩隻相同。`,
    advice: '看到通道就往兩側走出去，別沿著通道後退。衝完一輪它會停下來，趁這時輸出；最後階段的紫色圈亮起時，把敵人帶離它身邊。',
  },
  [EnemyType.Fission]: {
    role: 'Boss', color: '#b6e85f', firstAt: BOSS_FIRST_AT + BOSS_EVERY,
    behavior: `巨型桿菌。靠近你時閃光 ${FISSION.aim} 秒，朝你的方向用鞭毛掃出扇形，未分裂時偶爾整圈掃。生命剩一半時分裂成兩隻各自滿血的小菌，小菌再分裂一次，最多四隻；越小走得越快，掃擊範圍與傷害越小。第二隻 Boss 起，三種 Boss 隨機登場，但不會連續兩隻相同。`,
    advice: '保持在掃擊範圍外，或繞到它背後。分裂之後改用範圍武器，別讓四隻同時貼上來；全部清掉才算擊敗。',
  },
  [EnemyType.Sneezer]: {
    role: '遠距射擊', color: '#b2da79', firstAt: SNEEZER_FIRST_AT,
    behavior: `會嘗試與角色保持 ${SNEEZER_RANGE_MIN}～${SNEEZER_RANGE_MAX} 公尺，並約每 ${SNEEZER_EVERY} 秒射出一顆出芽顆粒。顆粒基礎傷害 ${SHOT_DAMAGE} ATP，移速 ${SHOT_SPEED} 公尺／秒。`,
    advice: '顆粒瞄準發射當下的位置。橫向走位可閃避，過氧化物酶體的護盾也能攔下顆粒。',
  },
  [EnemyType.Colony]: {
    role: '擊敗分裂', color: '#96c7f1', firstAt: COLONY_FIRST_AT,
    behavior: `緩慢逼近，被擊敗後會釋出 ${COLONY_CELLS} 顆半血的病毒顆粒。`,
    advice: '用溶酶體或鈣離子波擊敗本體，留著下一次範圍攻擊處理散開的病毒。',
  },
  [EnemyType.Listeria]: {
    role: '蓄力衝刺', color: '#eda3d9', firstAt: LISTERIA_FIRST_AT,
    behavior: `每次重新開始移動後約 ${LISTERIA_EVERY} 秒，會停下並亮起約 ${LISTERIA_WIND} 秒，接著朝角色當下的位置衝刺約 ${LISTERIA_LUNGE} 公尺。減速也會拖慢蓄力。`,
    advice: '看到它停下蓄力就橫向走位。可用網格蛋白籠拉開距離。',
  },
  [EnemyType.Helper]: {
    role: '敵群增益', color: '#c1acf9', firstAt: HELPER_FIRST_AT,
    behavior: `通常離角色約 ${HELPER_RANGE_MIN}～${HELPER_RANGE_MAX} 公尺，平時場上最多 ${HELPER_MAX} 隻，地形事件引來的一波不受這個限制。半徑 ${HELPER_RADIUS} 公尺內的其他敵人移速提高 ${PERCENT(HELPER_BOOST - 1)}%，Boss 與輔助病毒除外。`,
    advice: '優先清掉光環中心的輔助病毒，附近敵人的加速就會消失。',
  },
  [EnemyType.Mycobacterium]: {
    role: '厚壁坦克', color: '#eb528c', firstAt: MTB_FIRST_AT,
    behavior: `移動很慢，但生命多、接觸傷害高，基礎生命是入侵細菌的 ${ENEMY_DEFS[EnemyType.Mycobacterium]!.hp / ENEMY_DEFS[EnemyType.Opportunist]!.hp} 倍。原型結核分枝桿菌生長緩慢，細胞壁含蠟質的分枝菌酸，所以遊戲裡它又慢又耐打。`,
    advice: '它走得慢，邊退邊打就好；溶酶體與質子幫浦對它效果差，改用泛素標記、自噬體或其他武器。',
  },
  [EnemyType.Salmonella]: {
    role: '複製增生', color: '#40d9cc', firstAt: SALMONELLA_FIRST_AT,
    behavior: `約每 ${SALMONELLA_EVERY} 秒分裂一次，場上達 ${SALMONELLA_MAX} 隻後不再分裂；分出的新菌只有 ${PERCENT(SALMONELLA_COPY_HP)}% 生命。被減速時分裂也會變慢。原型沙門氏菌能在腸上皮細胞的細胞質裡大量增殖。`,
    advice: '放著不管會越積越多，優先處理；範圍武器可以一次清掉分出的小菌。泛素標記、自噬體與 GBP 都對它有效。',
  },
};

export const ENEMY_CATALOG = Object.values(EnemyType).map((id) => {
  const info = INFO[id];
  const { firstAt } = info;
  const matchup = COUNTER[id] ?? {};
  const encounter = firstAt === undefined ? '借貸到期' : firstAt === 0 ? '開局起' : formatTime(firstAt) + ' 起';
  return {
    ...info, id, name: CAUSE_NAMES[id]!, encounter, stats: ENEMY_DEFS[id]!,
    matchups: WEAPON_IDS.flatMap((weapon) => {
      const multiplier = matchup[weapon] ?? 1;
      return multiplier === 1 ? [] : [{ weapon, name: WEAPON_NAMES[weapon], multiplier, fact: COUNTER_FACT[id]?.[weapon] ?? '' }];
    }),
  };
}).sort((a, b) => (a.firstAt ?? Infinity) - (b.firstAt ?? Infinity));

export const BOSS_FIRST_HP = Math.round(ENEMY_DEFS[EnemyType.Boss]!.hp * hpScale(BOSS_FIRST_AT) * bossHpFactor(0));
/** Hit points of a later boss if it comes second, at the earliest time it can. */
export const laterBossHp = (type: EnemyTypeId): number => Math.round(ENEMY_DEFS[type]!.hp * hpScale(BOSS_FIRST_AT + BOSS_EVERY) * bossHpFactor(1));

const [second, third] = BOSS_PHASE_HP.map(PERCENT);
const VIRUS_GUIDE = [
  { name: BOSS_PHASES[0], health: `高於 ${second}%`, behavior: `第一隻 Boss 每波放置 ${bossVolleySize(0, 0)} 個預警圈，${BLAST_WARNING} 秒後在圈內的人會受傷。它也會在你前進的方向前面排一列圈，或鎖定你的位置射出雷射：別往前衝，雷射往兩側移動就能躲開。後續變體每波能放更多預警圈。` },
  { name: BOSS_PHASES[1], health: `高於 ${third}%，至 ${second}%`, behavior: `每波增加到 ${bossVolleySize(0, 1)} 個圈，間隔縮短，並召出潛伏病毒。標記後再處理護衛。` },
  { name: BOSS_PHASES[2], health: `${third}% 以下`, behavior: `每波 ${bossVolleySize(0, 2)} 個圈、間隔更短，雷射也更頻繁，並改為召出有額外生命的入侵細菌。` },
];

const PRION_GUIDE = [
  { name: BOSS_KIND_PHASES.prion[0]!, health: `高於 ${second}%`, behavior: `每輪衝刺 ${PRION.chain[0]} 次，終點留下 ${PRION.aggregates[0]} 個聚集體，衝完停下 ${PRION.rest} 秒。` },
  { name: BOSS_KIND_PHASES.prion[1]!, health: `高於 ${third}%，至 ${second}%`, behavior: `每輪連續衝刺 ${PRION.chain[1]} 次，兩次之間只瞄準 ${PRION.reaim} 秒。` },
  { name: BOSS_KIND_PHASES.prion[2]!, health: `${third}% 以下`, behavior: `每輪連續衝刺 ${PRION.chain[2]} 次，終點留下 ${PRION.aggregates[2]} 個聚集體。身邊的紫色圈在上一個圈引爆後每隔 ${PRION.pulseEvery} 秒亮起，半徑 ${PRION.pulseRadius} 公尺，${PRION.pulseWarn} 秒後圈內最多 ${PRION.pulseMax} 個敵人錯誤摺疊：生命、體型、移速與傷害變為 ${PRION.pulseBoost} 倍，並補滿生命。` },
];
const FISSION_GUIDE = [
  { name: BOSS_KIND_PHASES.fission[0]!, health: '一隻', behavior: `扇形掃擊每 ${FISSION.wait[0]} 秒一次，每 ${FISSION.spinEvery} 次改為整圈掃。生命剩 ${PERCENT(FISSION.split)}% 時分裂。` },
  { name: BOSS_KIND_PHASES.fission[1]!, health: '兩隻', behavior: `每隻是原本的 ${PERCENT(FISSION.childHp)}% 生命、體型與傷害縮小，走得更快，各自再到一半時分裂。` },
  { name: BOSS_KIND_PHASES.fission[2]!, health: '四隻', behavior: `不再分裂，移速是原本的 ${FISSION.pace[2]} 倍，掃擊間隔 ${FISSION.wait[2]} 秒。四隻都清掉才算擊敗。` },
];
export const BOSS_GUIDES: Record<BossKind, readonly { name: string; health: string; behavior: string }[]> = { virus: VIRUS_GUIDE, prion: PRION_GUIDE, fission: FISSION_GUIDE };

export const BOSS_REWARD = `依時程登場的 Boss 被擊敗後，回復最大 ATP 的 ${PERCENT(BOSS_VICTORY_HEAL)}%（終局工坊召喚的不回復），並掉落經驗結晶。`;
