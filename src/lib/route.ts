import { Decoder, Stream } from '@garmin/fitsdk';
import { pathLengthOf, projector, type LatLon } from './gps';
import type { Track, Values } from './types';

/** A path known in advance, with no times: from a route file, or drawn on the map. */
export interface Route { name: string; points: LatLon[] }

export const MAX_ROUTE_POINTS = 50_000;
/** Further away than this, the device is taken to be somewhere else, such as on the way to the start. */
export const OFF_ROUTE = 200;

export const validPoint = (p: unknown): p is LatLon =>
  Array.isArray(p) && p.length === 2 && p.every((n) => typeof n === 'number' && Number.isFinite(n)) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180;

export const routeLength = (route: Route) => pathLengthOf(route.points);

/** Metres from each fix to the route, or null without a fix or when off the route altogether. */
export function routeDeviation(route: Route, track: Track): Values {
  const none = track.time.map(() => null);
  if (route.points.length < 2) return none;
  const project = projector(route.points[0]);
  const path = route.points.map(project).filter((p, i, all) => !i || p[0] !== all[i - 1][0] || p[1] !== all[i - 1][1]);
  const count = path.length - 1;
  if (count < 1) return none;
  const lengths = Array.from({ length: count }, (_, k) => Math.hypot(path[k + 1][0] - path[k][0], path[k + 1][1] - path[k][1]));
  // On a loop, passing the finish leads back to the start, which allows any number of laps.
  const loop = count > 2 && Math.hypot(path[0][0] - path[count][0], path[0][1] - path[count][1]) < 50;

  const toSegment = (k: number, x: number, y: number) => {
    const [ax, ay] = path[k], dx = path[k + 1][0] - ax, dy = path[k + 1][1] - ay;
    const along = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / lengths[k] ** 2));
    return { k, along, distance: Math.hypot(x - ax - along * dx, y - ay - along * dy) };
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
  return track.positions.map((p) => {
    if (!p) return null;
    const [x, y] = project(p);
    if (!place || !last) place = anywhere(x, y);
    else {
      place = nearby(place, 50 + 2 * Math.hypot(x - last[0], y - last[1]), x, y);
      // If the route fits far better elsewhere for a while, we were following the wrong part of it.
      lost = place.distance > 30 ? lost + 1 : 0;
      if (lost && lost % 10 === 0) {
        const other = anywhere(x, y);
        if (other.distance < place.distance / 2) { place = other; lost = 0; }
      }
    }
    last = [x, y];
    return place.distance <= OFF_ROUTE ? place.distance : null;
  });
}

function checked(points: LatLon[], name: string): Route {
  const good = points.filter(validPoint);
  if (good.length < 2) throw new Error('No route was found in this file.');
  if (good.length > MAX_ROUTE_POINTS) throw new Error('This route has too many points.');
  return { name, points: good };
}

/** Reads a route from GPX, TCX or FIT. Timestamps are not needed and are ignored. */
export async function readRoute(file: File): Promise<Route> {
  const name = file.name.replace(/\.(gpx|tcx|fit|xml)$/i, '');
  const buffer = await file.arrayBuffer();
  if (String.fromCharCode(...new Uint8Array(buffer, 0, Math.min(12, buffer.byteLength)).subarray(8)) === '.FIT') {
    const { messages } = new Decoder(Stream.fromArrayBuffer(buffer)).read();
    const records = (messages as unknown as { recordMesgs?: { positionLat?: number; positionLong?: number }[] }).recordMesgs ?? [];
    const k = 180 / 2 ** 31;
    return checked(records.map((r): LatLon => [(r.positionLat ?? NaN) * k, (r.positionLong ?? NaN) * k]), name);
  }
  const doc = new DOMParser().parseFromString(new TextDecoder().decode(buffer).replace(/^\uFEFF?\s*/, ''), 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('Use a GPX, TCX or FIT file for the route.');
  const all = (el: Document | Element, tag: string) => [...el.getElementsByTagNameNS('*', tag)];
  const degrees = (v: string | null | undefined) => (v?.trim() ? Number(v) : NaN);
  const fromAttributes = (el: Element): LatLon => [degrees(el.getAttribute('lat')), degrees(el.getAttribute('lon'))];
  // Some planners write both: the track then follows the road and the route points are only its turns.
  for (const tag of ['trkpt', 'rtept']) {
    const found = all(doc, tag);
    if (found.length > 1) return checked(found.map(fromAttributes), name);
  }
  return checked(all(doc, 'Trackpoint').map((el): LatLon =>
    [degrees(all(el, 'LatitudeDegrees')[0]?.textContent), degrees(all(el, 'LongitudeDegrees')[0]?.textContent)]), name);
}

const escape = (s: string) => s.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);

export const routeToGpx = ({ name, points }: Route) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Plumbline" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>${escape(name)}</name><trkseg>\n${
    points.map(([lat, lon]) => `<trkpt lat="${lat.toFixed(7)}" lon="${lon.toFixed(7)}"/>`).join('\n')}\n</trkseg></trk></gpx>\n`;
