import { Encoder, Profile } from '@garmin/fitsdk';
import { describe, expect, it } from 'vitest';
import { deviation, gpsStats } from '../src/lib/gps/gps';
import { ground } from '../src/lib/gps/routeResult';
import { unevenness } from '../src/lib/measuring/conditions';
import { parseFit } from '../src/lib/reading/parseFit';
import { howFar, wrongClocks } from '../src/lib/timing/apart';
import { pausedDuring, pausesOf } from '../src/lib/timing/pauses';
import type { OffsetSuggestion } from '../src/lib/timing/suggestOffset';
import type { Track } from '../src/lib/shared/types';

const seq = (n: number) => Array.from({ length: n }, (_, i) => i);
/** Runs east at 3 m/s, and stands still from second 100 to 200. */
const metres = (t: number) => 3 * (t < 100 ? t : t < 200 ? 100 : t - 100);
const run = (times: number[], extra: Partial<Track> = {}): Track => ({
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
  format: 'TCX',
  device: null,
  sport: null,
  sensors: [],
  battery: null,
  channels: {},
  time: times,
  positions: times.map((t) => [0, metres(t) / 111320]),
  ...extra,
});
const awake = seq(400),
  asleep = awake.filter((t) => t <= 100 || t >= 200);

describe('pauses', () => {
  it('knows a pause from lost signal by whether the device moved', () => {
    expect(pausesOf(run(asleep))).toEqual([[100, 200]]);
    expect(pausesOf(run(awake.filter((t) => t < 220 || t > 260)))).toEqual([]);
    // Back at the same spot, but the device itself counted distance in between.
    const distance = asleep.map((t) => (t <= 100 ? t * 0.003 : 0.9 + t * 0.003));
    expect(pausesOf(run(asleep, { channels: { distance } }))).toEqual([]);
  });
  it('trusts the timer in the file, wherever the device went meanwhile', () => {
    const gap = awake.filter((t) => t < 220 || t > 260);
    expect(pausesOf(run(gap, { pauses: [[220, 259]] }))).toEqual([[219, 261]]);
    expect(pausesOf(run(gap, { pauses: [[220, 225]] }))).toEqual([]);
  });
  it('follows the shifted clock', () => {
    const t = run(asleep, { offset: 1000 });
    expect(pausedDuring(t, 1000, 1150)).toBe(50);
    expect(pausedDuring(t, 0, 400)).toBe(0);
  });
  it('leaves pauses, a late start and an early stop out of lost signal', () => {
    const all = run(awake),
      lost = (t: Track) => gpsStats(all, t, deviation(all, t), [0, 399])!.missing;
    expect(lost(run(asleep.filter((t) => t > 30 && t < 330)))).toEqual({ count: 0, seconds: 0 });
    expect(lost(run(asleep.filter((t) => t < 250 || t > 290)))).toEqual({ count: 1, seconds: 42 });
  });
  it('reads the timer from FIT files, but not the final stop', () => {
    const T0 = Date.UTC(2026, 0, 1, 10) / 1000,
      at = (i: number) => new Date((T0 + i) * 1000),
      e = new Encoder();
    const put = (n: number, m: Record<string, unknown>) => e.onMesg(n as never, m as never);
    const event = (i: number, eventType: string) =>
      put(Profile.MesgNum.EVENT, { timestamp: at(i), event: 'timer', eventType });
    put(Profile.MesgNum.FILE_ID, { type: 'activity', timeCreated: at(0) });
    event(0, 'start');
    for (const i of [0, 1, 2]) put(Profile.MesgNum.RECORD, { timestamp: at(i), heartRate: 100 });
    event(2, 'stopAll');
    event(60, 'start');
    for (const i of [60, 61]) put(Profile.MesgNum.RECORD, { timestamp: at(i), heartRate: 100 });
    event(61, 'stop');
    const b = e.close();
    expect(parseFit(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer).pauses).toEqual(
      [[T0 + 2, T0 + 60]],
    );
  });
  it('says when devices paused or stopped early', () => {
    const found = unevenness([
      { ...run(awake), name: 'A' },
      { ...run(asleep), name: 'B' },
      { ...run(awake.slice(0, 250)), name: 'C' },
    ]);
    expect(found).toHaveLength(2);
    expect(found[0]).toContain('C (3 min) stopped before');
    expect(found[1]).toContain('B (2 min) paused');
  });
});

describe('ground covered along a route', () => {
  it('counts both ways after turning around, and ignores wobble', () => {
    expect(ground(seq(600).map(() => 1))).toBe(600);
    expect(ground(seq(600).map(() => -1))).toBe(600);
    expect(ground(seq(1000).map((i) => (i < 600 ? 1 : -1)))).toBe(1000);
    expect(ground(seq(1200).map((i) => (i % 400 < 200 ? -2 : 2)))).toBe(2400);
    // Standing still for a while, with positions drifting to and fro.
    const drift = seq(300).map((i) => (i % 2 ? 10 : -10));
    expect(ground([...seq(600).map(() => 1), ...drift, ...seq(600).map(() => 1)])).toBe(1200);
  });
});

describe('wrong clocks', () => {
  const a = run(awake),
    b = run(awake);
  const found = (s: OffsetSuggestion | null, first = a, other = b) => wrongClocks([first, other], () => s);
  it('blames the clock only for a firm match of five seconds or more', () => {
    expect(found({ offset: -47, source: 'position' })).toEqual([{ track: b, offset: -47 }]);
    expect(found({ offset: -2, source: 'position' })).toEqual([]);
    expect(found({ offset: -47, source: 'heartRate' })).toEqual([]);
    expect(found(null)).toEqual([]);
  });
  it('says nothing once someone has shifted a device', () => {
    expect(found({ offset: -47, source: 'position' }, a, { ...b, offset: -40 })).toEqual([]);
    expect(found({ offset: -47, source: 'position' }, { ...a, offset: 3 })).toEqual([]);
  });
  it('puts it in words', () => {
    expect(howFar(-47)).toBe('47 s ahead of');
    expect(howFar(3600)).toBe('1 h behind');
    expect(howFar(-3725)).toBe('1:02:05 ahead of');
  });
});
