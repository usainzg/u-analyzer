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

export interface BatteryResult {
  start: number;
  end: number;
  hours: number;
  perHour: number;
  /** Levels are whole percents, so a short recording leaves this much doubt, in percent per hour. */
  margin: number;
  fullHours: number;
  typed: boolean;
}

/** Levels typed in by hand win over the file, because many files have none. */
export function batteryResult(track: Track): BatteryResult | null {
  const { batteryStart: a, batteryEnd: b, battery } = track;
  if (typeof a === 'number' && typeof b === 'number') {
    const span = track.time[track.time.length - 1] - track.time[0];
    if (span < MIN_SPAN || a <= b) return null;
    const hours = span / 3600, perHour = (a - b) / hours;
    return { start: a, end: b, hours, perHour, margin: 1 / hours, fullHours: 100 / perHour, typed: true };
  }
  const use = battery && batteryUse(track);
  if (!use) return null;
  const { time, level } = battery;
  const hours = (time[time.length - 1] - time[0]) / 3600;
  return { start: level[0], end: level[level.length - 1], hours, ...use, margin: 1 / hours, typed: false };
}

/** Why there is no battery result, in words, or null when there is one. */
export function batteryGap(track: Track): string | null {
  if (batteryResult(track)) return null;
  const { batteryStart: a, batteryEnd: b, battery } = track, span = track.time[track.time.length - 1] - track.time[0];
  const typed = typeof a === 'number' && typeof b === 'number';
  if (!typed && !battery) return typeof a === 'number' ? 'Now type the level at the end' : typeof b === 'number' ? 'Now type the level at the start' : 'Type both levels';
  const time = battery?.time ?? [], seconds = typed ? span : time[time.length - 1] - time[0];
  if (seconds < MIN_SPAN) return 'Needs at least 10 minutes';
  const from = typed ? a : battery!.level[0], to = typed ? b : battery!.level[battery!.level.length - 1];
  if (to > from) return typed ? 'The end is higher than the start' : 'It was charging';
  // Whole percents hide any drop smaller than one.
  return to === from ? `No drop seen, so under ${(3600 / seconds).toFixed(1)}% per hour` : 'It was charging';
}

export interface Projection {
  hours: number;
  /** Shortest and longest life that whole-percent levels allow. Null when the longest cannot be told. */
  low: number;
  high: number | null;
}

/** How long a charge would last at the measured rate, assuming it stays the same. */
export function project({ perHour, margin }: Pick<BatteryResult, 'perHour' | 'margin'>, from = 100): Projection {
  return { hours: from / perHour, low: from / (perHour + margin), high: perHour > margin ? from / (perHour - margin) : null };
}

/** Percent left after some hours, with its range. */
export function levelAfter({ perHour, margin }: Pick<BatteryResult, 'perHour' | 'margin'>, from: number, hours: number) {
  const at = (rate: number) => Math.max(0, from - Math.max(0, rate) * hours);
  return { level: at(perHour), low: at(perHour + margin), high: at(perHour - margin) };
}
