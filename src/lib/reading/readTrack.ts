// Turns a file into a device in the workout, with its name and settings.
import { parseFile } from './parseFile';
import type { Track } from '../shared/types';
import type { TrackSettings } from '../storage/workouts';

/** COROS and Garmin name their downloads with a long number, which says nothing about the device. */
export function nameFor(fileName: string, device: string | null): string {
  const name = fileName.replace(/\.gz$/i, '').replace(/\.(fit|tcx|gpx|xml)$/i, '');
  return device && /^(activity_)?\d{6,}(_activity)?([ _-]?\(?\d{1,2}\)?)?$/i.test(name) ? device : name;
}

/** Two devices of the same model still need telling apart. */
export function unlike(name: string, taken: string[]): string {
  let n = 1,
    out = name;
  while (taken.includes(out)) out = `${name} (${++n})`;
  return out;
}

export async function readTrack(source: Blob, fileName: string, settings?: TrackSettings): Promise<Track> {
  const recording = await parseFile(source);
  return {
    ...recording,
    id: crypto.randomUUID(),
    fileName,
    source,
    name: nameFor(fileName, recording.device),
    slot: -1,
    offset: 0,
    hidden: [],
    leftOnly: false,
    ...settings,
    // Missing from workouts saved before the scoreboard existed.
    model: settings?.model ?? '',
    mode: settings?.mode ?? '',
  };
}
