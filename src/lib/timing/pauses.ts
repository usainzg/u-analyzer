// Finds the moments a device was paused, so that they do not count as lost signal.
import { projector } from '../gps/gps';
import { remember } from '../shared/remember';
import type { Track } from '../shared/types';
import type { Span } from './analysis';
import { gapLimit } from './series';

/** After a pause a device goes on at the same spot: at most this many metres away, at a crawl. */
const SAME_SPOT = 20,
  CRAWL = 0.5;

/**
 * Gaps in a recording that were pauses, in the file's own time. FIT files say when the timer was stopped. In other files,
 * a gap is a pause when the device had not moved.
 */
export const pausesOf = (track: Track): Span[] =>
  remember(track.positions, 'pauses', [track.time, track.pauses], () => {
    const limit = gapLimit(track.time),
      out: Span[] = [];
    for (let i = 1; i < track.time.length; i++) {
      const from = track.time[i - 1],
        to = track.time[i];
      if (to - from > limit && (stopped(track, from, to) || stoodStill(track, i))) out.push([from, to]);
    }
    return out;
  });

const overlap = ([a, b]: Span, from: number, to: number) => Math.max(0, Math.min(b, to) - Math.max(a, from));

/** The timer was off for most of the gap. */
const stopped = (track: Track, from: number, to: number) =>
  (track.pauses ?? []).reduce((n, p) => n + overlap(p, from, to), 0) > (to - from) / 2;

function stoodStill({ time, positions, channels }: Track, i: number): boolean {
  const p = positions[i - 1],
    q = positions[i],
    before = channels.distance?.[i - 1] ?? null,
    after = channels.distance?.[i] ?? null;
  const moved: number[] = [];
  if (p && q) moved.push(Math.hypot(...projector(p)(q)));
  if (before !== null && after !== null) moved.push((after - before) * 1000);
  return moved.length > 0 && Math.max(...moved) <= Math.min(SAME_SPOT, CRAWL * (time[i] - time[i - 1]));
}

/** Seconds of a stretch, in shown time, during which the device was paused. */
export const pausedDuring = (track: Track, from: number, to: number): number =>
  pausesOf(track).reduce((n, p) => n + overlap(p, from - track.offset, to - track.offset), 0);
