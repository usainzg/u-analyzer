// Known routes, and how far a track is from them.
import { isFit, MESSAGE, readFit } from '../reading/fit';
import { pathLengthOf, projector, type LatLon } from './gps';
import { remember } from '../shared/remember';
import { DEGREES, LAT, LON } from '../reading/parseFit';
import type { Track, Values } from '../shared/types';

/** A path known in advance, with no times: from a route file, or drawn on the map. */
export interface Route {
  name: string;
  points: LatLon[];
  /** Height of every point in metres, when the file gives them all. */
  elevations?: number[];
}

export interface RouteMatch {
  /** Metres from the route, and the same with a sign: positive to the right of the way it runs. */
  distance: number;
  side: number;
  /** Metres along the route from its start. */
  along: number;
  elevation: number | null;
  /** Metres gained along the route since the previous match, or null where following was interrupted. */
  advance: number | null;
}

export const MAX_ROUTE_POINTS = 50_000;
/** Further away than this, the device is taken to be somewhere else, such as on the way to the start. */
export const OFF_ROUTE = 200;
/** On a short route, such as a running track, warming up next to it must not count. A tenth of its length is near. */
export const nearRoute = (route: Route) =>
  remember(route.points, 'near', [], () => Math.min(OFF_ROUTE, Math.max(30, routeLength(route) / 10)));
/** Seconds away after which it was no GPS error, but the person being somewhere else. */
const AWAY = 60;

export const validPoint = (p: unknown): p is LatLon =>
  Array.isArray(p) &&
  p.length === 2 &&
  p.every((n) => typeof n === 'number' && Number.isFinite(n)) &&
  Math.abs(p[0]) <= 90 &&
  Math.abs(p[1]) <= 180;

export const routeLength = (route: Route) => pathLengthOf(route.points);
/** Metres once around, or null for a route that does not end where it starts. */
export function lapLength({ points }: Route): number | null {
  const closing = pathLengthOf([points[points.length - 1], points[0]]);
  return points.length > 3 && closing < 50 ? pathLengthOf(points) + closing : null;
}

/** Metres from each fix to the route, or null without a fix or when off the route altogether. */
export function routeDeviation(route: Route, track: Track): Values {
  const out: Values = new Array(track.time.length).fill(null);
  walk(route, track, (i, distance) => {
    out[i] = distance;
  });
  return out;
}

/** The same as below, kept for the workout's own route because several results need it. */
export const follow = (route: Route, track: Track) =>
  remember(track.positions, 'follow', [route.points, route.elevations], () => followRoute(route, track));

/** The route as flat numbers, prepared once however many recordings follow it. */
interface Shape {
  project: ReturnType<typeof projector>;
  x: Float64Array;
  y: Float64Array;
  /** Per segment: its direction, length and distance from the start. */
  dx: Float64Array;
  dy: Float64Array;
  length: Float64Array;
  from: Float64Array;
  heights: number[] | null;
  loop: boolean;
  round: number;
}

function shapeOf(route: Route): Shape | null {
  if (route.points.length < 2) return null;
  const project = projector(route.points[0]);
  const flat = route.points.map(project);
  const used = flat
    .map((_, i) => i)
    .filter((i) => !i || flat[i][0] !== flat[i - 1][0] || flat[i][1] !== flat[i - 1][1]);
  const count = used.length - 1;
  if (count < 1) return null;
  const x = Float64Array.from(used, (i) => flat[i][0]),
    y = Float64Array.from(used, (i) => flat[i][1]);
  const dx = new Float64Array(count),
    dy = new Float64Array(count),
    length = new Float64Array(count),
    from = new Float64Array(count);
  let total = 0;
  for (let k = 0; k < count; k++) {
    dx[k] = x[k + 1] - x[k];
    dy[k] = y[k + 1] - y[k];
    length[k] = Math.sqrt(dx[k] ** 2 + dy[k] ** 2);
    from[k] = total;
    total += length[k];
  }
  const closing = Math.hypot(x[0] - x[count], y[0] - y[count]);
  return {
    project,
    x,
    y,
    dx,
    dy,
    length,
    from,
    heights: route.elevations?.length === route.points.length ? used.map((i) => route.elevations![i]) : null,
    // On a loop, passing the finish leads back to the start, which allows any number of laps.
    loop: count > 2 && closing < 50,
    round: total + closing,
  };
}

/** Where on the route each fix belongs, or null without a fix or when off the route altogether. */
export function followRoute(route: Route, track: Track): (RouteMatch | null)[] {
  const out: (RouteMatch | null)[] = new Array(track.time.length).fill(null);
  walk(route, track, (i, distance, right, along, advance, elevation) => {
    out[i] = { distance, side: right ? distance : -distance, along, advance, elevation };
  });
  const near = nearRoute(route);
  if (near < OFF_ROUTE) leaveOut(out, track, near);
  return out;
}

/** Removes long stretches away from the route, and any before first reaching it or after leaving it for good. */
function leaveOut(matches: (RouteMatch | null)[], track: Track, near: number) {
  let start: number | null = null,
    reached = false;
  const remove = (end: number) => {
    matches.fill(null, start!, end);
    const next = matches.findIndex((m, i) => i >= end && m !== null);
    if (next >= 0) matches[next] = { ...matches[next]!, advance: null };
  };
  matches.forEach((m, i) => {
    if (!track.positions[i]) return;
    if (!m || m.distance > near) {
      start ??= i;
      return;
    }
    if (start !== null && (!reached || track.time[i] - track.time[start] >= AWAY)) remove(i);
    start = null;
    reached = true;
  });
  if (start !== null) remove(matches.length);
}

type Found = (
  index: number,
  distance: number,
  right: boolean,
  along: number,
  advance: number | null,
  elevation: number | null,
) => void;

/** Follows a track along the route, reporting every fix that is on it. */
function walk(route: Route, track: Track, found: Found) {
  const shape = remember(route.points, 'shape', [route.elevations], () => shapeOf(route));
  if (!shape) return;
  const { project, x: ax, y: ay, dx, dy, length, from, heights, loop, round } = shape;
  const count = dx.length;

  // The best segment found so far. Kept in plain variables because this runs millions of times.
  let bestK = 0,
    bestAlong = 0,
    best = Infinity;
  const consider = (k: number, x: number, y: number) => {
    const ox = x - ax[k],
      oy = y - ay[k];
    let along = (ox * dx[k] + oy * dy[k]) / (length[k] * length[k]);
    along = along < 0 ? 0 : along > 1 ? 1 : along;
    const ex = ox - along * dx[k],
      ey = oy - along * dy[k],
      squared = ex * ex + ey * ey;
    if (squared < best) {
      best = squared;
      bestK = k;
      bestAlong = along;
    }
  };
  const anywhere = (x: number, y: number) => {
    best = Infinity;
    for (let k = 0; k < count; k++) consider(k, x, y);
  };
  /** Closest point within reach along the route, in either direction, so crossings and parallel legs are not mixed up. */
  const nearby = (k0: number, along0: number, reach: number, x: number, y: number) => {
    best = Infinity;
    consider(k0, x, y);
    for (let way = 1; way >= -1; way -= 2) {
      let left = reach - (way > 0 ? 1 - along0 : along0) * length[k0];
      for (let n = 1, k = k0 + way; left > 0 && n < count; n++, k += way) {
        if (k < 0 || k >= count) {
          if (!loop) break;
          k = (k + count) % count;
        }
        consider(k, x, y);
        left -= length[k];
      }
    }
  };

  let placed = false,
    k = 0,
    along = 0;
  let lastX = 0,
    lastY = 0,
    lost = 0;
  let before: number | null = null;
  track.positions.forEach((p, i) => {
    if (!p) return;
    const [x, y] = project(p);
    if (!placed) anywhere(x, y);
    else {
      nearby(k, along, 50 + 2 * Math.sqrt((x - lastX) ** 2 + (y - lastY) ** 2), x, y);
      // If the route fits far better elsewhere for a while, we were following the wrong part of it.
      lost = best > 900 ? lost + 1 : 0;
      if (lost && lost % 10 === 0) {
        const kept = best,
          keptK = bestK,
          keptAlong = bestAlong;
        anywhere(x, y);
        if (best < kept / 4) {
          lost = 0;
          before = null;
        } else {
          best = kept;
          bestK = keptK;
          bestAlong = keptAlong;
        }
      }
    }
    placed = true;
    k = bestK;
    along = bestAlong;
    lastX = x;
    lastY = y;
    const distance = Math.sqrt(best);
    if (distance > OFF_ROUTE) {
      before = null;
      return;
    }
    const progress = from[k] + along * length[k];
    let advance = before === null ? null : progress - before;
    // Crossing the start of a loop is a small step, not a whole round backwards.
    if (advance !== null && loop && Math.abs(advance) > round / 2) advance -= Math.sign(advance) * round;
    before = progress;
    const right = dy[k] * (x - ax[k]) - dx[k] * (y - ay[k]) >= 0;
    found(
      i,
      distance,
      right,
      progress,
      advance,
      heights && heights[k] + along * (heights[k + 1] - heights[k]),
    );
  });
}

function checked(points: LatLon[], name: string, heights: number[] = []): Route {
  const kept = points.map((_, i) => i).filter((i) => validPoint(points[i]));
  const good = kept.map((i) => points[i]);
  const elevations = kept.map((i) => heights[i]);
  if (good.length < 2) throw new Error('No route was found in this file.');
  if (good.length > MAX_ROUTE_POINTS) throw new Error('This route has too many points.');
  return { name, points: good, ...(elevations.every(Number.isFinite) && { elevations }) };
}

/** Reads a route from GPX, TCX or FIT. Timestamps are not needed and are ignored. */
export async function readRoute(file: File): Promise<Route> {
  const name = file.name.replace(/\.(gpx|tcx|fit|xml)$/i, '');
  const buffer = await file.arrayBuffer();
  if (isFit(buffer)) {
    const degrees = (v: unknown) => (typeof v === 'number' ? v * DEGREES : NaN);
    const records = readFit(buffer).rows.get(MESSAGE.record) ?? [];
    return checked(
      records.map((r): LatLon => [degrees(r[LAT]), degrees(r[LON])]),
      name,
      records.map((r) => {
        const h = r[78] ?? r[2];
        return typeof h === 'number' ? h / 5 - 500 : NaN;
      }),
    );
  }
  const doc = new DOMParser().parseFromString(
    new TextDecoder().decode(buffer).replace(/^\uFEFF?\s*/, ''),
    'application/xml',
  );
  if (doc.getElementsByTagName('parsererror').length)
    throw new Error('Use a GPX, TCX or FIT file for the route.');
  const all = (el: Document | Element, tag: string) => [...el.getElementsByTagNameNS('*', tag)];
  const degrees = (v: string | null | undefined) => (v?.trim() ? Number(v) : NaN);
  const fromAttributes = (el: Element): LatLon => [
    degrees(el.getAttribute('lat')),
    degrees(el.getAttribute('lon')),
  ];
  // Some planners write both: the track then follows the road and the route points are only its turns.
  for (const tag of ['trkpt', 'rtept']) {
    const found = all(doc, tag);
    if (found.length > 1)
      return checked(
        found.map(fromAttributes),
        name,
        found.map((el) => degrees(all(el, 'ele')[0]?.textContent)),
      );
  }
  const trackpoints = all(doc, 'Trackpoint');
  return checked(
    trackpoints.map((el): LatLon => [
      degrees(all(el, 'LatitudeDegrees')[0]?.textContent),
      degrees(all(el, 'LongitudeDegrees')[0]?.textContent),
    ]),
    name,
    trackpoints.map((el) => degrees(all(el, 'AltitudeMeters')[0]?.textContent)),
  );
}

const escape = (s: string) => s.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);

export const routeToGpx = ({ name, points, elevations }: Route) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="u-analyzer" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>${escape(name)}</name><trkseg>\n${points
    .map(
      ([lat, lon], i) =>
        `<trkpt lat="${lat.toFixed(7)}" lon="${lon.toFixed(7)}"${elevations ? `><ele>${elevations[i].toFixed(1)}</ele></trkpt>` : '/>'}`,
    )
    .join('\n')}\n</trkseg></trk></gpx>\n`;
