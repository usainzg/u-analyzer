// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { isBackup, packAll, restoreAll } from '../src/lib/storage/backup';
import type { Track } from '../src/lib/shared/types';
import { packWorkout, signature, toWorkout, unpackWorkout, type Workout } from '../src/lib/storage/workouts';

const track = (n: number, extra: Partial<Track> = {}): Track => ({
  id: 'x',
  fileName: 'x',
  source: new Blob(['abc']),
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
  time: Array.from({ length: n }, (_, i) => i),
  channels: {},
  positions: [],
  ...extra,
});

describe('full backup', () => {
  const store = (...w: Workout[]) => {
    const all = new Map(w.map((x) => [x.id, x]));
    return {
      all,
      load: async (id: string) => all.get(id),
      save: async (x: Workout) => {
        all.set(x.id, x);
      },
    };
  };
  const workout = (n: number, savedAt: number) => ({
    ...toWorkout(
      `00000000-0000-4000-8000-00000000000${n}`,
      `Ride ñ ${n}`,
      0,
      [track(2, { batteryStart: 90, batteryEnd: 80 })],
      { heartSlot: 0 },
    ),
    savedAt,
  });
  it('carries key places', async () => {
    const places = [{ id: 'p', name: 'Bridge', at: [45, 5] as [number, number], radius: 50 }];
    const { file } = await packAll([], {}, async () => undefined, places);
    expect(
      (
        await restoreAll(
          file,
          async () => undefined,
          async () => undefined,
        )
      ).places,
    ).toEqual(places);
  });
  it('carries conclusions, and drops anything that is not text', async () => {
    const { file } = await packAll([], {}, async () => undefined, [], {
      'Watch ñ': 'Good.\nReally.',
      bad: 5 as never,
      empty: ' ',
    });
    expect(
      (
        await restoreAll(
          file,
          async () => undefined,
          async () => undefined,
        )
      ).conclusions,
    ).toEqual({ 'Watch ñ': 'Good.\nReally.' });
    const older = new Blob(['{"format":"u-analyzer-backup","version":1}\n']);
    expect(
      (
        await restoreAll(
          older,
          async () => undefined,
          async () => undefined,
        )
      ).conclusions,
    ).toEqual({});
  });
  it('restores everything elsewhere, with names', async () => {
    const from = store(workout(1, 1000), workout(2, 2000)),
      to = store();
    const { file, saved } = await packAll([...from.all.keys()], { s: 'Strap' }, from.load);
    expect(isBackup(await file.slice(0, 64).text())).toBe(true);
    expect(Object.values(saved)).toEqual([1000, 2000]);
    expect(await restoreAll(file, to.load, to.save)).toMatchObject({
      added: 2,
      updated: 0,
      kept: 0,
      damaged: 0,
      names: { s: 'Strap' },
    });
    const back = [...to.all.values()][1];
    expect(back).toMatchObject({ name: 'Ride ñ 2', savedAt: 2000, heartSlot: 0 });
    expect(back.files[0].settings).toMatchObject({ batteryStart: 90, batteryEnd: 80 });
    expect(await back.files[0].data.text()).toBe('abc');
  });
  it('never replaces newer work, and survives a damaged line', async () => {
    const from = store(workout(1, 1000), workout(2, 2000));
    const { file } = await packAll([...from.all.keys()], {}, from.load);
    const to = store({ ...workout(1, 5000), name: 'Edited later' }, workout(2, 1500));
    const broken = new Blob([file, '{"format":"u-analyzer-workout","ver\n']);
    expect(await restoreAll(broken, to.load, to.save)).toMatchObject({
      added: 0,
      updated: 1,
      kept: 1,
      damaged: 1,
    });
    expect([...to.all.values()][0].name).toBe('Edited later');
  });
  it('gives a single workout a new identity', async () => {
    const w = workout(1, 1000);
    expect(unpackWorkout(await packWorkout(w)).id).not.toBe(w.id);
    expect(signature(w)).toBe(signature({ ...w, savedAt: 9 }));
    expect(signature(w)).not.toBe(signature({ ...w, name: 'x' }));
  });
});
