// Agreement between two devices, dropouts and the power curve.
import { pausedDuring } from './pauses';
import { chartData, gapLimit, type ChartData } from './series';
import type { Channel, Track } from '../shared/types';

export type Span = [from: number, to: number];
export interface Pair {
  time: number;
  reference: number;
  value: number;
}

/** Seconds at which both devices recorded a value. Nothing is interpolated. */
export function pairs(reference: Track, track: Track, channel: Channel, [from, to]: Span): Pair[] {
  const base = new Map<number, number>();
  reference.channels[channel]?.forEach((v, i) => {
    if (v !== null) base.set(reference.time[i] + reference.offset, v);
  });
  const out: Pair[] = [];
  track.channels[channel]?.forEach((value, i) => {
    const time = track.time[i] + track.offset;
    const ref = base.get(time);
    if (value !== null && ref !== undefined && time >= from && time <= to)
      out.push({ time, reference: ref, value });
  });
  return out;
}

export interface Agreement {
  count: number;
  /** Mean of device minus reference. */
  bias: number;
  biasPercent: number | null;
  meanAbsoluteError: number;
  /** Null when either signal is constant. */
  correlation: number | null;
  /** 95% limits of agreement: bias ± 1.96 standard deviations of the differences. */
  limits: [number, number];
}

export const MIN_PAIRS = 30;

export function agreement(data: Pair[]): Agreement | null {
  const n = data.length;
  if (n < MIN_PAIRS) return null;
  let sr = 0,
    sv = 0,
    abs = 0;
  for (const p of data) {
    sr += p.reference;
    sv += p.value;
    abs += Math.abs(p.value - p.reference);
  }
  const mr = sr / n,
    mv = sv / n,
    bias = mv - mr;
  let rr = 0,
    vv = 0,
    rv = 0,
    dd = 0;
  for (const p of data) {
    const r = p.reference - mr,
      v = p.value - mv;
    rr += r * r;
    vv += v * v;
    rv += r * v;
    dd += (p.value - p.reference - bias) ** 2;
  }
  const spread = 1.96 * Math.sqrt(dd / (n - 1));
  return {
    count: n,
    bias,
    biasPercent: mr ? (bias / mr) * 100 : null,
    meanAbsoluteError: abs / n,
    correlation: rr > 1e-9 && vv > 1e-9 ? rv / Math.sqrt(rr * vv) : null,
    limits: [bias - spread, bias + spread],
  };
}

/** Stretches inside the span where a device recorded nothing useful, including a late start or early stop, but not pauses. */
export function missing(
  track: Track,
  has: (index: number) => boolean,
  [from, to]: Span,
): { count: number; seconds: number } {
  const limit = gapLimit(track.time);
  let last = from,
    count = 0,
    seconds = 0;
  const check = (t: number) => {
    if (t - last > limit) {
      const lost = t - last - pausedDuring(track, last, t);
      if (lost > limit) {
        count++;
        seconds += Math.round(lost);
      }
    }
    last = t;
  };
  track.time.forEach((s, i) => {
    const t = s + track.offset;
    if (t >= from && t <= to && has(i)) check(t);
  });
  check(to);
  return { count, seconds };
}

export const dropouts = (track: Track, channel: Channel, span: Span) =>
  missing(track, (i) => (track.channels[channel]?.[i] ?? null) !== null, span);

/** Device minus reference over time, one line per track, after smoothing both. */
export function differenceData(
  reference: Track,
  tracks: Track[],
  channel: Channel,
  window: number,
): ChartData {
  const [x, base, ...lines] = chartData([reference, ...tracks], channel, window);
  return [
    x,
    ...lines.map((line) =>
      line.map((v, i) => {
        const r = base[i];
        if (v === null || r === null) return null;
        return v === undefined || r === undefined ? undefined : v - r;
      }),
    ),
  ];
}

/** About 25 durations per tenfold, from one second up. */
export function curveDurations(longest: number): number[] {
  const out = new Set<number>();
  for (let e = 0; 10 ** e <= longest; e += 0.04) out.add(Math.round(10 ** e));
  return [...out];
}

/**
 * Highest average power held for each duration. Each sample holds until the next, up to the gap limit;
 * time missing after that counts as zero, so a dropout can never inflate the result.
 */
export function powerCurve(
  track: Track,
  channel: Channel,
  [from, to]: Span,
  durations: number[],
): (number | null)[] {
  const values = track.channels[channel];
  const start = Math.ceil(Math.max(from, track.time[0] + track.offset));
  const end = Math.floor(Math.min(to, track.time[track.time.length - 1] + track.offset));
  if (!values || end < start) return durations.map(() => null);
  const size = end - start + 1;
  const watts = new Float64Array(size);
  const limit = gapLimit(track.time);
  track.time.forEach((t, i) => {
    if (values[i] === null) return;
    const next = track.time[i + 1] ?? t + 1;
    const a = t + track.offset - start,
      b = (next - t > limit ? t + 1 : next) + track.offset - start;
    if (b > 0 && a < size) watts.fill(values[i]!, Math.max(0, a), Math.min(size, b));
  });
  const total = new Float64Array(size + 1);
  for (let i = 0; i < size; i++) total[i + 1] = total[i] + watts[i];
  return durations.map((d) => {
    if (d > size) return null;
    let best = 0;
    for (let i = d; i <= size; i++) best = Math.max(best, total[i] - total[i - d]);
    return best / d;
  });
}

/** For a left-only meter, show the leg it really measured instead of its doubled total. */
export function withLegs(track: Track): Track {
  if (!track.leftOnly || !track.channels.power) return track;
  const powerLeft = track.channels.power.map((v) => (v === null ? null : v / 2));
  return { ...track, channels: { ...track.channels, powerLeft, powerRight: undefined } };
}
