import { describe, expect, it } from 'vitest';
import { deviation, gpsStats, pathLength, positionLag, worstSpots } from '../src/lib/gps/gps';
import { judge, responseLag } from '../src/lib/timing/lag';
import { suggestOffset } from '../src/lib/timing/suggestOffset';
import type { Track } from '../src/lib/shared/types';

const seq = (n: number) => Array.from({ length: n }, (_, i) => i);
const M = 180 / Math.PI / 6371008.8;
const LAT = 45,
  k = Math.cos((LAT * Math.PI) / 180);
/** A place given in metres east and north of a fixed point. */
const at = (east: number, north: number): [number, number] => [LAT + north * M, 5 + (east * M) / k];
const track = (time: number[], positions: Track['positions'], extra: Partial<Track> = {}): Track => ({
  id: 'x',
  fileName: 'x',
  source: new Blob(),
  name: 'x',
  slot: 0,
  offset: 0,
  hidden: [],
  leftOnly: false,
  model: '',
  mode: '',
  format: 'FIT',
  device: null,
  sport: null,
  sensors: [],
  battery: null,
  time,
  channels: {},
  positions,
  ...extra,
});
const ALL: [number, number] = [0, 1e6];
const straight = track(
  seq(300),
  seq(300).map((i) => at(i * 3, 0)),
);
/** A winding course, so timing can be recovered from it. */
const course = (i: number) => at(900 * Math.sin(i / 200), 600 * Math.sin(i / 130));

describe('distance from the reference', () => {
  it('measures sideways, ignoring timing', () => {
    const v = deviation(
      straight,
      track(
        seq(300),
        seq(300).map((i) => at(i * 3 - 12, 8)),
      ),
    );
    for (const d of v.slice(10)) expect(d!).toBeCloseTo(8, 1);
  });
  it('measures to the line between sparse fixes', () => {
    const sparse = track(
      seq(60).map((i) => i * 5),
      seq(60).map((i) => at(i * 15, 0)),
    );
    for (const d of deviation(
      sparse,
      track(
        seq(290),
        seq(290).map((i) => at(i * 3, 4)),
      ),
    ))
      expect(d!).toBeCloseTo(4, 1);
  });
  it('does not match the return leg of an out-and-back', () => {
    // The way back runs 10 m north of the way out; the device strays 10 m north on the way out.
    const leg = (i: number, stray: number) => (i < 300 ? at(i * 3, stray) : at((600 - i) * 3, 10));
    const v = deviation(
      track(
        seq(600),
        seq(600).map((i) => leg(i, 0)),
      ),
      track(
        seq(600),
        seq(600).map((i) => leg(i, 10)),
      ),
    );
    expect(v[100]!).toBeCloseTo(10, 1);
  });
  it('gives no value where the reference had no signal', () => {
    const holed = track(
      seq(300),
      straight.positions.map((p, i) => (i > 100 && i < 200 ? null : p)),
    );
    const v = deviation(holed, straight);
    expect(v[150]).toBeNull();
    expect(v[50]).toBeCloseTo(0, 3);
  });
  it('summarises error, length and lost signal', () => {
    const zigzag = track(
      seq(300),
      seq(300).map((i) => (i >= 200 && i < 230 ? null : at(i * 3, i % 2 ? 4 : -4))),
    );
    const s = gpsStats(straight, zigzag, deviation(straight, zigzag), ALL)!;
    expect(s.median).toBeCloseTo(4, 1);
    expect(s.withinFive).toBe(1);
    expect(s.lengthPercent!).toBeGreaterThan(100);
    expect(gpsStats(straight, zigzag, deviation(straight, zigzag), [0, 299])!.missing).toEqual({
      count: 1,
      seconds: 31,
    });
    expect(pathLength(straight, ALL)).toBeCloseTo(897, 0);
  });
  it('finds the worst stretches and skips blips', () => {
    const off = (i: number) => (i >= 50 && i <= 70 ? 30 : i >= 150 && i <= 160 ? 15 : i === 250 ? 90 : 1);
    const t = track(
      seq(300),
      seq(300).map((i) => at(i * 3, off(i))),
    );
    const spots = worstSpots(t, deviation(straight, t), 10, ALL);
    expect(spots.map((s) => [s.from, s.to, Math.round(s.peak)])).toEqual([
      [50, 70, 30],
      [150, 160, 15],
    ]);
  });
});

describe('timing', () => {
  const ref = track(seq(1500), seq(1500).map(course));
  it.each([[0], [4], [-7]])('finds a position lag of %i s', (lag) => {
    expect(
      positionLag(
        track(
          seq(1500),
          seq(1500).map((i) => course(i - lag)),
        ),
        ref,
        30,
      )?.lag,
    ).toBe(lag);
  });
  it('declines when standing still', () => {
    const still = track(
      seq(300),
      seq(300).map(() => at(0, 0)),
    );
    expect(positionLag(still, still, 30)).toBeNull();
  });
  it('needs half of the shorter recording in common, however well the rest matches', () => {
    // The same ground at the same moments, but recorded over different stretches of it.
    const from = (start: number) => {
      const time = seq(1000).map((i) => i + start);
      return track(time, time.map(course));
    };
    expect(positionLag(from(400), from(0), 30)?.lag).toBe(0);
    expect(positionLag(from(600), from(0), 30)).toBeNull();
    // Days apart, no time zone can bring them together.
    expect(positionLag(from(10 * 86400), from(0), 120, true)).toBeNull();
  });
  it('suggests a clock correction from position, time zones included', () => {
    for (const error of [6, 7200 - 3]) {
      expect(
        suggestOffset(
          track(
            seq(1500).map((i) => i + error),
            seq(1500).map(course),
          ),
          ref,
        ),
      ).toEqual({ offset: -error, source: 'position' });
    }
  });
  const effort = (i: number) => 140 + 25 * Math.tanh(4 * Math.sin(i / 60));
  const heart = (f: (i: number) => number, extra = {}) =>
    track(
      seq(2400),
      seq(2400).map(() => null),
      { channels: { heartRate: seq(2400).map(f) }, ...extra },
    );
  it('measures heart rate lag despite a bad patch', () => {
    const slow = heart((i) => effort(i - 9) - (i > 700 && i < 850 ? 22 : 0));
    expect(responseLag(slow, heart(effort), 'heartRate', ALL)!.seconds).toBe(9);
    expect(responseLag({ ...slow, offset: -4 }, heart(effort), 'heartRate', ALL)!.seconds).toBe(5);
  });
  it('declines on steady effort', () => {
    expect(
      responseLag(
        heart(() => 140),
        heart(() => 140),
        'heartRate',
        ALL,
      ),
    ).toBeNull();
  });
  it('tells a wrong clock from a slow sensor', () => {
    const l = (seconds: number) => ({ seconds, low: seconds, high: seconds });
    expect(judge({ position: l(0), heartRate: l(9) })).toEqual({
      clock: null,
      confirmed: false,
      slow: [{ metric: 'heartRate', seconds: 9 }],
      judged: true,
    });
    expect(judge({ position: l(6), heartRate: l(6) })).toMatchObject({ clock: 6, confirmed: true, slow: [] });
    expect(judge({ power: l(5), heartRate: l(12) })).toMatchObject({
      clock: 5,
      confirmed: false,
      slow: [{ metric: 'heartRate', seconds: 7 }],
    });
    expect(judge({ heartRate: l(9) }).judged).toBe(false);
    expect(judge({ position: l(4), speed: l(4) }).confirmed).toBe(false);
  });
});
