// The recorded path, and the position at a moment.
import { firstAtLeast } from '../shared/numbers';
import { gapLimit } from '../timing/series';
import type { Track } from '../shared/types';

export type LonLat = [lon: number, lat: number];

/** The recorded path within a span, split wherever the device lost position. */
export function pathWithin(track: Track, from: number, to: number): LonLat[][] {
  const limit = gapLimit(track.time);
  const out: LonLat[][] = [];
  let last = -Infinity;
  for (let i = firstAtLeast(track.time, from - track.offset); i < track.time.length; i++) {
    const p = track.positions[i],
      t = track.time[i] + track.offset;
    if (t > to) break;
    if (!p || t < from) continue;
    if (t - last > limit) out.push([]);
    out[out.length - 1].push([p[1], p[0]]);
    last = t;
  }
  return out.filter((line) => line.length > 1);
}

/** Latest recorded position at a moment, or null while the device had none. */
export function positionAt(track: Track, moment: number): LonLat | null {
  const t = moment - track.offset;
  let lo = 0,
    hi = track.time.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (track.time[mid] <= t) lo = mid + 1;
    else hi = mid;
  }
  const limit = gapLimit(track.time);
  for (let i = lo - 1; i >= 0 && t - track.time[i] <= limit; i--) {
    const p = track.positions[i];
    if (p) return [p[1], p[0]];
  }
  return null;
}

/** Moment at which a device was closest to a place, with the squared distance in degrees. */
export function momentNear(track: Track, [lon, lat]: LonLat, from: number, to: number) {
  const k = Math.cos((lat * Math.PI) / 180);
  let best: { time: number; distance: number; at: LonLat } | null = null;
  track.positions.forEach((p, i) => {
    const time = track.time[i] + track.offset;
    if (!p || time < from || time > to) return;
    const distance = ((p[1] - lon) * k) ** 2 + (p[0] - lat) ** 2;
    if (!best || distance < best.distance) best = { time, distance, at: [p[1], p[0]] };
  });
  return best as { time: number; distance: number; at: LonLat } | null;
}
