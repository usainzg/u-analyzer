import { parseFile } from './parseFile';
import type { Track } from './types';
import type { TrackSettings } from './workouts';

export async function readTrack(source: Blob, fileName: string, settings?: TrackSettings): Promise<Track> {
  const recording = await parseFile(source);
  return {
    ...recording, id: crypto.randomUUID(), fileName, source,
    name: fileName.replace(/\.gz$/i, '').replace(/\.(fit|tcx|gpx|xml)$/i, ''),
    slot: -1, offset: 0, hidden: [], leftOnly: false,
    ...settings,
    // Missing from workouts saved before the scoreboard existed.
    model: settings?.model ?? '', mode: settings?.mode ?? '',
  };
}
