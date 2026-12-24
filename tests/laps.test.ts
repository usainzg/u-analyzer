import { describe, expect, it } from 'vitest';
import { compareDays, isSteady, routeKey } from '../src/lib/gps/consistency';
import { findLaps, repeatability } from '../src/lib/gps/laps';
import { scoreWorkout, standings, type Score } from '../src/lib/comparing/scoreboard';
import type { Track } from '../src/lib/shared/types';

const seq = (n: number) => Array.from({ length: n }, (_, i) => i);
const M = 180 / Math.PI / 6371008.8,
  k = Math.cos((45 * Math.PI) / 180);
const at = (east: number, north: number): [number, number] => [45 + north * M, 5 + (east * M) / k];
const track = (positions: Track['positions'], extra: Partial<Track> = {}): Track => ({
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
  time: seq(positions.length),
  channels: {},
  positions,
  ...extra,
});
/** A 200 m radius circle at 4 m/s takes 314 s. `out` pushes the path outwards. */
const R = 200,
  LAP = (2 * Math.PI * R) / 4;
const circle = (i: number, out = 0) =>
  at((R + out) * Math.cos((i / LAP) * 2 * Math.PI), (R + out) * Math.sin((i / LAP) * 2 * Math.PI));

describe('laps', () => {
  it('finds laps of a loop without help', () => {
    const { laps, skipped } = findLaps(track(seq(1300).map((i) => circle(i))), null)!;
    expect(laps).toHaveLength(4);
    expect(skipped).toBe(0);
    for (const [a, b] of laps) expect(Math.abs(b - a - LAP)).toBeLessThanOrEqual(1);
  });
  it('uses a chosen line, sparse fixes and time shifts', () => {
    const time = seq(160).map((i) => i * 8);
    const t = track(
      time.map((i) => circle(i)),
      { time, offset: 50 },
    );
    const { laps } = findLaps(t, circle(100))!;
    expect(laps).toHaveLength(3);
    expect(Math.abs(laps[0][0] - 150)).toBeLessThanOrEqual(2);
  });
  it('ignores the way there, detours, and passes in the other direction', () => {
    const there = seq(100).map((i) => at(R, -400 + i * 4));
    const loops = seq(950).map((i) => circle(i));
    expect(findLaps(track([...there, ...loops]), circle(0))!.laps).toHaveLength(3);
    const backAndForth = seq(900).map((i) => at(i % 600 < 300 ? (i % 600) * 3 : (600 - (i % 600)) * 3, 0));
    expect(findLaps(track(backAndForth), at(450, 0))!.laps).toHaveLength(1);
    expect(findLaps(track(seq(500).map((i) => at(i * 3, 0))), null)).toBeNull();
  });
  it('measures how far a device strays between its own laps', () => {
    const laps = findLaps(track(seq(1300).map((i) => circle(i))), circle(0))!.laps;
    expect(repeatability(track(seq(1300).map((i) => circle(i))), laps)!.median).toBeLessThan(0.1);
    // A constant shift is wrong every time, but the same every time.
    expect(repeatability(track(seq(1300).map((i) => circle(i, 9))), laps)!.median).toBeLessThan(0.1);
    // Alternate laps 6 m apart.
    const uneven = repeatability(
      track(seq(1300).map((i) => circle(i, Math.floor(i / LAP) % 2 ? 6 : 0))),
      laps.slice(0, 2),
    )!;
    expect(uneven.median).toBeCloseTo(6, 0);
    expect(uneven.spread).toBeGreaterThan(30);
    expect(repeatability(track(seq(1300).map((i) => circle(i))), laps.slice(0, 1))).toBeNull();
  });
});

describe('same route on different days', () => {
  const route = { name: 'r', points: [at(0, 0), at(2000, 0)] };
  const on = (start: number, north: (i: number) => number, extra: Partial<Track> = {}) =>
    track(
      seq(500).map((i) => at(i * 4, north(i))),
      { time: seq(500).map((i) => start + i), ...extra },
    );
  it('separates a steady bias from day-to-day change', () => {
    const steady = compareDays(route, [on(0, () => 6), on(90000, () => 6), on(180000, () => 6)])!;
    expect(steady.error).toBeCloseTo(6, 1);
    expect(steady.variation).toBeLessThan(0.1);
    const changing = compareDays(route, [on(0, () => 6), on(90000, () => -6)])!;
    expect(changing.error).toBeCloseTo(6, 1);
    expect(changing.variation).toBeCloseTo(12, 1);
  });
  it('calls a device steady only if no day stands out', () => {
    const days = (...errors: number[]) =>
      compareDays(
        route,
        errors.map((e, i) => on(i * 9e4, () => e)),
      )!;
    expect(isSteady(days(5, 5, 6))).toBe(true);
    expect(isSteady(days(2, 10, 4))).toBe(false);
    expect(isSteady(days(6, -6))).toBe(false);
  });
  it('points out the odd day', () => {
    const r = compareDays(route, [on(0, () => 1), on(9e4, () => 1), on(18e4, () => 20)])!;
    expect(r.days.map((d) => Math.round(d.otherDays!))).toEqual([0, 0, 19]);
    expect([Math.round(r.best), Math.round(r.worst)]).toEqual([1, 20]);
  });
  it('leaves out travel to the route and needs two days', () => {
    const far = on(0, (i) => Math.max(0, 1000 - i * 10));
    expect(compareDays(route, [far, on(9e4, () => 0)])!.days[0].track.positions[0]).toBeNull();
    expect(compareDays(route, [on(0, () => 1)])).toBeNull();
  });
  it('recognises a route by its path, not its name', () => {
    expect(routeKey(route)).toBe(routeKey({ ...route, name: 'other' }));
    expect(routeKey(route)).not.toBe(routeKey({ name: 'r', points: [at(0, 0), at(2001, 0)] }));
  });
});

describe('scoreboard', () => {
  const route = { name: 'r', points: [at(0, 0), at(3000, 0)] };
  const line = (north: number, extra: Partial<Track> = {}) =>
    track(
      seq(600).map((i) => at(i * 4, north)),
      extra,
    );
  it('scores against a known route only', () => {
    expect(scoreWorkout([line(3)], null, [])).toEqual([]);
    const [a, b] = scoreWorkout(
      [line(3, { device: 'Garmin X' }), line(8, { model: ' Mine ', mode: 'Dual-band' })],
      route,
      [{ id: 's', kind: 'trees', from: 100, to: 300 }],
    );
    expect([a.model, b.model, b.mode]).toEqual(['Garmin X', 'Mine', 'Dual-band']);
    expect(b.places.all!.median).toBeCloseTo(8, 1);
    expect(b.places.trees!.median).toBeCloseTo(8, 1);
    expect(b.places.city).toBeUndefined();
  });
  it('averages workouts equally and compares only within the same workout', () => {
    const s = (model: string, median: number, mode = ''): Score => ({
      file: 0,
      model,
      mode,
      places: { all: { median, p95: median * 2, lost: 0 } },
    });
    // B looks better on average only because it did the easy workout alone.
    const table = standings(
      [[s('A', 6), s('B', 8)], [s('b', 1)], [s('A', 4), s('A', 6), s('C', 5, 'GPS only')]],
      'all',
    );
    expect(table.map((r) => [r.model, r.workouts, r.median, r.againstOthers])).toEqual([
      ['B', 2, 4.5, 2],
      ['C', 1, 5, 0],
      ['A', 2, 5.5, -1],
    ]);
    expect(standings([[s('A', 6, 'Dual-band'), s('A', 8, 'GPS only')]], 'all')).toHaveLength(2);
    expect(standings([[s('A', 6)]], 'trees')).toEqual([]);
  });
});
