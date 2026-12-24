import { describe, expect, it } from 'vitest';
import {
  agreement,
  curveDurations,
  differenceData,
  dropouts,
  pairs,
  powerCurve,
  withLegs,
} from '../src/lib/timing/analysis';
import { momentNear, pathWithin, positionAt } from '../src/lib/gps/geo';
import type { Track } from '../src/lib/shared/types';

const seq = (n: number) => Array.from({ length: n }, (_, i) => i);
const track = (time: number[], power: (number | null)[], extra: Partial<Track> = {}): Track => ({
  id: 'x',
  fileName: 'x',
  source: new Blob(),
  sensors: [],
  battery: null,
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
  time,
  channels: { power },
  positions: time.map(() => null),
  ...extra,
});
const ALL: [number, number] = [0, 1e6];

describe('agreement', () => {
  it('pairs only shared seconds, respecting offsets and the span', () => {
    const a = track([0, 1, 2, 3], [1, 2, null, 4]),
      b = track([10, 11, 13], [5, 6, 7], { offset: -10 });
    expect(pairs(a, b, 'power', ALL)).toEqual([
      { time: 0, reference: 1, value: 5 },
      { time: 1, reference: 2, value: 6 },
      { time: 3, reference: 4, value: 7 },
    ]);
    expect(pairs(a, b, 'power', [1, 2])).toHaveLength(1);
  });
  it('matches hand-worked statistics', () => {
    // Differences alternate 0 and 4: mean 2, sample SD = sqrt(4 * 100 / 99).
    const t = seq(100),
      ref = t.map((i) => 100 + (i % 10) * 10);
    const s = agreement(
      pairs(
        track(t, ref),
        track(
          t,
          ref.map((v, i) => v + (i % 2) * 4),
        ),
        'power',
        ALL,
      ),
    )!;
    expect(s.count).toBe(100);
    expect(s.bias).toBeCloseTo(2);
    expect(s.biasPercent).toBeCloseTo((2 / 145) * 100);
    expect(s.meanAbsoluteError).toBeCloseTo(2);
    expect(s.limits[1] - s.limits[0]).toBeCloseTo(2 * 1.96 * Math.sqrt(400 / 99));
    expect(s.correlation).toBeGreaterThan(0.99);
  });
  it('declines on too little data or a constant signal', () => {
    expect(agreement(pairs(track(seq(10), seq(10)), track(seq(10), seq(10)), 'power', ALL))).toBeNull();
    const flat = track(
      seq(40),
      seq(40).map(() => 5),
    );
    expect(agreement(pairs(flat, flat, 'power', ALL))!.correlation).toBeNull();
  });
  it('subtracts the reference and keeps gaps', () => {
    const [x, d] = differenceData(
      track(
        seq(60),
        seq(60).map(() => 10),
      ),
      [track([0, 1, 50], [12, 9, 10])],
      'power',
      0,
    );
    expect([d[0], d[1], d[20], d[50], d[55]]).toEqual([2, -1, null, 0, undefined]);
    expect(x).toHaveLength(60);
  });
});

describe('dropouts', () => {
  it('counts missing stretches, late starts and empty values', () => {
    const t = [...seq(50), ...seq(50).map((i) => i + 100)];
    expect(dropouts(track(t, t), 'power', [0, 149])).toEqual({ count: 1, seconds: 51 });
    expect(
      dropouts(
        track(
          seq(100),
          seq(100).map((i) => (i < 30 ? null : 1)),
        ),
        'power',
        [0, 99],
      ),
    ).toEqual({ count: 1, seconds: 30 });
  });
});

describe('power curve', () => {
  it('finds the best effort for each duration', () => {
    const p = seq(100).map((i) => (i >= 40 && i < 50 ? 500 : 100));
    expect(powerCurve(track(seq(100), p), 'power', ALL, [1, 10, 20, 100, 101])).toEqual([
      500,
      500,
      300,
      140,
      null,
    ]);
  });
  it('holds sparse samples but counts gaps as zero', () => {
    expect(
      powerCurve(
        track(
          seq(20).map((i) => i * 4),
          seq(20).map(() => 200),
        ),
        'power',
        ALL,
        [30],
      ),
    ).toEqual([200]);
    expect(powerCurve(track([0, 1, 2, 100, 101], [200, 200, 200, 200, 200]), 'power', ALL, [3, 10])).toEqual([
      200, 60,
    ]);
  });
  it('lists increasing whole-second durations', () => {
    const d = curveDurations(3600);
    expect(d[0]).toBe(1);
    expect(d.every((v, i) => !i || v > d[i - 1])).toBe(true);
  });
});

it('halves a left-only meter', () => {
  expect(withLegs(track([0, 1], [200, null], { leftOnly: true })).channels).toEqual({
    power: [200, null],
    powerLeft: [100, null],
    powerRight: undefined,
  });
});

describe('positions', () => {
  const t = track([0, 1, 2, 50, 51], [1, 1, 1, 1, 1], {
    positions: [[1, 2], [1, 3], null, [1, 4], [1, 5]],
    offset: 5,
  });
  it('splits the path at signal loss', () => {
    expect(pathWithin(t, 0, 100)).toEqual([
      [
        [2, 1],
        [3, 1],
      ],
      [
        [4, 1],
        [5, 1],
      ],
    ]);
  });
  it('reads the last fix, but not across a gap', () => {
    expect(positionAt(t, 7)).toEqual([3, 1]);
    expect(positionAt(t, 40)).toBeNull();
    expect(positionAt(t, 4)).toBeNull();
  });
  it('finds when a device passed a place', () => {
    expect(momentNear(t, [4.1, 1], 0, 100)?.time).toBe(55);
  });
});
