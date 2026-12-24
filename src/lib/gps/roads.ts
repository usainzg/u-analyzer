// Checks whether a track follows mapped roads too neatly.
import { projector, type LatLon } from './gps';
import { follow, validPoint, type Route } from './route';
import { gapLimit } from '../timing/series';
import type { Track } from '../shared/types';

/**
 * Whether a track sits on the middle line of mapped roads more neatly than anyone moves, which suggests the
 * device pulled it there. Only roads for cars count: people keep to one side of those, but may well follow
 * the exact line of a narrow path.
 */
const CAR_ROADS = 'motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street';
const IS_ROAD = new RegExp(`^(${CAR_ROADS})(_link)?$`);

/** Allows apps like this without a key: https://overpass.private.coffee */
export const ROAD_SERVICE = 'https://overpass.private.coffee/api/interpreter';
export const ROAD_PRIVACY = 'https://overpass.private.coffee/';
const CELL = 100;
export const MAX_CELLS = 150;

/** Squares of a hundredth of a degree, about 1 km, that hold the tracks. Only these are ever sent. */
export function cellsOf(tracks: Track[]): string[] {
  const out = new Set<string>();
  for (const t of tracks)
    for (const p of t.positions) if (p) out.add(`${Math.floor(p[0] * CELL)},${Math.floor(p[1] * CELL)}`);
  return [...out].sort();
}

export function roadQuery(cells: string[]): string {
  const box = (cell: string) => {
    const [s, w] = cell.split(',').map(Number);
    return [s, w, s + 1, w + 1].map((v) => (v / CELL).toFixed(2)).join();
  };
  return `[out:json][timeout:60];(${cells.map((c) => `way[highway~"${IS_ROAD.source}"](${box(c)});`).join('')});out tags geom;`;
}

/** Road lines from a lookup answer or from a map file exported at openstreetmap.org. */
export function readRoads(text: string): LatLon[][] {
  const bad = () =>
    new Error(
      'This is not a map file with roads. Export one at openstreetmap.org, or use an Overpass JSON file.',
    );
  const lines: LatLon[][] = [];
  const add = (kind: unknown, points: LatLon[]) => {
    const good = points.filter(validPoint);
    if (typeof kind === 'string' && IS_ROAD.test(kind) && good.length > 1) lines.push(good);
  };
  if (text.trimStart().startsWith('{')) {
    let raw: { elements?: unknown };
    try {
      raw = JSON.parse(text);
    } catch {
      throw bad();
    }
    if (!Array.isArray(raw.elements)) throw bad();
    for (const e of raw.elements as { type?: string; tags?: { highway?: unknown }; geometry?: unknown }[]) {
      if (e?.type === 'way' && Array.isArray(e.geometry))
        add(
          e.tags?.highway,
          e.geometry.map((g): LatLon => [g?.lat, g?.lon]),
        );
    }
    return lines;
  }
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.documentElement.nodeName !== 'osm') throw bad();
  const nodes = new Map<string, LatLon>();
  for (const n of doc.getElementsByTagName('node'))
    nodes.set(n.getAttribute('id') ?? '', [
      Number(n.getAttribute('lat') ?? NaN),
      Number(n.getAttribute('lon') ?? NaN),
    ]);
  for (const w of doc.getElementsByTagName('way')) {
    const kind = [...w.getElementsByTagName('tag')]
      .find((t) => t.getAttribute('k') === 'highway')
      ?.getAttribute('v');
    add(
      kind,
      [...w.getElementsByTagName('nd')]
        .map((n) => nodes.get(n.getAttribute('ref') ?? ''))
        .filter((p) => p !== undefined),
    );
  }
  return lines;
}

export async function fetchRoads(cells: string[], signal?: AbortSignal): Promise<LatLon[][]> {
  const failed = 'The road service did not answer. Try again later, or add a map file instead.';
  let text: string;
  try {
    const answer = await fetch(ROAD_SERVICE, {
      method: 'POST',
      body: new URLSearchParams({ data: roadQuery(cells) }),
      signal,
      credentials: 'omit',
    });
    if (!answer.ok) throw new Error();
    text = await answer.text();
  } catch {
    throw new Error(failed);
  }
  // Its own faults arrive as an ordinary page, or as a remark beside a partial answer.
  if (!text.trimStart().startsWith('{') || /"remark"\s*:\s*"[^"]*error/i.test(text)) throw new Error(failed);
  return readRoads(text);
}

const ON = 1,
  NEAR = 30,
  GRID = 40,
  LONG = 100;

/** Metres from every fix to the middle of the nearest road, or null when none is close. */
export function roadDistances(roads: LatLon[][], track: Track): (number | null)[] {
  const first = track.positions.find(Boolean);
  if (!first) return track.time.map(() => null);
  const project = projector(first);
  const segments: [number, number, number, number][] = [],
    grid = new Map<string, number[]>();
  const spot = (x: number, y: number) => `${Math.floor(x / GRID)},${Math.floor(y / GRID)}`;
  const wanted = new Set<string>();
  for (const p of track.positions)
    if (p) {
      const [x, y] = project(p);
      for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) wanted.add(spot(x + i * GRID, y + j * GRID));
    }
  for (const road of roads) {
    const flat = road.map(project);
    for (let i = 1; i < flat.length; i++) {
      const [a, b] = [flat[i - 1], flat[i]],
        n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (GRID / 2)));
      const id = segments.push([a[0], a[1], b[0], b[1]]) - 1;
      const cells = new Set(
        Array.from({ length: n + 1 }, (_, k) =>
          spot(a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n),
        ),
      );
      for (const c of cells)
        if (wanted.has(c)) {
          const list = grid.get(c);
          if (list) list.push(id);
          else grid.set(c, [id]);
        }
    }
  }
  return track.positions.map((p) => {
    if (!p) return null;
    const [x, y] = project(p);
    let best = Infinity;
    for (const i of [-1, 0, 1])
      for (const j of [-1, 0, 1])
        for (const id of grid.get(spot(x + i * GRID, y + j * GRID)) ?? []) {
          const [ax, ay, bx, by] = segments[id],
            dx = bx - ax,
            dy = by - ay,
            size = dx * dx + dy * dy;
          const k = size ? Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / size)) : 0;
          best = Math.min(best, Math.hypot(x - ax - k * dx, y - ay - k * dy));
        }
    return best <= NEAR ? best : null;
  });
}

export interface RoadResult {
  track: Track;
  /** Metres recorded close to a road, and metres of long stretches exactly on its middle line. */
  near: number;
  on: number;
  longest: { from: number; to: number; metres: number } | null;
  /** Share of those moments in which other devices were on the line too, or null without others there. */
  others: number | null;
  /** Share of those positions at least 3 m from the known route, or null without one. */
  offRoute: number | null;
  verdict: 'little' | 'none' | 'unclear' | 'possible';
}

export function roadCheck(tracks: Track[], roads: LatLon[][], route: Route | null): RoadResult[] {
  const all = tracks.map((track) => ({ track, away: roadDistances(roads, track) }));
  const byTime = all.map(
    ({ track, away }) =>
      new Map(
        away.flatMap((d, i) => (track.positions[i] ? [[track.time[i] + track.offset, d] as const] : [])),
      ),
  );
  return all.map(({ track, away }, self) => {
    const limit = gapLimit(track.time);
    let near = 0,
      last = -1,
      run: number[] = [],
      length = 0;
    const runs: { fixes: number[]; metres: number }[] = [];
    const close = () => {
      if (length >= LONG) runs.push({ fixes: run, metres: length });
      run = [];
      length = 0;
    };
    track.positions.forEach((p, i) => {
      if (!p) return;
      const before = last >= 0 && track.time[i] - track.time[last] <= limit ? last : -1;
      const step = before >= 0 ? Math.hypot(...projector(track.positions[before]!)(p)) : 0;
      if (away[i] !== null) near += step;
      if (before < 0 || away[i] === null || away[i]! > ON) close();
      if (away[i] !== null && away[i]! <= ON) {
        if (run.length) length += step;
        run.push(i);
      }
      last = i;
    });
    close();
    const on = runs.reduce((n, r) => n + r.metres, 0),
      fixes = runs.flatMap((r) => r.fixes);
    const seen = byTime.flatMap((other, k) =>
      k === self
        ? []
        : fixes.flatMap((i) => {
            const t = track.time[i] + track.offset;
            return other.has(t) ? [other.get(t)!] : [];
          }),
    );
    const matches = route && fixes.length ? follow(route, track) : null;
    const judged = matches ? fixes.flatMap((i) => (matches[i] ? [matches[i]!.distance] : [])) : [];
    const others = seen.length >= 30 ? seen.filter((d) => d !== null && d <= ON).length / seen.length : null;
    const offRoute = judged.length >= 30 ? judged.filter((d) => d >= 3).length / judged.length : null;
    const big = runs.reduce<(typeof runs)[0] | null>((a, b) => (!a || b.metres > a.metres ? b : a), null);
    // A known route settles it. Without one, other devices at the same moments are the next best witness.
    const suspicious = offRoute !== null ? offRoute >= 0.5 : others !== null && others < 0.3;
    return {
      track,
      near,
      on,
      others,
      offRoute,
      longest: big && {
        from: track.time[big.fixes[0]] + track.offset,
        to: track.time[big.fixes[big.fixes.length - 1]] + track.offset,
        metres: big.metres,
      },
      verdict: near < 300 ? 'little' : on / near < 0.15 ? 'none' : suspicious ? 'possible' : 'unclear',
    };
  });
}
