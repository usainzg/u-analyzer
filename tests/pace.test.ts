import { describe, expect, it } from 'vitest';
import { MEASURES } from '../src/lib/measuring/measures';
import { falseStops, jitter, paceReference, paceResult } from '../src/lib/measuring/pace';
import { measureWorkout } from '../src/lib/measuring/results';
import type { Sensor, Track, Values } from '../src/lib/shared/types';

const N = 2400,
  seq = (n: number) => Array.from({ length: n }, (_, i) => i);
const track = (speed: Values, extra: Partial<Track> = {}): Track => ({
  id: 'x',
  fileName: 'x',
  source: new Blob(),
  name: 'x',
  slot: 0,
  offset: 0,
  hidden: [],
  leftOnly: false,
  model: '',
  mode: '',
  format: 'FIT',
  device: null,
  sport: null,
  sensors: [],
  battery: null,
  time: seq(speed.length),
  channels: { speed },
  positions: speed.map(() => null),
  ...extra,
});
let seed = 3;
const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
/** Easy running with a faster minute now and then. */
const truth = (i: number) =>
  i < 0 ? 10 : 10 + (i % 300 > 200 && i % 300 < 270 ? 5 : 0) + Math.sin(i / 40) * 0.5;

describe('pace', () => {
  const reference = track(seq(N).map(truth));
  it('measures jitter without a reference, and does not mistake intervals for it', () => {
    expect(jitter(reference)!).toBeLessThan(0.5);
    const shaky = track(seq(N).map((i) => truth(i) * (1 + 0.1 * noise())));
    expect(jitter(shaky)!).toBeGreaterThan(3);
    expect(jitter(shaky)!).toBeLessThan(7);
    expect(jitter(track(seq(400).map(truth), { time: seq(400).map((i) => i * 5) }))).toBeNull();
    expect(paceResult(shaky, null)!.against).toBeNull();
  });
  it('finds bias, error and delay', () => {
    const late = paceResult(track(seq(N).map((i) => truth(i - 6) * 1.03)), reference)!.against!;
    expect(late.delay).toBe(6);
    expect(late.bias).toBeCloseTo(3, 0);
    expect(late.error).toBeGreaterThan(3);
    expect(
      paceResult(
        track(
          seq(N).map((i) => truth(i - 6)),
          { offset: -6 },
        ),
        reference,
      )!.against!.delay,
    ).toBe(0);
  });
  it('counts stops that did not happen, but not real ones shown late', () => {
    const halted = track(seq(600).map((i) => (i >= 300 && i < 340 ? 0 : 10)));
    const late = track(seq(600).map((i) => (i >= 308 && i < 350 ? 0 : 10)));
    expect(falseStops(halted, late, [0, 600])).toEqual({ count: 0, seconds: 0 });
    const wrong = track(seq(600).map((i) => ((i >= 100 && i < 112) || i === 200 || i >= 595 ? 0 : 10)));
    expect(falseStops(halted, wrong, [0, 600])).toEqual({ count: 2, seconds: 17 });
  });
  it('trusts a wheel sensor first and keeps it out of the averages', () => {
    const sensor = { key: 'k', kind: 'speed', detail: '' } as Sensor;
    const wheel = track(reference.channels.speed!, { slot: 1, sensors: [sensor] }),
      watch = track(seq(N).map((i) => truth(i) * 1.1));
    expect(paceReference([watch, wheel], null)).toBe(wheel);
    expect(paceReference([watch, wheel], 0)).toBe(watch);
    expect(paceReference([watch], null)).toBeNull();
    const [a, b] = measureWorkout([watch, wheel], {
      route: null,
      sections: [],
      lapLine: null,
      heartSlot: null,
      speedSlot: null,
    });
    expect(b.pace).toBeNull();
    expect(MEASURES.find((m) => m.key === 'paceError')!.of(a)!).toBeCloseTo(10, 0);
    expect(MEASURES.find((m) => m.key === 'stops')!.of(a)).toBe(0);
  });
});
