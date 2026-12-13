import { existsSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CALM, EPIC, EPIC_AT, LEVEL, LULLABY, Music, RUN_DUCK, Playlist, moodFor, type Deck } from '../src/audio/music.ts';

function fakeDeck(): Deck & { playing: boolean; plays: string[] } {
  const d = {
    src: '', volume: 0, muted: false, onended: null as (() => void) | null, playing: false, plays: [] as string[],
    play() { d.playing = true; d.plays.push(d.src); return Promise.resolve(); },
    pause() { d.playing = false; },
  };
  return d;
}

function rig(): { music: Music; decks: ReturnType<typeof fakeDeck>[] } {
  const decks: ReturnType<typeof fakeDeck>[] = [];
  const music = new Music(() => { const d = fakeDeck(); decks.push(d); return d; }, 'm/', false, () => 0.3);
  return { music, decks };
}

const playingFiles = (decks: ReturnType<typeof fakeDeck>[]): string[] => decks.filter((d) => d.playing).map((d) => d.src);

describe('music: mood', () => {
  it('is calm on the title screen and early in a run, epic from EPIC_AT, the lullaby on the report', () => {
    expect(moodFor('title', 9999)).toBe('calm');
    expect(moodFor('playing', EPIC_AT - 1)).toBe('calm');
    expect(moodFor('playing', EPIC_AT)).toBe('epic');
    expect(moodFor('paused', EPIC_AT + 60)).toBe('epic');
    expect(moodFor('over', 10)).toBe('lullaby');
  });

  it('has two calm tracks, five epic tracks and the lullaby, each shipped in public/music', () => {
    expect(CALM).toHaveLength(2);
    expect(EPIC).toHaveLength(5);
    for (const t of [...CALM, ...EPIC, LULLABY]) {
      const path = `public/music/${t.file}`;
      expect(existsSync(path), path).toBe(true);
      expect(statSync(path).size, path).toBeGreaterThan(500_000);
    }
  });
});

describe('music: playlists', () => {
  it('alternates the calm tracks in order', () => {
    const p = new Playlist(CALM, false);
    expect([p.next(), p.next(), p.next()].map((t) => t.file)).toEqual([CALM[0]!.file, CALM[1]!.file, CALM[0]!.file]);
  });

  it('plays every epic track once per round and never repeats across a round boundary', () => {
    let seed = 7;
    const p = new Playlist(EPIC, true, () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; });
    let prev = '';
    for (let round = 0; round < 20; round++) {
      const files = EPIC.map(() => p.next().file);
      expect(new Set(files).size).toBe(EPIC.length);
      expect(files[0]).not.toBe(prev);
      prev = files.at(-1)!;
    }
  });
});

describe('music: decks', () => {
  it('waits for a gesture, then plays the calm list on the title screen', () => {
    const { music, decks } = rig();
    music.setMood('calm');
    expect(playingFiles(decks)).toEqual([]);
    music.unlock();
    expect(playingFiles(decks)).toEqual([`m/${CALM[0]!.file}`]);
  });

  it('crossfades to an epic track and stops the calm deck once it is silent', () => {
    const { music, decks } = rig();
    music.setMood('calm');
    music.unlock();
    const calm = decks.find((d) => d.playing)!;
    music.update(5);
    expect(calm.volume).toBeGreaterThan(0.3);
    music.setMood('epic');
    const epic = decks.find((d) => d !== calm)!;
    expect(EPIC.map((t) => `m/${t.file}`)).toContain(epic.src);
    music.update(1.5);
    expect(calm.playing && epic.playing).toBe(true);
    expect(calm.volume).toBeLessThan(LEVEL);
    expect(epic.volume).toBeGreaterThan(0);
    music.update(2);
    expect(calm.playing).toBe(false);
    expect(epic.volume).toBeCloseTo(LEVEL);
  });

  it('moves to the next track of the same mood when one ends', () => {
    const { music, decks } = rig();
    music.setMood('calm');
    music.unlock();
    music.update(5);
    const first = decks.find((d) => d.playing)!;
    first.onended!();
    expect(playingFiles(decks)).toContain(`m/${CALM[1]!.file}`);
  });

  it('pauses with the game, mutes on request, and fades out on the report', () => {
    const { music, decks } = rig();
    music.setMood('calm');
    music.unlock();
    music.update(5);
    music.setPaused(true);
    expect(playingFiles(decks)).toEqual([]);
    music.setPaused(false);
    expect(playingFiles(decks)).toHaveLength(1);
    music.setMuted(true);
    expect(decks.every((d) => d.muted)).toBe(true);
    music.setMood('silent');
    music.update(5);
    expect(playingFiles(decks)).toEqual([]);
  });

  it('plays the lullaby once after a death, then calm music again on the title screen', () => {
    const { music, decks } = rig();
    music.setMood('epic');
    music.unlock();
    music.update(5);
    music.setMood('lullaby');
    music.update(5);
    const lullaby = decks.find((d) => d.src === `m/${LULLABY.file}`)!;
    expect(playingFiles(decks)).toEqual([lullaby.src]);
    expect(lullaby.volume).toBeCloseTo(LEVEL);
    const plays = decks.flatMap((d) => d.plays).length;
    lullaby.playing = false;
    lullaby.onended!();
    expect(decks.flatMap((d) => d.plays)).toHaveLength(plays);
    music.setMood('calm');
    expect(playingFiles(decks)).toEqual([`m/${CALM[0]!.file}`]);
  });

  it('scales both decks by the player volume, live and during fades', () => {
    const { music, decks } = rig();
    music.setMood('calm');
    music.unlock();
    music.update(5);
    const d = decks.find((x) => x.playing)!;
    music.setVolume(0.25);
    expect(d.volume).toBeCloseTo(LEVEL * 0.25);
    music.setMood('epic');
    music.update(5);
    expect(decks.find((x) => x.playing)!.volume).toBeCloseTo(LEVEL * 0.25);
    music.setVolume(2);
    expect(music.volume).toBe(1);
  });

  it('ducks the music during a run and brings it back up afterwards, gradually', () => {
    const { music, decks } = rig();
    music.setMood('calm');
    music.unlock();
    music.update(5);
    const d = decks.find((x) => x.playing)!;
    music.setDucked(true);
    music.update(1);
    expect(d.volume).toBeLessThan(LEVEL);
    expect(d.volume).toBeGreaterThan(LEVEL * RUN_DUCK);
    music.update(5);
    expect(d.volume).toBeCloseTo(LEVEL * RUN_DUCK);
    music.setDucked(false);
    music.update(5);
    expect(d.volume).toBeCloseTo(LEVEL);
  });
});