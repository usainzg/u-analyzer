import { describe, expect, it } from 'vitest';
import {
  batteryData,
  batteryFlat,
  batteryGap,
  batteryResult,
  batteryVerdict,
  pool,
} from '../src/lib/measuring/battery';
import { climbing, elevationResult, revisits } from '../src/lib/measuring/elevation';
import { cadenceLock, heartReference, heartResult } from '../src/lib/measuring/heart';
import { averages, MEASURES } from '../src/lib/measuring/measures';
import { DEFAULT_WEIGHTS, gpsScore, withScores } from '../src/lib/gps/gpsScore';
import { readTrack } from '../src/lib/reading/readTrack';
import { measureWorkout, type DeviceResult } from '../src/lib/measuring/results';
import { dayVariation, lengthErrors, routeResult } from '../src/lib/gps/routeResult';
import { followRoute } from '../src/lib/gps/route';
import { sampleFiles, sampleRoute } from '../src/lib/reading/sample';
import type { Track } from '../src/lib/shared/types';

const seq = (n: number) => Array.from({ length: n }, (_, i) => i);
const M = 180 / Math.PI / 6371008.8,
  k = Math.cos((45 * Math.PI) / 180);
const at = (east: number, north: number): [number, number] => [45 + north * M, 5 + (east * M) / k];
const track = (n: number, extra: Partial<Track> = {}): Track => ({
  id: 'x',
  fileName: 'x',
  source: new Blob(['abc']),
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
  time: seq(n),
  channels: {},
  positions: seq(n).map(() => null),
  ...extra,
});

describe('elevation', () => {
  it('counts climbs and descents but not wobble', () => {
    expect(climbing([0, 10, 5, 25, 0])).toEqual({ climb: 30, descent: 30 });
    expect(climbing(seq(100).map((i) => 50 + (i % 2) * 2))).toEqual({ climb: 0, descent: 0 });
    const r = climbing([0, 1, 2, 1.5, 3, 5, 4, 7, 8]);
    expect([r.climb, r.descent]).toEqual([8, 0]);
  });
  it('finds drift on returning to a place, noise, and the offset from the route', () => {
    // Out and back at 4 m/s on a slope, gaining 10 m of false height an hour... here 6 m over the ride.
    const n = 1200,
      east = (i: number) => (i < 600 ? i : 1200 - i) * 4;
    const positions = seq(n).map((i) => at(east(i), 0));
    const truth = (i: number) => 100 + east(i) * 0.02;
    const make = (f: (i: number) => number) =>
      track(n, { positions, channels: { elevation: seq(n).map(f) } });
    const again = revisits(make(truth));
    expect(again.length).toBeGreaterThan(100);
    const route = { name: 'r', points: [at(0, 0), at(2400, 0)], elevations: [100, 148] };
    const good = elevationResult(make(truth), [0, n], again, route)!;
    expect(good.drift).toBeLessThan(0.3);
    expect(good.error).toBeLessThan(0.1);
    expect(good.climb).toBeGreaterThan(46);
    const drifting = elevationResult(
      make((i) => truth(i) + 7 + i / 200),
      [0, n],
      again,
      route,
    )!;
    expect(drifting.drift).toBeGreaterThan(2);
    expect(drifting.offset).toBeCloseTo(10, 0);
    const noisy = elevationResult(
      make((i) => truth(i) + (i % 2 ? 1 : -1)),
      [0, n],
      again,
      route,
    )!;
    expect(noisy.noise).toBeGreaterThan(0.9);
    expect(noisy.climb).toBeLessThan(55);
  });
  it('follows progress round a loop, across its start', () => {
    const R = 200,
      circle = (d: number) => at(R * Math.cos(d / R), R * Math.sin(d / R));
    const length = 2 * Math.PI * R;
    const route = { name: 'loop', points: seq(181).map((i) => circle((i / 180) * length)) };
    const matches = followRoute(
      route,
      track(700, {
        positions: seq(700).map((i) =>
          at(...([(R + 5) * Math.cos((i * 4) / R), (R + 5) * Math.sin((i * 4) / R)] as [number, number])),
        ),
      }),
    );
    const total = matches.reduce((s, m) => s + (m!.advance ?? 0), 0);
    expect(total / (699 * 4)).toBeCloseTo(1, 2);
    expect(matches.every((m) => m!.side > 4 && m!.side < 6)).toBe(true);
  });
});

describe('heart rate', () => {
  const strap = { key: 'ant:heartRate:1', kind: 'heartRate' as const, detail: '' };
  const beat = (i: number) => (i < 600 ? 120 : i < 660 ? 120 + (i - 600) * 0.8 : 168);
  const ref = track(1200, { slot: 1, sensors: [strap], channels: { heartRate: seq(1200).map(beat) } });
  it('prefers the chosen reference, then a paired sensor', () => {
    const watch = track(1200, { slot: 0, channels: { heartRate: seq(1200).map(beat) } });
    expect(heartReference([watch, ref], null)).toBe(ref);
    expect(heartReference([watch, ref], 0)).toBe(watch);
    expect(heartReference([watch], null)).toBeNull();
  });
  it('separates steady from changing effort', () => {
    const late = track(1200, {
      channels: { heartRate: seq(1200).map((i) => beat(Math.max(0, i - 15)) + 1) },
    });
    const r = heartResult(ref, late, [ref, late])!;
    expect(r.changing!).toBeGreaterThan(5);
    expect(r.steady!).toBeLessThan(2);
    expect(r.withinFive).toBeGreaterThan(0.9);
  });
  it('spots a sensor that follows the cadence', () => {
    const rows = seq(300).map((time) => ({
      time,
      reference: 130,
      value: time >= 100 && time < 200 ? 172 : 131,
    }));
    const steps = new Map(seq(300).map((t) => [t, 171]));
    expect(cadenceLock(rows, steps)).toBe(100);
    expect(
      cadenceLock(
        rows.map((r) => ({ ...r, reference: 170 })),
        steps,
      ),
    ).toBe(0);
    expect(
      cadenceLock(
        rows.filter((r) => r.time < 120),
        steps,
      ),
    ).toBe(0);
  });
});

describe('battery', () => {
  it('uses typed levels first and states the doubt', () => {
    const t = track(2, { time: [0, 7200], battery: { time: [0, 7200], level: [90, 80] } });
    expect(batteryResult(t)).toMatchObject({ perHour: 5, margin: 0.5, typed: false });
    expect(batteryResult({ ...t, batteryStart: 100, batteryEnd: 80 })).toMatchObject({
      perHour: 10,
      fullHours: 10,
      typed: true,
    });
    expect(batteryResult({ ...t, batteryStart: 50, batteryEnd: 60 })).toBeNull();
  });
  it('adds workouts together, which narrows the doubt', () => {
    const r = (perHour: number, hours: number) => ({
      start: 100,
      end: 100 - perHour * hours,
      hours,
      perHour,
      margin: 1 / hours,
      fullHours: 100 / perHour,
      typed: true,
    });
    expect(pool([r(4, 2)])).toEqual({ hours: 2, perHour: 4, margin: 0.5 });
    // Two hours at 4 and six at 8 is 56% in eight hours, not the average of 4 and 8.
    expect(pool([r(4, 2), r(8, 6)]).perHour).toBe(7);
    expect(pool([r(4, 2), r(4, 2), r(4, 2), r(4, 2)])).toEqual({ hours: 8, perHour: 4, margin: 0.25 });
    // An hour in which the level never moved still counts.
    expect(pool([r(4, 1), { perHour: 0, hours: 1 }]).perHour).toBe(2);
    const t = track(2, { time: [0, 3600] });
    expect(batteryFlat({ ...t, batteryStart: 80, batteryEnd: 80 })).toBe(1);
    expect(batteryFlat({ ...t, battery: { time: [0, 3600], level: [80, 80] } })).toBe(1);
    expect(batteryFlat({ ...t, batteryStart: 80, batteryEnd: 79 })).toBeNull();
    expect(batteryFlat({ ...t, battery: { time: [0, 9, 3600], level: [80, 90, 80] } })).toBeNull();
    expect(batteryFlat(t)).toBeNull();
  });
  it('names a winner only when the gap is larger than the doubt', () => {
    expect(batteryVerdict([{ perHour: 4, margin: 0.5 }])).toBeNull();
    expect(
      batteryVerdict([
        { perHour: 6, margin: 0.5 },
        { perHour: 9, margin: 0.5 },
        { perHour: 4, margin: 0.5 },
      ]),
    ).toEqual({ best: 2, next: 0, clear: true, needed: 1 });
    expect(
      batteryVerdict([
        { perHour: 3.3, margin: 0.8 },
        { perHour: 2.3, margin: 0.8 },
      ]),
    ).toMatchObject({ best: 1, clear: false, needed: 2 });
    expect(
      batteryVerdict([
        { perHour: 3, margin: 0.8 },
        { perHour: 3, margin: 0.8 },
      ]),
    ).toMatchObject({ clear: false, needed: null });
  });
  it('draws typed levels as a straight line, instead of the ones in the file', () => {
    const t = track(5, {
      battery: { time: [0, 4], level: [50, 40] },
      batteryStart: 90,
      batteryEnd: 82,
      offset: 10,
    });
    expect(batteryData([t])).toEqual([
      [10, 11, 12, 13, 14],
      [90, 88, 86, 84, 82],
    ]);
  });
  it('says why there is no battery result', () => {
    const t = { ...track(2), time: [0, 7200], battery: null },
      gap = (o: Partial<Track>) => batteryGap({ ...t, ...o });
    expect(gap({})).toBe('Type both levels');
    expect(gap({ batteryStart: 90 })).toMatch(/at the end/);
    expect(gap({ batteryEnd: 90 })).toMatch(/at the start/);
    expect(gap({ batteryStart: 90, batteryEnd: 85 })).toBeNull();
    expect(gap({ batteryStart: 90, batteryEnd: 90 })).toBe('No drop seen, so under 0.5% per hour');
    expect(gap({ batteryStart: 80, batteryEnd: 90 })).toMatch(/higher/);
    expect(gap({ batteryStart: 90, batteryEnd: 85, time: [0, 60] })).toMatch(/10 minutes/);
    expect(gap({ battery: { time: [0, 3600, 7200], level: [80, 90, 70] } })).toBe('It was charging');
    expect(gap({ battery: { time: [0, 7200], level: [80, 80] } })).toMatch(/0\.5%/);
  });
});

describe('results', () => {
  it('measures the simulated ride as it was made', async () => {
    const tracks = await Promise.all(
      sampleFiles().map((f, slot) =>
        readTrack(f, f.name, {
          name: f.name,
          slot,
          offset: 0,
          hidden: [],
          leftOnly: false,
          model: '',
          mode: '',
        }),
      ),
    );
    const [unit, trainer, watch] = measureWorkout(tracks, {
      route: sampleRoute(),
      sections: [],
      lapLine: null,
      heartSlot: null,
      speedSlot: null,
    });
    expect(unit.heart).toBeNull();
    expect(watch.heart!.error).toBeGreaterThan(1);
    expect(unit.elevation!.drift).toBeLessThan(0.5);
    // It gains 9 m over three laps, so 3 m a lap.
    expect(watch.elevation!.drift).toBeGreaterThan(2.5);
    expect(watch.elevation!.offset).toBeCloseTo(10.5, 0);
    expect(trainer.places).toEqual({});
    expect(unit.battery!.perHour).toBeGreaterThan(5);
  });
  it('averages per workout, and leaves out what was not measured', () => {
    const r = (model: string, perHour: number | null, mode = ''): DeviceResult => ({
      file: 0,
      model,
      mode,
      places: {},
      firmware: null,
      claimed: null,
      route: null,
      elevation: null,
      heart: null,
      battery:
        perHour === null
          ? null
          : { start: 0, end: 0, hours: 1, perHour, margin: 1, fullHours: 1, typed: true },
    });
    const rows = averages(
      [
        [r('A', 4), r('a', 6)],
        [r('A', 9), r('B', null)],
      ],
      MEASURES.filter((m) => m.group === 'battery'),
      true,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].values.battery).toEqual({ value: 7, workouts: 2 });
  });
});

describe('GPS score', () => {
  const place = (median: number, p95: number, lost: number) => ({ all: { median, p95, lost } });
  const parts = { far: 0, laps: 0.5, length: 0.2, ownDistance: null, profile: [] };
  it('gives 100 for perfect, 0 for hopeless, and follows the weights', () => {
    expect(gpsScore({ places: place(1, 3, 0), route: parts }, DEFAULT_WEIGHTS)!.total).toBe(100);
    expect(
      gpsScore(
        { places: place(12, 40, 0.1), route: { ...parts, far: 0.2, laps: 9, length: -8 } },
        DEFAULT_WEIGHTS,
      )!.total,
    ).toBe(0);
    // Accuracy 50 of 100, everything else perfect: loses half of its 40%.
    expect(gpsScore({ places: place(5.5, 3, 0), route: parts }, DEFAULT_WEIGHTS)!.total).toBeCloseTo(80);
    expect(
      gpsScore(
        { places: place(5.5, 3, 0), route: parts },
        { accuracy: 1, bad: 0, consistency: 0, signal: 0, distance: 0 },
      )!.total,
    ).toBeCloseTo(50);
  });
  it('leaves out what it cannot measure instead of guessing', () => {
    const s = gpsScore(
      { places: place(5.5, 3, 0), route: { ...parts, laps: null, length: null } },
      DEFAULT_WEIGHTS,
    )!;
    expect(s.missing).toEqual(['consistency', 'distance']);
    expect(s.total).toBeCloseTo((50 * 40 + 100 * 20 + 100 * 10) / 70);
    expect(
      gpsScore({ places: place(1, 1, 0), route: { ...parts, laps: 0 } }, DEFAULT_WEIGHTS, 6)!.variation,
    ).toBe(3);
    expect(gpsScore({ places: {}, route: null }, DEFAULT_WEIGHTS)).toBeNull();
    expect(
      gpsScore(
        { places: place(1, 1, 0), route: parts },
        { accuracy: 0, bad: 0, consistency: 0, signal: 0, distance: 0 },
      ),
    ).toBeNull();
  });
  it('compares days by side of the route, and only the same device and mode', () => {
    const route = { name: 'r', points: [at(0, 0), at(3000, 0)] };
    const day = (north: number) =>
      routeResult(route, track(700, { positions: seq(700).map((i) => at(i * 4, north)) }), null)!;
    // Equal distance from the route, but on opposite sides.
    expect(dayVariation(day(5).profile, [day(-5).profile])).toBeCloseTo(10, 1);
    expect(dayVariation(day(5).profile, [day(5).profile, day(40).profile])).toBeCloseTo(0, 1);
    const result = (north: number, mode: string): DeviceResult => ({
      file: 0,
      model: 'A',
      mode,
      places: place(5, 5, 0),
      firmware: null,
      claimed: null,
      route: day(north),
      elevation: null,
      heart: null,
      battery: null,
    });
    const [a, b, c] = withScores(
      [
        { id: '1', route, scores: [result(5, 'x')] },
        { id: '2', route: { ...route, name: 'renamed' }, scores: [result(-5, 'X')] },
        { id: '3', route, scores: [result(5, 'y')] },
      ],
      DEFAULT_WEIGHTS,
    );
    expect(a.scores[0].gps!.variation).toBeCloseTo(10, 1);
    expect(b.scores[0].gps!.variation).toBeCloseTo(10, 1);
    expect(c.scores[0].gps!.missing).toEqual(['consistency']);
  });
  it('measures length error, also when the device turned back', () => {
    const route = { name: 'r', points: [at(0, 0), at(3000, 0)] };
    const run = (f: (i: number) => [number, number], n = 700, extra: Partial<Track> = {}) => {
      const t = track(n, { positions: seq(n).map(f), ...extra });
      return lengthErrors(t, followRoute(route, t));
    };
    expect(run((i) => at(i * 4, 5)).length).toBeCloseTo(0, 1);
    expect(run((i) => at(i * 4, i % 2 ? 1 : -1)).length!).toBeGreaterThan(10);
    expect(
      run((i) => at(i * 4, 0), 700, { channels: { distance: seq(700).map((i) => i * 0.0042) } }).ownDistance,
    ).toBeCloseTo(5, 1);
    expect(run((i) => at((i < 350 ? i : 700 - i) * 4, 0)).length).toBeCloseTo(0, 3);
  });
});
