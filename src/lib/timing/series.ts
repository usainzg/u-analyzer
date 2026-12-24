// Puts devices on one time axis for charts: gaps and smoothing.
import { remember } from '../shared/remember';
import type { Channel, Track, Values } from '../shared/types';

/** Smart recording leaves several seconds between points; longer than this is a real gap. */
const MIN_GAP = 12;

/** Asked for on every mouse move, and always the same for one recording. */
export const gapLimit = (time: number[]): number =>
  remember(time, 'gap', [], () => {
    const steps = new Float64Array(Math.max(0, time.length - 1));
    for (let i = 0; i < steps.length; i++) steps[i] = time[i + 1] - time[i];
    steps.sort();
    return Math.max(MIN_GAP, 3 * (steps[Math.floor((steps.length - 1) / 2)] ?? 1));
  });

/** Centred moving average over a window of seconds. Never invents points or averages across gaps. */
export function smooth(time: number[], values: Values, window: number): Values {
  if (window <= 1) return values;
  const half = window / 2;
  const limit = gapLimit(time);
  const out: Values = new Array(values.length).fill(null);
  let start = 0;
  while (start < values.length) {
    if (values[start] === null) {
      start++;
      continue;
    }
    let end = start + 1;
    while (end < values.length && values[end] !== null && time[end] - time[end - 1] <= limit) end++;
    let lo = start,
      hi = start,
      sum = 0;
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
  const lines = tracks.map((track) => {
    const limit = gapLimit(track.time),
      gaps: [number, number][] = [],
      time = new Float64Array(track.time.length);
    for (let i = 0; i < time.length; i++) {
      time[i] = track.time[i] + track.offset;
      if (i && time[i] - time[i - 1] > limit) gaps.push([time[i - 1], time[i]]);
    }
    return { time, gaps, values: smooth(track.time, valuesOf(track), window) };
  });
  // Every moment any device recorded, and the second after each one's signal stops.
  const moments = new Float64Array(lines.reduce((n, l) => n + l.time.length + l.gaps.length, 0));
  let count = 0;
  for (const { time, gaps } of lines) {
    moments.set(time, count);
    count += time.length;
    for (const [from] of gaps) moments[count++] = from + 1;
  }
  moments.sort();
  const x: number[] = [];
  for (let i = 0; i < moments.length; i++) if (!i || moments[i] !== moments[i - 1]) x.push(moments[i]);
  return [
    x,
    ...lines.map(({ time, gaps, values }) => {
      let g = 0,
        i = 0;
      return x.map((t) => {
        while (g < gaps.length && gaps[g][1] <= t) g++;
        while (i < time.length && time[i] < t) i++;
        // Every moment inside a gap must be null, or the chart joins its two ends.
        return g < gaps.length && t > gaps[g][0] ? null : time[i] === t ? values[i] : undefined;
      });
    }),
  ];
}

export function timeBounds(tracks: Track[]): [number, number] {
  return [
    Math.min(...tracks.map((t) => t.time[0] + t.offset)),
    Math.max(...tracks.map((t) => t.time[t.time.length - 1] + t.offset)),
  ];
}
