// The GPS score: its parts, limits and weights.
import { routeKey } from './consistency';
import { deviceKey } from '../measuring/measures';
import type { DeviceResult } from '../measuring/results';
import type { Route } from './route';
import { dayVariation } from './routeResult';

export type Part = 'accuracy' | 'bad' | 'consistency' | 'signal' | 'distance';
export type Weights = Record<Part, number>;

/** Each input earns full marks up to `full`, none from `zero`, and a straight line in between. */
interface Scale {
  full: number;
  zero: number;
  unit: string;
  what: string;
}
export const PART_INFO: Record<Part, { label: string; scales: Scale[] }> = {
  accuracy: {
    label: 'Accuracy',
    scales: [{ full: 1, zero: 10, unit: 'm', what: 'typical distance from the route' }],
  },
  bad: {
    label: 'Bad moments',
    scales: [
      { full: 3, zero: 30, unit: 'm', what: 'distance that 95% of positions stay within' },
      { full: 0, zero: 5, unit: '%', what: 'positions more than 20 m away' },
    ],
  },
  consistency: {
    label: 'Consistency',
    scales: [
      {
        full: 0.5,
        zero: 8,
        unit: 'm',
        what: 'typical distance between laps and between days, averaged if both are known',
      },
    ],
  },
  signal: { label: 'Signal', scales: [{ full: 0, zero: 5, unit: '%', what: 'time without a position' }] },
  distance: {
    label: 'Distance',
    scales: [{ full: 0.3, zero: 5, unit: '%', what: 'track length error against the route' }],
  },
};
export const PART_KEYS = Object.keys(PART_INFO) as Part[];
export const DEFAULT_WEIGHTS: Weights = { accuracy: 40, bad: 20, consistency: 20, signal: 10, distance: 10 };

export interface GpsScore {
  /** 0 to 100. */
  total: number;
  /** Points out of 100 for each part, or null when it could not be measured. */
  parts: Record<Part, number | null>;
  /** Typical metres between laps, or between days. */
  variation: number | null;
  missing: Part[];
}

const points = ({ full, zero }: Scale, v: number) =>
  100 * Math.min(1, Math.max(0, (zero - v) / (zero - full)));

/** Unmeasured parts are left out and the other weights share their place, so nothing is guessed. */
export function gpsScore(
  r: Pick<DeviceResult, 'places' | 'route'>,
  weights: Weights,
  betweenDays: number | null = null,
): GpsScore | null {
  const all = r.places.all;
  if (!all || !r.route) return null;
  // Steady laps must not hide a device that is off by something else every day, so both count when known.
  const known = [r.route.laps, betweenDays].filter((v): v is number => v !== null);
  const variation = known.length ? known.reduce((a, b) => a + b, 0) / known.length : null;
  const inputs: Record<Part, (number | null)[]> = {
    accuracy: [all.median],
    bad: [all.p95, r.route.far * 100],
    consistency: [variation],
    signal: [all.lost * 100],
    distance: [r.route.length === null ? null : Math.abs(r.route.length)],
  };
  const parts = Object.fromEntries(
    PART_KEYS.map((key) => {
      const got = inputs[key].map((v, i) => (v === null ? null : points(PART_INFO[key].scales[i], v)));
      return [key, got.some((v) => v === null) ? null : got.reduce<number>((a, b) => a + b!, 0) / got.length];
    }),
  ) as GpsScore['parts'];
  const used = PART_KEYS.filter((k) => parts[k] !== null && weights[k] > 0);
  const weight = used.reduce((n, k) => n + weights[k], 0);
  if (!weight) return null;
  return {
    total: used.reduce((n, k) => n + parts[k]! * weights[k], 0) / weight,
    parts,
    variation,
    missing: PART_KEYS.filter((k) => parts[k] === null && weights[k] > 0),
  };
}

interface Workout {
  id: string;
  route: Route | null;
  scores: DeviceResult[];
}

/** This device and mode on the same route in other workouts. */
export function otherDays(
  workouts: Workout[],
  id: string,
  route: Route,
  device: Pick<DeviceResult, 'model' | 'mode'>,
) {
  const path = routeKey(route),
    key = deviceKey(device);
  return workouts
    .filter((w) => w.id !== id && w.route && routeKey(w.route) === path)
    .flatMap((w) => w.scores.filter((s) => s.route && deviceKey(s) === key).map((s) => s.route!.profile));
}

/** Adds a score to every result with a known route. */
export function withScores<W extends Workout>(workouts: W[], weights: Weights): W[] {
  const profiles = new Map<string, { id: string; profile: (number | null)[] }[]>();
  const keyOf = (path: string, s: DeviceResult) => `${path} ${deviceKey(s)}`;
  const paths = workouts.map((w) => (w.route ? routeKey(w.route) : ''));
  workouts.forEach((w, i) =>
    w.scores.forEach((s) => {
      if (s.route)
        profiles.set(keyOf(paths[i], s), [
          ...(profiles.get(keyOf(paths[i], s)) ?? []),
          { id: w.id, profile: s.route.profile },
        ]);
    }),
  );
  return workouts.map((w, i) => ({
    ...w,
    scores: w.scores.map((s) => {
      if (!s.route) return s;
      const others = profiles
        .get(keyOf(paths[i], s))!
        .filter((p) => p.id !== w.id)
        .map((p) => p.profile);
      return {
        ...s,
        gps: gpsScore(s, weights, others.length ? dayVariation(s.route.profile, others) : null),
      };
    }),
  }));
}

const KEY = 'u-analyzer.weights';
export function loadWeights(): Weights {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Weights> | null;
    if (v && PART_KEYS.every((k) => typeof v[k] === 'number' && v[k]! >= 0 && v[k]! <= 100))
      return Object.fromEntries(PART_KEYS.map((k) => [k, v[k]])) as Weights;
  } catch {
    /* Fall through to the defaults. */
  }
  return DEFAULT_WEIGHTS;
}
export function saveWeights(w: Weights) {
  try {
    localStorage.setItem(KEY, JSON.stringify(w));
  } catch {
    /* They still apply until the page closes. */
  }
}
