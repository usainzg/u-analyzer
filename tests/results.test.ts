import { describe, expect, it } from 'vitest';
import { batteryResult } from '../src/lib/battery';
import { climbing, elevationResult, revisits } from '../src/lib/elevation';
import { cadenceLock, heartReference, heartResult } from '../src/lib/heart';
import { averages, MEASURES } from '../src/lib/measures';
import { readTrack } from '../src/lib/readTrack';
import { measureWorkout, type DeviceResult } from '../src/lib/results';
import { followRoute } from '../src/lib/route';
import { sampleFiles, sampleRoute } from '../src/lib/sample';
import type { Track } from '../src/lib/types';

const seq = (n: number) => Array.from({ length: n }, (_, i) => i);
const M = 180 / Math.PI / 6371008.8, k = Math.cos((45 * Math.PI) / 180);
const at = (east: number, north: number): [number, number] => [45 + north * M, 5 + (east * M) / k];
const track = (n: number, extra: Partial<Track> = {}): Track => ({
  id: 'x', fileName: 'x', source: new Blob(['abc']), name: 'x', slot: 0, offset: 0, hidden: [], leftOnly: false, model: '', mode: '', format: 'FIT',
  device: null, sport: null, sensors: [], battery: null, time: seq(n), channels: {}, positions: seq(n).map(() => null), ...extra,
});

describe('elevation', () => {
  it('counts climbs and descents but not wobble', () => {
    expect(climbing([0, 10, 5, 25, 0])).toEqual({ climb: 30, descent: 30 });
    expect(climbing(seq(100).map((i) => 50 + (i % 2) * 2))).toEqual({ climb: 0, descent: 0 });
    const r = climbing([0, 1, 2, 1.5, 3, 5, 4, 7, 8]);
    expect([r.climb, r.descent]).toEqual([8, 0]);
  });
  it('finds drift on returning to a place, noise, and the offset from the route', () => {
    // Out and back at 4 m/s on a slope, gaining 10 m of false height an hour... here 6 m over the ride.
    const n = 1200, east = (i: number) => (i < 600 ? i : 1200 - i) * 4;
    const positions = seq(n).map((i) => at(east(i), 0));
    const truth = (i: number) => 100 + east(i) * 0.02;
    const make = (f: (i: number) => number) => track(n, { positions, channels: { elevation: seq(n).map(f) } });
    const again = revisits(make(truth));
    expect(again.length).toBeGreaterThan(100);
    const route = { name: 'r', points: [at(0, 0), at(2400, 0)], elevations: [100, 148] };
    const good = elevationResult(make(truth), [0, n], again, route)!;
    expect(good.drift).toBeLessThan(0.3);
    expect(good.error).toBeLessThan(0.1);
    expect(good.climb).toBeGreaterThan(46);
    const drifting = elevationResult(make((i) => truth(i) + 7 + i / 200), [0, n], again, route)!;
    expect(drifting.drift).toBeGreaterThan(2);
    expect(drifting.offset).toBeCloseTo(10, 0);
    const noisy = elevationResult(make((i) => truth(i) + (i % 2 ? 1 : -1)), [0, n], again, route)!;
    expect(noisy.noise).toBeGreaterThan(0.9);
    expect(noisy.climb).toBeLessThan(55);
  });
  it('follows progress round a loop, across its start', () => {
    const R = 200, circle = (d: number) => at(R * Math.cos(d / R), R * Math.sin(d / R));
    const length = 2 * Math.PI * R;
    const route = { name: 'loop', points: seq(181).map((i) => circle((i / 180) * length)) };
    const matches = followRoute(route, track(700, { positions: seq(700).map((i) => at(...([(R + 5) * Math.cos((i * 4) / R), (R + 5) * Math.sin((i * 4) / R)] as [number, number]))) }));
    const total = matches.reduce((s, m) => s + (m!.advance ?? 0), 0);
    expect(total / (699 * 4)).toBeCloseTo(1, 2);
    expect(matches.every((m) => m!.side > 4 && m!.side < 6)).toBe(true);
  });
});

describe('heart rate', () => {
  const strap = { key: 'ant:heartRate:1', kind: 'heartRate' as const, detail: '' };
  const beat = (i: number) => (i < 600 ? 120 : i < 660 ? 120 + (i - 600) * 0.8 : 168);
  const ref = track(1200, { slot: 1, sensors: [strap], channels: { heartRate: seq(1200).map(beat) } });
  it('prefers the chosen reference, then a paired sensor', () => {
    const watch = track(1200, { slot: 0, channels: { heartRate: seq(1200).map(beat) } });
    expect(heartReference([watch, ref], null)).toBe(ref);
    expect(heartReference([watch, ref], 0)).toBe(watch);
    expect(heartReference([watch], null)).toBeNull();
  });
  it('separates steady from changing effort', () => {
    const late = track(1200, { channels: { heartRate: seq(1200).map((i) => beat(Math.max(0, i - 15)) + 1) } });
    const r = heartResult(ref, late, [ref, late])!;
    expect(r.changing!).toBeGreaterThan(5);
    expect(r.steady!).toBeLessThan(2);
    expect(r.withinFive).toBeGreaterThan(0.9);
  });
  it('spots a sensor that follows the cadence', () => {
    const rows = seq(300).map((time) => ({ time, reference: 130, value: time >= 100 && time < 200 ? 172 : 131 }));
    const steps = new Map(seq(300).map((t) => [t, 171]));
    expect(cadenceLock(rows, steps)).toBe(100);
    expect(cadenceLock(rows.map((r) => ({ ...r, reference: 170 })), steps)).toBe(0);
    expect(cadenceLock(rows.filter((r) => r.time < 120), steps)).toBe(0);
  });
});

describe('battery', () => {
  it('uses typed levels first and states the doubt', () => {
    const t = track(2, { time: [0, 7200], battery: { time: [0, 7200], level: [90, 80] } });
    expect(batteryResult(t)).toMatchObject({ perHour: 5, margin: 0.5, typed: false });
    expect(batteryResult({ ...t, batteryStart: 100, batteryEnd: 80 })).toMatchObject({ perHour: 10, fullHours: 10, typed: true });
    expect(batteryResult({ ...t, batteryStart: 50, batteryEnd: 60 })).toBeNull();
  });
});

describe('results', () => {
  it('measures the simulated ride as it was made', async () => {
    const tracks = await Promise.all(sampleFiles().map((f, slot) => readTrack(f, f.name, { name: f.name, slot, offset: 0, hidden: [], leftOnly: false, model: '', mode: '' })));
    const [unit, trainer, watch] = measureWorkout(tracks, { route: sampleRoute(), sections: [], lapLine: null, heartSlot: null });
    expect(unit.heart).toBeNull();
    expect(watch.heart!.error).toBeGreaterThan(1);
    expect(unit.elevation!.drift).toBeLessThan(0.5);
    // It gains 9 m over three laps, so 3 m a lap.
    expect(watch.elevation!.drift).toBeGreaterThan(2.5);
    expect(watch.elevation!.offset).toBeCloseTo(10.5, 0);
    expect(trainer.places).toEqual({});
    expect(unit.battery!.perHour).toBeGreaterThan(5);
  });
  it('averages per workout, and leaves out what was not measured', () => {
    const r = (model: string, perHour: number | null, mode = ''): DeviceResult => ({
      file: 0, model, mode, places: {}, firmware: null, claimed: null, elevation: null, heart: null,
      battery: perHour === null ? null : { start: 0, end: 0, hours: 1, perHour, margin: 1, fullHours: 1, typed: true },
    });
    const rows = averages([[r('A', 4), r('a', 6)], [r('A', 9), r('B', null)]], MEASURES.filter((m) => m.group === 'battery'), true);
    expect(rows).toHaveLength(1);
    expect(rows[0].values.battery).toEqual({ value: 7, workouts: 2 });
  });
});
