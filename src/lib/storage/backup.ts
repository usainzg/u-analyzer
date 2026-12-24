// Packs every workout into one backup file, and restores it.
import { readConclusions, type Conclusions } from '../sharing/conclusions';
import { readPlaces, type Place } from '../gps/places';
import type { SensorNames } from '../reading/sensors';
import { loadWorkout, packWorkout, saveWorkout, unpackWorkout, type Workout } from './workouts';

/** One workout per line after the header, so a large backup never has to fit in memory as one text. */
const HEADER = '{"format":"u-analyzer-backup","version":1';
export const isBackup = (start: string) => start.startsWith('{"format":"u-analyzer-backup"');

export async function packAll(
  ids: string[],
  names: SensorNames,
  load = loadWorkout,
  places: Place[] = [],
  conclusions: Conclusions = {},
): Promise<{ file: Blob; saved: Record<string, number> }> {
  const parts: Blob[] = [
    new Blob([
      `${HEADER},"sensorNames":${JSON.stringify(names)},"places":${JSON.stringify(places)},"conclusions":${JSON.stringify(conclusions)}}\n`,
    ]),
  ];
  const saved: Record<string, number> = {};
  for (const id of ids) {
    const w = await load(id);
    if (!w) continue;
    parts.push(new Blob([await packWorkout(w), '\n']));
    saved[id] = w.savedAt;
  }
  return { file: new Blob(parts, { type: 'application/json' }), saved };
}

async function* lines(file: Blob): AsyncGenerator<string> {
  const reader = file.stream().getReader();
  const decoder = new TextDecoder();
  let pieces: string[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    const text = done ? decoder.decode() : decoder.decode(value, { stream: true });
    const split = text.split('\n');
    pieces.push(split[0]);
    for (const next of split.slice(1)) {
      yield pieces.join('');
      pieces = [next];
    }
    if (done) break;
  }
  if (pieces.join('').trim()) yield pieces.join('');
}

export interface Restored {
  added: number;
  updated: number;
  kept: number;
  damaged: number;
  names: SensorNames;
  places: Place[];
  conclusions: Conclusions;
  saved: Record<string, number>;
}

/** Adds what is missing and replaces only older copies, so restoring can never undo newer work. */
export async function restoreAll(
  file: Blob,
  load = loadWorkout,
  save: (w: Workout) => Promise<unknown> = saveWorkout,
): Promise<Restored> {
  const out: Restored = {
    added: 0,
    updated: 0,
    kept: 0,
    damaged: 0,
    names: {},
    places: [],
    conclusions: {},
    saved: {},
  };
  let first = true;
  for await (const line of lines(file)) {
    if (first) {
      first = false;
      let head: { version?: unknown; sensorNames?: unknown; places?: unknown; conclusions?: unknown };
      try {
        head = JSON.parse(line);
      } catch {
        throw new Error('This backup is damaged.');
      }
      if (head.version !== 1) throw new Error('This backup was made by a newer version of u-analyzer.');
      out.places = readPlaces(head.places);
      out.conclusions = readConclusions(head.conclusions);
      if (head.sensorNames && typeof head.sensorNames === 'object') {
        out.names = Object.fromEntries(
          Object.entries(head.sensorNames).filter((e): e is [string, string] => typeof e[1] === 'string'),
        );
      }
      continue;
    }
    if (!line.trim()) continue;
    let w: Workout;
    try {
      w = unpackWorkout(line, true);
    } catch {
      out.damaged++;
      continue;
    }
    const mine = await load(w.id);
    if (mine && mine.savedAt >= w.savedAt) {
      out.kept++;
      continue;
    }
    await save(w);
    out.saved[w.id] = w.savedAt;
    if (mine) out.updated++;
    else out.added++;
  }
  return out;
}

const KEY = 'u-analyzer.backedUp';

/** When each workout was last saved at the time it was backed up. */
export function loadBackedUp(): Record<string, number> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return v && typeof v === 'object' ? (v as Record<string, number>) : {};
  } catch {
    return {};
  }
}
export function saveBackedUp(v: Record<string, number>) {
  try {
    localStorage.setItem(KEY, JSON.stringify(v));
  } catch {
    /* Only the reminder is lost. */
  }
}
