// Recordings that share no time, and lining up their starts.
import type { Track } from '../shared/types';

const start = (t: Track) => t.time[0] + t.offset,
  end = (t: Track) => t.time[t.time.length - 1] + t.offset;
/** More than any time zone or badly set clock explains. */
const DAY = 86400;

/** Recordings that share no moment with the first one as they are placed now. */
export const apart = ([first, ...others]: Track[]): Track[] =>
  others.filter((t) => start(t) > end(first) || end(t) < start(first));

/** Recordings really made on another day than the first, wherever they have been moved to. */
export const otherDay = ([first, ...others]: Track[]): Track[] =>
  others.filter((t) => Math.abs(t.time[0] - first.time[0]) > DAY);

/** The shift that makes a recording start together with the first one. */
export const toStart = (first: Track, t: Track): number => start(first) - t.time[0];
