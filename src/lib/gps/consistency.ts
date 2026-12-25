// One device on the same route over several days.
import { hasGps, summarise, type ErrorSummary } from './gps';
import { apart, quantileOf } from './laps';
import { remember } from '../shared/remember';
import { follow, type Route } from './route';
import type { Track } from '../shared/types';

/** Comparing every day with every other grows quickly, and more lines than this cannot be told apart. */
export const MAX_DAYS = 8;

/** The same path gives the same key, whatever the route is called. */
export const routeKey = ({ points }: Route): string =>
  remember(points, 'key', [], () => {
    let hash = 2166136261;
    const text = points.map((p) => `${p[0].toFixed(6)},${p[1].toFixed(6)}`).join(';');
    for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
    return `${points.length}-${(hash >>> 0).toString(36)}`;
  });

export interface DayResult {
  track: Track;
  /** Distance from the known route. */
  route: ErrorSummary | null;
  /** Typical metres from the same device's track on the other days. */
  otherDays: number | null;
}

export interface Consistency {
  days: DayResult[];
  /** Average over days of the typical distance from the route. */
  error: number;
  /** Typical metres between one day and the others. */
  variation: number;
  best: number;
  worst: number;
}

/** The error is much the same every day: tracks lie close together, and no day is far better or worse. */
export const isSteady = ({ error, variation, best, worst }: Consistency) =>
  variation < error / 2 && worst - best < error / 2;

/** One device on one route, on different days. Travel to and from the route is left out. */
export function compareDays(route: Route, tracks: Track[]): Consistency | null {
  const days = tracks
    .filter(hasGps)
    .map((track) => {
      const values = follow(route, track).map((m) => m && m.distance);
      const on: Track = {
        ...track,
        positions: track.positions.map((p, i) => (values[i] === null ? null : p)),
      };
      return { track: on, route: summarise(track, values, [[-Infinity, Infinity]]) };
    })
    .filter((d) => d.route);
  if (days.length < 2) return null;
  const distances = apart(days.map((d) => d.track));
  const medians = days.map((d) => d.route!.median);
  const every = distances.flat();
  if (!every.length) return null;
  return {
    days: days.map((d, i) => ({
      ...d,
      otherDays: distances[i].length ? quantileOf(distances[i], 0.5) : null,
    })),
    error: medians.reduce((a, b) => a + b, 0) / medians.length,
    variation: quantileOf(every, 0.5),
    best: Math.min(...medians),
    worst: Math.max(...medians),
  };
}
