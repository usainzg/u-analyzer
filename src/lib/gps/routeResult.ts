// Everything measured against a known route for one device.
import { kth, middleOf } from '../shared/numbers';
import { cornerResult, type CornerResult } from './corners';
import { pathLengthOf, type LatLon } from './gps';
import { findLaps, repeatability, type Laps, type Repeatability } from './laps';
import { remember } from '../shared/remember';
import { follow, type Route, type RouteMatch } from './route';
import type { Track } from '../shared/types';

export interface RouteResult {
  /** Share of positions more than 20 m from the route, 0 to 1. */
  far: number;
  /** Typical metres between laps, or null without repeated laps. */
  laps: number | null;
  /** Length of the track, and the device's own distance, against the route: percent too long, or too short if negative. */
  length: number | null;
  ownDistance: number | null;
  /** Middle sideways offset in each of 200 equal parts of the route, to compare days without the files. */
  profile: (number | null)[];
  /** Null without sharp turns on the route. */
  corners?: CornerResult | null;
}

export const PARTS = 200;
const FAR = 20;

export const lapsOf = (track: Track, line: LatLon | null): Laps | null =>
  remember(track.positions, 'laps', [track.offset, line], () => findLaps(track, line));

export const repeatabilityOf = (track: Track, laps: Laps): Repeatability | null =>
  remember(track.positions, 'repeatability', [track.offset, laps], () => repeatability(track, laps.laps));

/**
 * Recorded length against the ground really covered. Only stretches followed without a break count, and
 * none is judged if the device turned back, because then progress along the route is not the ground covered.
 */
export function lengthErrors(
  track: Track,
  matches: (RouteMatch | null)[],
): Pick<RouteResult, 'length' | 'ownDistance'> {
  let expected = 0,
    recorded = 0,
    ownExpected = 0,
    own = 0;
  let run: number[] = [];
  let turned = false;
  const finish = () => {
    let at = 0,
      high = 0,
      low = 0;
    for (const i of run.slice(1)) {
      at += matches[i]!.advance!;
      high = Math.max(high, at);
      low = Math.min(low, at);
      if (high - at > 50 && at - low > 50) turned = true;
    }
    if (Math.abs(at) >= 500) {
      expected += Math.abs(at);
      recorded += pathLengthOf(run.map((i) => track.positions[i] as LatLon));
      const distance = track.channels.distance;
      const a = run.find((i) => (distance?.[i] ?? null) !== null),
        b = [...run].reverse().find((i) => (distance?.[i] ?? null) !== null);
      // Its own distance must cover the same stretch.
      if (distance && a === run[0] && b === run[run.length - 1]) {
        ownExpected += Math.abs(at);
        own += (distance[b!]! - distance[a!]!) * 1000;
      }
    }
    run = [];
  };
  matches.forEach((m, i) => {
    if (!m) {
      if (track.positions[i]) finish();
      return;
    }
    if (m.advance === null) finish();
    run.push(i);
  });
  finish();
  return {
    length: expected && !turned ? (recorded / expected - 1) * 100 : null,
    ownDistance: ownExpected && !turned ? (own / ownExpected - 1) * 100 : null,
  };
}

export function routeResult(route: Route, track: Track, laps: Laps | null): RouteResult | null {
  return remember(
    track.positions,
    'route',
    [route.points, laps, track.offset, track.channels.distance],
    () => {
      const matches = follow(route, track);
      const found = matches.filter((m): m is RouteMatch => m !== null);
      if (found.length < 30) return null;
      const total = pathLengthOf(route.points);
      const parts: number[][] = Array.from({ length: PARTS }, () => []);
      for (const m of found) parts[Math.min(PARTS - 1, Math.floor((m.along / total) * PARTS))].push(m.side);
      return {
        far: found.filter((m) => m.distance > FAR).length / found.length,
        laps: laps && laps.laps.length > 1 ? (repeatabilityOf(track, laps)?.median ?? null) : null,
        ...lengthErrors(track, matches),
        corners: cornerResult(route, track, matches),
        profile: parts.map((p) => (p.length ? Math.round(middleOf(p) * 10) / 10 : null)),
      };
    },
  );
}

/** Typical metres between one day and the device's other days on the same route, or null with too little in common. */
export function dayVariation(one: RouteResult['profile'], others: RouteResult['profile'][]): number | null {
  const apart: number[] = [],
    gaps = new Float64Array(others.length);
  one.forEach((v, i) => {
    if (v === null) return;
    let count = 0;
    for (const o of others) {
      const other = o[i];
      if (other !== null && other !== undefined) gaps[count++] = Math.abs(other - v);
    }
    if (count) apart.push(kth(gaps, count, Math.floor((count - 1) / 2)));
  });
  return apart.length >= 20 ? middleOf(apart) : null;
}
