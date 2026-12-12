import type { SynergyId } from '../sim/index.ts';

export interface ManualEntry {
  title: string;
  tag: string;
  body: string;
  /** What the evidence rests on and where it stops, so a reader can tell a textbook point from an open one. */
  limits: string;
}

/**
 * The handbook: cell biology told by what each part does, never by what the game calls it. One chapter per weapon combination,
 * keyed by it so a new combination cannot ship without its chapter; nothing here says that a combination exists.
 * Sources and limits are recorded in docs/factcheck.md.
 */
export const MANUAL: Record<SynergyId, ManualEntry> = {
  acidify: {
    title: '酸性的消化隔間',
    tag: '胞器・分解',
    body: '細胞內有一種專司分解的隔間，裡面的水解酶大多要在酸性的環境下才有活性。隔間的膜上嵌著一種耗用 ATP 的氫離子泵（V 型 ATP 酶），不斷把氫離子打進去，這份酸度才維持得住。泵一停，隔間裡的酵素分解起來就慢得多。',
    limits: '酸度的數值因細胞類型與條件而異，這裡不列數字；泵的組裝受養分調控的細節仍未證實。',
  },
  chain: {
    title: '標籤、挑選與切割',
    tag: '蛋白質品管',
    body: '細胞用一種只有 76 個胺基酸的小蛋白當標籤。E3 連接酶負責認出該被處理的蛋白質，並把標籤一個接一個串成鏈接上去；一條夠長的鏈會被桶狀的蛋白質切割複合體認出，目標蛋白被拉進桶中切成短胜肽，標籤則被回收再用。',
    limits: '鏈的接法決定訊號的意思，常被引用的降解訊號是以第 48 位離胺酸相連、四個以上的鏈；其他接法的鏈多半不是降解訊號。',
  },
  fusion: {
    title: '打包、融合、分解',
    tag: '胞內回收',
    body: '細胞要清掉不要的內容物時，會長出一個雙層膜的囊泡把它包起來。囊泡成熟之後，與酸性的消化隔間融合，內容物才真正被分解，原料回到細胞質重新使用。',
    limits: '融合所需的分子（例如 STX17 與 HOPS 複合體）之間的分工仍有爭議；也有不經囊泡、直接送進消化隔間的途徑。',
  },
  xeno: {
    title: '胞質中的細菌與誘導型 GTP 酶',
    tag: '先天免疫',
    body: '干擾素會誘導一大家族的 GTP 酶表現。它們聚集到闖進胞質的細菌或受損的囊泡上，破壞膜並讓細菌暴露出來；被盯上的目標常被接上標籤，銜接蛋白再把它交給雙層膜的囊泡去清除。',
    limits: '多數證據來自小鼠細胞與少數人類細胞的實驗；這些 GTP 酶同時也參與另一條發炎訊號，兩條路徑如何分配仍有爭議。',
  },
  endo: {
    title: '貨物的內吞旅程',
    tag: '膜運輸',
    body: '從細胞膜內吞進來的貨物，先被一層三腳架形的外被蛋白包成小囊泡，脫去外被後併入早期的內體。內體膜上的氫離子泵逐步把內部酸化，成熟為晚期內體，再與消化隔間融合，貨物最終在酸性的環境中被分解。',
    limits: '三腳架形外被蛋白只是眾多內吞途徑之一；氫離子泵作用在內體的膜上，而不是在外被上。',
  },
  pexo: {
    title: '含氧化酶的小胞器的維修與清理',
    tag: '胞器・氧化代謝',
    body: '有一類小胞器專司含氧化酶的反應，反應會產生過氧化氫，所以裡面也裝著把它分解掉的酵素。它靠一個匯入受體把蛋白質運進去，受體用完要回收，回收的過程需要 E3 連接酶接上標籤。氧化壓力很高的時候，標籤也可能標在整個小胞器上，引導它被清除。',
    limits: '受體回收的細節仍未完全釐清；清除整個小胞器的機制主要來自培養細胞的實驗，尚未在動物體內確認。',
  },
  tether: {
    title: '釘在膜上的病毒顆粒',
    tag: '先天免疫',
    body: '有些病毒在細胞表面出芽之後，會被一種由干擾素誘導表現的膜蛋白釘在細胞膜上，離不開細胞。細胞自己的 E3 連接酶可以把被釘住的病毒顆粒送進晚期內體；某些病毒的蛋白則反過來把標籤接在這種膜蛋白上，使它被降解，子代病毒才得以釋出。',
    limits: '人類免疫缺乏病毒的 Vpu 蛋白是否直接使它被接上標籤仍未證實；被釘住的病毒顆粒最終去向也有爭議，多數實驗用的是過量表現的培養細胞。',
  },
  calcium: {
    title: '鈣訊號與消化隔間的增生',
    tag: '訊號傳遞',
    body: '細胞內的鈣訊號常以波的形式擴散。飢餓的時候，消化隔間膜上的通道釋放出鈣，活化鈣調神經磷酸酶，使調節因子 TFEB 進入細胞核，啟動製造更多消化隔間與回收機器的基因。',
    limits: '這條通路在培養細胞與小鼠肌肉中研究得較多，並不是內質網釋放的那種鈣波；鈣波本身最完整的紀錄來自神經元。',
  },
};

/** The order the chapters are read in: from the digestive sac outward to the cell's defences and signals. */
export const MANUAL_ORDER: readonly SynergyId[] = ['acidify', 'endo', 'fusion', 'chain', 'pexo', 'calcium', 'tether', 'xeno'];
