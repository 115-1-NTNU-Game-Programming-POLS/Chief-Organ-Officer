import { describe, expect, it } from 'vitest';
import { Sound, type AudioLike } from '../src/audio/sound.ts';
import { SPECTACLE_KINDS } from '../src/sim/index.ts';
import type { SimEvent } from '../src/sim/index.ts';

/** Records when each voice is scheduled to start, in seconds after the cue. */
function fakeAudio(): { ctx: AudioLike; starts: number[] } {
  const starts: number[] = [];
  const node = (): any => {
    const n: any = { connect: (to: any) => to ?? n, onended: null, type: '', frequency: param(), gain: param(), detune: param(), buffer: null, threshold: param(), knee: param(), ratio: param(), attack: param(), release: param() };
    n.start = (t: number) => { starts.push(t); };
    n.stop = () => {};
    return n;
  };
  const param = (): any => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {} });
  const ctx: AudioLike = {
    currentTime: 0, sampleRate: 100, state: 'running', destination: {},
    resume: async () => {}, suspend: async () => {},
    createGain: node, createOscillator: node, createBiquadFilter: node, createBufferSource: node, createDynamicsCompressor: node,
    createBuffer: () => ({ getChannelData: () => new Float32Array(100) }),
  };
  return { ctx, starts };
}

const play = (kind: number, phase: 0 | 1 | 2 | 3): number[] => {
  const { ctx, starts } = fakeAudio();
  const s = new Sound(() => ctx);
  s.unlock();
  starts.length = 0;
  s.handle([{ t: 'spec', kind, phase, x: 0, z: 0 } as SimEvent]);
  return starts;
};

describe('large events: sound', () => {
  it('scores every entrance with more than one beat, and the beats are spread over the entrance', () => {
    for (const k of [SPECTACLE_KINDS.pore, SPECTACLE_KINDS.spindle, SPECTACLE_KINDS.press]) {
      const at = play(k, 0);
      expect(at.length, `kind ${k}`).toBeGreaterThanOrEqual(3);
      expect(Math.max(...at) - Math.min(...at), `kind ${k}`).toBeGreaterThan(0.25);
    }
  });

  it('puts the ring weld and the tractor beam after the fly-in and syncs the pressure sounds to their impacts', () => {
    expect(Math.max(...play(SPECTACLE_KINDS.pore, 0))).toBeGreaterThanOrEqual(2.35);
    expect(Math.min(...play(SPECTACLE_KINDS.press, 1))).toBe(0);
    expect(Math.min(...play(SPECTACLE_KINDS.press, 3))).toBe(0);
  });

  it('still answers the strike with an immediate sound for the ring and the spindle', () => {
    expect(Math.min(...play(SPECTACLE_KINDS.pore, 1))).toBe(0);
    expect(Math.min(...play(SPECTACLE_KINDS.spindle, 1))).toBe(0);
  });

  it('stays silent for the closing phase', () => {
    expect(play(SPECTACLE_KINDS.pore, 2)).toEqual([]);
  });
});
