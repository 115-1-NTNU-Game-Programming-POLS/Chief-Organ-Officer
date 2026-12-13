/**
 * Background music: public-domain classical recordings in `public/music/`, played on two decks so a change of mood
 * crossfades. Sources and licenses are listed in docs/music.md and in the settings dialog.
 */

export type Mood = 'calm' | 'epic' | 'lullaby' | 'silent';

export interface Track { readonly file: string; readonly title: string; readonly performer: string }

export const CALM: readonly Track[] = [
  { file: 'soft-bach-air.mp3', title: '巴哈〈G 弦上的詠嘆調〉', performer: '美國空軍樂隊空軍弦樂團' },
  { file: 'soft-chopin-nocturne.mp3', title: '蕭邦〈夜曲〉Op. 9 No. 2', performer: 'Frank Levy（Musopen）' },
];

export const EPIC: readonly Track[] = [
  { file: 'epic-grieg-mountain-king.mp3', title: '葛利格〈山魔王的宮殿〉', performer: '捷克國家交響樂團（Musopen）' },
  { file: 'epic-holst-mars.mp3', title: '霍爾斯特〈行星組曲：火星〉', performer: '斯基德莫爾學院管弦樂團（Musopen）' },
  { file: 'epic-dvorak-new-world.mp3', title: '德弗札克〈新世界交響曲〉第四樂章', performer: 'Musopen' },
  { file: 'epic-beethoven-fifth.mp3', title: '貝多芬〈第五號交響曲〉第一樂章', performer: '斯基德莫爾學院管弦樂團（Musopen）' },
  { file: 'epic-tchaikovsky-1812.mp3', title: '柴可夫斯基〈1812 序曲〉', performer: '美國海軍陸戰隊樂隊' },
];

/** Played once on the report screen, which only a death leads to. */
export const LULLABY: Track = { file: 'lullaby-brahms.mp3', title: '布拉姆斯〈搖籃曲〉Op. 49 No. 4', performer: 'Pracchia-78' };

/** Run time in seconds after which the music turns epic: the spawn rate (1.6 plus 0.02 per second) has quadrupled by then. */
export const EPIC_AT = 240;

/** The title screen and the first minutes of a run are calm; the run turns epic at EPIC_AT; the report plays the lullaby. */
export function moodFor(phase: 'title' | 'playing' | 'paused' | 'over', runSeconds: number): Mood {
  if (phase === 'over') return 'lullaby';
  if (phase === 'title') return 'calm';
  return runSeconds >= EPIC_AT ? 'epic' : 'calm';
}

/** The slice of HTMLAudioElement a deck needs, so tests can stand in for the browser. */
export interface Deck {
  src: string;
  volume: number;
  muted: boolean;
  onended: (() => void) | null;
  play(): Promise<void>;
  pause(): void;
}

const FADE = 3;
/** The files are normalized to -14 LUFS; through the bus limiter 0.85 plays them at about -14 LUFS, the level of streamed video, on the title and report screens. */
export const LEVEL = 0.85;
/** During a run the music drops by 6 dB, to about -20 LUFS, so the effects stay on top (see docs/music.md). */
export const RUN_DUCK = 0.5;

/** Cycles a playlist: calm in order, epic shuffled with no track repeated until all have played. */
export class Playlist {
  private order: number[] = [];
  private last = -1;
  readonly tracks: readonly Track[];
  private readonly shuffle: boolean;
  private readonly random: () => number;

  constructor(tracks: readonly Track[], shuffle: boolean, random: () => number = Math.random) {
    this.tracks = tracks;
    this.shuffle = shuffle;
    this.random = random;
  }

  next(): Track {
    if (this.order.length === 0) {
      this.order = this.tracks.map((_, i) => i);
      if (this.shuffle) {
        for (let i = this.order.length - 1; i > 0; i--) {
          const j = Math.floor(this.random() * (i + 1));
          [this.order[i], this.order[j]] = [this.order[j]!, this.order[i]!];
        }
        // A new round must not open with the track the last round closed on.
        if (this.order.length > 1 && this.order[0] === this.last) this.order.push(this.order.shift()!);
      }
    }
    this.last = this.order.shift()!;
    return this.tracks[this.last]!;
  }
}

export class Music {
  private readonly decks: [Deck, Deck];
  /** Each deck's own fade, from 0 to 1; the element volume is this times LEVEL. */
  private readonly level = [0, 0];
  private readonly target = [0, 0];
  private active = 0;
  private mood: Mood = 'silent';
  private readonly lists: Record<Exclude<Mood, 'silent'>, Playlist>;
  private unlocked = false;
  private paused = false;
  private readonly base: string;
  muted: boolean;
  /** The player's music volume, 0 to 1, applied on top of LEVEL. */
  volume = 1;
  private duck = 1;
  private duckTarget = 1;

  constructor(makeDeck: () => Deck, base: string, muted = false, random: () => number = Math.random) {
    this.base = base;
    this.decks = [makeDeck(), makeDeck()];
    this.muted = muted;
    this.lists = { calm: new Playlist(CALM, false), epic: new Playlist(EPIC, true, random), lullaby: new Playlist([LULLABY], false) };
    this.decks.forEach((d, i) => {
      d.muted = muted;
      d.volume = 0;
      // A track that ends on the active deck hands over to the next one in the same mood; the lullaby plays once.
      d.onended = () => {
        if (i !== this.active || this.mood === 'silent') return;
        if (this.mood === 'lullaby') { this.target[i] = 0; this.level[i] = 0; return; }
        this.start(this.mood);
      };
    });
  }

  get current(): Mood { return this.mood; }

  /** Browsers refuse to play before a gesture, so nothing starts until the first unlock. */
  unlock(): void {
    if (this.unlocked) return;
    this.unlocked = true;
    if (this.mood !== 'silent') this.start(this.mood);
  }

  setMood(mood: Mood): void {
    if (mood === this.mood) return;
    this.mood = mood;
    if (mood === 'silent') this.target[this.active] = 0;
    else if (this.unlocked) this.start(mood);
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    for (const d of this.decks) d.muted = muted;
  }

  setVolume(volume: number): void {
    this.volume = Math.min(1, Math.max(0, volume));
    this.applyVolumes();
  }

  /** Lowers the music while a run is on screen; the change fades like a crossfade. */
  setDucked(ducked: boolean): void {
    this.duckTarget = ducked ? RUN_DUCK : 1;
  }

  private applyVolumes(): void {
    this.decks.forEach((d, i) => { d.volume = this.level[i]! * LEVEL * this.duck * this.volume; });
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    this.decks.forEach((d, i) => {
      if (paused) d.pause();
      else if (this.level[i]! > 0 || this.target[i]! > 0) void d.play().catch(() => {});
    });
  }

  /** Moves every fade toward its target; a deck that has faded out is stopped. */
  update(dt: number): void {
    if (this.paused) return;
    const step = dt / FADE;
    const towards = (from: number, to: number): number => (to > from ? Math.min(to, from + step) : Math.max(to, from - step));
    this.duck = towards(this.duck, this.duckTarget);
    this.decks.forEach((d, i) => {
      const v = towards(this.level[i]!, this.target[i]!);
      const stopped = v === 0 && this.level[i]! > 0;
      this.level[i] = v;
      if (stopped) d.pause();
    });
    this.applyVolumes();
  }

  private start(mood: Exclude<Mood, 'silent'>): void {
    const next = 1 - this.active;
    this.target[this.active] = 0;
    const d = this.decks[next];
    d.src = this.base + this.lists[mood].next().file;
    d.volume = 0;
    this.level[next] = 0;
    this.target[next] = 1;
    this.active = next;
    if (!this.paused) void d.play().catch(() => {});
  }
}
