import { describe, expect, it } from 'vitest';
import { againstOthers, duel, history, sidesOf, versions, type Workout } from '../src/lib/comparing/duel';
import { MEASURES } from '../src/lib/measuring/measures';
import type { DeviceResult } from '../src/lib/measuring/results';

const error = MEASURES.find((m) => m.key === 'error')!,
  score = MEASURES.find((m) => m.key === 'score')!;
const r = (model: string, median: number, extra: Partial<DeviceResult> = {}): DeviceResult => ({
  file: 0,
  model,
  mode: '',
  places: { all: { median, p95: 0, lost: 0 } },
  firmware: null,
  claimed: null,
  route: null,
  elevation: null,
  heart: null,
  battery: null,
  gps: { total: 100 - median, parts: {} as never, variation: null, missing: [] },
  ...extra,
});
const route = {
  name: 'Park',
  points: [
    [45, 5],
    [45.1, 5],
  ] as [number, number][],
};
const w = (n: number, scores: DeviceResult[], extra: Partial<Workout> = {}): Workout => ({
  id: String(n),
  name: `Run ${n}`,
  start: n * 86400,
  route,
  scores,
  ...extra,
});
const A = { model: 'A', mode: null },
  B = { model: 'B', mode: null };

describe('head to head', () => {
  it('counts only shared workouts and names a clear winner', () => {
    const all = [
      [2, 4],
      [3, 4.5],
      [2.5, 4],
      [3, 5.2],
      [2, 3.8],
      [4, 3.9],
    ].map(([a, b], i) => w(i, [r('A', a), r('b', b)]));
    const d = duel([...all, w(9, [r('A', 50)])], A, B, error)!;
    expect([d.by, d.pairs.length, d.winsA, d.winsB, d.verdict]).toEqual(['workout', 6, 5, 1, 'a']);
    expect(d.a).toBeCloseTo(2.75);
    expect(d.range![1]).toBeLessThan(0);
    // The score is better when higher, so the same workouts give the same winner.
    expect(duel(all, A, B, score)!.verdict).toBe('a');
    expect(duel(all, B, A, error)!.verdict).toBe('b');
  });
  it('does not call a winner too early or from mixed results', () => {
    expect(duel([w(1, [r('A', 1), r('B', 9)]), w(2, [r('A', 1), r('B', 9)])], A, B, error)!.verdict).toBe(
      'early',
    );
    const mixed = [
      [2, 4],
      [5, 3],
      [2, 3],
      [6, 4],
      [3, 3.5],
    ].map(([a, b], i) => w(i, [r('A', a), r('B', b)]));
    expect(duel(mixed, A, B, error)!.verdict).toBe('even');
    expect(duel([w(1, [r('A', 1), r('B', 1.01)])], A, B, error)).toMatchObject({
      winsA: 0,
      winsB: 0,
      range: null,
    });
  });
  it('falls back to the same route on other days, for two modes of one watch', () => {
    const all = [
      w(1, [r('A', 2, { mode: 'Dual-band' })]),
      w(2, [r('A', 4, { mode: 'GPS only' })]),
      w(3, [r('A', 6, { mode: 'gps only' })]),
    ];
    expect(sidesOf(all)).toEqual([
      { model: 'A', mode: null },
      { model: 'A', mode: 'Dual-band' },
      { model: 'A', mode: 'GPS only' },
    ]);
    expect(
      duel(all, { model: 'A', mode: 'Dual-band' }, { model: 'A', mode: 'GPS only' }, error),
    ).toMatchObject({ by: 'route', a: 2, b: 5, verdict: 'early' });
    expect(
      duel(
        all.map((x, i) => (i ? x : { ...x, route: null })),
        { model: 'A', mode: 'Dual-band' },
        { model: 'A', mode: 'GPS only' },
        error,
      ),
    ).toBeNull();
  });
  it('compares with the other devices worn at the time', () => {
    expect(againstOthers([w(1, [r('A', 2), r('B', 4), r('C', 6)]), w(2, [r('A', 9)])], 'a', error)).toEqual({
      difference: -3,
      workouts: 1,
    });
  });
  it('splits history where the software changed', () => {
    const f = (n: number, v: number, firmware: string | null) => w(n, [r('A', v, { firmware })]);
    const steps = versions(
      history([f(4, 1, '2.00'), f(1, 5, '1.00'), f(2, 7, null), f(3, 3, '2.00')], 'A', error),
    );
    expect(steps.map((s) => [s.firmware, s.average, s.moments.length])).toEqual([
      ['1.00', 6, 2],
      ['2.00', 2, 2],
    ]);
  });
});
