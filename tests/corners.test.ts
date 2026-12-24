import { describe, expect, it, vi } from 'vitest';
import { cornerResult, findCorners } from '../src/lib/gps/corners';
import { MEASURES } from '../src/lib/measuring/measures';
import { cellsOf, fetchRoads, readRoads, roadCheck, roadQuery } from '../src/lib/gps/roads';
import { followRoute, type Route } from '../src/lib/gps/route';
import { sampleRoute } from '../src/lib/reading/sample';
import type { Track } from '../src/lib/shared/types';

const seq = (n: number) => Array.from({ length: n }, (_, i) => i);
const M = 180 / Math.PI / 6371008.8,
  k = Math.cos((45 * Math.PI) / 180);
const at = (east: number, north: number): [number, number] => [45 + north * M, 5 + (east * M) / k];
const track = (points: [number, number][], extra: Partial<Track> = {}): Track => ({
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
  positions: points.map((p) => at(...p)),
  ...extra,
});
/** Walks a line of corners at 3 m/s. */
const walk = (nodes: [number, number][]) =>
  nodes.slice(1).flatMap(([x, y], i) => {
    const [a, b] = nodes[i],
      n = Math.round(Math.hypot(x - a, y - b) / 3);
    return seq(n).map((s): [number, number] => [a + ((x - a) * s) / n, b + ((y - b) * s) / n]);
  });
const average = (p: [number, number][], half: number) =>
  p.map((_, i) => {
    const near = p.slice(Math.max(0, i - half), i + half + 1);
    return [
      near.reduce((s, q) => s + q[0], 0) / near.length,
      near.reduce((s, q) => s + q[1], 0) / near.length,
    ] as [number, number];
  });
let seed = 11;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const normal = () => Math.sqrt(-2 * Math.log(rand())) * Math.cos(2 * Math.PI * rand());
/** Slowly wandering error with a typical size, as a GPS has. */
const wander = (n: number, size: number) => {
  let v = size * normal();
  return seq(n).map(() => (v = v * 0.95 + normal() * size * Math.sqrt(1 - 0.95 ** 2)));
};

const zigzag: [number, number][] = [
  [0, 0],
  [150, 0],
  [150, 150],
  [300, 150],
  [300, 0],
  [450, 0],
  [450, 150],
];
const route: Route = { name: 'r', points: zigzag.map((p) => at(...p)) };

describe('corners', () => {
  it('finds sharp turns, their side and hairpins, and none on a smooth loop', () => {
    expect(findCorners(route).map((c) => [c.at, Math.round(c.turn / 90)])).toEqual([
      [150, -1],
      [300, 1],
      [450, 1],
      [600, -1],
      [750, -1],
    ]);
    expect(
      findCorners({
        name: '',
        points: [
          [0, 0],
          [200, 0],
          [200, 8],
          [0, 8],
        ].map(([x, y]) => at(x, y)),
      }).length,
    ).toBeGreaterThan(0);
    expect(findCorners(sampleRoute())).toEqual([]);
    const wobbly = seq(200).map((i) => at(i * 5, normal() * 1.5));
    expect(findCorners({ name: '', points: wobbly })).toEqual([]);
  });
  it('shows a device that smooths, and which side it takes', () => {
    const true_ = walk(zigzag),
      good = track(true_),
      smooth = track(average(true_, 8));
    const a = cornerResult(route, good, followRoute(route, good))!,
      b = cornerResult(route, smooth, followRoute(route, smooth))!;
    expect(a).toMatchObject({ passes: 5, cut: 0 });
    expect(a.error).toBeLessThan(0.1);
    expect(b.error).toBeGreaterThan(1);
    expect(b.elsewhere).toBeLessThan(0.5);
    expect(b.cut).toBe(1);
    // Overshooting is an error too, but not a cut.
    const wide = track(true_.map(([x, y]) => [x, y < 75 ? y - 6 : y + 6]));
    const c = cornerResult(route, wide, followRoute(route, wide))!;
    expect(c.peak).toBeGreaterThan(5);
    expect(c.cut).toBe(0);
    expect(MEASURES.some((m) => m.key === 'corners')).toBe(true);
  });
  it('says nothing about a track that never reached three corners', () => {
    const short = track(
      walk([
        [0, 0],
        [150, 0],
        [150, 100],
      ]),
    );
    expect(cornerResult(route, short, followRoute(route, short))).toBeNull();
  });
});

describe('road snapping', () => {
  const road = [[at(0, 0), at(700, 40), at(1500, 0)]];
  const line = (x: number) => (x < 700 ? (x / 700) * 40 : 40 - ((x - 700) / 800) * 40);
  const n = 500,
    x = (i: number) => i * 3;
  const side = (size: number, away = 4) => {
    const e = wander(n, size);
    return track(seq(n).map((i) => [x(i), line(x(i)) + away + e[i]]));
  };
  const snapped = () => track(seq(n).map((i) => [x(i), line(x(i)) + 0.2 * Math.sin(i)]));
  it('flags a snapped track when a second device was elsewhere', () => {
    const [a, b] = roadCheck([snapped(), side(1.5)], road, null);
    expect(a.verdict).toBe('possible');
    expect(a.on / a.near).toBeGreaterThan(0.95);
    expect(a.others!).toBeLessThan(0.3);
    expect(b.verdict).toBe('none');
  });
  it('trusts the known route over other devices', () => {
    const beside: Route = { name: '', points: [at(0, 4), at(700, 44), at(1500, 4)] },
      along: Route = { name: '', points: road[0] };
    expect(roadCheck([snapped()], road, beside)[0].verdict).toBe('possible');
    expect(roadCheck([snapped(), side(1.5)], road, along)[0].verdict).toBe('unclear');
  });
  it('cannot tell alone, or when every device is on the line', () => {
    expect(roadCheck([snapped()], road, null)[0].verdict).toBe('unclear');
    expect(roadCheck([snapped(), snapped()], road, null).map((r) => r.verdict)).toEqual([
      'unclear',
      'unclear',
    ]);
    expect(
      roadCheck(
        [
          track([
            [0, 500],
            [100, 500],
          ]),
        ],
        road,
        null,
      )[0].verdict,
    ).toBe('little');
  });
  it('rarely flags honest devices beside a road', () => {
    let wrong = 0;
    for (let i = 0; i < 100; i++)
      for (const r of roadCheck([side(1 + rand() * 3, 2 + rand() * 4), side(2)], road, null))
        if (r.verdict === 'possible') wrong++;
    expect(wrong).toBeLessThanOrEqual(2);
  });
});

describe('road data', () => {
  it('asks only for whole squares', () => {
    const t = track([
      [0, 0],
      [5, 5],
    ]);
    const cells = cellsOf([{ ...t, positions: [[45.76321, 4.83654], [45.7633, -0.0001], null] }]);
    expect(cells).toEqual(['4576,-1', '4576,483']);
    expect(roadQuery(cells)).toContain('(45.76,-0.01,45.77,0.00);');
    expect(roadQuery(cells)).not.toMatch(/45\.763|4\.836/);
  });
  it('reads exported maps and lookup answers, keeping roads for cars', () => {
    const way = (id: number, kind: string) =>
      `<way id="${id}"><nd ref="1"/><nd ref="2"/><nd ref="99"/><tag k="highway" v="${kind}"/></way>`;
    expect(
      readRoads(
        `<?xml version="1.0"?><osm><node id="1" lat="45" lon="5"/><node id="2" lat="45.1" lon="5"/>${way(1, 'residential')}${way(2, 'footway')}</osm>`,
      ),
    ).toEqual([
      [
        [45, 5],
        [45.1, 5],
      ],
    ]);
    const geometry = [
      { lat: 45, lon: 5 },
      { lat: 45, lon: 5.1 },
    ];
    expect(
      readRoads(
        JSON.stringify({
          elements: [
            { type: 'way', tags: { highway: 'primary_link' }, geometry },
            { type: 'way', tags: { highway: 'path' }, geometry },
            null,
          ],
        }),
      ),
    ).toHaveLength(1);
    expect(() => readRoads('<gpx/>')).toThrow('not a map file');
    expect(() => readRoads('{"a":1}')).toThrow('not a map file');
  });
  it('recognises faults that the service sends as an ordinary answer', async () => {
    for (const text of [
      '<html><strong>Error</strong></html>',
      '{"elements":[],"remark":"runtime error: Query timed out"}',
    ]) {
      vi.stubGlobal('fetch', async () => new Response(text));
      await expect(fetchRoads(['1,1'])).rejects.toThrow('did not answer');
    }
    vi.unstubAllGlobals();
  });
});
