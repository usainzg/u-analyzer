// Where devices were worn, the test checklist, and how fair a comparison is.
import { pausedDuring } from '../timing/pauses';
import { readVerdicts } from '../gps/places';
import { isSide, type Side, type Workout } from '../comparing/duel';
import { hasGps } from '../gps/gps';
import { SURROUNDINGS, type Surroundings } from '../gps/sections';
import type { Track } from '../shared/types';

export const WORN = {
  left: 'Left wrist',
  right: 'Right wrist',
  arm: 'Upper arm',
  hand: 'Held in the hand',
  bars: 'Handlebar',
  pack: 'Pocket or pack',
  other: 'Somewhere else',
} as const;
export type Worn = keyof typeof WORN;
/** Which of several devices on one wrist. */
export const SPOTS = { hand: 'Nearer the hand', elbow: 'Nearer the elbow' } as const;
export type Spot = keyof typeof SPOTS;
export interface Wear {
  on: Worn;
  spot: Spot | null;
}

export const isWrist = (w: Wear | null | undefined): boolean => w?.on === 'left' || w?.on === 'right';
export const wearName = (w: Wear | null | undefined) =>
  w ? `${WORN[w.on]}${w.spot && isWrist(w) ? `, ${SPOTS[w.spot].toLowerCase()}` : ''}` : 'Not set';

export function readWear(v: unknown): Wear | null {
  const w = v as Partial<Wear> | null;
  if (!w || typeof w !== 'object' || !Object.hasOwn(WORN, w.on ?? '')) return null;
  const wear: Wear = { on: w.on!, spot: Object.hasOwn(SPOTS, w.spot ?? '') ? w.spot! : null };
  return isWrist(wear) ? wear : { ...wear, spot: null };
}

/** Things to do before a test that the files cannot show. */
export const CHECKS = {
  synced: 'Every device was synced, so its satellite data was fresh',
  updated: 'Every device was on its latest software',
  waited: 'Waited for a GPS signal on every device before starting',
  profile: 'Same sport profile and recording every second on each device',
  pause: 'Auto-pause was off',
  route: 'No route was loaded, so no device could follow it instead of the satellites',
} as const;
export type Check = keyof typeof CHECKS;
export const CHECK_KEYS = Object.keys(CHECKS) as Check[];

export interface TestNotes {
  checks: Check[];
  note: string;
  /** What the person concluded at each key place, by its id. */ verdicts?: Record<string, string>;
}
export const NO_NOTES: TestNotes = { checks: [], note: '' };
export const MAX_NOTE = 1000;

export function readNotes(v: unknown): TestNotes {
  const n = v as { checks?: unknown; note?: unknown; verdicts?: unknown } | null;
  const verdicts = readVerdicts(n?.verdicts);
  return {
    checks: CHECK_KEYS.filter((k) => Array.isArray(n?.checks) && n.checks.includes(k)),
    note: typeof n?.note === 'string' ? n.note.slice(0, MAX_NOTE) : '',
    ...(Object.keys(verdicts).length > 0 && { verdicts }),
  };
}

export const listed = (names: string[]) =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;

/** Typical seconds between samples. */
export function interval(track: Track): number {
  const steps = track.time
    .slice(1)
    .map((t, i) => t - track.time[i])
    .sort((a, b) => a - b);
  return steps[Math.floor(steps.length / 2)] ?? 1;
}

const LATE = 60;

/** What makes this one workout an uneven comparison, from the files and from what the user noted. */
export function unevenness(tracks: Track[]): string[] {
  if (tracks.length < 2) return [];
  const out: string[] = [];
  for (const on of ['left', 'right'] as const) {
    const here = tracks.filter((t) => t.wear?.on === on);
    if (here.length > 1)
      out.push(
        `${listed(here.map((t) => t.name))} shared the ${WORN[on].toLowerCase()}. A few centimetres can change a GPS result, so trade their places next time, or give each its own wrist.`,
      );
  }
  const worn = tracks.filter((t) => t.wear);
  if (worn.some((t) => isWrist(t.wear)) && worn.some((t) => !isWrist(t.wear))) {
    out.push(
      `Not everything was on a wrist: ${listed(worn.filter((t) => !isWrist(t.wear)).map((t) => `${t.name} (${WORN[t.wear!.on].toLowerCase()})`))}. Part of any difference can come from where a device sat.`,
    );
  }
  const modes = new Map(
    tracks.filter((t) => t.mode.trim()).map((t) => [t.mode.trim().toLowerCase(), t.mode.trim()]),
  );
  if (modes.size > 1)
    out.push(`GPS modes differ (${listed([...modes.values()])}), so this compares modes as well as devices.`);
  const steps = tracks.map((t) => ({ t, s: interval(t) }));
  const slow = steps.filter(({ s }) => s > 1);
  if (slow.length && slow.length < tracks.length) {
    out.push(
      `${listed(slow.map(({ t, s }) => `${t.name} (every ${s} s)`))} recorded less often than the rest, which cuts corners off its track.`,
    );
  }
  const fixes = tracks
    .filter(hasGps)
    .map((t) => ({ t, at: t.time[t.positions.findIndex(Boolean)] + t.offset }));
  const first = Math.min(...fixes.map((f) => f.at));
  for (const f of fixes)
    if (f.at - first > LATE)
      out.push(
        `${f.t.name} got its first position ${Math.round((f.at - first) / 60)} min after the first device. Results start at each device's own first position.`,
      );
  const ends = tracks.map((t) => t.time[t.time.length - 1] + t.offset),
    last = Math.max(...ends);
  const early = tracks.flatMap((t, i) =>
    last - ends[i] > LATE ? [`${t.name} (${Math.round((last - ends[i]) / 60)} min)`] : [],
  );
  if (early.length)
    out.push(
      `${listed(early)} stopped before the last device, so the end of the workout was not tested on all.`,
    );
  const paused = tracks.map((t) => ({ t, s: pausedDuring(t, -Infinity, Infinity) }));
  const most = paused.filter(({ s }) => s > LATE);
  if (most.length && most.length < tracks.length)
    out.push(
      `${listed(most.map(({ t, s }) => `${t.name} (${Math.round(s / 60)} min)`))} paused while others kept recording. Pauses do not count as lost signal, but those devices were not tested standing still.`,
    );
  return out;
}

/** How evenly two devices traded places over the workouts they share. */
export interface Fairness {
  shared: number;
  /** Workouts with the first device on the left and the second on the right, and the reverse. */
  left: number;
  right: number;
  /** Workouts on one wrist, with the first device nearer the hand, and nearer the elbow. */
  hand: number;
  elbow: number;
  /** Workouts where it is not known where both were worn. */
  unknown: number;
  modes: string[];
  surroundings: Surroundings[];
}

export function fairness(workouts: Workout[], a: Side, b: Side): Fairness {
  const out: Fairness = {
    shared: 0,
    left: 0,
    right: 0,
    hand: 0,
    elbow: 0,
    unknown: 0,
    modes: [],
    surroundings: [],
  };
  const modes = new Map<string, string>(),
    places = new Set<Surroundings>();
  for (const w of workouts) {
    const mine = w.scores.find((r) => isSide(a, r)),
      other = w.scores.find((r) => r !== mine && isSide(b, r));
    if (!mine || !other) continue;
    out.shared++;
    for (const r of [mine, other]) {
      if (r.mode) modes.set(r.mode.toLowerCase(), r.mode);
      for (const kind of Object.keys(SURROUNDINGS) as Surroundings[]) if (r.places[kind]) places.add(kind);
    }
    const [x, y] = [mine.wear, other.wear];
    if (!x || !y) {
      out.unknown++;
      continue;
    }
    if (!isWrist(x) || !isWrist(y)) continue;
    if (x.on !== y.on) out[x.on === 'left' ? 'left' : 'right']++;
    else if (!x.spot || !y.spot || x.spot === y.spot) out.unknown++;
    else out[x.spot]++;
  }
  return { ...out, modes: [...modes.values()], surroundings: [...places] };
}

/** One more on either side is as even as an odd number of workouts can be. */
export const lopsided = (f: Fairness) => Math.abs(f.left - f.right) > 1 || Math.abs(f.hand - f.elbow) > 1;

/** Where to wear both next time so that places even out. */
export function nextPlaces(f: Fairness, sharedWrist: boolean): [Wear, Wear] {
  if (sharedWrist) {
    const spots: [Spot, Spot] = f.hand > f.elbow ? ['elbow', 'hand'] : ['hand', 'elbow'];
    return [
      { on: 'left', spot: spots[0] },
      { on: 'left', spot: spots[1] },
    ];
  }
  return f.left > f.right
    ? [
        { on: 'right', spot: null },
        { on: 'left', spot: null },
      ]
    : [
        { on: 'left', spot: null },
        { on: 'right', spot: null },
      ];
}
