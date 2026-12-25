// Runs every measurement for a workout. The results are saved with it.
import { middleOf } from '../shared/numbers';
import type { Wear } from './conditions';
import { batteryFlat, batteryResult, type BatteryResult } from './battery';
import { elevationResult, revisits, sharedSpan, type ElevationResult } from './elevation';
import { hasGps, type LatLon } from '../gps/gps';
import { heartReference, heartResult, heartSensor, type HeartResult } from './heart';
import { paceReference, paceResult, speedSensor, type PaceResult } from './pace';
import type { GpsScore } from '../gps/gpsScore';
import { remember } from '../shared/remember';
import type { Route } from '../gps/route';
import { lapsOf, routeResult, type RouteResult } from '../gps/routeResult';
import { modelOf, scoreWorkout, type Score } from '../comparing/scoreboard';
import type { Section } from '../gps/sections';
import type { Track } from '../shared/types';
import { marksOf } from './usage';

/** Raise this whenever a calculation changes: saved workouts are then worked out again. */
export const RESULTS_VERSION = 9;

/** Everything measured about one device in one workout. A part is null when it could not be measured. */
export interface DeviceResult extends Score {
  firmware: string | null;
  /** Typical accuracy the device itself claims, in metres. */
  claimed: number | null;
  route: RouteResult | null;
  /** Added when shown, because it depends on the chosen weights and on other workouts. */
  gps?: GpsScore | null;
  elevation: ElevationResult | null;
  heart: HeartResult | null;
  pace?: PaceResult | null;
  battery: BatteryResult | null;
  /** Hours recorded without a visible drop, for adding workouts together. */
  batteryFlat?: number | null;
  /** Hours the maker promises, if typed in, so other workouts with this device can use it. */
  batteryClaim?: number;
  /** What was switched on, which changes how long a battery lasts. */
  usage?: string[];
  wear?: Wear | null;
}

export interface Setup {
  route: Route | null;
  sections: Section[];
  lapLine: LatLon | null;
  heartSlot: number | null;
  speedSlot: number | null;
}

const middle = (v: number[]) => (v.length ? middleOf(v) : null);

type GpsResult = Pick<DeviceResult, 'file' | 'model' | 'mode' | 'places' | 'route' | 'claimed'>;

export function measureGps(
  tracks: Track[],
  { route, sections, lapLine }: Pick<Setup, 'route' | 'sections' | 'lapLine'>,
): GpsResult[] {
  const scores = new Map(scoreWorkout(tracks, route, sections).map((s) => [s.file, s]));
  // One device times the laps, so all are judged on the same ones.
  const timer = tracks.find(hasGps);
  const laps = route && timer ? lapsOf(timer, lapLine) : null;
  return tracks.map((track, file) => ({
    ...(scores.get(file) ?? { file, model: modelOf(track), mode: track.mode.trim(), places: {} }),
    route: route && scores.has(file) ? routeResult(route, track, laps) : null,
    claimed: middle((track.accuracy ?? []).filter((v): v is number => v !== null)),
  }));
}

export function measureElevation(tracks: Track[], route: Route | null): Map<Track, ElevationResult> {
  const able = tracks.filter((t) => t.channels.elevation);
  const span = sharedSpan(able);
  if (!span) return new Map();
  // One device says when a place is passed again, so all are judged at the same moments.
  const guide = tracks.find(hasGps);
  const again = guide ? remember(guide.positions, 'revisits', [guide.offset], () => revisits(guide)) : [];
  return new Map(
    able.flatMap((t) => {
      const found = remember(
        t.positions,
        'elevation',
        [t.offset, ...span, again, route?.points, route?.elevations],
        () => elevationResult(t, span, again, route),
      );
      return found ? [[t, found] as const] : [];
    }),
  );
}

export function measureHeart(
  tracks: Track[],
  slot: number | null,
): { reference: Track | null; results: Map<Track, HeartResult> } {
  const reference = heartReference(tracks, slot);
  if (!reference) return { reference, results: new Map() };
  const others = tracks.filter((t) => t !== reference && t.channels.heartRate);
  return {
    reference,
    results: new Map(
      others.flatMap((t) => {
        const on = [
          t.offset,
          reference.positions,
          reference.offset,
          ...tracks.flatMap((x) => [x.positions, x.offset]),
        ];
        const found = remember(t.positions, 'heart', on, () => heartResult(reference, t, tracks));
        return found ? [[t, found] as const] : [];
      }),
    ),
  };
}

export function measurePace(
  tracks: Track[],
  slot: number | null,
): { reference: Track | null; results: Map<Track, PaceResult> } {
  const reference = paceReference(tracks, slot);
  return {
    reference,
    results: new Map(
      tracks
        .filter((t) => t.channels.speed)
        .flatMap((t) => {
          const found = remember(
            t.positions,
            'pace',
            [t.channels.speed, t.offset, reference?.positions, reference?.offset],
            () => paceResult(t, reference),
          );
          return found ? [[t, found] as const] : [];
        }),
    ),
  };
}

export function measureWorkout(tracks: Track[], setup: Setup): DeviceResult[] {
  const gps = measureGps(tracks, setup);
  const elevation = measureElevation(tracks, setup.route);
  const heart = measureHeart(tracks, setup.heartSlot).results;
  const pace = measurePace(tracks, setup.speedSlot).results;
  return tracks.map((track, file) => ({
    ...gps[file],
    firmware: track.firmware ?? null,
    elevation: elevation.get(track) ?? null,
    // A paired strap's result belongs to the strap, not to the device that recorded it.
    heart: heartSensor(track) ? null : (heart.get(track) ?? null),
    pace: speedSensor(track) ? null : (pace.get(track) ?? null),
    battery: batteryResult(track),
    batteryFlat: batteryFlat(track),
    ...(track.batteryClaim && { batteryClaim: track.batteryClaim }),
    usage: marksOf(track),
    wear: track.wear ?? null,
  }));
}
