// Battery use, projected life and why a result is missing.
import type { ChartData } from '../timing/series';
import type { Track } from '../shared/types';

/** Levels typed in by hand, when there are both. */
const typedLevels = ({ batteryStart: a, batteryEnd: b }: Track): [number, number] | null =>
  typeof a === 'number' && typeof b === 'number' ? [a, b] : null;

/** Whether there is a line to draw for this device. */
export const hasLevels = (t: Track) => t.battery !== null || typedLevels(t) !== null;

/**
 * Battery level over time. A level stays true until the device reports a new one, so it is held
 * between reports, but never before the first or after the recording ends. Typed levels win, as they do in
 * the results, and are joined by a straight line because nothing is known in between.
 */
export function batteryData(tracks: Track[]): ChartData {
  const axis = new Set<number>();
  for (const t of tracks) {
    for (const s of t.time) axis.add(s + t.offset);
    if (!typedLevels(t)) for (const s of t.battery!.time) axis.add(s + t.offset);
  }
  const x = [...axis].sort((a, b) => a - b);
  return [
    x,
    ...tracks.map((t) => {
      const typed = typedLevels(t);
      if (typed) {
        const from = t.time[0] + t.offset,
          to = t.time[t.time.length - 1] + t.offset;
        return x.map((moment) =>
          moment < from || moment > to
            ? null
            : typed[0] + ((typed[1] - typed[0]) * (moment - from)) / (to - from || 1),
        );
      }
      const { time, level } = t.battery!;
      const end = Math.max(t.time[t.time.length - 1], time[time.length - 1]) + t.offset;
      let i = -1;
      return x.map((moment) => {
        while (i + 1 < time.length && time[i + 1] + t.offset <= moment) i++;
        return i < 0 || moment > end ? null : level[i];
      });
    }),
  ];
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

/** Several recordings of one device as one: everything used, over all the hours. */
export function pool(
  results: Pick<BatteryResult, 'perHour' | 'hours'>[],
): Pick<BatteryResult, 'perHour' | 'margin' | 'hours'> {
  const hours = results.reduce((n, r) => n + r.hours, 0),
    used = results.reduce((n, r) => n + r.perHour * r.hours, 0);
  // Rounding errs up as often as down, so the doubt grows more slowly than the number of recordings.
  return { hours, perHour: used / hours, margin: Math.sqrt(results.length) / hours };
}

export interface BatteryVerdict {
  /** Positions in the list given: the one that uses least, and the next. */
  best: number;
  next: number;
  /** The gap is larger than the doubt in both. */
  clear: boolean;
  /** Hours both would have to record for a gap this size to be clear. Null when it would take unreasonably long. */
  needed: number | null;
}

/** Which device lasts longest, and whether whole-percent levels are enough to say so. */
export function batteryVerdict(rates: Pick<BatteryResult, 'perHour' | 'margin'>[]): BatteryVerdict | null {
  if (rates.length < 2) return null;
  const [best, next] = rates.map((_, i) => i).sort((a, b) => rates[a].perHour - rates[b].perHour);
  const gap = rates[next].perHour - rates[best].perHour,
    hours = gap > 0 ? 2 / gap : Infinity;
  return {
    best,
    next,
    clear: gap > rates[best].margin + rates[next].margin,
    needed: hours <= 48 ? Math.ceil(hours) : null,
  };
}

/** Hours of battery life a maker could promise, or null for anything else. */
export const readClaim = (v: unknown): number | null =>
  typeof v === 'number' && v >= 1 && v <= 5000 ? Math.round(v) : null;

/** Levels typed in by hand win over the file, because many files have none. */
export function batteryResult(track: Track): BatteryResult | null {
  const { batteryStart: a, batteryEnd: b, battery } = track;
  if (typeof a === 'number' && typeof b === 'number') {
    const span = track.time[track.time.length - 1] - track.time[0];
    if (span < MIN_SPAN || a <= b) return null;
    const hours = span / 3600,
      perHour = (a - b) / hours;
    return { start: a, end: b, hours, perHour, margin: 1 / hours, fullHours: 100 / perHour, typed: true };
  }
  const use = battery && batteryUse(track);
  if (!use) return null;
  const { time, level } = battery;
  const hours = (time[time.length - 1] - time[0]) / 3600;
  return { start: level[0], end: level[level.length - 1], hours, ...use, margin: 1 / hours, typed: false };
}

/**
 * Hours recorded without the level going down, or null when it did or cannot be judged. They count when workouts are
 * added together: leaving them out would make every device look thirstier than it is.
 */
export function batteryFlat(track: Track): number | null {
  const typed = typedLevels(track),
    time = typed ? track.time : track.battery?.time,
    level = typed ?? track.battery?.level;
  if (!time || !level || level.some((v) => v !== level[0])) return null;
  const span = time[time.length - 1] - time[0];
  return span < MIN_SPAN ? null : span / 3600;
}

/** Why there is no battery result, in words, or null when there is one. */
export function batteryGap(track: Track): string | null {
  if (batteryResult(track)) return null;
  const { batteryStart: a, batteryEnd: b, battery } = track,
    span = track.time[track.time.length - 1] - track.time[0];
  const typed = typeof a === 'number' && typeof b === 'number';
  if (!typed && !battery)
    return typeof a === 'number'
      ? 'Now type the level at the end'
      : typeof b === 'number'
        ? 'Now type the level at the start'
        : 'Type both levels';
  const time = battery?.time ?? [],
    seconds = typed ? span : time[time.length - 1] - time[0];
  if (seconds < MIN_SPAN) return 'Needs at least 10 minutes';
  const from = typed ? a : battery!.level[0],
    to = typed ? b : battery!.level[battery!.level.length - 1];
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
export function project(
  { perHour, margin }: Pick<BatteryResult, 'perHour' | 'margin'>,
  from = 100,
): Projection {
  return {
    hours: from / perHour,
    low: from / (perHour + margin),
    high: perHour > margin ? from / (perHour - margin) : null,
  };
}

/** Percent left after some hours, with its range. */
export function levelAfter(
  { perHour, margin }: Pick<BatteryResult, 'perHour' | 'margin'>,
  from: number,
  hours: number,
) {
  const at = (rate: number) => Math.max(0, from - Math.max(0, rate) * hours);
  return { level: at(perHour), low: at(perHour + margin), high: at(perHour - margin) };
}
