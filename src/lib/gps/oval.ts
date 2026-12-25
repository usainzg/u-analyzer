// Finds a 400 m running track in the laps, so that it can be the known route.
import { middleOf } from '../shared/numbers';
import { remember } from '../shared/remember';
import type { Track } from '../shared/types';
import { pathLengthOf, projector, unprojector, type LatLon } from './gps';
import { cut, type Laps } from './laps';
import type { Route } from './route';

export const LANES = [1, 2, 3, 4, 5, 6, 7, 8];
/** Sizes from the World Athletics marking plan, in metres. */
const KERB = 36.5,
  WIDTH = 1.22;
/** Laps are measured this far outside the kerb in lane 1, and outside the line in the others. */
const line = (lane: number) => (lane === 1 ? 0.3 : (lane - 1) * WIDTH + 0.2);
/** Any track is 400 m around in lane 1, so tighter bends mean longer straights. */
const straightFor = (kerb: number) => 200 - Math.PI * (kerb + line(1));
export const laneLength = (lane: number) => 400 + 2 * Math.PI * (line(lane) - line(1));

/** Laps this long can be on a track. GPS often adds or cuts a few percent, and lane 8 is 453 m. */
const SHORTEST = 360,
  LONGEST = 500;
/** Recordings typically further away than this are not on a track. */
const FAR = 4;

type Point = [x: number, y: number];
interface Shape {
  x: number;
  y: number;
  /** Direction of the straights. */
  angle: number;
  kerb: number;
}

/** Metres outside the running line, or inside if negative. */
function outside([px, py]: Point, { x, y, angle, kerb }: Shape, lane: number): number {
  const c = Math.cos(angle),
    s = Math.sin(angle),
    dx = px - x,
    dy = py - y;
  const along = Math.abs(dx * c + dy * s),
    across = dy * c - dx * s;
  return Math.hypot(Math.max(0, along - straightFor(kerb) / 2), across) - kerb - line(lane);
}

/** Points far off count for little, so one device going astray does not pull the track along. */
const SPREAD = 3;
const costOf = (points: Point[], shape: Shape, lane: number) =>
  points.reduce((sum, p) => sum + Math.log1p((outside(p, shape, lane) / SPREAD) ** 2), 0) / points.length;

/** Solves a small set of equations, given as rows with the answer at the end. */
function solve(rows: number[][]): number[] {
  const n = rows.length;
  for (let i = 0; i < n; i++) {
    let best = i;
    for (let j = i + 1; j < n; j++) if (Math.abs(rows[j][i]) > Math.abs(rows[best][i])) best = j;
    [rows[i], rows[best]] = [rows[best], rows[i]];
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      const f = rows[j][i] / rows[i][i];
      for (let k = i; k <= n; k++) rows[j][k] -= f * rows[i][k];
    }
  }
  return rows.map((r, i) => r[n] / r[i]);
}

/** Moves the shape step by step to where it fits the points best (weighted least squares, damped). */
function improve(points: Point[], start: Shape, lane: number, keys: (keyof Shape)[]): Shape {
  let shape = start,
    cost = costOf(points, shape, lane),
    damping = 1e-3;
  for (let round = 0; round < 60 && damping < 1e6; round++) {
    const rows = keys.map(() => new Array<number>(keys.length + 1).fill(0));
    const nudged = keys.map((k) => ({ ...shape, [k]: shape[k] + 1e-4 }));
    for (const p of points) {
      const off = outside(p, shape, lane),
        weight = 1 / (1 + (off / SPREAD) ** 2);
      const slope = nudged.map((s) => (outside(p, s, lane) - off) / 1e-4);
      rows.forEach((row, i) => {
        for (let j = 0; j < keys.length; j++) row[j] += weight * slope[i] * slope[j];
        row[keys.length] -= weight * slope[i] * off;
      });
    }
    rows.forEach((row, i) => (row[i] = row[i] * (1 + damping) + 1e-9));
    const step = solve(rows);
    const next = { ...shape };
    keys.forEach((k, i) => (next[k] += step[i]));
    next.kerb = Math.min(45, Math.max(28, next.kerb));
    const better = costOf(points, next, lane);
    if (better < cost) {
      const settled = cost - better < 1e-9;
      shape = next;
      cost = better;
      damping /= 5;
      if (settled) break;
    } else damping *= 5;
  }
  return shape;
}

export interface Oval {
  route: Route;
  /** Typical metres between the recordings and the track. */
  apart: number;
}

/**
 * The track in one lane, placed where it fits all devices best, or null when the laps are not on one.
 * An error that all devices share, such as the whole track shifted by 2 m, cannot be seen this way.
 */
export function findOval(tracks: Track[], laps: Laps | null, lane: number): Oval | null {
  if (!laps || laps.laps.length < 2) return null;
  // Shifting a device by a few seconds hardly moves the track, so keep it while someone drags the slider.
  const on = [...laps.line, ...tracks.flatMap((t) => [t.positions, Math.round(t.offset / 10)])];
  return remember(tracks[0].positions, `oval ${lane}`, on, () => fitted(tracks, laps, lane));
}

function fitted(tracks: Track[], laps: Laps, lane: number): Oval | null {
  const { line: start, laps: spans } = laps;
  const project = projector(start);
  const each = tracks
    .map((t) => {
      const parts = spans.map((s) => cut(t, s).positions.filter((p): p is LatLon => p !== null));
      const complete = parts.filter((p) => p.length >= 10);
      return { all: complete.flat().map(project), lengths: complete.map(pathLengthOf) };
    })
    .filter((t) => t.lengths.length);
  if (!each.length) return null;
  const length = middleOf(each.flatMap((t) => t.lengths));
  if (length < SHORTEST || length > LONGEST) return null;
  // The same number from every device, so one that records more often does not count for more.
  const points = each.flatMap(({ all }) => {
    const every = Math.max(1, all.length / 500);
    return Array.from({ length: Math.floor(all.length / every) }, (_, i) => all[Math.floor(i * every)]);
  });

  const mean = (f: (p: Point) => number) => points.reduce((sum, p) => sum + f(p), 0) / points.length;
  const x = mean((p) => p[0]),
    y = mean((p) => p[1]);
  const [xx, yy, xy] = [
    mean((p) => (p[0] - x) ** 2),
    mean((p) => (p[1] - y) ** 2),
    mean((p) => (p[0] - x) * (p[1] - y)),
  ];
  const first: Shape = { x, y, angle: Math.atan2(2 * xy, xx - yy) / 2, kerb: KERB };
  const standard = improve(points, first, lane, ['x', 'y', 'angle']);
  const free = improve(points, standard, lane, ['x', 'y', 'angle', 'kerb']);
  // Not every track has the standard bends, but GPS rounds them off, so ask for a clear improvement.
  const shape = costOf(points, free, lane) < 0.8 * costOf(points, standard, lane) ? free : standard;
  const apart = middleOf(points.map((p) => Math.abs(outside(p, shape, lane))));
  if (apart > FAR) return null;

  const { all } = each[0];
  let turned = 0;
  for (let i = 1; i < all.length; i++)
    turned +=
      (all[i - 1][0] - shape.x) * (all[i][1] - shape.y) - (all[i][0] - shape.x) * (all[i - 1][1] - shape.y);
  const back = unprojector(start);
  return {
    route: { name: `Running track, lane ${lane}`, points: around(shape, lane, turned < 0).map(back) },
    apart,
  };
}

/** Points every 2 m or so, from the place nearest to the lap line, the way the laps were run. */
function around(shape: Shape, lane: number, clockwise: boolean): Point[] {
  const radius = shape.kerb + line(lane),
    straight = straightFor(shape.kerb),
    bend = Math.PI * radius,
    total = 2 * (straight + bend);
  const c = Math.cos(shape.angle),
    s = Math.sin(shape.angle);
  const at = (distance: number): Point => {
    const d = ((distance % total) + total) % total,
      half = d % (total / 2),
      sign = d < total / 2 ? 1 : -1;
    const turn = Math.max(0, half - straight) / radius;
    const u = sign * (Math.min(half, straight) - straight / 2 + radius * Math.sin(turn)),
      v = -sign * radius * Math.cos(turn);
    return [shape.x + u * c - v * s, shape.y + u * s + v * c];
  };
  const count = Math.round(total / 2),
    step = total / count;
  let begin = 0;
  for (let i = 1; i < count; i++)
    if (Math.hypot(...at(i * step)) < Math.hypot(...at(begin * step))) begin = i;
  return Array.from({ length: count + 1 }, (_, i) => at((begin + (clockwise ? -i : i)) * step));
}

/** The same track and lane from an earlier workout. Using it again lets the app compare days. */
export function sameOval(saved: Route[], { route }: Oval): Route | undefined {
  const length = pathLengthOf(route.points),
    project = projector(route.points[0]);
  const ring = route.points.map(project);
  return saved.find((r) => {
    if (r.points.length < 20 || Math.abs(pathLengthOf(r.points) - length) > 1) return false;
    const gaps = r.points
      .map(project)
      .map(([x, y]) => Math.min(...ring.map((p) => Math.hypot(p[0] - x, p[1] - y))));
    return Math.max(...gaps) < 15;
  });
}
