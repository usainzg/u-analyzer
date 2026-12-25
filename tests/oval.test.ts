import { describe, expect, it } from 'vitest';
import { findCorners } from '../src/lib/gps/corners';
import { pathLengthOf, projector, unprojector, type LatLon } from '../src/lib/gps/gps';
import { countedLaps, findLaps } from '../src/lib/gps/laps';
import { findOval, laneLength, LANES, sameOval } from '../src/lib/gps/oval';
import { followRoute, routeDeviation } from '../src/lib/gps/route';
import { routeResult } from '../src/lib/gps/routeResult';
import type { Track, Values } from '../src/lib/shared/types';

const HOME: LatLon = [43.3, -1.98];
const place = unprojector(HOME);
const track = (positions: Track['positions'], distance?: Values): Track => ({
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
  time: positions.map((_, i) => i),
  channels: distance ? { distance } : {},
  positions,
});

/** Where a runner is on a real track, without using the code under test. */
function truth(
  metres: number,
  { lane = 1, kerb = 36.5, angle = 0.6, clockwise = false } = {},
): [number, number] {
  const r = kerb + (lane === 1 ? 0.3 : (lane - 1) * 1.22 + 0.2),
    straight = 200 - Math.PI * (kerb + 0.3),
    bend = Math.PI * r,
    d = metres % (2 * (straight + bend));
  let p: [number, number];
  if (d < straight) p = [d - straight / 2, -r];
  else if (d < straight + bend) {
    const a = (d - straight) / r;
    p = [straight / 2 + r * Math.sin(a), -r * Math.cos(a)];
  } else if (d < 2 * straight + bend) p = [straight / 2 - (d - straight - bend), r];
  else {
    const a = (d - 2 * straight - bend) / r;
    p = [-straight / 2 - r * Math.sin(a), r * Math.cos(a)];
  }
  if (clockwise) p = [-p[0], p[1]];
  return [
    100 + p[0] * Math.cos(angle) - p[1] * Math.sin(angle),
    50 + p[0] * Math.sin(angle) + p[1] * Math.cos(angle),
  ];
}
/** GPS errors that wander slowly, as real ones do. */
function wander(seed: number, size: number) {
  let s = seed,
    x = 0,
    y = 0;
  const next = () => (s = (s * 16807) % 2147483647) / 2147483647 - 0.5;
  return () => {
    x = x * 0.97 + next() * size * 0.85;
    y = y * 0.97 + next() * size * 0.85;
    return [x, y];
  };
}
type Options = Parameters<typeof truth>[1] & { seed?: number; noise?: number; laps?: number; speed?: number };
function run({ seed = 1, noise = 2, laps = 8, speed = 4, ...shape }: Options = {}): Track {
  const e = wander(seed, noise),
    n = Math.floor((laps * laneLength(shape.lane ?? 1) + 30) / speed);
  return track(
    Array.from({ length: n }, (_, i) => {
      const [x, y] = truth(i * speed, shape),
        [dx, dy] = e();
      return place([x + dx, y + dy]);
    }),
  );
}
const real = (options: Parameters<typeof truth>[1]) =>
  track(Array.from({ length: 400 }, (_, i) => place(truth(i, options))));
const worst = (v: Values) => Math.max(...v.map((x) => x ?? Infinity));
const found = (tracks: Track[], lane = 1) => findOval(tracks, findLaps(tracks[0], null), lane);

describe('running track', () => {
  it('knows the official length of every lane', () => {
    expect(LANES.map((l) => laneLength(l).toFixed(2))).toEqual([
      '400.00',
      '407.04',
      '414.70',
      '422.37',
      '430.03',
      '437.70',
      '445.36',
      '453.03',
    ]);
  });

  it('turns metres into positions and back', () => {
    const [x, y] = projector(HOME)(place([123.4, -56.7]));
    expect(x).toBeCloseTo(123.4, 6);
    expect(y).toBeCloseTo(-56.7, 6);
  });

  it('finds the track from recordings without errors', () => {
    for (const options of [{}, { angle: 2.5 }, { clockwise: true }, { lane: 4 }]) {
      const o = found([run({ noise: 0, ...options })], options.lane ?? 1)!;
      expect(o.apart).toBeLessThan(0.1);
      expect(worst(routeDeviation(o.route, real(options)))).toBeLessThan(0.2);
      expect(Math.abs(pathLengthOf(o.route.points) - laneLength(options.lane ?? 1))).toBeLessThan(0.1);
      expect(o.route.points[0]).toEqual(o.route.points[o.route.points.length - 1]);
    }
  });

  it('comes close to the real track with ordinary GPS errors', () => {
    const misses = [1, 2, 3, 4, 5, 6].map((n) => {
      const o = found([run({ seed: n * 77, angle: n }), run({ seed: n * 991, angle: n, noise: 3 })])!;
      return worst(routeDeviation(o.route, real({ angle: n })));
    });
    expect(Math.max(...misses)).toBeLessThan(2);
  });

  it('is not pulled away by one bad device', () => {
    const bad = run({ seed: 5, noise: 0 });
    bad.positions = bad.positions.map((p, i) => (i > 200 && i < 500 ? place([400, 400]) : p));
    const o = findOval([run({ seed: 8 }), run({ seed: 9 }), bad], findLaps(run({ seed: 8 }), null), 1)!;
    expect(worst(routeDeviation(o.route, real({})))).toBeLessThan(2.5);
  });

  it('follows a track with wider bends than the standard', () => {
    const wide = { kerb: 41 };
    const o = found([run({ seed: 3, noise: 1, ...wide }), run({ seed: 4, noise: 1, ...wide })])!;
    expect(worst(routeDeviation(o.route, real(wide)))).toBeLessThan(2);
    expect(pathLengthOf(o.route.points)).toBeCloseTo(400, 0);
  });

  it('runs the same way as the laps and has no sharp corners', () => {
    const lap = run({ noise: 1 }),
      o = found([lap])!;
    const r = routeResult(o.route, lap, findLaps(lap, null))!;
    expect(r.length).not.toBeNull();
    expect(findCorners(o.route)).toEqual([]);
    const around = (points: LatLon[]) => {
      const flat = points.map(projector(HOME));
      return Math.sign(flat.slice(1).reduce((s, p, i) => s + flat[i][0] * p[1] - p[0] * flat[i][1], 0));
    };
    expect(around(o.route.points)).toBe(around(real({}).positions as LatLon[]));
    const other = found([run({ noise: 1, clockwise: true })])!;
    expect(around(other.route.points)).toBe(-around(o.route.points));
  });

  it('leaves out warming up next to the track, but not a short GPS error', () => {
    const laps = run({ noise: 0 }),
      o = found([laps])!;
    // Two minutes of jogging 60 to 150 m away, then a minute later a 20 s jump of 80 m.
    const jog = Array.from({ length: 120 }, (_, i) => place([100 + i, 160 + (i % 40)]));
    const jump = (p: LatLon | null, i: number) => {
      if (i < 60 || i >= 80) return p;
      const [x, y] = projector(HOME)(p!);
      return place([x, y + 80]);
    };
    const t = track([...jog, ...laps.positions.map(jump), ...jog]);
    const m = followRoute(o.route, t);
    expect(m.slice(0, 120).every((x) => x === null)).toBe(true);
    expect(m.slice(-120).every((x) => x === null)).toBe(true);
    expect(Math.max(...m.slice(180, 200).map((x) => x!.distance))).toBeGreaterThan(40);
    expect(m.find((x) => x !== null)!.advance).toBeNull();
    const steady = track([...jog, ...laps.positions, ...jog]);
    expect(Math.abs(routeResult(o.route, steady, null)!.length!)).toBeLessThan(0.3);
  });

  it('refuses laps that are not on a track', () => {
    const loop = (at: (d: number) => [number, number], size: number) =>
      found([track(Array.from({ length: 700 }, (_, i) => place(at((i * 3) % size))))]);
    const square =
      (side: number) =>
      (d: number): [number, number] => {
        const s = d % side;
        return [
          [s, 0],
          [side, s],
          [side - s, side],
          [0, side - s],
        ][Math.floor(d / side)] as [number, number];
      };
    expect(loop(square(100), 400)).toBeNull();
    expect(loop(square(250), 1000)).toBeNull();
    expect(findOval([run()], null, 1)).toBeNull();
    expect(found([run({ laps: 1 })])).toBeNull();
  });

  it('recognises the track of an earlier workout, in the same lane only', () => {
    const before = found([run({ seed: 21 })])!.route,
      today = [run({ seed: 22 })];
    expect(sameOval([before], found(today)!)).toBe(before);
    expect(sameOval([before], found(today, 2)!)).toBeUndefined();
    expect(sameOval([], found(today)!)).toBeUndefined();
  });
});

describe('distance counted per lap', () => {
  it('reads it at the lap line, also between samples', () => {
    const t = track(
      Array.from({ length: 400 }, () => null),
      Array.from({ length: 400 }, (_, i) => (i * 4) / 1000),
    );
    expect(
      countedLaps(t, [
        [0, 100],
        [100, 250],
      ]).map((v) => Math.round(v!)),
    ).toEqual([400, 600]);
    const sparse = { ...t, time: t.time.map((i) => i * 4) };
    expect(countedLaps(sparse, [[2, 102]])[0]).toBeCloseTo(100, 6);
  });

  it('says nothing without a distance', () => {
    expect(countedLaps(track([null, null]), [[0, 1]])).toEqual([null]);
    expect(countedLaps(track([null, null], [0, null]), [[0, 1]])).toEqual([null]);
    expect(countedLaps(track([null, null], [0, 0.1]), [[0, 50]])).toEqual([null]);
  });
});
