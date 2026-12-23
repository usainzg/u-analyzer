import type { ChartData } from './series';
import type { Track } from './types';

/**
 * Battery level over time. A level stays true until the device reports a new one, so it is held
 * between reports, but never before the first or after the recording ends.
 */
export function batteryData(tracks: Track[]): ChartData {
  const axis = new Set<number>();
  for (const t of tracks) {
    for (const s of t.time) axis.add(s + t.offset);
    for (const s of t.battery!.time) axis.add(s + t.offset);
  }
  const x = [...axis].sort((a, b) => a - b);
  return [x, ...tracks.map((t) => {
    const { time, level } = t.battery!;
    const end = Math.max(t.time[t.time.length - 1], time[time.length - 1]) + t.offset;
    let i = -1;
    return x.map((moment) => {
      while (i + 1 < time.length && time[i + 1] + t.offset <= moment) i++;
      return i < 0 || moment > end ? null : level[i];
    });
  })];
}

const MIN_SPAN = 600;

/** Percent per hour between the first and last report. Null if too short, or if it was charging. */
export function batteryUse(track: Track): { perHour: number; fullHours: number } | null {
  const { time, level } = track.battery!;
  const span = time[time.length - 1] - time[0];
  const charged = level.some((v, i) => i > 0 && v > level[i - 1] + 1);
  const used = level[0] - level[level.length - 1];
  if (span < MIN_SPAN || charged || used <= 0) return null;
  const perHour = (used / span) * 3600;
  return { perHour, fullHours: 100 / perHour };
}
