import { batteryResult, type BatteryResult } from './battery';
import { elevationResult, revisits, sharedSpan, type ElevationResult } from './elevation';
import { hasGps, type LatLon } from './gps';
import { heartReference, heartResult, heartSensor, type HeartResult } from './heart';
import type { Route } from './route';
import { modelOf, scoreWorkout, type Score } from './scoreboard';
import type { Section } from './sections';
import type { Track } from './types';

/** Raise this whenever a calculation changes: saved workouts are then worked out again. */
export const RESULTS_VERSION = 1;

/** Everything measured about one device in one workout. A part is null when it could not be measured. */
export interface DeviceResult extends Score {
  firmware: string | null;
  /** Typical accuracy the device itself claims, in metres. */
  claimed: number | null;
  elevation: ElevationResult | null;
  heart: HeartResult | null;
  battery: BatteryResult | null;
}

export interface Setup { route: Route | null; sections: Section[]; lapLine: LatLon | null; heartSlot: number | null }

/** Typing a name must not repeat slow work, so results are kept until something they depend on changes. */
const kept = new WeakMap<object, Map<string, { on: unknown[]; value: unknown }>>();
export function remember<T>(owner: object, name: string, on: unknown[], work: () => T): T {
  let mine = kept.get(owner);
  if (!mine) kept.set(owner, mine = new Map());
  const old = mine.get(name);
  if (old && old.on.length === on.length && old.on.every((v, i) => v === on[i])) return old.value as T;
  const value = work();
  mine.set(name, { on, value });
  return value;
}

const middle = (v: number[]) => (v.length ? [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)] : null);

export function measureElevation(tracks: Track[], route: Route | null): Map<Track, ElevationResult> {
  const able = tracks.filter((t) => t.channels.elevation);
  const span = sharedSpan(able);
  if (!span) return new Map();
  // One device says when a place is passed again, so all are judged at the same moments.
  const guide = tracks.find(hasGps);
  const again = guide ? remember(guide.positions, 'revisits', [guide.offset], () => revisits(guide)) : [];
  return new Map(able.flatMap((t) => {
    const found = remember(t.positions, 'elevation', [t.offset, ...span, again, route?.points, route?.elevations], () => elevationResult(t, span, again, route));
    return found ? [[t, found] as const] : [];
  }));
}

export function measureHeart(tracks: Track[], slot: number | null): { reference: Track | null; results: Map<Track, HeartResult> } {
  const reference = heartReference(tracks, slot);
  if (!reference) return { reference, results: new Map() };
  const others = tracks.filter((t) => t !== reference && t.channels.heartRate);
  return {
    reference,
    results: new Map(others.flatMap((t) => {
      const on = [t.offset, reference.positions, reference.offset, ...tracks.flatMap((x) => [x.positions, x.offset])];
      const found = remember(t.positions, 'heart', on, () => heartResult(reference, t, tracks));
      return found ? [[t, found] as const] : [];
    })),
  };
}

export function measureWorkout(tracks: Track[], { route, sections, heartSlot }: Setup): DeviceResult[] {
  const scores = new Map(scoreWorkout(tracks, route, sections).map((s) => [s.file, s]));
  const elevation = measureElevation(tracks, route);
  const heart = measureHeart(tracks, heartSlot).results;
  return tracks.map((track, file) => ({
    ...(scores.get(file) ?? { file, model: modelOf(track), mode: track.mode.trim(), places: {} }),
    firmware: track.firmware ?? null,
    claimed: middle((track.accuracy ?? []).filter((v): v is number => v !== null)),
    elevation: elevation.get(track) ?? null,
    // A paired strap's result belongs to the strap, not to the device that recorded it.
    heart: heartSensor(track) ? null : heart.get(track) ?? null,
    battery: batteryResult(track),
  }));
}
