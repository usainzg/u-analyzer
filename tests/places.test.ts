import { describe, expect, it } from 'vitest';
import { deviation, type LatLon } from '../src/lib/gps/gps';
import {
  closeUp,
  mergePlaces,
  placeReport,
  placesNear,
  readPlaces,
  readVerdicts,
  visits,
  type Place,
} from '../src/lib/gps/places';
import { follow, type Route } from '../src/lib/gps/route';
import type { Track, Values } from '../src/lib/shared/types';
import { packedPlaces, packWorkout, signature, toWorkout, unpackWorkout } from '../src/lib/storage/workouts';

const M = 180 / Math.PI / 6371008.8,
  k = Math.cos((45 * Math.PI) / 180);
const at = (east: number, north: number): LatLon => [45 + north * M, 5 + (east * M) / k];
const seq = (n: number) => Array.from({ length: n }, (_, i) => i);
const track = (points: ([number, number] | null)[], extra: Partial<Track> = {}): Track => ({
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
  time: seq(points.length),
  channels: {},
  positions: points.map((p) => p && at(...p)),
  ...extra,
});
const place = (east: number, north: number, radius = 50): Place => ({
  id: 'p',
  name: 'Bridge',
  at: at(east, north),
  radius,
});
/** 1 km east at 4 m/s, some metres to the side. */
const straight = (side = 0) => seq(251).map((i): [number, number] => [i * 4, side]);
const road: Route = { name: 'Road', points: [at(0, 0), at(1000, 0)] };
const errors = (tracks: Track[], route: Route) =>
  new Map<Track, Values>(tracks.map((t) => [t, follow(route, t).map((m) => m && m.distance)]));

describe('key places', () => {
  it('finds the moments of a visit, to a fraction of a second', () => {
    for (const route of [road, null]) {
      const [[from, to], ...more] = visits(place(500, 0), track(straight(), { offset: 100 }), route);
      expect(more).toEqual([]);
      expect(from).toBeCloseTo(100 + 450 / 4, 1);
      expect(to).toBeCloseTo(100 + 550 / 4, 1);
      expect(visits(place(500, 80), track(straight()), route)).toEqual([]);
    }
  });
  it('keeps a device in the results however far off it is', () => {
    const good = track(straight(2)),
      bad = track(
        straight().map(([x]) => [x, x > 400 && x < 600 ? 60 : 1]),
        { id: 'bad', slot: 1 },
      );
    const { spans, results } = placeReport(place(500, 0), [good, bad], errors([good, bad], road), null, road);
    expect(spans).toHaveLength(1);
    expect(results[0].typical).toBeCloseTo(2, 1);
    expect(results[1].typical).toBeCloseTo(60, 1);
    // The same against another device, where the bad one never enters the circle either.
    const other = placeReport(place(500, 0), [good, bad], new Map([[bad, deviation(good, bad)]]), good, null);
    expect(other.results[0].typical).toBeCloseTo(58, 0);
  });
  it('counts positions too far off to follow the route', () => {
    const lost = track(straight().map(([x]) => [x, x > 440 && x < 560 ? 400 : 0])),
      good = track(straight(), { id: 'g' });
    const [r] = placeReport(place(500, 0), [lost, good], errors([lost, good], road), null, road).results;
    expect(r.away).toBeGreaterThan(20);
    expect(r.typical).toBeNull();
  });
  it('spans a tunnel where nobody has a signal', () => {
    const tunnel = track(straight().map((p) => (p[0] > 430 && p[0] < 570 ? null : p)));
    for (const route of [road, null]) {
      const { spans, results } = placeReport(
        place(500, 0),
        [tunnel],
        errors([tunnel], road),
        route ? null : tunnel,
        route,
      );
      expect(spans).toHaveLength(1);
      expect(results[0].missing).toBeCloseTo(25, 0);
      expect(results[0].typical).toBeNull();
    }
  });
  it('sees every lap of a loop and both ways of an out and back', () => {
    const loop: [number, number][] = [
      [0, 0],
      [400, 0],
      [400, 400],
      [0, 400],
      [0, 0],
    ];
    const walk = (nodes: [number, number][]) =>
      nodes
        .slice(1)
        .flatMap(([x, y], i) =>
          seq(100).map((s): [number, number] => [
            nodes[i][0] + ((x - nodes[i][0]) * s) / 100,
            nodes[i][1] + ((y - nodes[i][1]) * s) / 100,
          ]),
        );
    const route: Route = { name: 'Loop', points: loop.map((p) => at(...p)) },
      laps = track([...walk(loop), ...walk(loop), ...walk(loop)]);
    expect(visits(place(400, 200), laps, route)).toHaveLength(3);
    // The place around the start counts the crossing once, not twice.
    expect(visits(place(0, 0), laps, route)).toHaveLength(4);
    expect(visits(place(400, 200), laps, null)).toHaveLength(3);
    const back = track(
      walk([
        [0, 0],
        [400, 0],
        [0, 0],
      ]),
    );
    expect(visits(place(200, 0), back, { name: '', points: [at(0, 0), at(400, 0), at(0, 0)] })).toHaveLength(
      2,
    );
  });
  it('draws only what is close by', () => {
    const t = track(straight(3)),
      p = place(500, 0),
      { lines, route } = closeUp(p, [t], visits(p, t, road), road);
    expect(route).toBe('M-40.0 75.0L240.0 75.0');
    const xs = [...lines[0].path.matchAll(/[ML](-?[\d.]+) /g)].map((m) => Number(m[1]));
    expect(xs.length).toBeGreaterThan(10);
    expect(Math.min(...xs)).toBeLessThan(0);
    expect(lines[0].path).toContain(' 70.9');
  });
  it('checks what comes from a file', () => {
    expect(
      readPlaces([
        null,
        5,
        { id: '<b>' },
        { id: 'a', at: [95, 0] },
        { id: 'a', at: [1, 2], radius: 7, name: 3 },
        { id: 'a', at: [1, 2] },
      ]),
    ).toEqual([{ id: 'a', name: '', at: [1, 2], radius: 50 }]);
    expect(readPlaces('x')).toEqual([]);
    expect(readVerdicts({ a: 'Fine', b: 4, 'c d': 'x', e: '' })).toEqual({ a: 'Fine' });
    expect(readVerdicts([1])).toEqual({});
    expect(
      mergePlaces([{ ...place(0, 0), name: 'Mine' }], [place(0, 0), { ...place(5, 5), id: 'q' }]).map(
        (p) => p.name,
      ),
    ).toEqual(['Mine', 'Bridge']);
  });
  it('travels with workouts and backups', async () => {
    const t = track(straight()),
      far = { ...place(9000, 0), id: 'far' },
      near = place(500, 0);
    const w = toWorkout('00000000-0000-4000-8000-000000000001', 'Run', 0, [t], {
      notes: { checks: [], note: '', verdicts: { p: 'Clean' } },
    });
    const sent = placesNear([near, far], [t], w.notes!.verdicts);
    expect(sent).toEqual([near]);
    const packed = await packWorkout(w, sent);
    expect(packedPlaces(packed)).toEqual([near]);
    expect(packedPlaces(await packWorkout(w))).toEqual([]);
    expect(unpackWorkout(packed).notes).toEqual(w.notes);
    expect(signature(w)).not.toBe(signature({ ...w, notes: { checks: [], note: '' } }));
  });
});
