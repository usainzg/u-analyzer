import { Decoder, Encoder, Profile, Stream } from '@garmin/fitsdk';
import { describe, expect, it } from 'vitest';
import { FIT_EPOCH, MESSAGE, readFit, writeFit } from '../src/lib/reading/fit';
import { GARMIN, MAKERS, SPORTS } from '../src/lib/reading/fitNames';
import { parseFit } from '../src/lib/reading/parseFit';
import { sampleFiles } from '../src/lib/reading/sample';

// Garmin's SDK is used here only, to check this app's own reader against it.
const T0 = Date.UTC(2026, 0, 1, 10) / 1000;
const exact = (b: Uint8Array) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
function encode(messages: [number, Record<string, unknown>][]) {
  const e = new Encoder();
  for (const [n, m] of messages) e.onMesg(n as never, m as never);
  return exact(e.close());
}
/** Wraps hand-made message bytes in a file. */
function wrap(body: number[], stated = body.length) {
  const b = new Uint8Array(14 + body.length + 2);
  b.set([14, 0x20, 0, 0, stated & 255, stated >> 8, 0, 0, 46, 70, 73, 84, 0, 0]);
  b.set(body, 14);
  return b.buffer;
}

describe('own FIT reader', () => {
  it('agrees with the SDK on every value of a full ride', async () => {
    const buffer = await sampleFiles()[0].arrayBuffer();
    const decoder = new Decoder(Stream.fromArrayBuffer(buffer));
    expect(decoder.checkIntegrity()).toBe(true);
    const { messages, errors } = decoder.read();
    expect(errors).toEqual([]);
    const theirs = (messages as unknown as { recordMesgs: Record<string, never>[] }).recordMesgs;
    const ours = parseFit(buffer);
    expect(ours.time).toHaveLength(2700);
    theirs.forEach((r: Record<string, any>, i) => {
      expect(ours.time[i]).toBe(r.timestamp.getTime() / 1000);
      expect(ours.channels.heartRate![i]).toBe(r.heartRate);
      expect(ours.channels.power![i]).toBe(r.power);
      expect(ours.channels.speed![i]).toBeCloseTo(r.speed * 3.6, 6);
      expect(ours.channels.elevation![i]).toBeCloseTo(r.altitude, 6);
      expect(ours.channels.distance![i]).toBeCloseTo(r.distance / 1000, 6);
      expect(ours.positions[i]![0]).toBeCloseTo((r.positionLat * 180) / 2 ** 31, 9);
      expect(ours.positions[i]![1]).toBeCloseTo((r.positionLong * 180) / 2 ** 31, 9);
    });
    expect(ours.sensors.map((s) => s.key)).toEqual(['ant:heartRate:1234', 'ant:power:5678']);
    expect(ours.battery!.level[0]).toBe(91);
    expect(ours.sport).toBe('cycling');
  });
  it('reads what the SDK writes: names, enhanced fields, Bluetooth sensors, battery', () => {
    const at = (i: number) => new Date((T0 + i) * 1000);
    const r = parseFit(
      encode([
        [
          Profile.MesgNum.FILE_ID,
          { type: 'activity', manufacturer: 'garmin', product: 4315, timeCreated: at(0) },
        ],
        [
          Profile.MesgNum.DEVICE_INFO,
          {
            timestamp: at(0),
            deviceIndex: 1,
            sourceType: 'bluetoothLowEnergy',
            deviceType: 1,
            serialNumber: 77,
            manufacturer: 'polarElectro',
          },
        ],
        ...[0, 1].map((i): [number, Record<string, unknown>] => [
          Profile.MesgNum.RECORD,
          {
            timestamp: at(i),
            enhancedSpeed: 5,
            enhancedAltitude: -20.4,
            cadence: 80,
            fractionalCadence: 0.5,
          },
        ]),
        [Profile.MesgNum.SPORT, { sport: 'hiking' }],
      ]),
    );
    expect(r.device).toBe('Garmin Forerunner 965');
    expect(r.sport).toBe('hiking');
    expect(r.sensors).toEqual([{ key: 'serial:heartRate:77', kind: 'heartRate', detail: 'Polar 77' }]);
    expect(r.channels.speed![0]).toBeCloseTo(18);
    expect(r.channels.elevation![0]).toBeCloseTo(-20.4);
    expect(r.channels.cadence![0]).toBeCloseTo(161);
  });
  it('reads the battery of a Suunto watch, which reports it with the device, without repeating its brand', () => {
    const at = (i: number) => new Date((T0 + i) * 1000),
      watch = { manufacturer: 'suunto', product: 66, productName: 'Suunto Race 2' };
    const file = (extra: [number, Record<string, unknown>][]) =>
      parseFit(
        encode([
          [Profile.MesgNum.FILE_ID, { type: 'activity', ...watch, timeCreated: at(0) }],
          ...[0, 5400].map((i): [number, Record<string, unknown>] => [
            Profile.MesgNum.RECORD,
            { timestamp: at(i), heartRate: 120 },
          ]),
          ...extra,
        ]),
      );
    const levels = [
      [9, 73],
      [1656, 72],
      [3350, 71],
    ].map(([i, batteryLevel]): [number, Record<string, unknown>] => [
      Profile.MesgNum.DEVICE_INFO,
      { timestamp: at(i), ...watch, batteryLevel },
    ]);
    const strap = [0, 5000].map((i): [number, Record<string, unknown>] => [
      Profile.MesgNum.DEVICE_INFO,
      { timestamp: at(i), deviceIndex: 1, manufacturer: 'polarElectro', batteryLevel: 50 - i / 1000 },
    ]);
    const r = file([...levels, ...strap]);
    expect(r.device).toBe('Suunto Race 2');
    expect(r.battery).toEqual({ time: [T0 + 9, T0 + 1656, T0 + 3350], level: [73, 72, 71] });
    expect(file(strap).battery).toBeNull();
  });
  it('handles compressed times, big-endian values and third-party fields', () => {
    const t = T0 - FIT_EPOCH,
      big = [24, 16, 8, 0].map((s) => (t >>> s) & 255);
    const { rows, damaged } = readFit(
      wrap([
        0x60,
        0,
        1,
        0,
        20,
        2,
        253,
        4,
        0x86,
        7,
        2,
        0x84,
        1,
        0,
        3,
        0, // big-endian, plus a 3-byte third-party field
        0x00,
        ...big,
        1,
        44,
        9,
        9,
        9,
        0x41,
        0,
        0,
        20,
        0,
        1,
        3,
        1,
        2,
        0x80 | (1 << 5) | ((t + 2) & 31),
        150,
        0x80 | (1 << 5) | ((t + 33) & 31),
        151, // the five-bit clock has wrapped round
      ]),
    );
    expect(damaged).toBe(false);
    expect(rows.get(MESSAGE.record)).toEqual([
      { 253: t, 7: 300 },
      { 253: t + 2, 3: 150 },
      { 253: t + 33, 3: 151 },
    ]);
  });
  it('keeps what comes before the damage, and never hangs or crashes', async () => {
    const whole = await sampleFiles()[0].arrayBuffer();
    expect(parseFit(whole.slice(0, 40000)).time.length).toBeGreaterThan(1000);
    const bytes = new Uint8Array(whole);
    for (let cut = 0; cut < 400; cut++) readFit(whole.slice(0, cut));
    for (let seed = 1; seed < 200; seed++) {
      const broken = bytes.slice(0, 3000);
      for (let i = 0; i < 20; i++)
        broken[14 + ((seed * 7919 + i * 104729) % 2986)] = (seed * 31 + i * 17) & 255;
      readFit(broken.buffer);
    }
  });
  it('reads joined files', () => {
    const one = (i: number) =>
      writeFit([
        {
          message: MESSAGE.record,
          columns: [
            [253, 'uint32'],
            [3, 'uint8'],
          ],
          rows: [[T0 - FIT_EPOCH + i, 100 + i]],
        },
      ]);
    const joined = new Uint8Array([...one(0), ...one(1)]);
    expect(parseFit(joined.buffer).channels.heartRate).toEqual([100, 101]);
  });
  it('uses the right numbers for names', () => {
    const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
    const types = Profile.types as unknown as Record<string, Record<number, string>>;
    for (const [n, name] of Object.entries(SPORTS)) expect(types.sport[+n]).toBe(name);
    for (const [n, name] of Object.entries(MAKERS))
      expect(plain(types.manufacturer[+n])).toContain(plain(name));
    for (const [n, name] of Object.entries(GARMIN)) {
      const model = plain(name.replace('Forerunner', 'fr').match(/^[A-Za-z]+( \d+)?/)![0]);
      expect(plain(types.garminProduct[+n]).replace('gen', ''), name).toContain(model);
    }
  });
});
