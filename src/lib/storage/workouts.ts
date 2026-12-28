// Saves and loads workouts in the browser, and packs one into a file.
import { readClaim } from '../measuring/battery';
import { NO_NOTES, readNotes, readWear, type TestNotes } from '../measuring/conditions';
import { cleanMarks } from '../measuring/usage';
import { readPlaces, type Place } from '../gps/places';
import { MAX_TRACKS } from '../shared/palette';
import type { LatLon } from '../gps/gps';
import { MAX_ROUTE_POINTS, validPoint, type Route } from '../gps/route';
import { addSection, KINDS, type Section, type Surroundings } from '../gps/sections';
import { RESULTS_VERSION, type DeviceResult } from '../measuring/results';
import { CHANNELS, type Track } from '../shared/types';

export type TrackSettings = Pick<
  Track,
  | 'name'
  | 'slot'
  | 'offset'
  | 'hidden'
  | 'leftOnly'
  | 'model'
  | 'mode'
  | 'batteryStart'
  | 'batteryEnd'
  | 'batteryClaim'
  | 'usage'
  | 'wear'
>;
export interface SavedFile {
  fileName: string;
  data: Blob;
  settings: TrackSettings;
}
export interface Workout {
  id: string;
  name: string;
  /** Unix milliseconds. */
  savedAt: number;
  /** Unix seconds at which the recording began. */
  start: number;
  smoothing: number;
  files: SavedFile[];
  /** These are missing from workouts saved before they existed. */
  route?: Route | null;
  sections?: Section[];
  lapLine?: LatLon | null;
  /** Worked out when saving, so the scoreboard need not read every file again. */
  scores?: DeviceResult[];
  /** Version of the calculations behind the scores. */
  measured?: number;
  /** Colour slot of the device chosen as heart rate reference. */
  heartSlot?: number | null;
  /** The same for pace and speed. */
  speedSlot?: number | null;
  /** How the test was done. */
  notes?: TestNotes;
}
export type WorkoutSummary = Pick<Workout, 'id' | 'name' | 'savedAt' | 'start'> & {
  scores: DeviceResult[];
  route: Route | null;
  devices: string[];
  /** Models of the devices chosen as reference by hand. */
  heartDevice: string | null;
  speedDevice: string | null;
  /** Its results come from an older version of the calculations. */
  outdated: boolean;
};

/** Original files are stored, not the parsed data, so later improvements to the readers apply to old workouts. */
export function toWorkout(
  id: string,
  name: string,
  smoothing: number,
  tracks: Track[],
  {
    route = null,
    sections = [],
    lapLine = null,
    heartSlot = null,
    speedSlot = null,
    notes = NO_NOTES,
  }: Pick<Workout, 'route' | 'sections' | 'lapLine' | 'heartSlot' | 'speedSlot' | 'notes'> = {},
): Workout {
  return {
    id,
    name,
    smoothing,
    route,
    sections,
    lapLine,
    heartSlot,
    speedSlot,
    notes,
    savedAt: Date.now(),
    start: Math.min(...tracks.map((t) => t.time[0] + t.offset)),
    files: tracks.map((t) => ({
      fileName: t.fileName,
      data: t.source,
      settings: {
        name: t.name,
        slot: t.slot,
        offset: t.offset,
        hidden: t.hidden,
        leftOnly: t.leftOnly,
        model: t.model,
        mode: t.mode,
        batteryStart: t.batteryStart ?? null,
        batteryEnd: t.batteryEnd ?? null,
        ...(t.batteryClaim && { batteryClaim: t.batteryClaim }),
        ...(t.usage && { usage: t.usage }),
        ...(t.wear && { wear: t.wear }),
      },
    })),
  };
}

// ---- Browser storage ----

let opening: Promise<IDBDatabase> | undefined;

function database(): Promise<IDBDatabase> {
  opening ??= new Promise((resolve, reject) => {
    // Named after the app's first title. Changing it would lose what people have saved.
    const request = indexedDB.open('plumbline', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('workouts', { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      opening = undefined;
      reject(request.error);
    };
  });
  return opening;
}

async function run<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('workouts', mode);
    const request = action(transaction.objectStore('workouts'));
    // Finishes sooner, which matters when the page is being closed.
    transaction.commit?.();
    // Wait for the whole transaction: a full disk fails after the request itself succeeds.
    transaction.oncomplete = () => resolve(request.result);
    transaction.onerror = transaction.onabort = () => reject(transaction.error ?? request.error);
  });
}

export const saveWorkout = (w: Workout) => run('readwrite', (s) => s.put(w));
export const loadWorkout = (id: string) =>
  run('readonly', (s) => s.get(id) as IDBRequest<Workout | undefined>);
export const deleteWorkout = (id: string) => run('readwrite', (s) => s.delete(id));
/** Stores new results only if the workout has not been changed in the meantime. */
export async function saveResults(id: string, savedAt: number, scores: DeviceResult[]): Promise<void> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('workouts', 'readwrite');
    const store = transaction.objectStore('workouts');
    const request = store.get(id) as IDBRequest<Workout | undefined>;
    request.onsuccess = () => {
      if (request.result?.savedAt === savedAt)
        store.put({ ...request.result, scores, measured: RESULTS_VERSION });
    };
    transaction.oncomplete = () => resolve();
    transaction.onerror = transaction.onabort = () => reject(transaction.error);
  });
}
/** Everything the user can change about a workout, to tell whether there is anything new to save. */
export const signature = (w: Workout) =>
  JSON.stringify([
    w.name,
    w.smoothing,
    w.route ?? null,
    w.sections ?? [],
    w.lapLine ?? null,
    w.heartSlot ?? null,
    w.speedSlot ?? null,
    w.notes ?? NO_NOTES,
    w.files.map((f) => [f.fileName, f.data.size, f.settings]),
  ]);
function modelAt(files: SavedFile[], scores: DeviceResult[] | undefined, slot: number | null | undefined) {
  const file = files.findIndex((f) => f.settings.slot === slot);
  return file < 0 ? null : (scores?.[file]?.model ?? files[file].settings.name);
}

export async function listWorkouts(): Promise<WorkoutSummary[]> {
  const all = await run('readonly', (s) => s.getAll() as IDBRequest<Workout[]>);
  return all
    .map(({ id, name, savedAt, start, files, scores, route, measured, heartSlot, speedSlot }) => ({
      id,
      name,
      savedAt,
      start,
      outdated: measured !== RESULTS_VERSION,
      scores: measured === RESULTS_VERSION ? (scores ?? []) : [],
      route: route ?? null,
      devices: files.map((f) => f.settings.name),
      heartDevice: modelAt(files, scores, heartSlot),
      speedDevice: modelAt(files, scores, speedSlot),
    }))
    .sort((a, b) => b.start - a.start);
}

// ---- One-file backup, for moving a workout to another browser or person ----

const FORMAT = 'u-analyzer-workout';
/** The second was written before the app was renamed. */
const FORMATS = [FORMAT, 'plumbline-workout'];

function base64(bytes: Uint8Array): string {
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}

export async function packWorkout(w: Workout, places: Place[] = []): Promise<string> {
  const files = await Promise.all(
    w.files.map(async (f) => ({
      fileName: f.fileName,
      settings: f.settings,
      data: base64(new Uint8Array(await f.data.arrayBuffer())),
    })),
  );
  return JSON.stringify({
    format: FORMAT,
    version: 1,
    id: w.id,
    savedAt: w.savedAt,
    name: w.name,
    start: w.start,
    smoothing: w.smoothing,
    route: w.route ?? null,
    sections: w.sections ?? [],
    lapLine: w.lapLine ?? null,
    heartSlot: w.heartSlot ?? null,
    speedSlot: w.speedSlot ?? null,
    notes: w.notes ?? NO_NOTES,
    ...(places.length && { places }),
    files,
  });
}

const text = (v: unknown, fallback: string) =>
  typeof v === 'string' && v.trim() ? v.slice(0, 200) : fallback;
const whole = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : 0);

function readRouteField(v: unknown): Route | null {
  const r = v as { name?: unknown; points?: unknown } | null;
  if (!r || !Array.isArray(r.points)) return null;
  const points = r.points.slice(0, MAX_ROUTE_POINTS).filter(validPoint);
  if (points.length < 2) return null;
  const { elevations } = v as { elevations?: unknown };
  const heights =
    Array.isArray(elevations) &&
    elevations.length === r.points.length &&
    points.length === r.points.length &&
    elevations.every((h) => typeof h === 'number' && Number.isFinite(h));
  return { name: text(r.name, 'Route'), points, ...(heights && { elevations: elevations as number[] }) };
}

function readSections(v: unknown): Section[] {
  let out: Section[] = [];
  for (const s of (Array.isArray(v) ? v.slice(0, 500) : []) as Record<string, unknown>[]) {
    const from = whole(s?.from),
      to = whole(s?.to);
    if (KINDS.includes(s?.kind as Surroundings) && to > from)
      out = addSection(out, { id: crypto.randomUUID(), kind: s.kind as Surroundings, from, to });
  }
  return out;
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const level = (v: unknown) => (typeof v === 'number' && v >= 0 && v <= 100 ? v : null);

/**
 * Backups may come from someone else, so every field is checked rather than trusted.
 * Only a full backup keeps the identity of its workouts; a single one is always added as new.
 */
export function unpackWorkout(source: string, keepIdentity = false): Workout {
  const bad = () => new Error('This is not a u-analyzer workout file, or it is damaged.');
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(source);
  } catch {
    throw bad();
  }
  if (!FORMATS.includes(raw?.format as string) || !Array.isArray(raw.files) || !raw.files.length) throw bad();
  if (raw.version !== 1) throw new Error('This workout was saved by a newer version of u-analyzer.');
  const slots = new Set<number>();
  const files = raw.files.slice(0, MAX_TRACKS).map((f: Record<string, unknown>): SavedFile => {
    if (typeof f?.data !== 'string') throw bad();
    let data: Blob;
    try {
      data = new Blob([Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0))]);
    } catch {
      throw bad();
    }
    const s = (f.settings ?? {}) as Record<string, unknown>;
    let slot = whole(s.slot);
    if (slot < 0 || slot >= MAX_TRACKS || slots.has(slot)) for (slot = 0; slots.has(slot);) slot++;
    slots.add(slot);
    const fileName = text(f.fileName, 'recording');
    return {
      fileName,
      data,
      settings: {
        name: text(s.name, fileName),
        slot,
        offset: whole(s.offset),
        leftOnly: s.leftOnly === true,
        model: text(s.model, ''),
        mode: text(s.mode, ''),
        batteryStart: level(s.batteryStart),
        batteryEnd: level(s.batteryEnd),
        ...(readClaim(s.batteryClaim) && { batteryClaim: readClaim(s.batteryClaim) }),
        ...(Array.isArray(s.usage) && {
          usage: cleanMarks(s.usage.filter((m): m is string => typeof m === 'string')),
        }),
        ...(readWear(s.wear) && { wear: readWear(s.wear) }),
        hidden: [...CHANNELS, 'map' as const].filter((c) => Array.isArray(s.hidden) && s.hidden.includes(c)),
      },
    };
  });
  return {
    id: keepIdentity && typeof raw.id === 'string' && UUID.test(raw.id) ? raw.id : crypto.randomUUID(),
    name: text(raw.name, 'Imported workout'),
    savedAt: keepIdentity && whole(raw.savedAt) > 0 ? Math.min(Date.now(), whole(raw.savedAt)) : Date.now(),
    start: whole(raw.start),
    smoothing: Math.min(60, Math.max(0, whole(raw.smoothing))),
    files,
    route: readRouteField(raw.route),
    sections: readSections(raw.sections),
    lapLine: validPoint(raw.lapLine) ? raw.lapLine : null,
    heartSlot: typeof raw.heartSlot === 'number' && slots.has(raw.heartSlot) ? raw.heartSlot : null,
    speedSlot: typeof raw.speedSlot === 'number' && slots.has(raw.speedSlot) ? raw.speedSlot : null,
    notes: readNotes(raw.notes),
  };
}

/** Key places that came with a workout file. */
export const packedPlaces = (source: string) =>
  readPlaces((JSON.parse(source) as { places?: unknown }).places);

export const isPacked = (start: string) =>
  FORMATS.some((f) => start.trimStart().startsWith(`{"format":"${f}"`));
