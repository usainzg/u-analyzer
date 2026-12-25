// Finds repeated laps and how closely a device repeats itself.
import { firstAtLeast, ordered } from '../shared/numbers';
import type { Span } from '../timing/analysis';
import { pathLength, projector, type LatLon } from './gps';
import { routeDeviation, type Route } from './route';
import type { Track } from '../shared/types';

/** Metres from the lap line that still count as crossing it. */
const REACH = 30;
/** Travel needed before the line can be crossed again. */
const MIN_LAP = 150;
export const MAX_LAPS = 40;

interface Step {
  from: number;
  to: number;
  a: [number, number];
  b: [number, number];
  travelled: number;
}

function steps(track: Track, origin: LatLon): Step[] {
  const project = projector(origin);
  const out: Step[] = [];
  let last: { time: number; at: [number, number] } | null = null;
  let travelled = 0;
  track.positions.forEach((p, i) => {
    if (!p) return;
    const here = { time: track.time[i] + track.offset, at: project(p) };
    if (last) {
      const length = Math.hypot(here.at[0] - last.at[0], here.at[1] - last.at[1]);
      if (length > 0) out.push({ from: last.time, to: here.time, a: last.at, b: here.at, travelled });
      travelled += length;
      if (!length) return;
    }
    last = here;
  });
  return out;
}

/** Moments at which the path passes a point, always in the direction of the first pass. */
function crossings(path: Step[], [x, y]: [number, number]): number[] {
  const out: number[] = [];
  let heading: [number, number] | null = null;
  let best: { distance: number; time: number; travelled: number; way: [number, number] } | null = null;
  let lastTravelled = -Infinity;
  const finish = () => {
    if (!best) return;
    const { way, travelled, time } = best;
    best = null;
    if (heading && heading[0] * way[0] + heading[1] * way[1] < 0.5) return;
    if (travelled - lastTravelled < MIN_LAP) return;
    heading ??= way;
    lastTravelled = travelled;
    out.push(Math.round(time));
  };
  for (let i = 0; i < path.length; i++) {
    const s = path[i];
    const dx = s.b[0] - s.a[0],
      dy = s.b[1] - s.a[1],
      length = Math.hypot(dx, dy);
    const along = Math.min(1, Math.max(0, ((x - s.a[0]) * dx + (y - s.a[1]) * dy) / length ** 2));
    const distance = Math.hypot(x - s.a[0] - along * dx, y - s.a[1] - along * dy);
    if (distance > REACH) {
      finish();
      // It takes at least this much travel to come within reach again, so the steps before that cannot matter.
      const next = s.travelled + along * length + distance - REACH - 1;
      let low = i + 1,
        high = path.length;
      while (low < high) {
        const mid = (low + high) >> 1;
        if (path[mid].travelled < next) low = mid + 1;
        else high = mid;
      }
      // The step under way at that point may already reach it.
      i = Math.max(i, low - 2);
      continue;
    }
    if (!best || distance < best.distance) {
      best = {
        distance,
        time: s.from + along * (s.to - s.from),
        travelled: s.travelled + along * length,
        way: [dx / length, dy / length],
      };
    }
  }
  finish();
  return out;
}

export interface Laps {
  /** Where laps begin and end. */
  line: LatLon;
  laps: Span[];
  /** Rounds left out because their length was unlike the rest. */
  skipped: number;
}

/**
 * Split a workout into laps from one device's track. The same moments are then used for every device,
 * so all of them are judged on the same physical laps.
 */
export function findLaps(track: Track, line: LatLon | null): Laps | null {
  const fixes = track.positions.filter((p): p is LatLon => p !== null);
  if (fixes.length < 2) return null;
  const project = projector(fixes[0]);
  const path = steps(track, fixes[0]);
  let chosen = line,
    moments = line ? crossings(path, project(line)) : [];
  if (!line) {
    // Try places along the way and keep the earliest one that is passed most often.
    const total = path.length ? path[path.length - 1].travelled : 0;
    const spacing = Math.max(40, total / 400);
    let next = 0;
    for (const s of path) {
      if (s.travelled < next) continue;
      next = s.travelled + spacing;
      const found = crossings(path, s.a);
      if (found.length > moments.length) {
        moments = found;
        chosen =
          fixes.find((f) => {
            const [x, y] = project(f);
            return x === s.a[0] && y === s.a[1];
          }) ?? null;
      }
    }
  }
  if (!chosen || moments.length < 2) return null;
  const rounds = moments.slice(1).map((to, i): Span => [moments[i], to]);
  const lengths = rounds.map((r) => pathLength(track, r));
  const middle = [...lengths].sort((a, b) => a - b)[Math.floor((lengths.length - 1) / 2)];
  const laps = rounds.filter((_, i) => Math.abs(lengths[i] - middle) <= middle * 0.2);
  return {
    line: chosen,
    laps: laps.slice(0, MAX_LAPS),
    skipped: rounds.length - Math.min(laps.length, MAX_LAPS),
  };
}

/** The part of a recording within a span. */
export function cut(track: Track, [from, to]: Span): Track {
  let start = firstAtLeast(track.time, from - track.offset);
  while (start < track.time.length && track.time[start] + track.offset < from) start++;
  let end = start;
  while (end < track.time.length && track.time[end] + track.offset <= to) end++;
  return {
    ...track,
    channels: {},
    time: track.time.slice(start, end),
    positions: track.positions.slice(start, end),
  };
}

/** Metres the device itself counted in each lap, or null where its distance is missing at either end. */
export function countedLaps(track: Track, laps: Span[]): (number | null)[] {
  const distance = track.channels.distance;
  const at = (moment: number): number | null => {
    if (!distance) return null;
    const time = moment - track.offset,
      after = firstAtLeast(track.time, time);
    const b = distance[after] ?? null;
    if (b === null || track.time[after] === time) return b;
    const a = distance[after - 1] ?? null,
      gap = track.time[after] - track.time[after - 1];
    return a === null || gap > 10 ? null : a + ((b - a) * (time - track.time[after - 1])) / gap;
  };
  return laps.map(([from, to]) => {
    const a = at(from),
      b = at(to);
    return a === null || b === null ? null : (b - a) * 1000;
  });
}

export interface Repeatability {
  /** Typical metres between one lap and the device's other laps. */
  median: number;
  p95: number;
  lengths: number[];
  averageLength: number;
  /** Longest lap minus shortest, in metres. */
  spread: number;
}

/** Value at a fraction of the way through the sorted list. */
export function quantileOf(values: number[], q: number): number {
  const sorted = ordered(values);
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
}

/**
 * For each recording of the same path, the metres from every fix to the other recordings.
 * Uses the middle one of the others, so a single bad recording does not make all of them look inconsistent.
 */
export function apart(parts: Track[]): number[][] {
  const paths: Route[] = parts.map((p) => ({
    name: '',
    points: p.positions.filter((x): x is LatLon => x !== null),
  }));
  const usable = paths.map((p) => p.points.length >= 10);
  return parts.map((part, i) => {
    if (!usable[i]) return [];
    const against = paths.filter((_, j) => j !== i && usable[j]).map((path) => routeDeviation(path, part));
    const out: number[] = [],
      all = new Float64Array(against.length);
    for (let n = 0; n < part.positions.length; n++) {
      let count = 0;
      for (const values of against) {
        const v = values[n];
        if (v === null) continue;
        // Only a few at a time, so each is slid into place.
        let at = count++;
        for (; at > 0 && all[at - 1] > v; at--) all[at] = all[at - 1];
        all[at] = v;
      }
      if (count) out.push(all[Math.floor((count - 1) / 2)]);
    }
    return out;
  });
}

/** How closely a device draws the same lap each time. Needs at least two laps with a usable track. */
export function repeatability(track: Track, laps: Span[]): Repeatability | null {
  const distances = apart(laps.map((lap) => cut(track, lap)));
  const every = distances.flat();
  if (!every.length) return null;
  const lengths = laps.map((lap) => pathLength(track, lap));
  const good = lengths.filter((_, i) => distances[i].length);
  return {
    median: quantileOf(every, 0.5),
    p95: quantileOf(every, 0.95),
    lengths,
    averageLength: good.reduce((a, b) => a + b, 0) / good.length,
    spread: Math.max(...good) - Math.min(...good),
  };
}
