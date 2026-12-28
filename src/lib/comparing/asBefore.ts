// Finds in earlier workouts how to set up this one: the same route, references and GPS modes.
import { hasGps, projector } from '../gps/gps';
import { routeKey } from '../gps/consistency';
import { followRoute, type Route } from '../gps/route';
import { heartReference } from '../measuring/heart';
import { paceReference } from '../measuring/pace';
import type { Setup } from '../measuring/results';
import { remember } from '../shared/remember';
import type { Track } from '../shared/types';
import type { WorkoutSummary } from '../storage/workouts';
import { modelOf } from './scoreboard';

/** A saved route fits when this share of the positions lies this many metres from it, or closer. */
const SHARE = 0.8,
  CLOSE = 50;

export interface AsBefore {
  route: Route | null;
  heart: Track | null;
  speed: Track | null;
  modes: { track: Track; mode: string }[];
}

/** Settings from earlier workouts for what is still open in this one, or null without any. Newest workouts first. */
export function asBefore(
  tracks: Track[],
  { route, heartSlot, speedSlot }: Pick<Setup, 'route' | 'heartSlot' | 'speedSlot'>,
  earlier: WorkoutSummary[],
): AsBefore | null {
  // With two of the same model there is no telling which is which.
  const models = tracks.map((t) => modelOf(t).toLowerCase()),
    only = (model: string) => models.filter((m) => m === model).length === 1;
  const named = (model: string | null) => {
    const key = model?.toLowerCase();
    return key !== undefined && only(key) ? tracks[models.indexOf(key)] : null;
  };
  const trusted = (channel: 'heartRate' | 'speed', model: (w: WorkoutSummary) => string | null) => {
    if (tracks.filter((t) => t.channels[channel]).length < 2) return null;
    for (const w of earlier) {
      const t = named(model(w));
      if (t?.channels[channel]) return t;
    }
    return null;
  };

  const found: AsBefore = {
    route: route ? null : knownRoute(tracks, earlier),
    heart: heartReference(tracks, heartSlot) ? null : trusted('heartRate', (w) => w.heartDevice),
    speed: paceReference(tracks, speedSlot) ? null : trusted('speed', (w) => w.speedDevice),
    modes: tracks.flatMap((track, i) => {
      if (track.mode.trim() || !only(models[i])) return [];
      const last = earlier.flatMap((w) => w.scores).find((s) => s.model.toLowerCase() === models[i]);
      return last?.mode ? [{ track, mode: last.mode }] : [];
    }),
  };
  return found.route || found.heart || found.speed || found.modes.length ? found : null;
}

/** The saved route this workout followed most closely. */
function knownRoute(tracks: Track[], earlier: WorkoutSummary[]): Route | null {
  const guide = tracks.find(hasGps);
  if (!guide) return null;
  const routes = [
    ...new Map(earlier.flatMap((w) => (w.route ? [[routeKey(w.route), w.route] as const] : []))).values(),
  ];
  return remember(
    guide.positions,
    'known route',
    routes.map((r) => r.points),
    () => {
      const fixes = guide.positions.filter((p) => p !== null);
      let best: { route: Route; apart: number } | null = null;
      for (const route of routes) {
        if (!passesNear(route, fixes[Math.floor(fixes.length / 2)])) continue;
        const near = followRoute(route, guide).flatMap((m) => (m && m.distance <= CLOSE ? [m.distance] : []));
        if (near.length < SHARE * fixes.length) continue;
        const apart = near.reduce((a, b) => a + b, 0) / near.length;
        if (!best || apart < best.apart) best = { route, apart };
      }
      return best?.route ?? null;
    },
  );
}

/** A quick look at one position, so routes elsewhere cost nothing. */
function passesNear({ points }: Route, place: [number, number]): boolean {
  const project = projector(place);
  const x = points.map((p) => project(p)[0]),
    y = points.map((p) => project(p)[1]);
  const around = (v: number[]) =>
    v.reduce((a, b) => Math.min(a, b), Infinity) < 200 &&
    v.reduce((a, b) => Math.max(a, b), -Infinity) > -200;
  return around(x) && around(y);
}
