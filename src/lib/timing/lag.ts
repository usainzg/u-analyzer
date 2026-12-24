// Tells a sensor that responds slowly from a clock that is wrong.
import type { Span } from './analysis';
import { positionLag } from '../gps/gps';
import { perSecond } from './suggestOffset';
import type { Channel, Track } from '../shared/types';

export type LagMetric = Channel | 'position';
export interface Lag {
  /** Seconds the device trails the reference; negative when it is ahead. */
  seconds: number;
  /** Middle half of the individual measurements. */
  low: number;
  high: number;
}

const WINDOW = 240;
const REACH = 45;
const quantile = (sorted: number[], q: number) => sorted[Math.round(q * (sorted.length - 1))];

/** Averages five neighbouring seconds on both signals alike, so noise falls and timing stays put. */
function calm(v: Float64Array): Float64Array {
  return v.map((_, i) => {
    let sum = 0,
      n = 0;
    for (let k = Math.max(0, i - 2); k <= Math.min(v.length - 1, i + 2); k++)
      if (v[k] === v[k]) {
        sum += v[k];
        n++;
      }
    return n >= 3 ? sum / n : NaN;
  });
}

/** How many values are missing before each position. */
function holes(v: Float64Array): Int32Array {
  const out = new Int32Array(v.length + 1);
  for (let i = 0; i < v.length; i++) out[i + 1] = out[i] + (v[i] === v[i] ? 0 : 1);
  return out;
}

/**
 * How far a metric trails the reference when effort changes. Each four-minute window votes with its
 * best-matching delay and the median wins, so one bad patch cannot distort the answer.
 */
export function responseLag(track: Track, reference: Track, channel: Channel, [from, to]: Span): Lag | null {
  // Distance only ever rises, so every delay matches it about equally well.
  if (channel === 'distance' || !track.channels[channel] || !reference.channels[channel]) return null;
  const a = calm(perSecond(reference, channel)),
    b = calm(perSecond(track, channel));
  const origin = reference.time[0] + reference.offset;
  const shift = track.time[0] + track.offset - origin;
  const first = Math.max(0, Math.ceil(from - origin)),
    last = Math.min(a.length, Math.floor(to - origin) + 1);
  const step = Math.max(60, Math.floor((last - first) / 200));
  const votes: number[] = [];
  const holesA = holes(a),
    holesB = holes(b);

  for (let w = first; w + WINDOW <= last; w += step) {
    // Without holes in either signal, the reference's own sums are the same for every delay.
    const whole = holesA[w + WINDOW] === holesA[w];
    let wa = 0,
      waa = 0;
    if (whole)
      for (let i = w; i < w + WINDOW; i++) {
        wa += a[i];
        waa += a[i] * a[i];
      }
    const match = (lag: number) => {
      const start = w + lag - shift;
      let n = 0,
        sa = 0,
        sb = 0,
        saa = 0,
        sbb = 0,
        sab = 0;
      if (whole && start >= 0 && start + WINDOW <= b.length && holesB[start + WINDOW] === holesB[start]) {
        for (let i = 0; i < WINDOW; i++) {
          const y = b[start + i];
          sb += y;
          sbb += y * y;
          sab += a[w + i] * y;
        }
        n = WINDOW;
        sa = wa;
        saa = waa;
      } else
        for (let i = w; i < w + WINDOW; i++) {
          const x = a[i],
            y = b[i + lag - shift];
          if (x !== x || y === undefined || y !== y) continue;
          n++;
          sa += x;
          sb += y;
          saa += x * x;
          sbb += y * y;
          sab += x * y;
        }
      const va = saa - (sa * sa) / n,
        vb = sbb - (sb * sb) / n;
      return n >= WINDOW * 0.8 && va > 1e-6 && vb > 1e-6 ? (sab - (sa * sb) / n) / Math.sqrt(va * vb) : -1;
    };
    let best = 0,
      r = -1;
    for (let lag = -REACH; lag <= REACH; lag++) {
      const found = match(lag);
      if (found > r) {
        r = found;
        best = lag;
      }
    }
    // Skip windows without a clear peak, such as steady riding or one long climb.
    if (r < 0.8 || Math.abs(best) === REACH) continue;
    if (r - Math.max(match(best - 15), match(best + 15)) > 0.03) votes.push(best);
  }
  if (votes.length < 3) return null;
  votes.sort((x, y) => x - y);
  return { seconds: quantile(votes, 0.5), low: quantile(votes, 0.25), high: quantile(votes, 0.75) };
}

export function gpsLag(track: Track, reference: Track): Lag | null {
  const found = positionLag(track, reference, 30);
  return found && { seconds: found.lag, low: found.lag, high: found.lag };
}

export interface Verdict {
  /** Seconds the clock seems to be behind, or null when it looks right or cannot be judged. */
  clock: number | null;
  /** A second kind of metric agrees with that clock error. */
  confirmed: boolean;
  /** Metrics that respond later (or earlier) than the clock explains. */
  slow: { metric: LagMetric; seconds: number }[];
  judged: boolean;
}

/** These respond at once, so any delay in them is a timing problem rather than a slow sensor. */
const PROMPT: LagMetric[] = ['position', 'power', 'cadence', 'speed'];
const GROUP: Partial<Record<LagMetric, string>> = {
  position: 'movement',
  speed: 'movement',
  powerLeft: 'power',
  powerRight: 'power',
};
const group = (m: LagMetric) => GROUP[m] ?? m;
const NOTABLE = 2;

/** Tell a wrong clock, which delays everything, from a slow sensor, which delays only itself. */
export function judge(lags: Partial<Record<LagMetric, Lag | null>>): Verdict {
  const anchor = PROMPT.find((m) => lags[m]);
  if (!anchor) return { clock: null, confirmed: false, slow: [], judged: false };
  const base = lags[anchor]!.seconds;
  const others = (Object.keys(lags) as LagMetric[]).filter((m) => lags[m] && group(m) !== group(anchor));
  return {
    clock: Math.abs(base) >= NOTABLE ? base : null,
    confirmed: others.some((m) => Math.abs(lags[m]!.seconds - base) < NOTABLE),
    slow: others
      .map((metric) => ({ metric, seconds: lags[metric]!.seconds - base }))
      .filter((s) => Math.abs(s.seconds) >= NOTABLE),
    judged: true,
  };
}
