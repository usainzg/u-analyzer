// Averages for each device over all workouts.
import type { Span } from '../timing/analysis';
import { hasGps } from '../gps/gps';
import { follow, type Route } from '../gps/route';
import { KINDS, score, type Section, type Surroundings } from '../gps/sections';
import type { Track } from '../shared/types';

export type Place = Surroundings | 'all';
export interface PlaceScore {
  median: number;
  p95: number;
  /** Share of the time without signal, 0 to 1. */ lost: number;
}
/** One device's result in one workout. */
export interface Score {
  /** Position of its file in the workout. */
  file: number;
  model: string;
  mode: string;
  places: Partial<Record<Place, PlaceScore>>;
}

export const modelOf = (t: Track) => t.model.trim() || t.device || t.name;

/**
 * Only a known route gives a score. Judged against another device, a result would depend on which
 * device was picked, so it could not be combined with other workouts.
 */
export function scoreWorkout(tracks: Track[], route: Route | null, sections: Section[]): Score[] {
  if (!route) return [];
  return tracks.flatMap((track, file) => {
    if (!hasGps(track)) return [];
    const values = follow(route, track).map((m) => m && m.distance);
    const places: Score['places'] = {};
    const add = (place: Place, spans: Span[]) => {
      const { errors, lost } = score(track, values, spans);
      const seconds = spans.reduce((n, [a, b]) => n + b - a, 0);
      if (errors && seconds)
        places[place] = { median: errors.median, p95: errors.p95, lost: Math.min(1, lost / seconds) };
    };
    // From a device's own first fix to its last: a late start is not a signal fault here.
    const on = track.time.filter((_, i) => track.positions[i]).map((t) => t + track.offset);
    const own: Span = [on[0], on[on.length - 1]];
    add('all', [own]);
    for (const kind of KINDS) {
      add(
        kind,
        sections
          .filter((s) => s.kind === kind)
          .map((s): Span => [Math.max(s.from, own[0]), Math.min(s.to, own[1])])
          .filter(([a, b]) => b > a),
      );
    }
    return places.all ? [{ file, model: modelOf(track), mode: track.mode.trim(), places }] : [];
  });
}

export interface Standing {
  model: string;
  mode: string;
  workouts: number;
  /** Averages over workouts, each counting the same however long it was. */
  median: number;
  p95: number;
  lost: number;
  best: number;
  worst: number;
  /** Average metres better (negative) or worse than the other devices on the same workouts. */
  againstOthers: number | null;
}

const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;

export function standings(workouts: Score[][], place: Place): Standing[] {
  const groups = new Map<string, { model: string; mode: string; perWorkout: PlaceScore[]; gaps: number[] }>();
  for (const scores of workouts) {
    // The same model worn twice in one workout counts as one result.
    const here = new Map<string, { model: string; mode: string; results: PlaceScore[] }>();
    for (const s of scores) {
      const result = s.places[place];
      if (!result) continue;
      const key = JSON.stringify([s.model.toLowerCase(), s.mode.toLowerCase()]);
      const entry = here.get(key) ?? { model: s.model, mode: s.mode, results: [] };
      entry.results.push(result);
      here.set(key, entry);
    }
    const averaged = [...here].map(([key, e]) => ({
      key,
      ...e,
      result: {
        median: mean(e.results.map((r) => r.median)),
        p95: mean(e.results.map((r) => r.p95)),
        lost: mean(e.results.map((r) => r.lost)),
      },
    }));
    for (const e of averaged) {
      const group = groups.get(e.key) ?? { model: e.model, mode: e.mode, perWorkout: [], gaps: [] };
      group.perWorkout.push(e.result);
      const others = averaged.filter((o) => o !== e).map((o) => o.result.median);
      if (others.length) group.gaps.push(e.result.median - mean(others));
      groups.set(e.key, group);
    }
  }
  return [...groups.values()]
    .map(({ model, mode, perWorkout, gaps }) => {
      const medians = perWorkout.map((r) => r.median);
      return {
        model,
        mode,
        workouts: perWorkout.length,
        median: mean(medians),
        p95: mean(perWorkout.map((r) => r.p95)),
        lost: mean(perWorkout.map((r) => r.lost)),
        best: Math.min(...medians),
        worst: Math.max(...medians),
        againstOthers: gaps.length ? mean(gaps) : null,
      };
    })
    .sort((a, b) => a.median - b.median);
}
