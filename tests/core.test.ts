import { describe, expect, it } from 'vitest';
import { Encoder, Profile } from '@garmin/fitsdk';
import { parseFit } from '../src/lib/reading/parseFit';
import { parseXml } from '../src/lib/reading/parseXml';
import { buildRecording } from '../src/lib/reading/recording';
import { chartData, smooth } from '../src/lib/timing/series';
import { suggestOffset } from '../src/lib/timing/suggestOffset';
import type { Track } from '../src/lib/shared/types';

const T0 = Date.UTC(2026, 0, 1, 10) / 1000;
const track = (time: number[], power: (number | null)[], extra: Partial<Track> = {}): Track => ({
  id: 'x',
  fileName: 'x',
  source: new Blob(),
  sensors: [],
  battery: null,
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
  time,
  channels: { power },
  positions: time.map(() => null),
  ...extra,
});

function fit(sport: string, rows: Record<string, unknown>[]): ArrayBuffer {
  const e = new Encoder();
  const write = (n: number, m: Record<string, unknown>) => e.onMesg(n as never, m as never);
  write(Profile.MesgNum.FILE_ID, {
    type: 'activity',
    manufacturer: 'garmin',
    product: 1,
    timeCreated: new Date(T0 * 1000),
  });
  rows.forEach((r, i) => write(Profile.MesgNum.RECORD, { timestamp: new Date((T0 + i) * 1000), ...r }));
  write(Profile.MesgNum.SESSION, { timestamp: new Date((T0 + 9) * 1000), sport });
  const bytes = e.close();
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

describe('file formats', () => {
  it('reads FIT values, units and coordinates', () => {
    const r = parseFit(
      fit('cycling', [
        {
          heartRate: 120,
          power: 200,
          cadence: 90,
          speed: 10,
          altitude: 100,
          distance: 1000,
          positionLat: 2 ** 29,
          positionLong: -(2 ** 29),
        },
        { heartRate: 121, power: 0 },
      ]),
    );
    expect(r.time).toEqual([T0, T0 + 1]);
    expect(r.channels.heartRate).toEqual([120, 121]);
    expect(r.channels.power).toEqual([200, 0]);
    expect(r.channels.cadence).toEqual([90, null]);
    expect(r.channels.speed![0]).toBeCloseTo(36);
    expect(r.channels.elevation![0]).toBeCloseTo(100);
    expect(r.channels.distance![0]).toBeCloseTo(1);
    expect(r.positions[0]![0]).toBeCloseTo(45);
    expect(r.positions[0]![1]).toBeCloseTo(-45);
    expect(r.sport).toBe('cycling');
  });
  it('doubles one-leg running cadence', () => {
    expect(parseFit(fit('running', [{ cadence: 85 }, { cadence: 86 }])).channels.cadence).toEqual([170, 172]);
  });
  it('splits power by leg only when the file says which leg', () => {
    const r = parseFit(
      fit(
        'cycling',
        [176, 128, 50].map((leftRightBalance) => ({ power: 200, leftRightBalance })),
      ),
    );
    expect(r.channels.powerLeft![0]).toBeCloseTo(104);
    expect(r.channels.powerRight).toEqual([96, 0, null]);
    expect(r.channels.powerLeft!.slice(1)).toEqual([200, null]);
  });
  it('rejects damaged FIT', () => {
    expect(() => parseFit(new ArrayBuffer(30))).toThrow();
  });
  it('reads TCX with prefixed extensions', () => {
    const r =
      parseXml(`<?xml version="1.0"?><TrainingCenterDatabase xmlns="a" xmlns:q="b"><Activity Sport="Biking">
      <Trackpoint><Time>2026-01-01T10:00:00Z</Time><HeartRateBpm><Value>99</Value></HeartRateBpm><Extensions><q:TPX><q:Speed>5</q:Speed><q:Watts>150</q:Watts></q:TPX></Extensions></Trackpoint>
      <Trackpoint><Time>2026-01-01T12:00:01+02:00</Time><DistanceMeters>500</DistanceMeters></Trackpoint></Activity></TrainingCenterDatabase>`);
    expect(r.time).toEqual([T0, T0 + 1]);
    expect(r.channels).toMatchObject({
      heartRate: [99, null],
      power: [150, null],
      speed: [18, null],
      distance: [null, 0.5],
    });
  });
  it('reads GPX with prefixed extensions and does not derive speed', () => {
    const pt = (s: number) =>
      `<trkpt lat="1" lon="2"><ele>5</ele><time>2026-01-01T10:00:0${s}Z</time><extensions><g:TrackPointExtension><g:hr>140</g:hr></g:TrackPointExtension></extensions></trkpt>`;
    const r = parseXml(`<gpx creator="Watch" xmlns="a" xmlns:g="b"><trk>${pt(0)}${pt(1)}</trk></gpx>`);
    expect(r.channels).toEqual({ heartRate: [140, 140], elevation: [5, 5] });
    expect(r.device).toBe('Watch');
  });
  it('explains routes without timestamps', () => {
    expect(() => parseXml('<gpx xmlns="a"><trk><trkpt lat="1" lon="2"/></trk></gpx>')).toThrow(/timestamped/);
  });
});

describe('series', () => {
  it('merges samples in the same second and sorts', () => {
    const r = buildRecording(
      [
        { time: 2, power: 5 },
        { time: 1, power: 1 },
        { time: 2.2, heartRate: 9 },
      ],
      { format: 'TCX', device: null, sport: null },
    );
    expect(r.channels).toEqual({ power: [1, 5], heartRate: [null, 9] });
  });
  it('smooths by time and never across a gap', () => {
    expect(smooth([0, 1, 2, 100, 101], [0, 3, 6, 50, 50], 2)).toEqual([1.5, 3, 4.5, 50, 50]);
    expect(smooth([0, 1, 2], [2, null, 4], 30)).toEqual([2, null, 4]);
  });
  it('aligns by timestamp, applies offsets, and breaks lines at gaps', () => {
    const [x, a, b] = chartData(
      [track([0, 1, 100], [1, 2, 3]), track([0, 1], [8, 9], { offset: 1 })],
      'power',
      0,
    );
    expect(x).toEqual([0, 1, 2, 100]);
    expect(a).toEqual([1, 2, null, 3]);
    expect(b).toEqual([undefined, 8, 9, undefined]);
  });
});

describe('gaps beside a continuous recording', () => {
  it('blanks every moment of a dropout', () => {
    const time = Array.from({ length: 60 }, (_, i) => i);
    const [, , b] = chartData([track(time, time), track([0, 1, 2, 40, 41], [1, 1, 1, 1, 1])], 'power', 0);
    expect(b.slice(3, 40).every((v) => v === null)).toBe(true);
    expect(b[40]).toBe(1);
    expect(b[50]).toBeUndefined();
  });
});

describe('offset suggestion', () => {
  const n = 1200;
  const time = Array.from({ length: n }, (_, i) => T0 + i);
  const wave = time.map(
    (_, i) => 200 + 80 * Math.sin(i / 23) + 50 * Math.sin(i / 71) + 30 * Math.sin(i / 7.3),
  );
  const ref = track(time, wave);
  it.each([[6], [-41], [3600 + 3], [-19800]])('recovers a clock error of %i s', (error) => {
    expect(
      suggestOffset(
        track(
          time.map((t) => t + error),
          wave,
        ),
        ref,
      )?.offset,
    ).toBe(-error);
  });
  it('respects an offset already set on the reference', () => {
    expect(suggestOffset(track(time, wave), { ...ref, offset: 10 })?.offset).toBe(10);
  });
  it('declines when nothing matches', () => {
    let s = 3;
    const noise = time.map(() => (s = (s * 16807) % 2147483647) % 300);
    expect(suggestOffset(track(time, noise), ref)).toBeNull();
  });
});
