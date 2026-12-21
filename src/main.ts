import './ui/style.css';
import { GameRenderer } from './render/renderer.ts';
import { CharacterPreview } from './render/character-preview.ts';
import { CHARACTER_DEFS, CHARACTER_IDS, chooseCard, createGame, crystalsFor, DT, forgeReady, LEVEL_CAP, infectionFor, isCharacter, isInfection, rerollChoices, startSpectacle, stepWorld, FAMILY_IDS, type CharacterId, type FamilyId, type World } from './sim/index.ts';
import { spawnEnemy } from './sim/enemies.ts';
import { Sound, type AudioLike } from './audio/sound.ts';
import { CALM, EPIC, LULLABY, Music, moodFor, type Deck } from './audio/music.ts';
import { Hud } from './ui/hud.ts';
import { ForgeView } from './ui/forge.ts';
import { TreeView } from './ui/tree.ts';
import type { TabId } from './ui/treedata.ts';
import { BestiaryView } from './ui/bestiary.ts';
import { META_TOTAL, MetaStore } from './ui/meta.ts';
import { BoardView } from './ui/board.ts';
import { BOARD_CONFIG } from './net/config.ts';
import { deriveIdentity, signingSupported, type Identity } from './net/identity.ts';
import { boardEnabled, byRank, cleanName, NAME_MAX, nameKey, nameStatus, submitRun, type Run } from './net/leaderboard.ts';
import { worthOf } from './net/save.ts';
import { CloudSync, TAKEN, type Outcome } from './ui/cloud.ts';
import { BOSS_LINES, characterView, familyView, DUTY_NAMES, formatTime, INFECTION_TEXT, investigate, LANDMARKS, trackLine, WEAPON_NAMES } from './ui/text.ts';

type Phase = 'title' | 'playing' | 'paused' | 'over';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const params = new URLSearchParams(location.search);
// Dev server only: the production build drops the debug hooks (window.__coo and the stats overlay).
const debug = import.meta.env.DEV && params.has('debug');

/** Probes a throwaway canvas so the game canvas keeps the context attributes the renderer asks for. */
function webgl2Available(): boolean {
  try {
    return document.createElement('canvas').getContext('webgl2') !== null;
  } catch {
    return false;
  }
}

function showNoWebGL(): void {
  const box = document.createElement('section');
  box.className = 'overlay';
  const title = document.createElement('h2');
  title.textContent = '無法啟動畫面';
  const why = document.createElement('p');
  why.className = 'hint';
  why.textContent = '這個遊戲需要 WebGL 2，但瀏覽器沒有提供。請確認瀏覽器已開啟硬體加速（圖形加速），或換用較新的 Chrome、Edge、Firefox 後重新整理。';
  box.append(title, why);
  document.body.append(box);
}

const canvas = $<HTMLCanvasElement>('game');
if (!webgl2Available()) {
  showNoWebGL();
  throw new Error('WebGL2 is not available');
}
const renderer = new GameRenderer(canvas);
const hud = new Hud();
const title = $('title');
const previewMotion: Record<CharacterId, string> = {
  kinesin: '驅動蛋白沿微管向外步進',
  dynein: '動力蛋白沿微管向內步進',
  rnap: 'RNA 聚合酶留下細點狀的新生鏈',
  dnap: 'DNA 聚合酶留下較粗的新生鏈',
};
let preview: CharacterPreview | undefined;
try {
  preview = new CharacterPreview($<HTMLCanvasElement>('characterPreview'));
} catch {
  // Character selection still works if the browser cannot allocate a second WebGL context.
  $('specimen').hidden = true;
}

const store = {
  get(key: string): string | null {
    try { return localStorage.getItem(key); } catch { return null; }
  },
  set(key: string, value: string): void {
    try { localStorage.setItem(key, value); } catch { /* storage may be blocked */ }
  },
};

const reduceBox = $<HTMLInputElement>('reduce');
const storedReduce = store.get('coo.reduce');
reduceBox.checked = storedReduce !== null ? storedReduce === '1' : matchMedia('(prefers-reduced-motion: reduce)').matches;
function applyReducedEffects(): void {
  renderer.setReduceFlash(reduceBox.checked);
  document.documentElement.classList.toggle('reduce-effects', reduceBox.checked);
}
applyReducedEffects();
reduceBox.addEventListener('change', () => {
  store.set('coo.reduce', reduceBox.checked ? '1' : '0');
  applyReducedEffects();
});

const muteBox = $<HTMLInputElement>('mute');
muteBox.checked = store.get('coo.mute') === '1';
const sound = new Sound(() => {
  const Context = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  return Context ? (new Context() as unknown as AudioLike) : undefined;
}, muteBox.checked);
const musicDecks: HTMLAudioElement[] = [];
const music = new Music(() => {
  const a = new Audio();
  a.preload = 'auto';
  musicDecks.push(a);
  return a as Deck;
}, './music/', muteBox.checked);
// The decks join the effects at the bus limiter once the audio context exists, so the two together cannot clip.
let musicRouted = false;
music.setMood('calm');
for (const t of [...CALM, ...EPIC, LULLABY]) {
  const li = document.createElement('li');
  li.textContent = `${t.title}　${t.performer}`;
  $('musicCredits').append(li);
}
function setMuted(muted: boolean): void {
  muteBox.checked = muted;
  store.set('coo.mute', muted ? '1' : '0');
  sound.setMuted(muted);
  music.setMuted(muted);
}
muteBox.addEventListener('change', () => setMuted(muteBox.checked));
// Music and effects volumes, 0 to 100 percent of the calibrated level (docs/music.md); the settings dialog and the pause
// screen each have a pair of sliders, kept in step. The square makes equal slider steps sound roughly equal.
const volumeSliders = [...document.querySelectorAll<HTMLInputElement>('input[data-vol]')];
function setVolume(kind: 'music' | 'sfx', percent: number): void {
  const p = Math.min(100, Math.max(0, Math.round(percent)));
  store.set(`coo.vol.${kind}`, String(p));
  (kind === 'music' ? music : sound).setVolume((p / 100) ** 2);
  for (const s of volumeSliders) {
    if (s.dataset.vol !== kind) continue;
    s.value = String(p);
    s.nextElementSibling!.textContent = `${p}%`;
  }
}
for (const kind of ['music', 'sfx'] as const) setVolume(kind, Number(store.get(`coo.vol.${kind}`) ?? 100));
for (const s of volumeSliders) s.addEventListener('input', () => setVolume(s.dataset.vol as 'music' | 'sfx', Number(s.value)));
// Browsers only start audio after a gesture; Chrome counts a touch on its release.
for (const type of ['pointerdown', 'pointerup', 'keydown']) addEventListener(type, () => {
  sound.unlock();
  if (!musicRouted && sound.ready) musicRouted = musicDecks.every((a) => sound.route(a));
  music.unlock();
}, true);

function newSeed(): number {
  const fixed = params.get('seed');
  if (fixed !== null && Number.isFinite(Number(fixed))) return Number(fixed) >>> 0;
  return (Date.now() ^ Math.floor(performance.now() * 1000)) >>> 0;
}

const meta = new MetaStore();
// The longest run used to live under its own key; it now travels with the rest of the progress.
meta.noteBest(Number(store.get('coo.best') ?? 0));

/** A run's infection comes from its seed; `?infection=` forces one for testing. */
function newGame(who: CharacterId): World {
  const seed = newSeed();
  const forced = params.get('infection');
  return createGame(seed, meta.levels, who, isInfection(forced) ? forced : infectionFor(seed), meta.mastery);
}
const storedCharacter = store.get('coo.character');
let character: CharacterId = isCharacter(storedCharacter) ? storedCharacter : 'kinesin';
let world: World = newGame(character);
let phase: Phase = 'title';
let deadAt = 0;
let acc = 0;
let alpha = 1;

const show = (id: string, visible: boolean): void => { $(id).hidden = !visible; };

/** Replaced once the cloud sync exists; until then there is nothing to compare against. */
let refreshPending: () => void = () => {};

function refreshBest(): void {
  $('best').textContent = meta.best > 0 ? formatTime(meta.best) : '尚無紀錄';
  $('crystals').textContent = String(meta.crystals);
  refreshPending();
}
refreshBest();

const charBox = $('chars');
const famBox = $('fams');
const familyOf = (id: CharacterId): FamilyId => CHARACTER_DEFS[id].family;
const membersOf = (f: FamilyId): CharacterId[] => CHARACTER_IDS.filter((id) => familyOf(id) === f);
/** The variant last picked in each family, so switching families comes back to the same one. */
const lastIn: Record<string, CharacterId> = {};

function chooseCharacter(id: CharacterId): void {
  character = id;
  $('specimenMotion').textContent = previewMotion[id];
  $('specimen').dataset.character = id;
  lastIn[familyOf(id)] = id;
  store.set('coo.character', id);
  const fam = familyOf(id);
  for (const b of Array.from(charBox.children)) {
    const el = b as HTMLElement;
    el.hidden = familyOf(el.dataset.id as CharacterId) !== fam;
    el.setAttribute('aria-checked', String(el.dataset.id === id));
  }
  for (const b of Array.from(famBox.children)) b.setAttribute('aria-checked', String((b as HTMLElement).dataset.id === fam));
  if (phase === 'title') world = newGame(id);
}
function chooseFamily(f: FamilyId): void {
  chooseCharacter(lastIn[f] ?? membersOf(f)[0]!);
}
for (const f of FAMILY_IDS) {
  const v = familyView(f);
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'fam';
  b.dataset.id = f;
  b.setAttribute('role', 'radio');
  b.innerHTML = `<span class="ficon">${v.icon}</span><span class="ftext"><b>${v.name}</b><em>${v.latin}</em><small>${v.blurb}</small></span>`;
  b.addEventListener('click', () => chooseFamily(f));
  famBox.append(b);
}
for (const id of CHARACTER_IDS) {
  const v = characterView(id);
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'char';
  b.dataset.id = id;
  b.setAttribute('role', 'radio');
  b.innerHTML = `<span class="cicon">${v.icon}</span><b>${v.name}</b><em>${v.latin}</em><p>${v.blurb}</p><small class="traits">${v.traits.filter((t) => t !== '').map((t) => `<span>${t}</span>`).join('')}</small>`;
  b.addEventListener('click', () => chooseCharacter(id));
  charBox.append(b);
}
chooseCharacter(character);

let capSaid = false;

function begin(): void {
  reportSerial++;
  capSaid = false;
  world = newGame(character);
  acc = 0;
  alpha = 1;
  phase = 'playing';
  show('title', false);
  show('over', false);
  show('pause', false);
  hud.hideCards();
  hud.reset();
  hud.say(world, trackLine(character), 10);
  hud.show(true);
  sound.unlock();
  sound.cue('start');
  if (debug) exposeDebug();
}

/** Leaves the report for the title screen with a fresh world, so the next run starts from the same place a page load does. */
function toTitle(): void {
  if (phase !== 'over') return;
  reportSerial++;
  phase = 'title';
  chooseCharacter(character);
  show('over', false);
  show('title', true);
  refreshBest();
  $('start').focus({ preventScroll: true });
}

function pause(): void {
  if (phase !== 'playing' || hud.cardsOpen) return;
  phase = 'paused';
  hud.showBuild(world);
  $('pauseForge').hidden = !forgeReady(world);
  show('pause', true);
  sound.setPaused(true);
  music.setPaused(true);
}

function resume(): void {
  if (phase !== 'paused') return;
  phase = 'playing';
  show('pause', false);
  sound.setPaused(false);
  music.setPaused(false);
}

let myName = cleanName(store.get('coo.name') ?? '');
/** Counts reports, so an answer that arrives after the player moved on does not write over the next one. */
let reportSerial = 0;
const nameInput = $<HTMLInputElement>('oName');
nameInput.maxLength = NAME_MAX;
const uploadNote = (text: string): void => { $('oBoardNote').textContent = text; };
const wait = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

function refreshBoardButton(): void {
  const on = boardEnabled();
  $('boardOpen').hidden = !on;
  $('saveOpen').hidden = !on;
}
refreshBoardButton();

for (const [opener, dialog] of [['saveOpen', 'saveDialog'], ['settingsOpen', 'settingsDialog'], ['creditsOpen', 'creditsDialog']] as const) {
  const box = $<HTMLDialogElement>(dialog);
  $(opener).addEventListener('click', () => box.showModal());
  box.querySelector('[data-close]')!.addEventListener('click', () => box.close());
  // A click on the backdrop lands on the dialog itself, outside its content box.
  box.addEventListener('click', (ev) => {
    const r = box.getBoundingClientRect();
    if (ev.target === box && (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom)) box.close();
  });
}
$<HTMLDialogElement>('saveDialog').addEventListener('close', () => { setArmed(null); cloudNote(''); });

function prepareUpload(): void {
  reportSerial++;
  const on = boardEnabled();
  $('oBoard').hidden = !on;
  if (!on) return;
  nameInput.value = myName;
  passInput.value = '';
  $<HTMLButtonElement>('oSubmit').disabled = false;
  uploadNote(session ? '' : '密語只用來產生簽章，不會送出；暱稱第一次上傳後就屬於這組密語。');
  $('oCloudNote').textContent = '';
}

const cloudName = $<HTMLInputElement>('cName');
const cloudPass = $<HTMLInputElement>('cPass');
cloudName.maxLength = NAME_MAX;
cloudName.value = myName;

/** Who this page has signed in as. Kept in memory only: the passphrase is never stored, so a reload asks for it again. */
let session: Identity | null = null;
const passInput = $<HTMLInputElement>('oPass');

function setSession(next: Identity | null): void {
  session = next;
  const state = $('cState');
  state.textContent = next ? `已登入：${next.name}` : '尚未登入';
  state.dataset.in = String(next !== null);
  $('cOut').hidden = next === null;
  cloudPass.placeholder = next ? '已登入，可留空' : '';
}
setSession(null);

/** Turns a nickname and passphrase into the player's key, or says on `note` why it cannot. An empty passphrase reuses the one already signed in for that nickname. */
async function signIn(rawName: string, pass: string, note: (text: string) => void): Promise<Identity | null> {
  const name = cleanName(rawName);
  if (name === '') {
    note('請先輸入暱稱。');
    return null;
  }
  if (pass === '' && session && nameKey(session.name) === nameKey(name)) return session;
  if (pass === '') {
    note('請輸入密語。');
    return null;
  }
  if (!(await signingSupported())) {
    note('這個瀏覽器不支援簽章，請改用較新的 Chrome、Edge、Firefox 或 Safari，並用 https 開啟。');
    return null;
  }
  const identity = await deriveIdentity(name, pass);
  setSession(identity);
  return identity;
}

const revStore = {
  get: (name: string): number => Number(store.get('coo.rev.' + name) ?? 0) || 0,
  set: (name: string, rev: number): void => store.set('coo.rev.' + name, String(rev)),
  saved: (name: string): string | null => store.get('coo.saved.' + name),
  keep: (name: string, text: string): void => store.set('coo.saved.' + name, text),
};
const cloud = new CloudSync(meta, revStore);
refreshPending = (): void => {
  // Judged for the nickname in use: the signed-in one, else the one typed, else the last one used on this browser.
  const name = session?.name ?? (cleanName(cloudName.value) || myName);
  const pending = boardEnabled() && worthOf(meta.snapshot()) > 0 && (name === '' || !cloud.isSynced(name));
  $('cPending').hidden = !pending;
  $('cPendingNote').hidden = !pending;
  $('cSave').classList.toggle('pending', pending);
};
refreshPending();
const cloudNote = (text: string): void => { $('cNote').textContent = text; };

/** Where a report's sync note goes: onto the report while it is open, onto the title screen once the player has gone back to it. */
const reportCloudNote = (serial: number) => (text: string): void => {
  if (serial === reportSerial) $('oCloudNote').textContent = text;
  else if (phase === 'title') cloudNote(text);
};

/** Writes the progress to the cloud when someone is signed in and it has changed; never asks, and says so when it skips. */
async function autoSave(note: (text: string) => void): Promise<void> {
  if (!session || !boardEnabled()) return;
  if (cloud.isSynced(session.name)) return;
  note('正在自動存檔…');
  const result = await cloud.save(session);
  refreshPending();
  note(result.kind === 'confirm' ? '雲端有比這台更新的存檔，沒有自動上傳；請到首頁的「雲端存檔」按「讀取存檔」後再繼續。' : result.kind === 'ok' ? `進度已同步。${result.message}` : result.message);
}

async function upload(): Promise<void> {
  const serial = reportSerial;
  const button = $<HTMLButtonElement>('oSubmit');
  button.disabled = true;
  uploadNote('確認暱稱與密語…');
  let id: Identity | null;
  try { id = await signIn(nameInput.value, passInput.value, uploadNote); } catch { id = null; uploadNote('無法產生簽章，請再試一次。'); }
  if (!id) {
    if (serial === reportSerial) button.disabled = false;
    return;
  }
  const name = id.name;
  try {
    if ((await nameStatus(id)) === 'taken') {
      setSession(null);
      uploadNote(TAKEN);
      if (serial === reportSerial) button.disabled = false;
      return;
    }
  } catch {
    uploadNote('讀不到排行榜，請稍後再試。');
    if (serial === reportSerial) button.disabled = false;
    return;
  }
  const run: Run = { name, value: Math.round(world.killValue), time: Math.round(world.time * 10) / 10, level: world.level, mode: INFECTION_TEXT[world.infection].label };
  uploadNote('上傳中…');
  try {
    await submitRun(run, id);
  } catch {
    if (serial === reportSerial) {
      uploadNote('送出失敗，請檢查網路後再試。');
      button.disabled = false;
    }
    return;
  }
  myName = name;
  store.set('coo.name', name);
  nameInput.value = name;
  passInput.value = '';
  uploadNote('已送出，正在確認排行榜…');
  void autoSave(reportCloudNote(serial));
  // The form answers nothing this page may read, so the board itself says whether the run arrived.
  for (const delay of [1500, 3500, 6000]) {
    await wait(delay);
    if (serial !== reportSerial) return;
    let rows: Run[];
    try { rows = await boardView.load(true); } catch { continue; }
    const at = rows.findIndex((r) => nameKey(r.name) === nameKey(name));
    const order = at < 0 ? 1 : byRank(rows[at]!, run);
    if (order <= 0) {
      uploadNote(order === 0 ? `已上榜，第 ${at + 1} 名（共 ${rows.length} 位）` : `已送出。你的最佳紀錄目前排第 ${at + 1} 名（共 ${rows.length} 位）`);
      return;
    }
  }
  if (serial === reportSerial) uploadNote('已送出，但排行榜還沒出現這筆紀錄。若暱稱已被別人用密語註冊過，這筆紀錄不會被採計。');
}

function finish(): void {
  phase = 'over';
  hud.clearTint();
  const hadBest = meta.best > 0;
  const isNew = meta.noteBest(world.time);
  $('oTime').textContent = formatTime(world.time);
  $('oValue').textContent = String(Math.round(world.killValue));
  $('oLevel').textContent = String(world.level);
  $('oBoss').textContent = String(world.boss.defeated);
  $('oBest').textContent = formatTime(meta.best);
  $('oWho').textContent = characterView(world.character).name;
  $('oWeapons').textContent = [...world.weapons.map((x) => `${WEAPON_NAMES[x.id]} Lv${x.level}`), ...world.duties.map((x) => `${DUTY_NAMES[x.id]} Lv${x.level}`)].join('　');
  const found = investigate(world);
  $('oCause').textContent = [found.last, found.main].filter(Boolean).join('　');
  $('oTip').textContent = found.tip;
  $('oNew').hidden = !(isNew && hadBest);
  const earned = crystalsFor(world);
  meta.award(earned);
  meta.noteRun();
  const reportAt = reportSerial + 1;
  void autoSave(reportCloudNote(reportAt));
  $('oCrystals').textContent = `獲得 ${earned} 養成點數（累計 ${meta.crystals}）`;
  refreshBest();
  hud.show(false);
  sound.cue('over');
  show('over', true);
  prepareUpload();
  $('again').focus();
}

function pickCard(index: number): void {
  if (!chooseCard(world, index)) return;
  hud.hideCards();
}

/** Which cloud button has asked for a second press, so a warning is only ever confirmed by the same button. */
let cloudArmed: 'load' | 'save' | null = null;

function setArmed(which: 'load' | 'save' | null): void {
  cloudArmed = which;
  $('cLoad').classList.toggle('armed', which === 'load');
  $('cSave').classList.toggle('armed', which === 'save');
}

async function cloudAction(which: 'load' | 'save'): Promise<void> {
  const force = cloudArmed === which;
  setArmed(null);
  const buttons = [$<HTMLButtonElement>('cLoad'), $<HTMLButtonElement>('cSave')];
  for (const b of buttons) b.disabled = true;
  cloudNote('確認暱稱與密語…');
  let result: Outcome;
  try {
    const id = await signIn(cloudName.value, cloudPass.value, cloudNote);
    if (!id) {
      for (const b of buttons) b.disabled = false;
      (cloudName.value.trim() === '' ? cloudName : cloudPass).focus();
      return;
    }
    cloudNote(which === 'load' ? '讀取中…' : '儲存中…');
    result = await (which === 'load' ? cloud.load(id, force) : cloud.save(id, force));
    if (result.kind === 'ok') {
      myName = id.name;
      store.set('coo.name', id.name);
      cloudPass.value = '';
    }
  } catch {
    result = { kind: 'fail', message: '無法產生簽章，請再試一次。' };
  }
  for (const b of buttons) b.disabled = false;
  if (result.taken) setSession(null);
  if (result.kind === 'confirm') setArmed(which);
  cloudNote(result.message);
  if (which === 'load' && result.kind === 'ok') refreshBest();
  refreshPending();
}

function signOut(): void {
  setSession(null);
  setArmed(null);
  refreshPending();
  cloudPass.value = '';
  cloudNote('已登出。這台瀏覽器裡的進度還在，下次存檔需要再輸入密語。');
}

function drawMeta(): void {
  $('metaCrystals').textContent = String(meta.crystals);
  $('metaTally').textContent = `已強化 ${meta.owned} / ${META_TOTAL} 級`;
  meta.render($('metaRows'), drawMeta);
}

function openMeta(): void {
  show('title', false);
  show('meta', true);
  drawMeta();
}

function closeMeta(): void {
  setArmed(null);
  cloudNote('');
  void autoSave(cloudNote);
  show('meta', false);
  show('title', true);
  refreshBest();
  $('metaOpen').focus({ preventScroll: true });
}

const tree = new TreeView($('treeTabs'), $('treeBody'), () => ({ store: meta, inRun: phase !== 'title' }));
const bestiary = new BestiaryView($('enemyList'), $('enemyPanel'));
const boardView = new BoardView($('boardRows'), $('boardNote'));
const forgeView = new ForgeView($('forgeRows'), $('forgeBank'), $('forgeUnit'));
const referenceBackground = [title, $('pause'), $('cards'), $('over')];
type ReferencePanel = 'tree' | 'bestiary' | 'board' | 'forge';
let referenceOpen: ReferencePanel | null = null;
let referenceReturnFocus: HTMLElement | null = null;

function openReference(id: ReferencePanel, tab?: TabId): void {
  // The report stays open under the leaderboard so a run can be looked up right after it ends; the other panels are not for it.
  if (referenceOpen || (phase === 'over' && id !== 'board')) return;
  // Keep an open card choice underneath; stop a moving run before showing a reference panel.
  if (phase === 'playing' && !hud.cardsOpen) pause();
  referenceReturnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  referenceOpen = id;
  show(id, true);
  for (const panel of referenceBackground) panel.inert = true;
  if (id === 'tree') {
    tree.render(world, tab);
    $('treeTabs').querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
  } else if (id === 'board') {
    void boardView.show(myName);
    $('boardClose').focus();
  } else if (id === 'forge') {
    forgeView.render(world, redrawFromForge);
    $('forgeClose').focus();
  } else bestiary.show();
}

/** A redraw bought in the forge opens a card choice, so the panel closes and the run carries on to it. */
function redrawFromForge(): void {
  closeReference();
  resume();
}

function closeReference(): void {
  if (!referenceOpen) return;
  if (referenceOpen === 'tree') void autoSave(() => {});
  show(referenceOpen, false);
  referenceOpen = null;
  for (const panel of referenceBackground) panel.inert = false;
  if (referenceReturnFocus && referenceReturnFocus !== document.body && referenceReturnFocus.getClientRects().length > 0) {
    referenceReturnFocus.focus({ preventScroll: true });
  } else if (phase === 'playing' && hud.cardsOpen) {
    document.querySelector<HTMLElement>('#cards .card')?.focus({ preventScroll: true });
  }
  referenceReturnFocus = null;
}

function rerollCards(): void {
  if (!rerollChoices(world)) return;
  hud.showCards(world, pickCard, rerollCards);
}

$('metaOpen').addEventListener('click', openMeta);
$('metaClose').addEventListener('click', closeMeta);
$('cSave').addEventListener('click', () => void cloudAction('save'));
$('cOut').addEventListener('click', signOut);
// Enter in either field submits the form, which reads the cloud save: the one action that cannot overwrite the cloud.
$('cloud').addEventListener('submit', (ev) => {
  ev.preventDefault();
  void cloudAction('load');
});
for (const input of [cloudName, cloudPass]) input.addEventListener('input', () => setArmed(null));
cloudName.addEventListener('input', () => refreshPending());
$('start').addEventListener('click', begin);
$('again').addEventListener('click', begin);
$('toTitle').addEventListener('click', toTitle);
$('resume').addEventListener('click', resume);
for (const id of ['treeOpen', 'pauseTree', 'cardsTree']) $(id).addEventListener('click', () => openReference('tree'));
$('manualOpen').addEventListener('click', () => openReference('tree', 'manual'));
for (const id of ['bestiaryOpen', 'pauseBestiary']) $(id).addEventListener('click', () => openReference('bestiary'));
for (const id of ['treeClose', 'bestiaryClose', 'boardClose', 'forgeClose']) $(id).addEventListener('click', closeReference);
$('pauseForge').addEventListener('click', () => openReference('forge'));
for (const id of ['boardOpen', 'oBoardOpen']) $(id).addEventListener('click', () => openReference('board'));
$('oBoard').addEventListener('submit', (ev) => {
  ev.preventDefault();
  void upload();
});

const keys = new Set<string>();
const MOVE_KEYS = new Set(['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright']);
/** Fields that take typed text, where the game's single-letter shortcuts must not fire. */
const typing = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && target.matches('input:not([type="checkbox"], [type="radio"]), textarea, select');

addEventListener('keydown', (ev) => {
  // A focused volume slider keeps its arrow keys, but Esc still closes the pause screen.
  const slider = ev.target instanceof HTMLInputElement && ev.target.type === 'range' && ev.key === 'Escape';
  if (ev.ctrlKey || ev.metaKey || ev.altKey || (typing(ev.target) && !slider)) return;
  // An open dialog handles its own keys, Esc included.
  if (document.querySelector('dialog[open]')) return;
  const k = ev.key.toLowerCase();
  if (referenceOpen) {
    if ((k === 'escape' || (k === 't' && referenceOpen === 'tree') || (k === 'g' && referenceOpen === 'forge')) && !ev.repeat) {
      ev.preventDefault();
      closeReference();
    }
    return;
  }
  if (k === 't' && !ev.repeat && (phase === 'playing' || phase === 'paused' || (phase === 'title' && $('meta').hidden))) {
    openReference('tree');
  } else if (k === 'g' && !ev.repeat && forgeReady(world) && ((phase === 'playing' && world.status === 'running') || phase === 'paused')) {
    openReference('forge');
  } else if (phase === 'title' && $('meta').hidden && $('tree').hidden && (k === 'arrowleft' || k === 'arrowright')) {
    const at = FAMILY_IDS.indexOf(familyOf(character));
    chooseFamily(FAMILY_IDS[(at + (k === 'arrowright' ? 1 : FAMILY_IDS.length - 1)) % FAMILY_IDS.length]!);
  } else if (MOVE_KEYS.has(k)) {
    keys.add(k);
    if (phase === 'playing') ev.preventDefault();
  } else if (k === 'escape') {
    if (phase === 'playing') pause();
    else if (phase === 'paused') resume();
    else if (phase === 'title' && !$('meta').hidden) closeMeta();
  } else if (k === 'm' && (phase === 'playing' || phase === 'paused')) {
    setMuted(!sound.muted);
  } else if (ev.repeat && (k === 'r' || k === '1' || k === '2' || k === '3' || k === '4')) {
    // Holding a key must not skip through several card choices.
  } else if (phase === 'playing' && hud.cardsOpen && k === 'r') {
    rerollCards();
  } else if (phase === 'playing' && hud.cardsOpen && (k === '1' || k === '2' || k === '3' || k === '4')) {
    pickCard(Number(k) - 1);
  } else if (phase === 'title' && $('meta').hidden && $('tree').hidden && (k === '1' || k === '2')) {
    const pick = membersOf(familyOf(character))[Number(k) - 1];
    if (pick) chooseCharacter(pick);
  } else if ((k === 'enter' || k === ' ') && phase === 'title' && document.activeElement === document.body && $('meta').hidden) {
    begin();
  }
});
addEventListener('keyup', (ev) => keys.delete(ev.key.toLowerCase()));
addEventListener('blur', () => { keys.clear(); pause(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
addEventListener('resize', () => renderer.resize());

function readInput(): { x: number; z: number } {
  let x = 0, z = 0;
  if (keys.has('a') || keys.has('arrowleft')) x -= 1;
  if (keys.has('d') || keys.has('arrowright')) x += 1;
  if (keys.has('w') || keys.has('arrowup')) z -= 1;
  if (keys.has('s') || keys.has('arrowdown')) z += 1;
  return { x, z };
}

function exposeDebug(): void {
  const spawn = (n: number, type: number): void => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      spawnEnemy(world, type, world.player.x + Math.cos(a) * (9 + (i % 7)), world.player.z + Math.sin(a) * (7 + (i % 5)));
    }
  };
  (window as unknown as { __coo: unknown }).__coo = { world, renderer, hud, sound, board: { config: BOARD_CONFIG, refresh: refreshBoardButton }, spawn, pick: pickCard, setPhase: (p: Phase) => { phase = p; }, spec: (kind: number) => startSpectacle(world, kind) };
}
if (debug) exposeDebug();

let last = performance.now();
let fpsAvg = 16.7;
let slowShare = 0;
let slowFor = 0;
let fastFor = 0;
let hudClock = 0;
let upDelay = 8;
let lastUpAt = -1e9;

function frame(now: number): void {
  const realDt = Math.min(0.1, Math.max(0.0005, (now - last) / 1000));
  last = now;
  fpsAvg += (realDt * 1000 - fpsAvg) * 0.05;

  if (phase === 'playing') {
    if (world.status === 'running') {
      acc += realDt;
      let steps = 0;
      while (acc >= DT && steps < 5 && world.status === 'running') {
        stepWorld(world, readInput());
        steps++;
        acc -= DT;
        if (world.events.length > 0) {
          for (const e of world.events) {
            if (e.t === 'hurt' && !reduceBox.checked) hud.flashHurt();
            else if (e.t === 'bossDown' && !e.summoned && world.boss.defeated === 1) hud.say(world, BOSS_LINES.down, 9);
            else if (e.t === 'terrain') hud.sayTerrain(world, e.kind);
            else if (e.t === 'landmark' && LANDMARKS[e.kind]) hud.say(world, LANDMARKS[e.kind]!.line, 8);
          }
          renderer.handleEvents(world.events);
          sound.handle(world.events);
          world.events.length = 0;
        }
      }
      if (steps === 5) acc = 0;
    }
    alpha = world.status === 'running' ? acc / DT : 1;
    if (world.status === 'choosing' && !hud.cardsOpen) {
      hud.showCards(world, pickCard, rerollCards);
      if (world.choiceKind !== 'opening') sound.cue('card');
    }
    if (world.status === 'dead') {
      if (deadAt === 0) deadAt = now;
      if (now - deadAt > 1400) { deadAt = 0; finish(); }
    }
    hudClock -= realDt;
    if (hudClock <= 0) { hudClock = 0.05; hud.update(world); }
    if (!capSaid && forgeReady(world) && world.status === 'running') {
      capSaid = true;
      hud.say(world, { rule: `已達等級上限 Lv ${LEVEL_CAP}。之後的經驗存進經驗庫，按 G 開啟終局工坊，可以淬鍊或拆除武器、召喚 Boss、回復 ATP 或重新抽卡。` }, 12);
    }
  } else if (phase === 'title') {
    alpha = 1;
  }

  music.setMood(moodFor(phase, world.time));
  music.setDucked(phase === 'playing' || phase === 'paused');
  music.update(realDt);
  renderer.render(world, alpha, phase === 'paused' || world.status === 'choosing' ? 0 : realDt, now / 1000);
  if (phase === 'title' && !title.hidden && !referenceOpen) preview?.draw(character, now / 1000, reduceBox.checked);

  if (phase === 'playing' && world.status === 'running') {
    // Alternating on-time and missed frames can stutter even when their average is under 23 ms.
    slowShare += ((realDt > 0.021 ? 1 : 0) - slowShare) * 0.05;
    slowFor = fpsAvg > 23 || slowShare > 0.15 ? slowFor + realDt : 0;
    fastFor = fpsAvg < 17.5 && slowShare < 0.05 ? fastFor + realDt : 0;
    if (slowFor > 2.5 && renderer.getScale() > 0.55) {
      renderer.setScale(Math.max(0.55, renderer.getScale() - 0.15));
      slowFor = 0; slowShare = 0; fpsAvg = 16.7;
      // Going back up right after a raise means the higher scale does not fit: wait longer before trying again.
      if (now - lastUpAt < 20000) upDelay = Math.min(120, upDelay * 2);
    } else if (fastFor > upDelay && renderer.getScale() < 1) {
      renderer.setScale(Math.min(1, renderer.getScale() + 0.15));
      fastFor = 0; lastUpAt = now;
    }
  } else {
    slowShare = slowFor = fastFor = 0;
  }
  if (debug) {
    const i = renderer.info;
    hud.setDebug(`${(1000 / fpsAvg).toFixed(0)} fps  ${fpsAvg.toFixed(1)} ms\nenemies ${world.enemies.n}  gems ${world.gems.n}\ncalls ${i.calls}  scale ${renderer.getScale().toFixed(2)}\ntick ${world.tick}  ${phase}/${world.status}`);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
