// How steady, prompt and accurate pace is.
import { agreement, pairs, type Span } from '../timing/analysis';
import { responseLag } from '../timing/lag';
import { smooth, timeBounds } from '../timing/series';
import type { Sensor, Track } from '../shared/types';

export interface PaceResult {
  /** Typical wobble around its own 15-second average, in percent of speed. Needs no reference. */
  jitter: number | null;
  /** The rest compares with the reference, and is null without one. */
  against: {
    /** Average size of the difference in percent of the reference's speed, and its average sign. */
    error: number;
    bias: number;
    /** Seconds the device trails the reference when speed changes. */
    delay: number | null;
    /** Times it showed a stop while the reference kept moving, and their total seconds. */
    stops: { count: number; seconds: number };
    /** Hours both recorded, to compare workouts of different length. */
    hours: number;
  } | null;
}

/** Below this a device is showing a stop; above the second it is clearly moving. In km/h. */
const STOPPED = 1.5,
  MOVING = 4;
const WINDOW = 15,
  SIDE = 7,
  ENOUGH = 60;
/** A real stop explains zeros this many seconds around it, because devices react late. */
const NEAR_STOP = 15;

/** A wheel sensor or trainer measured the speed, so it says nothing about the device's GPS. */
export const speedSensor = (t: Track): Sensor | null =>
  t.sensors.find((s) => ['speed', 'speedCadence', 'trainer'].includes(s.kind)) ?? null;
export const footSensor = (t: Track): Sensor | null => t.sensors.find((s) => s.kind === 'foot') ?? null;

/** The chosen reference, or else a device with its own speed sensor. */
export function paceReference(tracks: Track[], slot: number | null): Track | null {
  const able = tracks.filter((t) => t.channels.speed);
  return able.find((t) => t.slot === slot) ?? able.find(speedSensor) ?? null;
}

const middle = (v: number[]) => v.sort((a, b) => a - b)[Math.floor(v.length / 2)];

export function jitter(track: Track): number | null {
  const speed = track.channels.speed;
  if (!speed) return null;
  const steps = track.time.slice(1).map((t, i) => t - track.time[i]);
  // With a sample every few seconds there is too little detail to see wobble.
  if (!steps.length || middle(steps) > 2) return null;
  const calm = smooth(track.time, speed, WINDOW);
  const off: number[] = [];
  speed.forEach((v, i) => {
    if (v === null || calm[i]! < MOVING) return;
    // At the edge of a gap the average leans to one side.
    if (i < SIDE || i + SIDE >= speed.length || track.time[i + SIDE] - track.time[i - SIDE] > 2 * WINDOW)
      return;
    off.push((Math.abs(v - calm[i]!) / calm[i]!) * 100);
  });
  return off.length >= ENOUGH ? middle(off) : null;
}

export function falseStops(reference: Track, track: Track, span: Span): { count: number; seconds: number } {
  const data = pairs(reference, track, 'speed', span);
  const halts = data.filter((p) => p.reference < MOVING).map((p) => p.time);
  let count = 0,
    seconds = 0,
    run = 0,
    last = -Infinity,
    h = 0;
  const close = () => {
    if (run >= 3) {
      count++;
      seconds += run;
    }
    run = 0;
  };
  for (const p of data) {
    while (h < halts.length && halts[h] < p.time - NEAR_STOP) h++;
    const real = h < halts.length && halts[h] <= p.time + NEAR_STOP;
    if (p.value >= STOPPED || real || p.time - last > 5) close();
    if (p.value < STOPPED && !real) run++;
    last = p.time;
  }
  close();
  return { count, seconds };
}

export function paceResult(track: Track, reference: Track | null): PaceResult | null {
  const own = jitter(track);
  if (!reference || reference === track) return own === null ? null : { jitter: own, against: null };
  const a = timeBounds([reference]),
    b = timeBounds([track]);
  const shared: Span = [Math.max(a[0], b[0]), Math.min(a[1], b[1])];
  const data = pairs(reference, track, 'speed', shared).filter((p) => p.reference >= MOVING);
  const stats = agreement(data);
  if (!stats) return own === null ? null : { jitter: own, against: null };
  const average = data.reduce((n, p) => n + p.reference, 0) / data.length;
  return {
    jitter: own,
    against: {
      error: (stats.meanAbsoluteError / average) * 100,
      bias: (stats.bias / average) * 100,
      delay: responseLag(track, reference, 'speed', shared)?.seconds ?? null,
      stops: falseStops(reference, track, shared),
      hours: (shared[1] - shared[0]) / 3600,
    },
  };
}
