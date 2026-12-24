// Climb, drift and noise in elevation.
import { middleOf } from '../shared/numbers';
import type { Span } from '../timing/analysis';
import { projector, type LatLon } from '../gps/gps';
import { follow, type Route } from '../gps/route';
import { gapLimit, smooth } from '../timing/series';
import type { Track, Values } from '../shared/types';

export interface ElevationResult {
  /** Metres climbed and descended, worked out the same way for every device. */
  climb: number;
  descent: number;
  /** Typical height difference on passing the same place again, or null if that never happens. */
  drift: number | null;
  /** Typical jump around the smoothed line, in metres. */
  noise: number;
  /** Against the route's own elevation: middle signed difference, and typical distance from it. */
  offset: number | null;
  error: number | null;
}

/** Smaller ups and downs than this are treated as noise. */
const STEP = 3;

/** Total climb and descent, counting a change of direction only once it reaches three metres. */
export function climbing(values: number[]): { climb: number; descent: number } {
  let climb = 0,
    descent = 0,
    turn = values[0],
    low = values[0],
    high = values[0],
    way = 0;
  for (const v of values) {
    if (way >= 0) {
      if (v > high) high = v;
      else if (high - v >= STEP) {
        if (way) climb += high - turn;
        turn = high;
        way = -1;
        low = v;
        continue;
      }
    }
    if (way <= 0) {
      if (v < low) low = v;
      else if (v - low >= STEP) {
        if (way) descent += turn - low;
        turn = low;
        way = 1;
        high = v;
      }
    }
  }
  if (way > 0) climb += high - turn;
  if (way < 0) descent += turn - low;
  return { climb, descent };
}

/** Moments at which a track passes somewhere it has already been, paired with the first visit. */
export function revisits(track: Track): Span[] {
  const origin = track.positions.find((p): p is LatLon => p !== null);
  if (!origin) return [];
  const NEAR = 12,
    APART = 180;
  const project = projector(origin);
  const cells = new Map<string, { time: number; x: number; y: number }[]>();
  const out: Span[] = [];
  let last = -Infinity;
  track.positions.forEach((p, i) => {
    const time = track.time[i] + track.offset;
    if (!p || time - last < 3) return;
    last = time;
    const [x, y] = project(p),
      cx = Math.floor(x / NEAR),
      cy = Math.floor(y / NEAR);
    let first: { time: number; distance: number } | null = null;
    for (let a = cx - 1; a <= cx + 1; a++)
      for (let b = cy - 1; b <= cy + 1; b++) {
        for (const f of cells.get(`${a},${b}`) ?? []) {
          const distance = Math.hypot(f.x - x, f.y - y);
          if (distance <= NEAR && time - f.time >= APART && (!first || distance < first.distance))
            first = { time: f.time, distance };
        }
      }
    if (first) {
      out.push([first.time, time]);
      return;
    }
    const key = `${cx},${cy}`;
    const cell = cells.get(key);
    if (cell) cell.push({ time, x, y });
    else cells.set(key, [{ time, x, y }]);
  });
  return out;
}

/** The time during which every device recorded elevation, so all are judged on the same ground. */
export function sharedSpan(tracks: Track[]): Span | null {
  let from = -Infinity,
    to = Infinity;
  for (const t of tracks) {
    const at = t.time.filter((_, i) => (t.channels.elevation?.[i] ?? null) !== null);
    if (!at.length) continue;
    from = Math.max(from, at[0] + t.offset);
    to = Math.min(to, at[at.length - 1] + t.offset);
  }
  return Number.isFinite(from) && to - from >= 60 ? [from, to] : null;
}

/** Device height minus the route's height at each matched position. */
export function routeHeight(route: Route, track: Track): Values {
  const heights = track.channels.elevation;
  if (!route.elevations || !heights) return track.time.map(() => null);
  return follow(route, track).map((m, i) =>
    m && m.distance <= 50 && m.elevation !== null && heights[i] !== null ? heights[i]! - m.elevation : null,
  );
}

export function elevationResult(
  track: Track,
  [from, to]: Span,
  again: Span[],
  route: Route | null,
): ElevationResult | null {
  const raw = track.channels.elevation;
  if (!raw) return null;
  const calm = smooth(track.time, raw, 10);
  const inside = track.time
    .map((t, i) => (t + track.offset >= from && t + track.offset <= to && raw[i] !== null ? i : -1))
    .filter((i) => i >= 0);
  if (inside.length < 30) return null;

  const at = new Map(inside.map((i) => [track.time[i] + track.offset, calm[i]!]));
  const near = (t: number) => {
    for (const d of [0, -1, 1, -2, 2, -3, 3]) {
      const v = at.get(t + d);
      if (v !== undefined) return v;
    }
    return null;
  };
  const changes = again.flatMap(([a, b]) => {
    const x = near(a),
      y = near(b);
    return x === null || y === null ? [] : [Math.abs(y - x)];
  });

  const wide = smooth(track.time, raw, 20);
  const limit = gapLimit(track.time);
  // Next to a gap the average is one-sided, which would look like noise on a hill.
  const steady = inside.filter(
    (i) => i > 10 && i < raw.length - 10 && track.time[i + 10] - track.time[i - 10] <= 20 + limit,
  );
  const differences = route ? routeHeight(route, track).filter((v): v is number => v !== null) : [];
  return {
    ...climbing(inside.map((i) => calm[i]!)),
    drift: changes.length >= 30 ? middleOf(changes) : null,
    noise: steady.length ? steady.reduce((n, i) => n + Math.abs(raw[i]! - wide[i]!), 0) / steady.length : 0,
    offset: differences.length >= 30 ? middleOf(differences) : null,
    error: differences.length >= 30 ? middleOf(differences.map(Math.abs)) : null,
  };
}
