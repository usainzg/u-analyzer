import { describe, expect, it } from 'vitest';
import {
  fairness,
  lopsided,
  nextPlaces,
  readNotes,
  readWear,
  unevenness,
  type Spot,
  type Worn,
} from '../src/lib/measuring/conditions';
import type { Workout } from '../src/lib/comparing/duel';
import type { DeviceResult } from '../src/lib/measuring/results';
import type { Track } from '../src/lib/shared/types';
import { packWorkout, signature, toWorkout, unpackWorkout } from '../src/lib/storage/workouts';

const track = (name: string, extra: Partial<Track> = {}): Track => ({
  id: name,
  fileName: name,
  source: new Blob(['abc']),
  name,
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
  time: [0, 1, 2, 3],
  channels: {},
  positions: [
    [45, 5],
    [45, 5],
    [45, 5],
    [45, 5],
  ],
  ...extra,
});
const on = (o: Worn, spot: Spot | null = null) => ({ on: o, spot });

describe('one workout', () => {
  it('finds nothing uneven in a clean test', () => {
    expect(unevenness([track('A', { wear: on('left') }), track('B', { wear: on('right') })])).toEqual([]);
    expect(unevenness([track('A', { mode: 'Dual-band' })])).toEqual([]);
  });
  it('names shared wrists, other places, modes, slow recording, late starts and early stops', () => {
    const found = unevenness([
      track('A', { wear: on('left', 'hand'), mode: 'Dual-band' }),
      track('B', { wear: on('left', 'elbow'), mode: 'GPS only' }),
      track('C', { wear: on('bars'), mode: 'dual-band', time: [0, 5, 10, 15] }),
      track('D', { time: [200, 201, 202, 203] }),
    ]);
    expect(found).toHaveLength(6);
    expect(found[0]).toContain('A and B shared the left wrist');
    expect(found[1]).toContain('C (handlebar)');
    expect(found[2]).toContain('Dual-band'.toLowerCase());
    expect(found[3]).toContain('C (every 5 s)');
    expect(found[4]).toContain('D got its first position 3 min');
    expect(found[5]).toContain('A (3 min), B (3 min) and C (3 min) stopped before');
  });
  it('uses the shifted clock for late starts', () => {
    expect(unevenness([track('A'), track('B', { time: [3600, 3601, 3602, 3603], offset: -3600 })])).toEqual(
      [],
    );
  });
});

describe('two devices over time', () => {
  const r = (model: string, wear: DeviceResult['wear'], mode = '') =>
    ({ model, mode, wear, places: { trees: {} } }) as unknown as DeviceResult;
  const w = (...scores: DeviceResult[]): Workout => ({ id: '', name: '', start: 0, route: null, scores });
  const A = { model: 'A', mode: null },
    B = { model: 'B', mode: null };
  it('counts swaps, and asks for the place used least', () => {
    const all = [
      w(r('A', on('left')), r('B', on('right'))),
      w(r('a', on('left')), r('B', on('right'))),
      w(r('A', on('left')), r('B', null)),
      w(r('A', on('left'))),
    ];
    const f = fairness(all, A, B);
    expect(f).toMatchObject({ shared: 3, left: 2, right: 0, unknown: 1, surroundings: ['trees'] });
    expect(lopsided(f)).toBe(true);
    expect(nextPlaces(f, false).map((p) => p.on)).toEqual(['right', 'left']);
    expect(fairness(all, B, A)).toMatchObject({ left: 0, right: 2 });
    expect(lopsided(fairness([...all, w(r('A', on('right')), r('B', on('left')))], A, B))).toBe(false);
  });
  it('treats a shared wrist separately, and needs both places on it', () => {
    const f = fairness(
      [w(r('A', on('left', 'hand')), r('B', on('left', 'elbow'))), w(r('A', on('left')), r('B', on('left')))],
      A,
      B,
    );
    expect(f).toMatchObject({ hand: 1, elbow: 0, left: 0, unknown: 1 });
    expect(nextPlaces(f, true).map((p) => p.spot)).toEqual(['elbow', 'hand']);
  });
});

describe('keeping conditions', () => {
  it('survives a backup and notices changes', async () => {
    const notes = { checks: ['waited' as const], note: 'Rain' };
    const saved = toWorkout('id', 'Run', 0, [track('A', { wear: on('left', 'hand') })], { notes });
    const back = unpackWorkout(await packWorkout(saved));
    expect(back.notes).toEqual(notes);
    expect(back.files[0].settings.wear).toEqual(on('left', 'hand'));
    expect(signature({ ...saved, notes: { ...notes, note: 'Sun' } })).not.toBe(signature(saved));
    // A workout from before notes existed has not been changed by opening it.
    expect(signature({ ...saved, notes: undefined })).toBe(
      signature({ ...saved, notes: { checks: [], note: '' } }),
    );
  });
  it('rejects what a damaged file might hold', () => {
    expect([
      readWear('left'),
      readWear({ on: 'toString' }),
      readWear(null),
      readWear({ on: 'bars', spot: 'hand' }),
    ]).toEqual([null, null, null, { on: 'bars', spot: null }]);
    expect(readNotes({ checks: ['nope', 'pause'], note: 5 })).toEqual({ checks: ['pause'], note: '' });
  });
});
