import { isFit, MESSAGE, readFit } from './fit';
import { pathLengthOf, projector, type LatLon } from './gps';
import { remember } from './remember';
import { DEGREES, LAT, LON } from './parseFit';
import type { Track, Values } from './types';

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

export const validPoint = (p: unknown): p is LatLon =>
  Array.isArray(p) && p.length === 2 && p.every((n) => typeof n === 'number' && Number.isFinite(n)) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180;

export const routeLength = (route: Route) => pathLengthOf(route.points);

/** Metres from each fix to the route, or null without a fix or when off the route altogether. */
export const routeDeviation = (route: Route, track: Track): Values => followRoute(route, track).map((m) => m && m.distance);

/** The same as below, kept for the workout's own route because several results need it. */
export const follow = (route: Route, track: Track) => remember(track.positions, 'follow', [route.points, route.elevations], () => followRoute(route, track));

/** Where on the route each fix belongs, or null without a fix or when off the route altogether. */
export function followRoute(route: Route, track: Track): (RouteMatch | null)[] {
  const none = track.time.map(() => null);
  if (route.points.length < 2) return none;
  const project = projector(route.points[0]);
  const flat = route.points.map(project);
  const used = flat.map((_, i) => i).filter((i) => !i || flat[i][0] !== flat[i - 1][0] || flat[i][1] !== flat[i - 1][1]);
  const path = used.map((i) => flat[i]);
  const heights = route.elevations?.length === route.points.length ? used.map((i) => route.elevations![i]) : null;
  const count = path.length - 1;
  if (count < 1) return none;
  const lengths = Array.from({ length: count }, (_, k) => Math.hypot(path[k + 1][0] - path[k][0], path[k + 1][1] - path[k][1]));
  // On a loop, passing the finish leads back to the start, which allows any number of laps.
  const closing = Math.hypot(path[0][0] - path[count][0], path[0][1] - path[count][1]);
  const loop = count > 2 && closing < 50;
  const starts = [0];
  for (const l of lengths) starts.push(starts[starts.length - 1] + l);
  const round = starts[count] + closing;

  const toSegment = (k: number, x: number, y: number) => {
    const [ax, ay] = path[k], dx = path[k + 1][0] - ax, dy = path[k + 1][1] - ay;
    const along = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / lengths[k] ** 2));
    return { k, along, distance: Math.hypot(x - ax - along * dx, y - ay - along * dy), right: dy * (x - ax) - dx * (y - ay) >= 0 };
  };
  type Match = ReturnType<typeof toSegment>;
  const anywhere = (x: number, y: number) => {
    let best = toSegment(0, x, y);
    for (let k = 1; k < count; k++) { const m = toSegment(k, x, y); if (m.distance < best.distance) best = m; }
    return best;
  };
  /** Closest point within reach along the route, in either direction, so crossings and parallel legs are not mixed up. */
  const nearby = (from: Match, reach: number, x: number, y: number) => {
    let best = toSegment(from.k, x, y);
    for (const way of [1, -1]) {
      let left = reach - (way > 0 ? 1 - from.along : from.along) * lengths[from.k];
      for (let n = 1, k = from.k + way; left > 0 && n < count; n++, k += way) {
        if (k < 0 || k >= count) { if (!loop) break; k = (k + count) % count; }
        const m = toSegment(k, x, y);
        if (m.distance < best.distance) best = m;
        left -= lengths[k];
      }
    }
    return best;
  };

  let place: Match | null = null;
  let last: [number, number] | null = null;
  let lost = 0;
  let before: number | null = null;
  return track.positions.map((p): RouteMatch | null => {
    if (!p) return null;
    const [x, y] = project(p);
    if (!place || !last) place = anywhere(x, y);
    else {
      place = nearby(place, 50 + 2 * Math.hypot(x - last[0], y - last[1]), x, y);
      // If the route fits far better elsewhere for a while, we were following the wrong part of it.
      lost = place.distance > 30 ? lost + 1 : 0;
      if (lost && lost % 10 === 0) {
        const other = anywhere(x, y);
        if (other.distance < place.distance / 2) { place = other; lost = 0; before = null; }
      }
    }
    last = [x, y];
    if (place.distance > OFF_ROUTE) { before = null; return null; }
    const { k, distance } = place;
    const along = starts[k] + place.along * lengths[k];
    let advance = before === null ? null : along - before;
    // Crossing the start of a loop is a small step, not a whole round backwards.
    if (advance !== null && loop && Math.abs(advance) > round / 2) advance -= Math.sign(advance) * round;
    before = along;
    return {
      distance, side: place.right ? distance : -distance, along, advance,
      elevation: heights && heights[k] + place.along * (heights[k + 1] - heights[k]),
    };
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
    return checked(records.map((r): LatLon => [degrees(r[LAT]), degrees(r[LON])]), name, records.map((r) => { const h = r[78] ?? r[2]; return typeof h === 'number' ? h / 5 - 500 : NaN; }));
  }
  const doc = new DOMParser().parseFromString(new TextDecoder().decode(buffer).replace(/^\uFEFF?\s*/, ''), 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('Use a GPX, TCX or FIT file for the route.');
  const all = (el: Document | Element, tag: string) => [...el.getElementsByTagNameNS('*', tag)];
  const degrees = (v: string | null | undefined) => (v?.trim() ? Number(v) : NaN);
  const fromAttributes = (el: Element): LatLon => [degrees(el.getAttribute('lat')), degrees(el.getAttribute('lon'))];
  // Some planners write both: the track then follows the road and the route points are only its turns.
  for (const tag of ['trkpt', 'rtept']) {
    const found = all(doc, tag);
    if (found.length > 1) return checked(found.map(fromAttributes), name, found.map((el) => degrees(all(el, 'ele')[0]?.textContent)));
  }
  const trackpoints = all(doc, 'Trackpoint');
  return checked(trackpoints.map((el): LatLon =>
    [degrees(all(el, 'LatitudeDegrees')[0]?.textContent), degrees(all(el, 'LongitudeDegrees')[0]?.textContent)]), name,
    trackpoints.map((el) => degrees(all(el, 'AltitudeMeters')[0]?.textContent)));
}

const escape = (s: string) => s.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);

export const routeToGpx = ({ name, points, elevations }: Route) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="u-analyzer" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>${escape(name)}</name><trkseg>\n${
    points.map(([lat, lon], i) => `<trkpt lat="${lat.toFixed(7)}" lon="${lon.toFixed(7)}"${elevations ? `><ele>${elevations[i].toFixed(1)}</ele></trkpt>` : '/>'}`).join('\n')}\n</trkseg></trk></gpx>\n`;
