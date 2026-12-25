// Heart rate against a chosen reference.
import { agreement, dropouts, pairs, type Span } from '../timing/analysis';
import { responseLag } from '../timing/lag';
import { timeBounds } from '../timing/series';
import type { Track } from '../shared/types';
import { remember } from '../shared/remember';
import {
  AROUND,
  effortSummary,
  followed,
  followsCadence,
  hardEfforts,
  RISE,
  type Effort,
  type EffortSummary,
} from './heartEvents';

export interface HeartResult {
  /** Share of seconds within five beats of the reference, 0 to 1. */
  withinFive: number;
  /** Average size of the difference, and its average sign, in bpm. */
  error: number;
  bias: number;
  /** The same error while effort holds steady, and while heart rate rises or falls quickly. */
  steady: number | null;
  changing: number | null;
  /** Seconds the device trails the reference. */
  lag: number | null;
  /** Share of the shared time without a value, 0 to 1. */
  missing: number;
  /** Seconds in which it was wrong and matched the cadence instead. */
  cadence: number;
  /** How it followed hard efforts. Null when there were none. */
  efforts?: EffortSummary | null;
}

/** A strap or armband paired over radio: what it measures says nothing about the device that recorded it. */
export const heartSensor = (t: Track) => t.sensors.find((s) => s.kind === 'heartRate') ?? null;

/** The chosen reference, or else a device with its own heart rate sensor paired. */
export function heartReference(tracks: Track[], slot: number | null): Track | null {
  const able = tracks.filter((t) => t.channels.heartRate);
  return able.find((t) => t.slot === slot) ?? able.find(heartSensor) ?? null;
}

/** Two devices listening to the same strap would only be compared with themselves. */
export const sameSensor = (a: Track, b: Track) => {
  const key = heartSensor(a)?.key;
  return key !== undefined && key === heartSensor(b)?.key;
};

const ENOUGH = 30;
const average = (v: number[]) => (v.length >= ENOUGH ? v.reduce((a, b) => a + b, 0) / v.length : null);

/** Seconds spent far from the reference but close to the cadence, in stretches of half a minute or more. */
export function cadenceLock(
  data: { time: number; reference: number; value: number }[],
  cadence: Map<number, number>,
): number {
  let total = 0,
    start: number | null = null,
    last = 0;
  const close = () => {
    if (start !== null && last - start >= 30) total += last - start + 1;
    start = null;
  };
  for (const p of data) {
    if (!followsCadence(p.value, p.reference, cadence.get(p.time))) continue;
    if (start === null || p.time - last > 5) {
      close();
      start = p.time;
    }
    last = p.time;
  }
  close();
  return total;
}

/** Cadence at each second, from the device itself or else from any other. */
export function cadenceFor(track: Track, all: Track[]): Map<number, number> {
  const source = track.channels.cadence ? track : all.find((t) => t.channels.cadence);
  const cadence = new Map<number, number>();
  source?.channels.cadence!.forEach((v, i) => {
    if (v !== null) cadence.set(source.time[i] + source.offset, v);
  });
  return cadence;
}

/** Found once for all devices. */
export const effortsOf = (reference: Track): Effort[] =>
  remember(reference.positions, 'efforts', [reference.channels.heartRate, reference.offset], () =>
    hardEfforts(reference),
  );

export function heartResult(reference: Track, track: Track, all: Track[]): HeartResult | null {
  const everything: Span = [-Infinity, Infinity];
  const data = pairs(reference, track, 'heartRate', everything);
  const stats = agreement(data);
  if (!stats) return null;
  const base = new Map(data.map((p) => [p.time, p.reference]));
  const steady: number[] = [],
    changing: number[] = [];
  for (const p of data) {
    const before = base.get(p.time - AROUND),
      after = base.get(p.time + AROUND);
    if (before === undefined || after === undefined) continue;
    (Math.abs(after - before) >= RISE ? changing : steady).push(Math.abs(p.value - p.reference));
  }

  const a = timeBounds([reference]),
    b = timeBounds([track]);
  const shared: Span = [Math.max(a[0], b[0]), Math.min(a[1], b[1])];
  return {
    withinFive: data.filter((p) => Math.abs(p.value - p.reference) <= 5).length / data.length,
    error: stats.meanAbsoluteError,
    bias: stats.bias,
    steady: average(steady),
    changing: average(changing),
    lag: responseLag(track, reference, 'heartRate', shared)?.seconds ?? null,
    missing: Math.min(1, dropouts(track, 'heartRate', shared).seconds / Math.max(1, shared[1] - shared[0])),
    cadence: cadenceLock(data, cadenceFor(track, all)),
    efforts: effortSummary(followed(effortsOf(reference), track)),
  };
}
