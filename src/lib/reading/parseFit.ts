// Turns a FIT file into a recording.
import { FIT_EPOCH, isFit, MESSAGE, readFit, TIMESTAMP, type FitRow, type FitValue } from './fit';
import { GARMIN, MAKERS, SPORTS } from './fitNames';
import { buildRecording, type Sample } from './recording';
import type { Recording, Sensor, SensorKind } from '../shared/types';

/** FIT stores angles as fractions of half a turn. */
export const DEGREES = 180 / 2 ** 31;
/** Field numbers of a position in a record. */
export const LAT = 0,
  LON = 1;

const num = (v: FitValue | undefined) => (typeof v === 'number' ? v : null);
/** Undo the format's storage: divide by its scale, then subtract its offset. */
const real = (v: FitValue | undefined, scale: number, offset = 0) =>
  typeof v === 'number' ? v / scale - offset : null;
const time = (r: FitRow) => (typeof r[TIMESTAMP] === 'number' ? r[TIMESTAMP] + FIT_EPOCH : NaN);

/** Share of power from the right leg, 0 to 1. Without the top bit the file does not say which leg it means. */
function rightShare(raw: number | null): number | null {
  if (raw === null || !(raw & 0x80)) return null;
  const percent = raw & 0x7f;
  return percent <= 100 ? percent / 100 : null;
}

const ANT_KINDS: Record<number, SensorKind> = {
  11: 'power',
  17: 'trainer',
  120: 'heartRate',
  121: 'speedCadence',
  122: 'cadence',
  123: 'speed',
  124: 'foot',
};
const BLUETOOTH_KINDS: Record<number, SensorKind> = {
  1: 'heartRate',
  2: 'power',
  3: 'speedCadence',
  4: 'speed',
  5: 'cadence',
  6: 'foot',
  7: 'trainer',
};
const ANT = 1,
  BLUETOOTH = 3,
  E_BIKE = 20;

/** External sensors listed in the file. Those without a usable ID cannot be recognised again, so they are skipped. */
function readSensors(rows: FitRow[]): Sensor[] {
  const found = new Map<string, Sensor>();
  for (const { 1: type, 2: maker, 3: serial, 21: antNumber, 25: source } of rows) {
    if (typeof type !== 'number') continue;
    const kind = source === ANT ? ANT_KINDS[type] : source === BLUETOOTH ? BLUETOOTH_KINDS[type] : undefined;
    const ant = source === ANT && num(antNumber);
    const id = ant || num(serial);
    if (!kind || !id) continue;
    const key = `${ant ? 'ant' : 'serial'}:${kind}:${id}`;
    const name = MAKERS[Number(maker)] ?? '';
    // Files repeat each sensor; keep the entry that names its maker.
    if (!found.has(key) || name) found.set(key, { key, kind, detail: [name, id].filter(Boolean).join(' ') });
  }
  return [...found.values()];
}

/** Whether a row about a device describes the recorder itself, not a sensor. Some makers do not number their devices. */
const isRecorder = (d: FitRow, [file]: FitRow[]) =>
  d[0] !== undefined
    ? d[0] === 0
    : d[1] === undefined &&
      d[25] !== ANT &&
      d[25] !== BLUETOOTH &&
      [
        [2, 1],
        [4, 2],
      ].every(([a, b]) => d[a] === undefined || file?.[b] === undefined || d[a] === file[b]);

function readBattery(
  records: FitRow[],
  reports: FitRow[],
  devices: FitRow[],
  file: FitRow[],
): Recording['battery'] {
  // The record field means an e-bike's battery when one is connected, not the recorder's own.
  const ebike = devices.some((d) => d[25] === ANT && d[1] === E_BIKE);
  const own = devices.filter((d) => isRecorder(d, file));
  return (
    levelsOf(reports.map((r) => [time(r), num(r[2])])) ??
    levelsOf(ebike ? [] : records.map((r) => [time(r), real(r[81], 2)])) ??
    // Suunto writes a new line about the watch each time its level drops.
    levelsOf(own.map((d) => [time(d), num(d[32])]))
  );
}

function levelsOf(pairs: [at: number, level: number | null][]): Recording['battery'] {
  const levels = new Map<number, number>();
  for (const [at, level] of pairs) {
    if (!Number.isNaN(at) && level !== null && level >= 0 && level <= 100) levels.set(at, level);
  }
  const rows = [...levels].sort((a, b) => a[0] - b[0]);
  return rows.length > 1 ? { time: rows.map((r) => r[0]), level: rows.map((r) => r[1]) } : null;
}

function deviceName({ 1: maker, 2: product, 8: name }: FitRow): string | null {
  const brand = MAKERS[Number(maker)];
  const model =
    typeof name === 'string'
      ? name
      : maker === 1 && typeof product === 'number'
        ? (GARMIN[product] ?? `product ${product}`)
        : '';
  // Some makers repeat their brand in the name of the model.
  return (
    (brand && model.toLowerCase().startsWith(`${brand.toLowerCase()} `)
      ? model
      : [brand, model].filter(Boolean).join(' ')) || null
  );
}

/** Version of the software in the recording device, not in its sensors. */
function firmware(creators: FitRow[], devices: FitRow[]): string | null {
  const v = num(creators[0]?.[0]) ?? num(devices.find((d) => d[0] === 0 && d[5] !== undefined)?.[5]);
  return v ? (v / 100).toFixed(2) : null;
}

const TIMER = 0,
  START = 0,
  STOPS = [1, 4];

/** From each stop of the timer to the next start. The last stop ends the workout. */
function readPauses(events: FitRow[]): [number, number][] {
  const out: [number, number][] = [];
  let since: number | null = null;
  for (const e of events) {
    if (e[0] !== TIMER || Number.isNaN(time(e))) continue;
    if (e[1] === START) {
      if (since !== null && time(e) > since) out.push([since, time(e)]);
      since = null;
    } else if (STOPS.includes(Number(e[1]))) since ??= time(e);
  }
  return out;
}

export function parseFit(buffer: ArrayBuffer): Recording {
  if (!isFit(buffer)) throw new Error('This is not a valid FIT file.');
  const { rows, damaged } = readFit(buffer);
  const all = (message: number) => rows.get(message) ?? [];
  const records = all(MESSAGE.record),
    devices = all(MESSAGE.deviceInfo);
  // A file cut short still yields the records before the damage, so only fail when there are none.
  if (!records.length)
    throw new Error(damaged ? 'This FIT file is damaged.' : 'This FIT file has no workout data.');

  const samples = records.map((r): Sample => {
    const power = num(r[7]),
      right = rightShare(num(r[30])),
      cadence = num(r[4]);
    const speed = real(r[73] ?? r[6], 1000),
      lat = num(r[LAT]),
      lon = num(r[LON]),
      distance = real(r[5], 100);
    return {
      time: time(r),
      lat: lat === null ? null : lat * DEGREES,
      lon: lon === null ? null : lon * DEGREES,
      accuracy: num(r[31]),
      heartRate: num(r[3]),
      power,
      powerLeft: power === null || right === null ? null : power * (1 - right),
      powerRight: power === null || right === null ? null : power * right,
      cadence: cadence === null ? null : cadence + (real(r[53], 128) ?? 0),
      speed: speed === null ? null : speed * 3.6,
      elevation: real(r[78] ?? r[2], 5, 500),
      distance: distance === null ? null : distance / 1000,
    };
  });

  const sport = all(MESSAGE.session)[0]?.[5] ?? all(MESSAGE.sport)[0]?.[0];
  return buildRecording(samples, {
    format: 'FIT',
    device: deviceName(all(MESSAGE.fileId)[0] ?? {}),
    sport: SPORTS[Number(sport)] ?? null,
    sensors: readSensors(devices),
    firmware: firmware(all(MESSAGE.creator), devices),
    pauses: readPauses(all(MESSAGE.event)),
    battery: readBattery(records, all(MESSAGE.battery), devices, all(MESSAGE.fileId)),
  });
}
