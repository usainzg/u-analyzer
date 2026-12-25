import { describe, expect, it } from 'vitest';
import { effortSummary, followed, hardEfforts, heartMoments } from '../src/lib/measuring/heartEvents';
import { pairs } from '../src/lib/timing/analysis';
import type { Track, Values } from '../src/lib/shared/types';

const seq = (n: number) => Array.from({ length: n }, (_, i) => i);
const track = (heartRate: Values): Track => ({
  id: 'x',
  fileName: 'x',
  source: new Blob([]),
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
  time: seq(heartRate.length),
  channels: { heartRate },
  positions: heartRate.map(() => null),
});
/** Four intervals of two minutes with two minutes in between: 120 to 170 bpm, taking 40 s each way. */
const beat = (i: number) => {
  const t = i - 300;
  if (t < 0 || t >= 960) return 120;
  const s = t % 240;
  return s < 40 ? 120 + s * 1.25 : s < 120 ? 170 : s < 160 ? 170 - (s - 120) * 1.25 : 120;
};
const N = 1500;
const strap = track(seq(N).map(beat));
const moments = (watch: Track, cadence = new Map<number, number>(), limit = 10) =>
  heartMoments(pairs(strap, watch, 'heartRate', [-Infinity, Infinity]), cadence, limit);
const change = (f: (i: number) => number | null) => track(seq(N).map(f));

describe('moments when heart rate was wrong', () => {
  it('finds nothing when devices agree or differ by little', () => {
    expect(moments(strap)).toEqual([]);
    expect(moments(change((i) => beat(i) + 9))).toEqual([]);
  });

  it('says when, how much and why', () => {
    const stretch = (from: number, to: number, by: number) =>
      moments(change((i) => beat(i) + (i >= from && i <= to ? by : 0)));
    expect(stretch(1300, 1359, -25)).toEqual([{ from: 1300, to: 1359, peak: -25, reason: 'low' }]);
    expect(stretch(1300, 1359, 25)).toEqual([{ from: 1300, to: 1359, peak: 25, reason: 'high' }]);
    expect(stretch(20, 90, 30)).toEqual([{ from: 20, to: 90, peak: 30, reason: 'start' }]);
    expect(stretch(1300, 1305, 40)).toEqual([]);
  });

  it('tells a slow response apart from a wrong value', () => {
    const late = moments(change((i) => beat(Math.max(0, i - 20))));
    expect(late.map((m) => m.reason)).toEqual(seq(8).map((i) => (i % 2 ? 'fall' : 'rise')));
  });

  it('does not call a wrong value slow because it began on a rise', () => {
    const missed = moments(change((i) => (i >= 540 && i < 650 ? beat(i) - 40 : beat(i))));
    expect(missed.map((m) => m.reason)).toEqual(['low']);
  });

  it('recognises running cadence', () => {
    const cadence = new Map(seq(N).map((i) => [i, 172]));
    const locked = moments(
      change((i) => (i >= 1270 && i < 1400 ? 171 : beat(i))),
      cadence,
    );
    expect(locked).toEqual([{ from: 1270, to: 1399, peak: 51, reason: 'cadence' }]);
  });

  it('splits too high from too low, and bridges a short pause', () => {
    const both = moments(
      change((i) => beat(i) + (i >= 1300 && i < 1330 ? 20 : i >= 1330 && i < 1360 ? -20 : 0)),
    );
    expect(both.map((m) => m.peak)).toEqual([20, -20]);
    expect(
      moments(change((i) => (i > 1320 && i < 1326 ? null : beat(i) + (i >= 1300 && i < 1360 ? 20 : 0)))),
    ).toHaveLength(1);
  });
});

describe('hard efforts', () => {
  const efforts = hardEfforts(strap);
  it('finds each interval once', () => {
    expect(efforts).toHaveLength(4);
    efforts.forEach((e, i) => {
      expect(Math.abs(e.halfway - (320 + i * 240))).toBeLessThanOrEqual(1);
      expect(e.peak).toBe(170);
    });
  });

  it('keeps warming up apart from a first interval that follows without a rest', () => {
    // 80 to 125 in 90 s, flat for five minutes, then 170.
    const warm = (i: number) => (i < 90 ? 80 + i / 2 : i < 400 ? 125 : Math.min(170, 125 + (i - 400)));
    const found = hardEfforts(change((i) => warm(i) + (i % 2 ? 0.5 : -0.5)));
    expect(found).toHaveLength(1);
    expect(found[0].from).toBeGreaterThan(380);
    expect(found[0].from).toBeLessThanOrEqual(400);
  });

  it('leaves out an effort that ends with the recording', () => {
    expect(hardEfforts(track(seq(1100).map(beat)))).toHaveLength(3);
  });

  it('measures the delay of a device still coming down from the last effort', () => {
    // Up and down without a pause in between.
    const wave = (i: number) => 145 + 25 * Math.sin((i * 2 * Math.PI) / 160);
    const waves = hardEfforts(change(wave));
    const late = followed(
      waves,
      change((i) => wave(i - 15)),
    );
    expect(late.length).toBeGreaterThan(5);
    for (const r of late.slice(1)) expect(Math.abs(r!.late! - 15)).toBeLessThanOrEqual(1);
  });

  it('ignores a slow climb and small bumps', () => {
    expect(hardEfforts(change((i) => 110 + i / 20))).toEqual([]);
    expect(hardEfforts(change((i) => 140 + 6 * Math.sin(i / 20)))).toEqual([]);
    expect(hardEfforts(track([]))).toEqual([]);
  });

  it('measures the peak and the delay', () => {
    const late = followed(
      efforts,
      change((i) => beat(Math.max(0, i - 12)) - 3),
    );
    for (const r of late) {
      expect(r!.peak).toBeCloseTo(-3, 5);
      expect(r!.late).toBeGreaterThanOrEqual(12);
      expect(r!.late).toBeLessThanOrEqual(16);
    }
    expect(effortSummary(late)).toMatchObject({ count: 4, reached: 4 });
  });

  it('reports a missed effort without inventing a delay', () => {
    const missed = followed(
      efforts,
      change((i) => (i > 1000 ? 125 : beat(i))),
    );
    expect(missed[3]).toEqual({ peak: -45, late: null });
    expect(effortSummary(missed)).toMatchObject({ count: 4, reached: 3 });
  });

  it('leaves out efforts the device did not record', () => {
    const gap = followed(
      efforts,
      change((i) => (i > 330 && i < 420 ? null : beat(i))),
    );
    expect(gap[0]).toBeNull();
    expect(gap[1]).toEqual({ peak: 0, late: 0 });
    expect(effortSummary([null])).toBeNull();
  });

  it('is not thrown off by one effort that went badly', () => {
    const each = [10, 120, 9].map((late) => ({ peak: 0, late }));
    expect(effortSummary(each)!.late).toBe(10);
  });
});
