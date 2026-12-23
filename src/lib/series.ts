import type { Channel, Track, Values } from './types';

/** Smart recording leaves several seconds between points; longer than this is a real gap. */
const MIN_GAP = 12;

export function gapLimit(time: number[]): number {
  const steps = time.slice(1).map((t, i) => t - time[i]).sort((a, b) => a - b);
  return Math.max(MIN_GAP, 3 * (steps[Math.floor((steps.length - 1) / 2)] ?? 1));
}

/** Centred moving average over a window of seconds. Never invents points or averages across gaps. */
export function smooth(time: number[], values: Values, window: number): Values {
  if (window <= 1) return values;
  const half = window / 2;
  const limit = gapLimit(time);
  const out: Values = new Array(values.length).fill(null);
  let start = 0;
  while (start < values.length) {
    if (values[start] === null) { start++; continue; }
    let end = start + 1;
    while (end < values.length && values[end] !== null && time[end] - time[end - 1] <= limit) end++;
    let lo = start, hi = start, sum = 0;
    for (let i = start; i < end; i++) {
      while (hi < end && time[hi] <= time[i] + half) sum += values[hi++]!;
      while (time[lo] < time[i] - half) sum -= values[lo++]!;
      out[i] = sum / (hi - lo);
    }
    start = end;
  }
  return out;
}

/** undefined: this device has no sample here. null: break the line. */
export type ChartData = [number[], ...(number | null | undefined)[][]];

export const chartData = (tracks: Track[], channel: Channel, window: number) =>
  alignedData(tracks, (t) => t.channels[channel]!, window);

/** Put tracks on one shared time axis without interpolating. */
export function alignedData(tracks: Track[], valuesOf: (track: Track) => Values, window: number): ChartData {
  const axis = new Set<number>();
  const lines = tracks.map((track) => {
    const values = smooth(track.time, valuesOf(track), window);
    const limit = gapLimit(track.time);
    const points = new Map<number, number | null>();
    const gaps: [number, number][] = [];
    track.time.forEach((t, i) => {
      const previous = track.time[i - 1];
      if (i && t - previous > limit) {
        gaps.push([previous + track.offset, t + track.offset]);
        axis.add(previous + 1 + track.offset);
      }
      points.set(t + track.offset, values[i]);
      axis.add(t + track.offset);
    });
    return { points, gaps };
  });
  const x = [...axis].sort((a, b) => a - b);
  return [x, ...lines.map(({ points, gaps }) => {
    let g = 0;
    return x.map((t) => {
      while (g < gaps.length && gaps[g][1] <= t) g++;
      // Every moment inside a gap must be null, or the chart joins its two ends.
      return g < gaps.length && t > gaps[g][0] ? null : points.get(t);
    });
  })];
}

export function timeBounds(tracks: Track[]): [number, number] {
  return [
    Math.min(...tracks.map((t) => t.time[0] + t.offset)),
    Math.max(...tracks.map((t) => t.time[t.time.length - 1] + t.offset)),
  ];
}
