// Recordings that share no time, and lining up their starts.
import { duration } from '../shared/format';
import type { Track } from '../shared/types';
import type { OffsetSuggestion } from './suggestOffset';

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

/** A shift of a few seconds can be how a device works. More is a clock that is off. */
const CLOCK = 5;
/** Heart rate also trails because of the sensor, and slow signals match too loosely to blame the clock. */
const FIRM = ['position', 'power', 'speed'];

export interface ClockError {
  track: Track;
  /** The shift that corrects it. */
  offset: number;
}

/** Recordings whose clock disagrees with the first one, while nobody has shifted anything by hand. */
export const wrongClocks = (
  [first, ...others]: Track[],
  suggestion: (t: Track) => OffsetSuggestion | null | undefined,
): ClockError[] =>
  others.flatMap((track) => {
    const s = suggestion(track);
    return s && !first.offset && !track.offset && FIRM.includes(s.source) && Math.abs(s.offset) >= CLOCK
      ? [{ track, offset: s.offset }]
      : [];
  });

/** How far a clock is off, in words. */
export const howFar = (offset: number): string => {
  const s = Math.abs(offset),
    time = s < 120 ? `${s} s` : s % 3600 === 0 ? `${s / 3600} h` : duration(s);
  return `${time} ${offset < 0 ? 'ahead of' : 'behind'}`;
};

/** The shift that makes a recording start together with the first one. */
export const toStart = (first: Track, t: Track): number => start(first) - t.time[0];
