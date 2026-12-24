// Keeps starts and finishes out of anything shared.
import type { Feature, FeatureCollection } from 'geojson';
import type { StyleSpecification } from 'maplibre-gl';
import { projector, type LatLon } from '../gps/gps';
import type { Route } from '../gps/route';
import type { Track } from '../shared/types';

export type Point = [x: number, y: number];
export interface Circle {
  at: Point;
  radius: number;
}
export interface Area {
  at: LatLon;
  radius: number;
  /** Metres asked for around the place it covers. */ hide: number;
}
export const HIDE_CHOICES = [
  [0, 'Nothing'],
  [200, '200 m'],
  [500, '500 m'],
  [1000, '1 km'],
  [2000, '2 km'],
] as const;

const METRE = 180 / Math.PI / 6371008.8;
const KEY = 'u-analyzer.hidden',
  MOST = 200;
const near = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** Used when the browser refuses storage, so pictures made in one visit still agree. */
let known: Area[] | null = null;

function load(): Area[] {
  if (known) return known;
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    known = Array.isArray(v)
      ? v.filter(
          (a): a is Area =>
            Array.isArray(a?.at) && [...a.at, a.radius, a.hide].every((n) => Number.isFinite(n)),
        )
      : [];
  } catch {
    known = [];
  }
  return known;
}

/**
 * Areas covering at least `hide` metres around every place. Each is moved at random, since the middle of
 * a circle can be worked out from where the tracks stop, and would otherwise be the front door. They are
 * remembered in this browser: a new one every time would narrow the place down with each picture shared.
 */
export function areasFor(places: LatLon[], hide: number, random = Math.random): Area[] {
  if (!hide) return [];
  const all = load(),
    out = new Set<Area>();
  for (const p of places) {
    const project = projector(p);
    let area = all.find((a) => a.hide === hide && near(project(a.at), [0, 0]) + hide <= a.radius);
    if (!area) {
      const angle = random() * 2 * Math.PI,
        shift = hide * (0.2 + 0.6 * random());
      area = {
        hide,
        radius: hide * 1.8,
        at: [
          p[0] + shift * Math.sin(angle) * METRE,
          p[1] + (shift * Math.cos(angle) * METRE) / Math.cos((p[0] * Math.PI) / 180),
        ],
      };
      all.push(area);
      if (all.length > MOST) all.shift();
      try {
        localStorage.setItem(KEY, JSON.stringify(all));
      } catch {
        /* Kept until the page closes. */
      }
    }
    out.add(area);
  }
  return [...out];
}

/** Where every device started and finished, and the ends of a known route. */
export function endsOf(tracks: Track[], route: LatLon[] | undefined): LatLon[] {
  return [...tracks.map((t) => t.positions.filter((p) => p !== null)), route ?? []].flatMap((l) =>
    l.length ? [l[0], l[l.length - 1]] : [],
  );
}
export const routeEnds = (tracks: Track[], route: Route | null) => endsOf(tracks, route?.points);

/** Lines cut wherever they touch a hidden area. */
export function outside(lines: Point[][], areas: Circle[]): Point[][] {
  const touches = (a: Point, b: Point) =>
    areas.some(({ at, radius }) => {
      const dx = b[0] - a[0],
        dy = b[1] - a[1],
        size = dx * dx + dy * dy;
      const k = size ? Math.min(1, Math.max(0, ((at[0] - a[0]) * dx + (at[1] - a[1]) * dy) / size)) : 0;
      return near(at, [a[0] + k * dx, a[1] + k * dy]) <= radius;
    });
  const out: Point[][] = [];
  for (const line of lines) {
    let run: Point[] = [];
    const close = () => {
      if (run.length > 1) out.push(run);
      run = [];
    };
    for (const p of line) {
      if (touches(p, p)) {
        close();
        continue;
      }
      if (run.length && touches(run[run.length - 1], p)) close();
      run.push(p);
    }
    close();
  }
  return out;
}

/** Points every few metres, so cutting a long straight does not remove all of it. */
export function dense(line: Point[]): Point[] {
  return line.flatMap((p, i) => {
    const next = line[i + 1];
    if (!next) return [p];
    const n = Math.min(2000, Math.ceil(near(p, next) / 10)) || 1;
    return Array.from({ length: n }, (_, k): Point => [
      p[0] + ((next[0] - p[0]) * k) / n,
      p[1] + ((next[1] - p[1]) * k) / n,
    ]);
  });
}

export type LonLat = [lon: number, lat: number];

/** The same for map lines, given and returned as longitude and latitude. */
export function cutLines(lines: LonLat[][], areas: Area[]): LonLat[][] {
  if (!areas.length) return lines;
  const project = projector(areas[0].at),
    [lat0, lon0] = areas[0].at,
    k = Math.cos((lat0 * Math.PI) / 180);
  const circles = areas.map((a) => ({ at: project(a.at), radius: a.radius }));
  return outside(
    lines.map((l) => dense(l.map(([lon, lat]) => project([lat, lon])))),
    circles,
  ).map((l) => l.map(([x, y]): LonLat => [lon0 + (x * METRE) / k, lat0 + y * METRE]));
}

/**
 * A picture's map data with the hidden areas cut out of every line in it. All sources are treated alike, so a new
 * layer cannot give away what the others hide. Loose points are left out.
 */
export function cutSources(
  all: StyleSpecification['sources'],
  areas: Area[],
): { sources: StyleSpecification['sources']; tracks: LonLat[][] } {
  const sources = { ...all },
    tracks: LonLat[][] = [];
  for (const [id, source] of Object.entries(all)) {
    if (source.type !== 'geojson' || typeof source.data === 'string') continue;
    const data = source.data as FeatureCollection;
    sources[id] = {
      ...source,
      data: {
        ...data,
        features: data.features.flatMap((f): Feature[] => {
          const { geometry: g } = f;
          const lines =
            g.type === 'MultiLineString' ? g.coordinates : g.type === 'LineString' ? [g.coordinates] : [];
          if (!lines.length) return [];
          const cut = cutLines(lines as LonLat[][], areas);
          if (id !== 'route') for (const l of cut) tracks.push(l);
          return [{ ...f, geometry: { type: 'MultiLineString', coordinates: cut } }];
        }),
      },
    };
  }
  return { sources, tracks };
}

export type Box = [west: number, south: number, east: number, north: number];

/** A box reaching some metres every way from a place. */
export function around([lat, lon]: LatLon, metres: number): Box {
  const y = metres * METRE,
    x = y / Math.cos((lat * Math.PI) / 180);
  return [lon - x, lat - y, lon + x, lat + y];
}

/**
 * The part of a view that has tracks in it, so a picture is not mostly empty. Give it lines already cut:
 * the edge of a frame around whole tracks could point at the place being hidden.
 */
export function frame(lines: LonLat[][], view: Box): Box {
  const [w, s, e, n] = view;
  const box: Box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of lines.flat()) {
    if (x < w || x > e || y < s || y > n) continue;
    box[0] = Math.min(box[0], x);
    box[1] = Math.min(box[1], y);
    box[2] = Math.max(box[2], x);
    box[3] = Math.max(box[3], y);
  }
  if (box[0] > box[2]) return view;
  // Never much closer than the person chose to look.
  const x = Math.max(0, (e - w) / 3 - (box[2] - box[0])) / 2,
    y = Math.max(0, (n - s) / 3 - (box[3] - box[1])) / 2;
  return [box[0] - x, box[1] - y, box[2] + x, box[3] + y];
}

export const isHidden = (at: LatLon, areas: Area[]) =>
  areas.some((a) => near(projector(a.at)(at), [0, 0]) <= a.radius);
