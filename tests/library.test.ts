import { describe, expect, it } from 'vitest';
import { batteryData, batteryUse } from '../src/lib/measuring/battery';
import { safeFileName, toCsv } from '../src/lib/sharing/exporting';
import { parseFile } from '../src/lib/reading/parseFile';
import { sampleFiles } from '../src/lib/reading/sample';
import { lineName, sensorFor } from '../src/lib/reading/sensors';
import type { Track } from '../src/lib/shared/types';
import { isPacked, packWorkout, toWorkout, unpackWorkout } from '../src/lib/storage/workouts';

const track = (extra: Partial<Track> = {}): Track => ({
  id: 'x',
  fileName: 'ride.fit',
  source: new Blob([new Uint8Array([0, 200, 255])]),
  name: 'Watch',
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
  time: [100, 101, 103],
  channels: { power: [1, null, 3] },
  positions: [null, null, null],
  ...extra,
});

describe('sensors and battery', () => {
  it('reads both from a FIT file', async () => {
    const r = await parseFile(sampleFiles()[0]);
    expect(r.sensors.map((s) => [s.key, s.kind])).toEqual([
      ['ant:heartRate:1234', 'heartRate'],
      ['ant:power:5678', 'power'],
    ]);
    expect(r.battery!.level.slice(0, 3)).toEqual([91, 91, 90]);
  });
  it('names a line after its sensor, unless two could have supplied it', () => {
    const strap = { key: 'a', kind: 'heartRate' as const, detail: '' };
    expect(lineName(track({ sensors: [strap] }), 'heartRate', { a: 'Chest strap' })).toBe(
      'Chest strap · Watch',
    );
    expect(lineName(track({ sensors: [strap] }), 'power', { a: 'Chest strap' })).toBe('Watch');
    expect(sensorFor(track({ sensors: [strap, { ...strap, key: 'b' }] }), 'heartRate')).toBeNull();
  });
  it('holds the level between reports only', () => {
    const t = track({ time: [0, 1, 2, 3], battery: { time: [1, 3], level: [80, 79] }, offset: 10 });
    const other = track({ time: [20], battery: { time: [20, 21], level: [5, 5] } });
    expect(batteryData([t, other])[1]).toEqual([null, 80, 80, 79, null, null]);
  });
  it('works out drain, but not while charging or from a short recording', () => {
    const use = (time: number[], level: number[]) => batteryUse(track({ battery: { time, level } }));
    expect(use([0, 3600, 7200], [90, 85, 80])).toEqual({ perHour: 5, fullHours: 20 });
    expect(use([0, 3600, 7200], [90, 95, 80])).toBeNull();
    expect(use([0, 60], [90, 89])).toBeNull();
  });
});

describe('CSV', () => {
  it('writes shifted raw values and leaves gaps empty', () => {
    expect(toCsv([track({ offset: 2 }), track({ name: '=a,b' })], [0, 1000], 100)).toBe(
      [
        'Time (UTC),Elapsed (s),Watch Power (W),"\'=a,b Power (W)"',
        '1970-01-01T00:01:40Z,0,,1',
        '1970-01-01T00:01:42Z,2,1,',
        '1970-01-01T00:01:43Z,3,,3',
        '1970-01-01T00:01:45Z,5,3,',
        '',
      ].join('\r\n'),
    );
  });
  it('makes safe file names', () => {
    expect(safeFileName('../a/b: c')).toBe('-a-b- c');
    expect(safeFileName(' .. ')).toBe('workout');
  });
});

describe('workout backup', () => {
  it('survives a round trip byte for byte', async () => {
    const packed = await packWorkout(
      toWorkout('id', 'Sunday', 5, [
        track({ slot: 3, offset: -6, hidden: ['power', 'map'], leftOnly: true }),
      ]),
    );
    expect(isPacked(packed)).toBe(true);
    const back = unpackWorkout(packed);
    expect(back).toMatchObject({ name: 'Sunday', smoothing: 5, start: 94 });
    expect(back.files[0]).toMatchObject({
      fileName: 'ride.fit',
      settings: { name: 'Watch', slot: 3, offset: -6, hidden: ['power', 'map'], leftOnly: true },
    });
    expect([...new Uint8Array(await back.files[0].data.arrayBuffer())]).toEqual([0, 200, 255]);
  });
  it('keeps the battery life the maker promises, if it makes sense', async () => {
    const claim = async (batteryClaim: number | null) =>
      unpackWorkout(await packWorkout(toWorkout('id', 'x', 0, [track({ batteryClaim })]))).files[0].settings
        .batteryClaim;
    expect(await claim(41)).toBe(41);
    expect(await claim(null)).toBeUndefined();
    expect(await claim(1e9)).toBeUndefined();
  });
  it('rejects or repairs hostile input', () => {
    const wrap = (files: unknown, version = 1) =>
      JSON.stringify({ format: 'plumbline-workout', version, files });
    for (const bad of ['{', '{}', 'null', wrap([]), wrap([null]), wrap([{ data: '%%' }])])
      expect(() => unpackWorkout(bad)).toThrow(/not a u-analyzer/);
    expect(() => unpackWorkout(wrap([{ data: '' }], 2))).toThrow(/newer/);
    const { files } = unpackWorkout(
      wrap([
        { data: 'AA==', settings: { slot: 999, offset: 'x', hidden: ['nope', 'power'] } },
        { data: 'AA==', settings: { slot: 0 } },
      ]),
    );
    expect(files.map((f) => f.settings.slot)).toEqual([0, 1]);
    expect(files[0].settings).toMatchObject({ offset: 0, hidden: ['power'], name: 'recording' });
  });
});
