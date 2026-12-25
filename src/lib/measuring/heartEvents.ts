// When heart rate went wrong and the likely reason, and how a device followed hard efforts.
import type { Pair } from '../timing/analysis';
import type { Track } from '../shared/types';
import { firstAtLeast, middleOf } from '../shared/numbers';

/** Effort counts as changing when the reference moves this many bpm from this long before to this long after. */
export const RISE = 8,
  AROUND = 15;

/** Wrong, and at the same time close to the steps or pedal turns per minute. */
export const followsCadence = (value: number, reference: number, steps: number | undefined) =>
  steps !== undefined &&
  steps >= 40 &&
  Math.abs(value - steps) <= 4 &&
  Math.abs(value - reference) >= RISE + 2;

export type Reason = 'cadence' | 'start' | 'rise' | 'fall' | 'high' | 'low';
export const REASONS: Record<Reason, string> = {
  cadence: 'close to your cadence',
  start: 'still settling at the start',
  rise: 'slow to follow a rise',
  fall: 'slow to follow a drop',
  high: 'read too high',
  low: 'read too low',
};

/** A stretch in which a device was far from the reference, always on the same side of it. */
export interface Moment {
  from: number;
  to: number;
  /** The largest difference, device minus reference, in bpm. */
  peak: number;
  reason: Reason;
}

/** Shorter errors than this are not worth a mention, and pauses up to this long do not split one in two. */
const SHORTEST = 10,
  /** Optical sensors often need a while to find the pulse. */
  SETTLING = 180,
  /** A device further behind than this is wrong rather than slow. */
  SLOWEST = 45;

export function heartMoments(data: Pair[], cadence: Map<number, number>, limit: number): Moment[] {
  if (!data.length) return [];
  const times = data.map((p) => p.time);
  /** Whether a value is one the heart had shortly before: then the device is slow rather than wrong. */
  const behind = (p: Pair) => {
    let passed = false;
    for (let i = firstAtLeast(times, p.time - SLOWEST); times[i] <= p.time && !passed; i++)
      passed = p.value < p.reference ? data[i].reference <= p.value + 3 : data[i].reference >= p.value - 3;
    return passed;
  };
  const found: Moment[] = [];
  let run: Pair[] = [];
  const close = () => {
    const [first, last] = [run[0], run[run.length - 1]];
    if (run.length >= 3 && last.time - first.time + 1 >= SHORTEST) {
      const largest = run.reduce((a, b) =>
        Math.abs(b.value - b.reference) > Math.abs(a.value - a.reference) ? b : a,
      );
      const peak = largest.value - largest.reference;
      const locked = run.filter((p) => followsCadence(p.value, p.reference, cadence.get(p.time))).length;
      const slow = run.filter(behind).length;
      const reason: Reason =
        last.time - first.time >= 30 && locked >= run.length / 2
          ? 'cadence'
          : first.time - times[0] < SETTLING
            ? 'start'
            : slow >= run.length / 2 && peak < 0
              ? 'rise'
              : slow >= run.length / 2
                ? 'fall'
                : peak > 0
                  ? 'high'
                  : 'low';
      found.push({ from: first.time, to: last.time, peak, reason });
    }
    run = [];
  };
  for (const p of data) {
    const off = p.value - p.reference;
    if (Math.abs(off) < limit) continue;
    const last = run[run.length - 1];
    if (last && (p.time - last.time > SHORTEST || off > 0 !== last.value > last.reference)) close();
    run.push(p);
  }
  if (run.length) close();
  return found;
}

/** Heart rate climbing quickly, up to its peak and the recovery after it. All in seconds and bpm. */
export interface Effort {
  from: number;
  /** When the reference was halfway up, and how high that is. */
  halfway: number;
  middle: number;
  peakAt: number;
  peak: number;
  to: number;
}

/** A hard effort lifts heart rate at least this much within a minute. */
export const CLIMB = 15;
/** And it ends this far up between the lowest and highest heart rate of the workout, which leaves out warming up. */
const HARD = 0.6;

interface Signal {
  time: number[];
  value: number[];
}

/** Averages the seconds around each reading, so one odd beat is not taken for a peak. */
function smoothed(track: Track): Signal {
  const time: number[] = [],
    raw: number[] = [];
  track.channels.heartRate?.forEach((v, i) => {
    if (v === null) return;
    time.push(track.time[i] + track.offset);
    raw.push(v);
  });
  let low = 0,
    high = 0,
    sum = 0;
  const value = time.map((t) => {
    while (high < time.length && time[high] <= t + 3) sum += raw[high++];
    while (time[low] < t - 3) sum -= raw[low++];
    return sum / (high - low);
  });
  return { time, value };
}

/** Turning points at least CLIMB apart, as positions in the list. */
function climbs(value: number[]): { low: number; high: number }[] {
  const found: { low: number; high: number }[] = [];
  let low = 0,
    high = 0,
    climbing = false;
  for (let i = 0; i < value.length; i++) {
    if (climbing) {
      if (value[i] > value[high]) high = i;
      else if (value[high] - value[i] >= CLIMB) {
        found.push({ low, high });
        climbing = false;
        low = i;
      }
    } else if (value[i] <= value[low]) low = i;
    else if (value[i] - value[low] >= CLIMB) {
      climbing = true;
      high = i;
    }
  }
  if (climbing) found.push({ low, high });
  return found;
}

export function hardEfforts(reference: Track): Effort[] {
  const { time, value } = smoothed(reference);
  if (!time.length) return [];
  // Where each quick climb starts. A climb can hold several, such as warming up and then a first interval.
  const starts: { low: number; top: number }[] = [];
  for (const { low, high } of climbs(value)) {
    let last = -Infinity;
    for (let i = low; i < high; i++) {
      let j = i;
      while (j < high && time[j + 1] - time[i] <= 60 && value[j] - value[i] < CLIMB) j++;
      if (value[j] - value[i] < CLIMB) continue;
      if (time[i] - last > 60) {
        // The climb itself starts at the last lowest point before it.
        let foot = i;
        for (let k = i; k < j; k++) if (value[k] <= value[foot]) foot = k;
        starts.push({ low: foot, top: high });
      }
      last = time[i];
    }
  }
  const lowest = value.reduce((a, b) => Math.min(a, b)),
    highest = value.reduce((a, b) => Math.max(a, b));
  return starts.flatMap(({ low, top }, n) => {
    const next = starts[n + 1]?.low ?? time.length - 1;
    let high = low;
    for (let i = low; i <= Math.min(top, next); i++) if (value[i] > value[high]) high = i;
    if (value[high] < lowest + HARD * (highest - lowest)) return [];
    // Cut off at the finish, before a slow device could get there.
    let near = low;
    while (value[near] < value[high] - 3) near++;
    if (time[time.length - 1] - time[near] < SLOWEST) return [];
    const middle = (value[low] + value[high]) / 2;
    let half = low;
    while (value[half] < middle) half++;
    return [
      {
        from: time[low],
        halfway: time[half],
        middle,
        peakAt: time[high],
        peak: value[high],
        to: time[next],
      },
    ];
  });
}

export interface EffortResult {
  /** Highest value of the device minus that of the reference, in bpm. */
  peak: number;
  /** Seconds after the reference that the device was halfway up. Null when it never was, or already was. */
  late: number | null;
}

/** How a device followed each effort, or null where it recorded too little of it. */
export function followed(efforts: Effort[], track: Track): (EffortResult | null)[] {
  const { time, value } = smoothed(track);
  return efforts.map((e) => {
    const start = firstAtLeast(time, e.from),
      half = firstAtLeast(time, e.halfway),
      end = firstAtLeast(time, e.to + 1);
    // Everything from halfway up to a little past the peak must be there, or the peak may be missing.
    let covered = e.halfway;
    const until = Math.min(e.peakAt + 15, e.to);
    for (let i = half; i < end && covered < until; i++) {
      if (time[i] - covered > SHORTEST) return null;
      covered = time[i];
    }
    if (until - covered > SHORTEST || half >= end) return null;
    let highest = -Infinity;
    for (let i = half; i < end; i++) highest = Math.max(highest, value[i]);
    // From its own lowest point, because a slow device may still be coming down from before.
    let foot = start,
      late: number | null = null;
    for (let i = start; i < end && time[i] <= e.halfway + SLOWEST; i++) if (value[i] < value[foot]) foot = i;
    if (time[start] - e.from <= SHORTEST && value[foot] < e.middle)
      for (let i = foot; i < end && late === null; i++) if (value[i] >= e.middle) late = time[i] - e.halfway;
    return { peak: highest - e.peak, late };
  });
}

export interface EffortSummary {
  count: number;
  /** Efforts whose peak was within five beats. */
  reached: number;
  /** Average size of the difference at the peak, in bpm, and the usual delay in seconds. */
  error: number;
  late: number | null;
}

export function effortSummary(results: (EffortResult | null)[]): EffortSummary | null {
  const all = results.filter((r) => r !== null);
  if (!all.length) return null;
  const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
  const delays = all.flatMap((r) => (r.late === null ? [] : [r.late]));
  return {
    count: all.length,
    reached: all.filter((r) => Math.abs(r.peak) <= 5).length,
    error: mean(all.map((r) => Math.abs(r.peak))),
    late: delays.length ? middleOf(delays) : null,
  };
}
