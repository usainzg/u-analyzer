// Picks the main result of each topic for the Results card, and says what is needed for the missing ones.
import { hasGps } from '../gps/gps';
import type { Track } from '../shared/types';
import { batteryVerdict } from './battery';
import { heartReference } from './heart';
import { bestOf, MEASURES, type Group, type Measure } from './measures';
import { paceReference } from './pace';
import type { DeviceResult, Setup } from './results';

/** One line each. Where the first measure has no values, the next one is tried. */
const LINES = [
  ['score'],
  ['error'],
  ['counted', 'length'],
  ['height', 'drift'],
  ['heart5'],
  ['paceError', 'jitter'],
  ['battery'],
];

export interface OverviewLine {
  measure: Measure;
  values: (number | null)[];
  /** Positions of the devices that did best. */
  best: number[];
  /** Position of the device the others were judged against, or null. */
  reference: number | null;
}

/** A topic that could be measured after one more step. */
export interface Missing {
  group: Group;
  what: string;
}

export interface Overview {
  lines: OverviewLine[];
  missing: Missing[];
}

export function overview(
  tracks: Track[],
  results: DeviceResult[],
  setup: Pick<Setup, 'route' | 'heartSlot' | 'speedSlot'>,
): Overview {
  const heart = heartReference(tracks, setup.heartSlot),
    speed = paceReference(tracks, setup.speedSlot);
  const judge: Record<string, Track | null> = { heart5: heart, paceError: speed };

  const lines = LINES.flatMap((keys): OverviewLine[] => {
    for (const key of keys) {
      const measure = MEASURES.find((m) => m.key === key)!,
        values = results.map(measure.of);
      if (values.every((v) => v === null)) continue;
      const reference = judge[key] ? tracks.indexOf(judge[key]) : null;
      return [
        { measure, values, best: key === 'battery' ? longest(results) : bestOf(measure, values), reference },
      ];
    }
    return [];
  });

  const missing: Missing[] = [];
  if (!setup.route && tracks.some(hasGps)) missing.push({ group: 'gps', what: 'add the route you took' });
  if (!heart && tracks.filter((t) => t.channels.heartRate).length > 1)
    missing.push({ group: 'heart', what: 'choose the device to trust' });
  if (results.every((r) => !r.battery && r.batteryFlat == null))
    missing.push({ group: 'battery', what: 'type in the levels at the start and end' });
  return { lines, missing };
}

/** Levels are whole percents, so the lowest use only counts as best when the gap is larger than that doubt. */
function longest(results: DeviceResult[]): number[] {
  const known = results.flatMap((r, i) => (r.battery ? [{ i, ...r.battery }] : [])),
    verdict = batteryVerdict(known);
  return verdict?.clear ? [known[verdict.best].i] : [];
}
