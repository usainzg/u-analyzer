// Key places, and the error of each device there.
import type { Span } from '../timing/analysis';
import { pathWithin } from './geo';
import { projector, type LatLon } from './gps';
import { follow, validPoint, type Route } from './route';
import { gapLimit } from '../timing/series';
import type { Track, Values } from '../shared/types';

/** A spot worth looking at on every run past it, such as a bridge or a narrow street. */
export interface Place {
  id: string;
  name: string;
  at: LatLon;
  /** Metres. */ radius: number;
}

export const RADII = [25, 50, 100, 200];
export const MAX_PLACES = 200,
  MAX_VERDICT = 500;
const KEY = 'u-analyzer.places',
  MAX_NAME = 80;

/** Places may come from someone else's file, so every field is checked. */
export function readPlaces(v: unknown): Place[] {
  const seen = new Set<string>();
  return (Array.isArray(v) ? v : [])
    .flatMap((p: Partial<Place> | null) => {
      if (
        !p ||
        typeof p.id !== 'string' ||
        !/^[\w-]{1,64}$/.test(p.id) ||
        seen.has(p.id) ||
        !validPoint(p.at)
      )
        return [];
      seen.add(p.id);
      return [
        {
          id: p.id,
          name: typeof p.name === 'string' ? p.name.slice(0, MAX_NAME) : '',
          at: p.at,
          radius: RADII.includes(p.radius!) ? p.radius! : 50,
        },
      ];
    })
    .slice(0, MAX_PLACES);
}

export function readVerdicts(v: unknown): Record<string, string> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
  return Object.fromEntries(
    Object.entries(v)
      .filter(
        (e): e is [string, string] => /^[\w-]{1,64}$/.test(e[0]) && typeof e[1] === 'string' && e[1] !== '',
      )
      .slice(0, MAX_PLACES)
      .map(([k, t]) => [k, t.slice(0, MAX_VERDICT)]),
  );
}

export function loadPlaces(): Place[] {
  try {
    return readPlaces(JSON.parse(localStorage.getItem(KEY) ?? '[]'));
  } catch {
    return [];
  }
}
/** False when the browser refused to keep them. */
export function savePlaces(places: Place[]): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(places));
    return true;
  } catch {
    return false;
  }
}
/** Adds the places not known yet, leaving your own names alone. */
export const mergePlaces = (mine: Place[], others: Place[]) =>
  [...mine, ...others.filter((o) => !mine.some((m) => m.id === o.id))].slice(0, MAX_PLACES);

/** Those a workout has something to do with, to travel along with it. */
export const placesNear = (places: Place[], tracks: Track[], verdicts: Record<string, string> = {}) =>
  places.filter((p) => {
    const project = projector(p.at);
    return (
      verdicts[p.id] ||
      tracks.some((t) => t.positions.some((q) => q && Math.hypot(...project(q)) <= p.radius))
    );
  });

type Point = [x: number, y: number];
/** The part of a straight line within a distance of the origin, as shares of its length. */
function within([ax, ay]: Point, [bx, by]: Point, radius: number): Span | null {
  const dx = bx - ax,
    dy = by - ay,
    a = dx * dx + dy * dy,
    c = ax * ax + ay * ay - radius * radius;
  if (!a) return c <= 0 ? [0, 1] : null;
  const b = ax * dx + ay * dy,
    root = b * b - a * c;
  if (root < 0) return null;
  const from = Math.max(0, (-b - Math.sqrt(root)) / a),
    to = Math.min(1, (-b + Math.sqrt(root)) / a);
  return from <= to ? [from, to] : null;
}

/** Stretches of a route that lie within a place, in metres along it. */
function stretches(route: Route, place: Place): Span[] {
  // Measured from the route's own start, like everything else that follows it.
  const flat = projector(route.points[0]),
    [cx, cy] = flat(place.at);
  const line = route.points.map((p): Point => {
    const [x, y] = flat(p);
    return [x - cx, y - cy];
  });
  const out: Span[] = [];
  let along = 0;
  for (let i = 1; i < line.length; i++) {
    const length = Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]),
      part = within(line[i - 1], line[i], place.radius);
    if (part) {
      const from = along + part[0] * length,
        to = along + part[1] * length,
        last = out[out.length - 1];
      if (last && from - last[1] < 1) last[1] = to;
      else out.push([from, to]);
    }
    along += length;
  }
  return out;
}

/** Shorter absences are GPS wobble at the edge, not a second visit. */
const JOIN = 5,
  LONGEST = 600;

/**
 * When one device was at a place, straight across any loss of signal. With a known route its progress along the
 * route decides, so being far to the side does not count as being elsewhere.
 */
export function visits(place: Place, track: Track, route: Route | null): Span[] {
  const pieces: Span[] = [],
    add = (from: number, to: number, [a, b]: Span) =>
      pieces.push([from + a * (to - from), from + b * (to - from)]);
  let last = -1;
  if (route) {
    const parts = stretches(route, place),
      matches = follow(route, track);
    matches.forEach((m, i) => {
      if (!m) return;
      const p = last < 0 ? null : matches[last]!,
        from = last < 0 ? 0 : track.time[last],
        to = track.time[i];
      last = i;
      // Skip the step across the start of a loop, and anything following had to be interrupted for.
      if (!p || m.advance === null || to - from > LONGEST || Math.abs(p.along + m.advance - m.along) > 1)
        return;
      for (const [a, b] of parts) {
        const low = Math.max(a, Math.min(p.along, m.along)),
          high = Math.min(b, Math.max(p.along, m.along));
        if (low > high) continue;
        const share = (v: number) => (m.along === p.along ? 0 : (v - p.along) / (m.along - p.along));
        add(
          from,
          to,
          m.along === p.along
            ? [0, 1]
            : share(low) < share(high)
              ? [share(low), share(high)]
              : [share(high), share(low)],
        );
      }
    });
  } else {
    const project = projector(place.at);
    track.positions.forEach((q, i) => {
      if (!q) return;
      const p = last < 0 ? null : track.positions[last],
        from = last < 0 ? 0 : track.time[last];
      last = i;
      const part = p && track.time[i] - from <= LONGEST && within(project(p), project(q), place.radius);
      if (part) add(from, track.time[i], part);
    });
  }
  const out: Span[] = [];
  for (const [from, to] of pieces.sort((a, b) => a[0] - b[0])) {
    const end = out[out.length - 1];
    if (end && from - end[1] <= JOIN) end[1] = Math.max(end[1], to);
    else out.push([from, to]);
  }
  return out.filter(([a, b]) => b - a >= 1).map(([a, b]): Span => [a + track.offset, b + track.offset]);
}

export interface PlaceResult {
  track: Track;
  /** Typical and largest metres off, or null with too few positions to say. */
  typical: number | null;
  worst: number | null;
  /** Positions so far off that they no longer count as following the route. */
  away: number;
  /** Seconds without a position while moving. */
  missing: number;
}
export interface PlaceReport {
  spans: Span[];
  results: PlaceResult[];
}

const ENOUGH = 5;

/**
 * Every device over the same moments. Picking each device's positions by whether they fall inside the place
 * would leave out exactly those that are furthest off.
 */
export function placeReport(
  place: Place,
  tracks: Track[],
  errors: Map<Track, Values>,
  reference: Track | null,
  route: Route | null,
): PlaceReport {
  const total = (s: Span[]) => s.reduce((sum, [a, b]) => sum + b - a, 0);
  const candidates = (reference ? [reference] : tracks).map((t) => visits(place, t, route));
  // Without a reference device, the one seen there longest tells the time.
  const spans = candidates.reduce((a, b) => (total(b) > total(a) + 1 ? b : a), []);
  const results = [...errors].map(([track, values]): PlaceResult => {
    const good: number[] = [],
      limit = gapLimit(track.time);
    let away = 0,
      missing = 0,
      last = -1,
      next = 0;
    track.positions.forEach((p, i) => {
      if (!p) return;
      const t = track.time[i] + track.offset;
      while (next < spans.length && spans[next][1] < t) next++;
      if (next < spans.length && t >= spans[next][0]) {
        if (values[i] === null) away++;
        else good.push(values[i]!);
      }
      const from = last < 0 ? t : track.time[last] + track.offset;
      if (last >= 0 && t - from > limit && Math.hypot(...projector(track.positions[last]!)(p)) > 20) {
        for (const [a, b] of spans) missing += Math.max(0, Math.min(b, t) - Math.max(a, from));
      }
      last = i;
    });
    good.sort((a, b) => a - b);
    const enough = good.length >= ENOUGH;
    return {
      track,
      away,
      missing,
      typical: enough ? good[Math.floor(good.length / 2)] : null,
      worst: enough ? good[good.length - 1] : null,
    };
  });
  return { spans, results };
}

export interface CloseUp {
  path: string;
  slot: number;
}

/** Lines around a place for a small drawing 200 units wide and 150 high, with the place's circle in the middle. */
export function closeUp(
  place: Place,
  tracks: Track[],
  spans: Span[],
  route: Route | null,
): { lines: CloseUp[]; route: string; radius: number } {
  const project = projector(place.at),
    radius = 68,
    scale = radius / place.radius;
  const d = (lines: LatLon[][]) =>
    lines
      .flatMap((line) => {
        const flat = line.map(project).map(([x, y]): Point => [x * scale, -y * scale]);
        let out = '',
          last = -1;
        // Only the pieces that cross the drawing, however long they are. Its corners are 125 units from the middle.
        for (let i = 1; i < flat.length; i++) {
          const part = within(flat[i - 1], flat[i], 140);
          if (!part) continue;
          const [[ax, ay], [bx, by]] = [flat[i - 1], flat[i]];
          const point = (v: number) =>
            `${(100 + ax + v * (bx - ax)).toFixed(1)} ${(75 + ay + v * (by - ay)).toFixed(1)}`;
          out += `${last === i - 1 && part[0] === 0 ? '' : `M${point(part[0])}`}L${point(part[1])}`;
          last = part[1] === 1 ? i : -1;
        }
        return out;
      })
      .join('');
  return {
    radius,
    route: route ? d([route.points]) : '',
    lines: tracks.map((t) => ({
      slot: t.slot,
      path: d(
        spans.flatMap(([a, b]) =>
          pathWithin(t, a - 20, b + 20).map((l) => l.map(([lon, lat]): LatLon => [lat, lon])),
        ),
      ),
    })),
  };
}
