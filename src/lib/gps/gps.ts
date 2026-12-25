// Distance from a reference track, worst spots and position delay.
import { firstAtLeast, ordered } from '../shared/numbers';
import { missing, type Span } from '../timing/analysis';
import { gapLimit } from '../timing/series';
import type { Track, Values } from '../shared/types';

export type LatLon = [lat: number, lon: number];
type Point = [x: number, y: number];
const RADIUS = 6371008.8;
const RAD = Math.PI / 180;

/** Flat map in metres around a point. Accurate for the short distances compared here. */
export function projector([lat0, lon0]: LatLon) {
  const k = Math.cos(lat0 * RAD);
  return ([lat, lon]: LatLon): Point => [
    (((lon - lon0 + 540) % 360) - 180) * RAD * RADIUS * k,
    (lat - lat0) * RAD * RADIUS,
  ];
}

/** The way back: from metres around the same point to a position. */
export function unprojector([lat0, lon0]: LatLon) {
  const k = Math.cos(lat0 * RAD);
  return ([x, y]: Point): LatLon => [lat0 + y / (RAD * RADIUS), lon0 + x / (RAD * RADIUS * k)];
}

const firstFix = (t: Track) => t.positions.find((p) => p !== null) ?? null;
export const hasGps = (t: Track) => firstFix(t) !== null;

interface Fix {
  time: number;
  at: Point;
}
const fixes = (track: Track, project: ReturnType<typeof projector>): Fix[] =>
  track.positions.flatMap((p, i) => (p ? [{ time: track.time[i] + track.offset, at: project(p) }] : []));

/** Only the reference path from around the same moment counts, so laps and out-and-backs are not confused. */
const NEARBY = 60;

/**
 * Metres from each fix to the nearest point on the reference path, one value per sample.
 * Measured sideways to the path, so a small timing error does not count as a position error.
 */
export function deviation(reference: Track, track: Track): Values {
  const origin = firstFix(reference);
  if (!origin) return track.time.map(() => null);
  const project = projector(origin);
  const path = fixes(reference, project);
  const limit = gapLimit(reference.time);
  let start = 0;
  return track.positions.map((p, i) => {
    if (!p) return null;
    const time = track.time[i] + track.offset;
    const [x, y] = project(p);
    while (start < path.length && path[start].time < time - NEARBY) start++;
    let best = Infinity,
      near = false;
    for (let k = start; k + 1 < path.length && path[k].time <= time + NEARBY; k++) {
      const a = path[k],
        b = path[k + 1];
      if (b.time - a.time > limit) continue;
      const ox = x - a.at[0],
        oy = y - a.at[1],
        dx = b.at[0] - a.at[0],
        dy = b.at[1] - a.at[1];
      let along = dx || dy ? (ox * dx + oy * dy) / (dx * dx + dy * dy) : 0;
      along = along < 0 ? 0 : along > 1 ? 1 : along;
      const ex = ox - along * dx,
        ey = oy - along * dy;
      best = Math.min(best, ex * ex + ey * ey);
    }
    // With no reference close to this moment there is nothing to judge against.
    for (let k = start; k < path.length && k < start + 200 && path[k].time <= time + limit && !near; k++)
      near = path[k].time >= time - limit;
    return near && best < Infinity ? Math.sqrt(best) : null;
  });
}

/** Length of a path in metres. */
export function pathLengthOf(points: LatLon[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += Math.hypot(...projector(points[i - 1])(points[i]));
  return total;
}

const isInside = (t: number, spans: Span[]) => spans.some(([from, to]) => t >= from && t <= to);

/** Length of the recorded track in metres, straight across any gaps. */
export function pathLength(track: Track, span: Span): number {
  const points: LatLon[] = [];
  for (let i = firstAtLeast(track.time, span[0] - track.offset - 1); i < track.time.length; i++) {
    const p = track.positions[i],
      t = track.time[i] + track.offset;
    if (t > span[1]) break;
    if (p && t >= span[0]) points.push(p);
  }
  return pathLengthOf(points);
}

export interface ErrorSummary {
  count: number;
  median: number;
  p95: number;
  worst: number;
  /** Share of fixes within five metres, 0 to 1. */
  withinFive: number;
}

export const MIN_FIXES = 30;

export function summarise(track: Track, values: Values, spans: Span[]): ErrorSummary | null {
  const inside = ordered(
    values.filter((v, i): v is number => v !== null && isInside(track.time[i] + track.offset, spans)),
  );
  if (inside.length < MIN_FIXES) return null;
  const at = (q: number) => inside[Math.min(inside.length - 1, Math.floor(q * inside.length))];
  return {
    count: inside.length,
    median: at(0.5),
    p95: at(0.95),
    worst: inside[inside.length - 1],
    withinFive: inside.filter((v) => v <= 5).length / inside.length,
  };
}

export interface GpsStats extends ErrorSummary {
  length: number;
  /** Track length against the reference device over the time both have GPS, in percent. */
  lengthPercent: number | null;
  /** Between its own first and last position: starting late or stopping early is not a signal fault. */
  missing: { count: number; seconds: number };
}

/** Pass no reference track when judging against a route: it has no times, so lengths cannot be paired. */
export function gpsStats(
  reference: Track | null,
  track: Track,
  values: Values,
  [from, to]: Span,
): GpsStats | null {
  const errors = summarise(track, values, [[from, to]]);
  if (!errors) return null;
  const ends = (t: Track): Span | null => {
    const moments = t.time.map((s) => s + t.offset).filter((s, i) => t.positions[i] && s >= from && s <= to);
    return moments.length ? [moments[0], moments[moments.length - 1]] : null;
  };
  const a = reference && ends(reference),
    b = ends(track)!;
  const shared: Span = a ? [Math.max(a[0], b[0]), Math.min(a[1], b[1])] : b;
  const length = pathLength(track, shared);
  const expected = reference ? pathLength(reference, shared) : 0;
  const start = track.time[track.positions.findIndex(Boolean)] + track.offset,
    end = track.time[track.positions.findLastIndex(Boolean)] + track.offset;
  return {
    ...errors,
    length,
    lengthPercent: expected > 100 ? (length / expected - 1) * 100 : null,
    missing: missing(track, (i) => track.positions[i] !== null, [Math.max(from, start), Math.min(to, end)]),
  };
}

export interface Spot {
  track: Track;
  from: number;
  to: number;
  peak: number;
  at: [lon: number, lat: number];
}

/** Stretches beyond the threshold for at least five seconds, joining those less than ten seconds apart. */
export function worstSpots(track: Track, values: Values, threshold: number, [from, to]: Span): Spot[] {
  const spots: Spot[] = [];
  let current: Spot | null = null;
  values.forEach((v, i) => {
    const t = track.time[i] + track.offset;
    if (v === null || v <= threshold || t < from || t > to) return;
    const [lat, lon] = track.positions[i]!;
    if (!current || t - current.to > 10) {
      current = { track, from: t, to: t, peak: v, at: [lon, lat] };
      spots.push(current);
      return;
    }
    current.to = t;
    if (v > current.peak) {
      current.peak = v;
      current.at = [lon, lat];
    }
  });
  return spots.filter((s) => s.to - s.from >= 5).sort((a, b) => b.peak - a.peak);
}

/** Positions for every second from the first fix, filled in between fixes. Used for matching only, never shown. */
function perSecond(path: Fix[], limit: number): { start: number; at: (Point | null)[] } {
  const start = path[0].time;
  const at: (Point | null)[] = new Array(path[path.length - 1].time - start + 1).fill(null);
  path.forEach((f, i) => {
    at[f.time - start] = f.at;
    const next = path[i + 1];
    if (!next || next.time - f.time > limit) return;
    for (let t = f.time + 1; t < next.time; t++) {
      const k = (t - f.time) / (next.time - f.time);
      at[t - start] = [f.at[0] + k * (next.at[0] - f.at[0]), f.at[1] + k * (next.at[1] - f.at[1])];
    }
  });
  return { start, at };
}

export interface PositionLag {
  lag: number;
  /** Typical metres apart once the lag is removed. */ distance: number;
}

/**
 * Seconds by which a device's position trails the reference: the delay at which both are closest
 * at the same moment. Null when the match is poor or the device barely moves.
 */
export function positionLag(
  track: Track,
  reference: Track,
  reach: number,
  zones = false,
): PositionLag | null {
  const origin = firstFix(reference);
  if (!origin || !hasGps(track)) return null;
  const project = projector(origin);
  const a = perSecond(fixes(reference, project), gapLimit(reference.time));
  const b = perSecond(fixes(track, project), gapLimit(track.time));
  const step = Math.max(1, Math.floor(b.at.length / 600));
  const shorter = Math.min(a.at.length, b.at.length);

  const needed = Math.max(60, shorter / 2);
  const cost = (lag: number) => {
    // Too little in common at this delay, whatever the positions are.
    const ahead = a.start + lag - b.start,
      common = Math.min(b.at.length, a.at.length + ahead) - Math.max(0, ahead);
    if (common - 1 + step < needed) return Infinity;
    let sum = 0,
      n = 0;
    for (let i = 0; i < b.at.length; i += step) {
      const p = b.at[i],
        q = a.at[b.start + i - lag - a.start];
      if (!p || !q) continue;
      sum += Math.min(200, Math.hypot(p[0] - q[0], p[1] - q[1]));
      n++;
    }
    return n * step >= needed ? sum / n : Infinity;
  };
  const search = (centre: number) => {
    let best = { lag: centre, distance: Infinity };
    for (let lag = centre - reach; lag <= centre + reach; lag++) {
      const distance = cost(lag);
      if (distance < best.distance) best = { lag, distance };
    }
    return best;
  };
  let best = search(0);
  if (zones && best.distance > 40) {
    for (let q = -56; q <= 56; q++) {
      const found = q ? search(q * 900) : best;
      if (found.distance < best.distance) best = found;
    }
  }
  if (best.distance > 40) return null;
  // Moving slowly, neighbouring delays look alike and the answer would be noise.
  const distinct = Math.min(cost(best.lag - 5), cost(best.lag + 5)) - best.distance;
  return distinct > 3 ? best : null;
}
