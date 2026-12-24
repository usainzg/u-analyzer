import { describe, expect, it } from 'vitest';
import { readRoute, routeDeviation, routeLength, routeToGpx } from '../src/lib/gps/route';
import { addSection, score, unmarked, type Section, type Surroundings } from '../src/lib/gps/sections';
import type { Track } from '../src/lib/shared/types';
import { packWorkout, toWorkout, unpackWorkout } from '../src/lib/storage/workouts';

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
const route = (...points: [number, number][]) => ({ name: 'r', points });
const max = (v: (number | null)[]) => Math.max(...v.map((x) => x ?? Infinity));

describe('distance from a known route', () => {
  it('measures to the line between far-apart route points', () => {
    const v = routeDeviation(route(at(0, 0), at(1000, 0)), track(seq(300).map((i) => at(i * 3, -7))));
    for (const d of v) expect(d!).toBeCloseTo(7, 1);
  });
  it('does not jump to a parallel leg that is closer', () => {
    // Out along north 0, back along north 20. Straying 15 m north on the way out is a 15 m error, not 5.
    const r = route(at(0, 0), at(900, 0), at(900, 20), at(0, 20));
    const v = routeDeviation(r, track(seq(300).map((i) => at(i * 3, i > 60 && i < 150 ? 15 : 0))));
    expect(v[100]!).toBeCloseTo(15, 1);
  });
  it('follows laps of a loop and turning back on a one-way line', () => {
    const square = route(at(0, 0), at(200, 0), at(200, 200), at(0, 200), at(0, 0));
    const on = (d: number): [number, number] => {
      const s = d % 800;
      return s < 200 ? at(s, 0) : s < 400 ? at(200, s - 200) : s < 600 ? at(600 - s, 200) : at(0, 800 - s);
    };
    expect(max(routeDeviation(square, track(seq(900).map((i) => on(i * 3)))))).toBeLessThan(0.1);
    const back = seq(600).map((i) => at(i < 300 ? i * 3 : (600 - i) * 3, 2));
    expect(max(routeDeviation(route(at(0, 0), at(900, 0)), track(back)))).toBeLessThan(2.1);
  });
  it('leaves out the way to the start and recovers the right place', () => {
    const v = routeDeviation(
      route(at(0, 0), at(3000, 0)),
      track(seq(900).map((i) => at(0 + Math.max(0, i - 400) * 3, Math.max(0, 1200 - i * 3)))),
    );
    expect(v[0]).toBeNull();
    expect(v[800]!).toBeLessThan(0.1);
  });
  it('survives odd routes', () => {
    expect(routeDeviation(route(at(0, 0), at(0, 0)), track([at(0, 0)]))).toEqual([null]);
    expect(routeLength(route(at(0, 0), at(300, 0), at(300, 400)))).toBeCloseTo(700, 0);
  });
});

describe('route files', () => {
  const file = (text: string, name = 'My loop.gpx') => new File([text], name);
  it('reads untimed tracks and routes, and its own export', async () => {
    expect(
      (
        await readRoute(
          file('<gpx xmlns="a"><rte><rtept lat="1" lon="2"/><rtept lat="1.5" lon="2"/></rte></gpx>'),
        )
      ).points,
    ).toEqual([
      [1, 2],
      [1.5, 2],
    ]);
    const saved = {
      name: 'A & "B"',
      points: [
        [1.25, -2.5],
        [1.5, -2],
      ] as [number, number][],
    };
    expect(await readRoute(file(routeToGpx(saved)))).toEqual({ name: 'My loop', points: saved.points });
  });
  it('explains unusable files', async () => {
    await expect(readRoute(file('hello'))).rejects.toThrow(/GPX, TCX or FIT/);
    await expect(readRoute(file('<gpx xmlns="a"><trkpt/><trkpt/></gpx>'))).rejects.toThrow(/No route/);
  });
});

describe('sections', () => {
  const s = (from: number, to: number, kind: Surroundings = 'open'): Section => ({
    id: `${from}`,
    kind,
    from,
    to,
  });
  const plain = (all: Section[]) => all.map((x) => [x.kind, x.from, x.to]);
  it('lets the newest mark win', () => {
    expect(plain(addSection([s(0, 100)], s(40, 60, 'trees')))).toEqual([
      ['open', 0, 40],
      ['trees', 40, 60],
      ['open', 60, 100],
    ]);
    expect(plain(addSection([s(0, 50), s(50, 100)], s(20, 100, 'city')))).toEqual([
      ['open', 0, 20],
      ['city', 20, 100],
    ]);
  });
  it('knows what is left unmarked', () => {
    expect(unmarked([s(10, 20), s(50, 100)], [0, 100])).toEqual([
      [0, 10],
      [20, 50],
    ]);
    expect(unmarked([], [0, 9])).toEqual([[0, 9]]);
  });
  it('scores separate stretches together, with lost signal', () => {
    const t = track(seq(300).map((i) => (i >= 220 && i < 250 ? null : at(i, 0))));
    const values = seq(300).map((i) => (i >= 220 && i < 250 ? null : i < 100 ? 2 : 10));
    const r = score(t, values, [
      [0, 99],
      [200, 299],
    ]);
    expect(r.errors).toMatchObject({ count: 170, median: 2, p95: 10 });
    expect(r.lost).toBe(31);
    expect(score(t, values, [[0, 5]]).errors).toBeNull();
  });
  it('travels in a backup, with bad entries dropped', async () => {
    const r = {
      name: 'Loop',
      points: [
        [1, 2],
        [3, 4],
      ] as [number, number][],
    };
    const packed = JSON.parse(
      await packWorkout(
        toWorkout('i', 'n', 0, [track([at(0, 0)], { mode: 'Dual-band' })], {
          route: r,
          sections: [s(5, 9, 'city')],
          lapLine: [1, 2],
        }),
      ),
    );
    const back = unpackWorkout(JSON.stringify(packed));
    expect(back.route).toEqual(r);
    expect(back.lapLine).toEqual([1, 2]);
    expect(back.files[0].settings).toMatchObject({ mode: 'Dual-band', model: '' });
    expect(plain(back.sections!)).toEqual([['city', 5, 9]]);
    packed.route.points = [
      [1, 2],
      [999, 0],
      ['x', 1],
    ];
    packed.lapLine = [500, 'x'];
    packed.sections = [null, { kind: 'moon', from: 1, to: 2 }, { kind: 'open', from: 9, to: 3 }];
    expect(unpackWorkout(JSON.stringify(packed))).toMatchObject({ route: null, sections: [], lapLine: null });
  });
});
