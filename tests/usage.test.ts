import { describe, expect, it } from 'vitest';
import { levelAfter, project } from '../src/lib/measuring/battery';
import type { DeviceResult } from '../src/lib/measuring/results';
import type { Track } from '../src/lib/shared/types';
import { cleanMarks, markCosts, marksOf } from '../src/lib/measuring/usage';

describe('battery projection', () => {
  it('gives a range, open when the levels cannot limit it', () => {
    expect(project({ perHour: 5, margin: 1 })).toEqual({ hours: 20, low: 100 / 6, high: 25 });
    expect(project({ perHour: 1, margin: 2 }, 50)).toEqual({ hours: 50, low: 50 / 3, high: null });
    expect(levelAfter({ perHour: 5, margin: 1 }, 80, 10)).toEqual({ level: 30, low: 20, high: 40 });
    expect(levelAfter({ perHour: 1, margin: 2 }, 80, 100)).toEqual({ level: 0, low: 0, high: 80 });
  });
});
describe('what was on', () => {
  it('starts from the sensors in the file until the user decides', () => {
    const track = { sensors: [{ key: 'a', kind: 'heartRate', detail: '' }] } as unknown as Track;
    expect(marksOf(track)).toEqual(['Heart rate strap']);
    expect(marksOf({ ...track, usage: [] })).toEqual([]);
    expect(cleanMarks([' music', 'MUSIC', 'Night mode', ''])).toEqual(['Music', 'Night mode']);
  });
  it('compares a device only with itself in the same mode', () => {
    const r = (model: string, mode: string, perHour: number, usage: string[]) =>
      ({ model, mode, usage, battery: { perHour } }) as unknown as DeviceResult;
    const costs = markCosts([
      [r('A', 'Dual', 6, ['Music'])],
      [r('a', 'dual', 4, [])],
      [r('A', 'Dual', 5, [])],
      [r('A', 'GPS', 1, [])],
      [r('B', 'Dual', 9, ['Music'])],
    ]);
    expect(costs).toHaveLength(1);
    expect(costs[0]).toMatchObject({
      mark: 'Music',
      on: { perHour: 6, workouts: 1 },
      off: { perHour: 4.5, workouts: 2 },
    });
  });
});
