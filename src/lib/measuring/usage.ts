// What was switched on, such as music, and what it costs in battery.
import type { DeviceResult } from './results';
import type { Sensor, Track } from '../shared/types';

/** Things that change how fast a battery drains. Anything else can be added by name. */
export const MARKS = [
  'Always-on display',
  'Following a route',
  'Map on screen',
  'Heart rate strap',
  'Other sensors',
  'Phone connected',
  'Music',
  'Mobile data',
  'Flashlight',
  'Cold weather',
] as const;
export const MAX_MARKS = 20;

/** Trimmed, without repeats that differ only in capitals. */
export function cleanMarks(marks: string[]): string[] {
  const seen = new Map<string, string>();
  for (const m of marks) {
    const name = m.trim().slice(0, 40),
      key = name.toLowerCase();
    if (name && !seen.has(key)) seen.set(key, MARKS.find((k) => k.toLowerCase() === key) ?? name);
  }
  return [...seen.values()].slice(0, MAX_MARKS);
}

const fromSensors = (sensors: Sensor[]) => [
  ...(sensors.some((s) => s.kind === 'heartRate') ? ['Heart rate strap'] : []),
  ...(sensors.some((s) => s.kind !== 'heartRate') ? ['Other sensors'] : []),
];

/** What the user ticked, or until then what the file shows was connected. */
export const marksOf = (track: Track): string[] => track.usage ?? fromSensors(track.sensors);

export interface MarkCost {
  key: string;
  model: string;
  mode: string;
  mark: string;
  /** Average percent per hour, and the number of workouts behind it. */
  on: { perHour: number; workouts: number };
  off: { perHour: number; workouts: number };
}

const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;

/** Battery use with and without each mark, for the same device in the same GPS mode. */
export function markCosts(workouts: DeviceResult[][]): MarkCost[] {
  const devices = new Map<string, DeviceResult[]>();
  for (const r of workouts.flat()) {
    if (!r.battery) continue;
    const key = JSON.stringify([r.model.toLowerCase(), r.mode.toLowerCase()]);
    devices.set(key, [...(devices.get(key) ?? []), r]);
  }
  return [...devices].flatMap(([device, results]) =>
    cleanMarksOf(results).flatMap((mark): MarkCost[] => {
      const has = (r: DeviceResult) => (r.usage ?? []).some((m) => m.toLowerCase() === mark.toLowerCase());
      const [on, off] = [results.filter(has), results.filter((r) => !has(r))].map((list) =>
        list.map((r) => r.battery!.perHour),
      );
      if (!on.length || !off.length) return [];
      return [
        {
          key: `${device} ${mark}`,
          model: results[0].model,
          mode: results[0].mode,
          mark,
          on: { perHour: mean(on), workouts: on.length },
          off: { perHour: mean(off), workouts: off.length },
        },
      ];
    }),
  );
}

/** Every mark used in some results, the usual ones first. */
export function cleanMarksOf(results: DeviceResult[]): string[] {
  const names = new Map(results.flatMap((r) => r.usage ?? []).map((m) => [m.toLowerCase(), m]));
  const usual = MARKS.filter((m) => names.has(m.toLowerCase()));
  return [
    ...usual,
    ...[...names.values()]
      .filter((m) => !(MARKS as readonly string[]).includes(m))
      .sort((a, b) => a.localeCompare(b)),
  ];
}
