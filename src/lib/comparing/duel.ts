// Two devices head to head, and whether a difference is clear.
import { routeKey } from '../gps/consistency';
import type { Measure } from '../measuring/measures';
import type { DeviceResult } from '../measuring/results';
import type { Route } from '../gps/route';

/** A device, in one GPS mode or in any. */
export interface Side {
  model: string;
  mode: string | null;
}
export interface Workout {
  id: string;
  name: string;
  start: number;
  route: Route | null;
  scores: DeviceResult[];
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
export const isSide = (s: Side, r: DeviceResult) =>
  same(s.model, r.model) && (s.mode === null || same(s.mode, r.mode));

const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;

/** One value for a side in a workout; worn twice, the two are averaged. */
export function valueOf(w: Workout, side: Side, m: Measure): number | null {
  const all = w.scores
    .filter((r) => isSide(side, r))
    .map(m.of)
    .filter((v): v is number => v !== null);
  return all.length ? mean(all) : null;
}

/** Every device, first in any mode if it has several, then in each. */
export function sidesOf(workouts: Workout[]): Side[] {
  const models = new Map<string, { model: string; modes: Map<string, string> }>();
  for (const r of workouts.flatMap((w) => w.scores)) {
    const key = r.model.toLowerCase();
    if (!models.has(key)) models.set(key, { model: r.model, modes: new Map() });
    const { modes } = models.get(key)!;
    if (!modes.has(r.mode.toLowerCase())) modes.set(r.mode.toLowerCase(), r.mode);
  }
  return [...models.values()]
    .sort((a, b) => a.model.localeCompare(b.model))
    .flatMap(({ model, modes }) => [
      { model, mode: null },
      ...(modes.size > 1 ? [...modes.values()].map((mode) => ({ model, mode })) : []),
    ]);
}

export interface Duel {
  /** Matched by workout, or else by route on different days, which is weaker evidence. */
  by: 'workout' | 'route';
  pairs: { id: string; name: string; a: number; b: number }[];
  a: number;
  b: number;
  winsA: number;
  winsB: number;
  /** Average of A minus B, with its 95% range. */
  difference: number;
  range: [number, number] | null;
  verdict: 'a' | 'b' | 'even' | 'early';
}

/** Two-sided 95% points of Student's t, by degrees of freedom. */
const T = [
  12.71, 4.3, 3.18, 2.78, 2.57, 2.45, 2.36, 2.31, 2.26, 2.23, 2.2, 2.18, 2.16, 2.14, 2.13, 2.12, 2.11, 2.1,
  2.09, 2.09, 2.08, 2.07, 2.07, 2.06, 2.06, 2.06, 2.05, 2.05, 2.05, 2.04,
];
export const ENOUGH = 5;

export function duel(workouts: Workout[], sideA: Side, sideB: Side, m: Measure): Duel | null {
  let by: Duel['by'] = 'workout';
  let pairs = workouts.flatMap((w): Duel['pairs'] => {
    const a = valueOf(w, sideA, m),
      b = valueOf(w, sideB, m);
    return a === null || b === null ? [] : [{ id: w.id, name: w.name, a, b }];
  });
  if (!pairs.length) {
    by = 'route';
    const routes = new Map<string, { name: string; a: number[]; b: number[] }>();
    for (const w of workouts) {
      if (!w.route) continue;
      const key = routeKey(w.route),
        entry = routes.get(key) ?? { name: w.route.name, a: [], b: [] };
      const a = valueOf(w, sideA, m),
        b = valueOf(w, sideB, m);
      if (a !== null) entry.a.push(a);
      if (b !== null) entry.b.push(b);
      routes.set(key, entry);
    }
    pairs = [...routes].flatMap(([id, r]) =>
      r.a.length && r.b.length ? [{ id, name: r.name, a: mean(r.a), b: mean(r.b) }] : [],
    );
  }
  if (!pairs.length) return null;
  // Differences too small to be shown are ties.
  const tie = 0.5 * 10 ** -m.digits,
    sign = m.higherIsBetter ? -1 : 1;
  const differences = pairs.map((p) => p.a - p.b);
  const difference = mean(differences),
    n = pairs.length;
  const half =
    n > 1
      ? (T[n - 2] ?? 1.98) *
        Math.sqrt(differences.reduce((s, d) => s + (d - difference) ** 2, 0) / (n - 1) / n)
      : null;
  const range: Duel['range'] = half === null ? null : [difference - half, difference + half];
  const clear = range && (range[0] > 0 || range[1] < 0) && Math.abs(difference) >= tie;
  return {
    by,
    pairs,
    a: mean(pairs.map((p) => p.a)),
    b: mean(pairs.map((p) => p.b)),
    winsA: differences.filter((d) => d * sign < -tie).length,
    winsB: differences.filter((d) => d * sign > tie).length,
    difference,
    range,
    verdict: n < ENOUGH ? 'early' : !clear ? 'even' : difference * sign < 0 ? 'a' : 'b',
  };
}

/** Average difference from the other devices worn on the same workouts. */
export function againstOthers(
  workouts: Workout[],
  model: string,
  m: Measure,
): { difference: number; workouts: number } | null {
  const gaps = workouts.flatMap((w) => {
    const mine = valueOf(w, { model, mode: null }, m);
    const others = [...new Set(w.scores.map((r) => r.model.toLowerCase()))]
      .filter((o) => o !== model.toLowerCase())
      .map((o) => valueOf(w, { model: o, mode: null }, m))
      .filter((v): v is number => v !== null);
    return mine === null || !others.length ? [] : [mine - mean(others)];
  });
  return gaps.length ? { difference: mean(gaps), workouts: gaps.length } : null;
}

export interface Moment {
  id: string;
  name: string;
  start: number;
  value: number;
  firmware: string | null;
  modes: string[];
}

/** One measure over time for a device, oldest first. */
export function history(workouts: Workout[], model: string, m: Measure): Moment[] {
  return workouts
    .flatMap((w): Moment[] => {
      const mine = w.scores.filter((r) => same(r.model, model) && m.of(r) !== null);
      const value = valueOf(w, { model, mode: null }, m);
      return value === null
        ? []
        : [
            {
              id: w.id,
              name: w.name,
              start: w.start,
              value,
              firmware: mine.find((r) => r.firmware)?.firmware ?? null,
              modes: [...new Set(mine.map((r) => r.mode).filter(Boolean))],
            },
          ];
    })
    .sort((a, b) => a.start - b.start);
}

export interface Version {
  firmware: string | null;
  from: number;
  moments: Moment[];
  average: number;
}

/** Workouts in a row on the same software. A file without a version is assumed unchanged. */
export function versions(moments: Moment[]): Version[] {
  const out: Version[] = [];
  for (const m of moments) {
    const last = out[out.length - 1];
    if (last && (m.firmware === null || last.firmware === null || m.firmware === last.firmware)) {
      last.moments.push(m);
      last.firmware ??= m.firmware;
    } else out.push({ firmware: m.firmware, from: m.start, moments: [m], average: 0 });
  }
  return out.map((v) => ({ ...v, average: mean(v.moments.map((m) => m.value)) }));
}
