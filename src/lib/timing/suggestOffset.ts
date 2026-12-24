// Finds how far a device clock is off, by matching signals.
import { positionLag } from '../gps/gps';
import type { Channel, Recording, Track } from '../shared/types';

/** Channels that move quickly pin down timing best. */
const PREFERENCE: Channel[] = ['power', 'speed', 'heartRate', 'cadence', 'elevation'];
const NEAR = 120;
const MIN_POINTS = 60;

export interface OffsetSuggestion {
  offset: number;
  source: Channel | 'position';
}

/** One value per second, holding the last sample briefly. Used for matching only, never shown. */
export function perSecond(r: Recording, channel: Channel): Float64Array {
  const out = new Float64Array(r.time[r.time.length - 1] - r.time[0] + 1).fill(NaN);
  const values = r.channels[channel]!;
  r.time.forEach((t, i) => {
    if (values[i] === null) return;
    const end = Math.min(r.time[i + 1] ?? t + 1, t + 10);
    out.fill(values[i]!, t - r.time[0], end - r.time[0]);
  });
  return out;
}

/** Pearson correlation of a[i] with b[i - shift]; needs half of the shorter signal to overlap. */
function correlate(a: Float64Array, b: Float64Array, shift: number): number {
  const from = Math.max(0, shift),
    to = Math.min(a.length, b.length + shift);
  const needed = Math.max(MIN_POINTS, Math.min(a.length, b.length) / 2);
  if (to - from < needed) return -1;
  let n = 0,
    sa = 0,
    sb = 0,
    saa = 0,
    sbb = 0,
    sab = 0;
  for (let i = from; i < to; i++) {
    const x = a[i],
      y = b[i - shift];
    if (x !== x || y !== y) continue;
    n++;
    sa += x;
    sb += y;
    saa += x * x;
    sbb += y * y;
    sab += x * y;
  }
  if (n < needed) return -1;
  const va = saa - (sa * sa) / n,
    vb = sbb - (sb * sb) / n;
  return va > 1e-9 && vb > 1e-9 ? (sab - (sa * sb) / n) / Math.sqrt(va * vb) : -1;
}

/** Find the offset that lines `track` up with `reference`, or null when no match is convincing. */
export function suggestOffset(track: Track, reference: Track): OffsetSuggestion | null {
  // Position is the best evidence: it changes every second and does not lag like heart rate.
  const place = positionLag(track, reference, NEAR, true);
  if (place) return { offset: track.offset - place.lag, source: 'position' };

  const channel = PREFERENCE.find((c) => track.channels[c] && reference.channels[c]);
  if (!channel) return null;
  const a = perSecond(reference, channel),
    b = perSecond(track, channel);
  // shift = track start relative to reference start, in the reference's displayed time.
  const base = track.time[0] - reference.time[0] - reference.offset;

  const search = (centre: number) => {
    let best = { offset: centre, r: -1 };
    for (let o = centre - NEAR; o <= centre + NEAR; o++) {
      const r = correlate(a, b, base + o);
      if (r > best.r) best = { offset: o, r };
    }
    return best;
  };

  let best = search(0);
  if (best.r < 0.6) {
    // Probably a clock in the wrong time zone: every zone is a multiple of 15 minutes.
    for (let q = -56; q <= 56; q++) {
      if (!q) continue;
      const found = search(q * 900);
      if (found.r > best.r) best = found;
    }
  }
  return best.r >= 0.6 ? { offset: best.offset, source: channel } : null;
}
