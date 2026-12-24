// Sharp turns on a known route, and the error in them.
import { middleOf } from '../shared/numbers';
import { projector } from './gps';
import { remember } from '../shared/remember';
import type { Route, RouteMatch } from './route';
import type { Track } from '../shared/types';

type Point = [x: number, y: number];

export interface Corner {
  /** Metres along the route. */
  at: number;
  /** Degrees turned: positive to the right, up to 180 for a hairpin. */
  turn: number;
}

/** A turn is measured between the 20 m before and after it, so wobble in a recorded route is not a corner. */
const ARM = 20,
  STEP = 5,
  SHARP = 60;
/** How far along the route a corner reaches, on each side. */
export const REACH = 25;
const CUT = 5;

export function findCorners(route: Route): Corner[] {
  return remember(route.points, 'corners', [], () => {
    const project = projector(route.points[0]);
    const flat = route.points.map(project);
    const even: Point[] = [];
    let carry = 0,
      total = 0;
    for (let i = 1; i < flat.length; i++) {
      const [a, b] = [flat[i - 1], flat[i]],
        length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      let d = carry;
      for (; d < length; d += STEP)
        even.push([a[0] + ((b[0] - a[0]) * d) / length, a[1] + ((b[1] - a[1]) * d) / length]);
      carry = d - length;
      total += length;
    }
    const n = ARM / STEP;
    if (even.length <= 2 * n) return [];
    const turns = even.map((p, i): number => {
      if (i < n || i + n >= even.length) return 0;
      const a = even[i - n],
        b = even[i + n];
      const [ux, uy, vx, vy] = [p[0] - a[0], p[1] - a[1], b[0] - p[0], b[1] - p[1]];
      if (Math.hypot(ux, uy) < ARM / 2 || Math.hypot(vx, vy) < ARM / 2) return 0;
      return (-Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy) * 180) / Math.PI;
    });
    const out: Corner[] = [];
    turns.forEach((turn, i) => {
      if (Math.abs(turn) < SHARP) return;
      const last = out[out.length - 1],
        at = Math.min(total, i * STEP);
      // Neighbouring points see the same corner; the sharpest one is its middle.
      if (last && at - last.at <= ARM && Math.sign(last.turn) === Math.sign(turn)) {
        if (Math.abs(turn) > Math.abs(last.turn)) out[out.length - 1] = { at, turn };
      } else out.push({ at, turn });
    });
    return out;
  });
}

export interface Pass {
  corner: number;
  from: number;
  to: number;
  /** Furthest from the route, in metres. */ peak: number;
  /** Metres towards the inside in the middle of the turn. */ inside: number;
}
export interface CornerResult {
  passes: number;
  /** Typical metres from the route in corners, and everywhere else. */
  error: number;
  elsewhere: number;
  /** Typical value of the furthest point in each pass. */
  peak: number;
  /** Share of passes that took the inside by five metres or more, 0 to 1. */
  cut: number;
}

const ENOUGH = 3;

export function cornerPasses(
  corners: Corner[],
  track: Track,
  matches: (RouteMatch | null)[],
): { passes: Pass[]; near: number[]; far: number[] } {
  const passes: Pass[] = [],
    near: number[] = [],
    far: number[] = [];
  let run: { corner: number; items: { m: RouteMatch; time: number }[] } | null = null;
  const close = () => {
    if (run && run.items.length >= 3) {
      const { at, turn } = corners[run.corner],
        items = run.items;
      const covered =
        Math.min(...items.map((x) => x.m.along)) < at && Math.max(...items.map((x) => x.m.along)) > at;
      const apex = items.reduce((a, b) => (Math.abs(b.m.along - at) < Math.abs(a.m.along - at) ? b : a));
      if (covered)
        passes.push({
          corner: run.corner,
          from: items[0].time,
          to: items[items.length - 1].time,
          peak: Math.max(...items.map((x) => x.m.distance)),
          inside: apex.m.side * Math.sign(turn),
        });
    }
    run = null;
  };
  matches.forEach((m, i) => {
    if (!m) {
      if (track.positions[i]) close();
      return;
    }
    let corner = -1,
      best = REACH;
    corners.forEach((c, k) => {
      const d = Math.abs(c.at - m.along);
      if (d <= best) {
        best = d;
        corner = k;
      }
    });
    (corner >= 0 ? near : far).push(m.distance);
    if (run && (run.corner !== corner || m.advance === null)) close();
    if (corner < 0) return;
    run ??= { corner, items: [] };
    run.items.push({ m, time: track.time[i] + track.offset });
  });
  close();
  return { passes, near, far };
}

export function cornerResult(
  route: Route,
  track: Track,
  matches: (RouteMatch | null)[],
): CornerResult | null {
  const corners = findCorners(route);
  if (!corners.length) return null;
  const { passes, near, far } = cornerPasses(corners, track, matches);
  if (passes.length < ENOUGH || far.length < 30) return null;
  return {
    passes: passes.length,
    error: middleOf(near),
    elsewhere: middleOf(far),
    peak: middleOf(passes.map((p) => p.peak)),
    cut: passes.filter((p) => p.inside >= CUT).length / passes.length,
  };
}
