// The list of everything compared between devices, such as typical error or battery use.
import type { DeviceResult } from './results';

export type Group = 'gps' | 'elevation' | 'heart' | 'pace' | 'battery';
export const GROUPS: Record<Group, string> = {
  gps: 'GPS',
  elevation: 'Elevation',
  heart: 'Heart rate',
  pace: 'Pace',
  battery: 'Battery',
};

export interface Measure {
  key: string;
  group: Group;
  label: string;
  hint: string;
  unit: string;
  digits: number;
  higherIsBetter?: boolean;
  of: (r: DeviceResult) => number | null;
}

const percent = (v: number | null | undefined) => (v === null || v === undefined ? null : v * 100);

export const MEASURES: Measure[] = [
  {
    key: 'score',
    group: 'gps',
    label: 'GPS score',
    hint: 'out of 100',
    unit: 'points',
    digits: 0,
    higherIsBetter: true,
    of: (r) => r.gps?.total ?? null,
  },
  {
    key: 'error',
    group: 'gps',
    label: 'Typical error',
    hint: 'from the route, m',
    unit: 'm',
    digits: 1,
    of: (r) => r.places.all?.median ?? null,
  },
  {
    key: 'p95',
    group: 'gps',
    label: '95% within',
    hint: 'm',
    unit: 'm',
    digits: 1,
    of: (r) => r.places.all?.p95 ?? null,
  },
  {
    key: 'lost',
    group: 'gps',
    label: 'No signal',
    hint: 'of the time',
    unit: '%',
    digits: 1,
    of: (r) => percent(r.places.all?.lost),
  },
  {
    key: 'variation',
    group: 'gps',
    label: 'Consistency',
    hint: 'between laps and days, m',
    unit: 'm',
    digits: 1,
    of: (r) => r.gps?.variation ?? null,
  },
  {
    key: 'length',
    group: 'gps',
    label: 'Distance error',
    hint: 'track length, %',
    unit: '%',
    digits: 1,
    of: (r) => (r.route?.length == null ? null : Math.abs(r.route.length)),
  },
  {
    key: 'counted',
    group: 'gps',
    label: 'Counted distance',
    hint: 'error, %',
    unit: '%',
    digits: 1,
    of: (r) => (r.route?.ownDistance == null ? null : Math.abs(r.route.ownDistance)),
  },
  {
    key: 'corners',
    group: 'gps',
    label: 'Corner error',
    hint: 'in sharp turns, m',
    unit: 'm',
    digits: 1,
    of: (r) => r.route?.corners?.error ?? null,
  },
  {
    key: 'drift',
    group: 'elevation',
    label: 'Drift',
    hint: 'same place again, m',
    unit: 'm',
    digits: 1,
    of: (r) => r.elevation?.drift ?? null,
  },
  {
    key: 'noise',
    group: 'elevation',
    label: 'Noise',
    hint: 'm',
    unit: 'm',
    digits: 2,
    of: (r) => r.elevation?.noise ?? null,
  },
  {
    key: 'height',
    group: 'elevation',
    label: 'Height error',
    hint: 'from the route, m',
    unit: 'm',
    digits: 1,
    of: (r) => r.elevation?.error ?? null,
  },
  {
    key: 'heart5',
    group: 'heart',
    label: 'Within 5 bpm',
    hint: 'of the time',
    unit: '%',
    digits: 0,
    higherIsBetter: true,
    of: (r) => percent(r.heart?.withinFive),
  },
  {
    key: 'heart',
    group: 'heart',
    label: 'Typical error',
    hint: 'bpm',
    unit: 'bpm',
    digits: 1,
    of: (r) => r.heart?.error ?? null,
  },
  {
    key: 'heartSteady',
    group: 'heart',
    label: 'Steady effort',
    hint: 'error, bpm',
    unit: 'bpm',
    digits: 1,
    of: (r) => r.heart?.steady ?? null,
  },
  {
    key: 'heartChanging',
    group: 'heart',
    label: 'Changing effort',
    hint: 'error, bpm',
    unit: 'bpm',
    digits: 1,
    of: (r) => r.heart?.changing ?? null,
  },
  {
    key: 'heartPeaks',
    group: 'heart',
    label: 'Peak error',
    hint: 'in hard efforts, bpm',
    unit: 'bpm',
    digits: 1,
    of: (r) => r.heart?.efforts?.error ?? null,
  },
  {
    key: 'heartDelay',
    group: 'heart',
    label: 'Delay',
    hint: 'in hard efforts, s',
    unit: 's',
    digits: 0,
    of: (r) => (r.heart?.efforts?.late == null ? null : Math.abs(r.heart.efforts.late)),
  },
  {
    key: 'paceError',
    group: 'pace',
    label: 'Typical error',
    hint: '% of speed',
    unit: '%',
    digits: 1,
    of: (r) => r.pace?.against?.error ?? null,
  },
  {
    key: 'jitter',
    group: 'pace',
    label: 'Jitter',
    hint: '% of speed',
    unit: '%',
    digits: 1,
    of: (r) => r.pace?.jitter ?? null,
  },
  {
    key: 'paceDelay',
    group: 'pace',
    label: 'Delay',
    hint: 'late or early, s',
    unit: 's',
    digits: 1,
    of: (r) => (r.pace?.against?.delay == null ? null : Math.abs(r.pace.against.delay)),
  },
  {
    key: 'stops',
    group: 'pace',
    label: 'False stops',
    hint: 'seconds per hour',
    unit: 's/h',
    digits: 0,
    of: (r) => (r.pace?.against ? r.pace.against.stops.seconds / r.pace.against.hours : null),
  },
  {
    key: 'battery',
    group: 'battery',
    label: 'Battery use',
    hint: '% per hour',
    unit: '%/h',
    digits: 1,
    of: (r) => r.battery?.perHour ?? null,
  },
];

export const show = (m: Measure, v: number | null) =>
  v === null ? '–' : `${v.toFixed(m.digits)}${m.unit === '%' ? '%' : ''}`;

/** Positions of the best value as shown. Empty when fewer than two were measured, or all show the same. */
export function bestOf(m: Measure, values: (number | null)[]): number[] {
  const shown = values.flatMap((v) => (v === null ? [] : [Number(v.toFixed(m.digits))]));
  if (shown.length < 2 || new Set(shown).size < 2) return [];
  const best = m.higherIsBetter ? Math.max(...shown) : Math.min(...shown);
  return values.flatMap((v, i) => (v !== null && Number(v.toFixed(m.digits)) === best ? [i] : []));
}

/** A device's identity across workouts, ignoring capitals. Leave the mode out where it cannot matter. */
export const deviceKey = (r: Pick<DeviceResult, 'model' | 'mode'>, withMode = true) =>
  JSON.stringify([r.model.toLowerCase(), withMode ? r.mode.toLowerCase() : '']);

const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;

/** One value per device for a workout; the same device worn twice is averaged. */
export function byDevice(
  results: DeviceResult[],
  of: (r: DeviceResult) => number | null,
  withMode = true,
): Map<string, number> {
  const found = new Map<string, number[]>();
  for (const r of results) {
    const v = of(r),
      key = deviceKey(r, withMode);
    if (v !== null) found.set(key, [...(found.get(key) ?? []), v]);
  }
  return new Map([...found].map(([key, values]) => [key, mean(values)]));
}

export interface Average {
  value: number;
  workouts: number;
}
export interface AverageRow {
  key: string;
  model: string;
  mode: string;
  values: Record<string, Average | undefined>;
}

/** Averages over workouts, each counting the same. Rows without any of the measures are left out. */
export function averages(workouts: DeviceResult[][], measures: Measure[], withMode: boolean): AverageRow[] {
  const rows = new Map<string, AverageRow>();
  for (const r of workouts.flat()) {
    const key = deviceKey(r, withMode);
    if (!rows.has(key)) rows.set(key, { key, model: r.model, mode: withMode ? r.mode : '', values: {} });
  }
  for (const m of measures) {
    const all = new Map<string, number[]>();
    for (const w of workouts)
      for (const [key, v] of byDevice(w, m.of, withMode)) all.set(key, [...(all.get(key) ?? []), v]);
    for (const [key, v] of all) rows.get(key)!.values[m.key] = { value: mean(v), workouts: v.length };
  }
  const first = (r: AverageRow) => {
    const v = r.values[measures[0].key]?.value;
    return v === undefined ? Infinity : measures[0].higherIsBetter ? -v : v;
  };
  return [...rows.values()]
    .filter((r) => Object.keys(r.values).length)
    .sort((a, b) => (first(a) === first(b) ? 0 : first(a) - first(b)));
}
