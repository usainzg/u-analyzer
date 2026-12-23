import { Decoder, Stream } from '@garmin/fitsdk';
import { buildRecording, type Sample } from './recording';
import type { Recording, Sensor, SensorKind } from './types';

type Row = Record<string, unknown>;
const DEGREES = 180 / 2 ** 31;
const num = (v: unknown) => (typeof v === 'number' ? v : null);
const scale = (v: number | null, k: number) => (v === null ? null : v * k);

const title = (s: string) =>
  s.replace(/([a-z])([A-Z0-9])/g, '$1 $2').replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

/** Share of power from the right leg, 0 to 1. Without the top bit the file does not say which leg it means. */
function rightShare(balance: unknown): number | null {
  // The SDK turns the raw value 128 (right leg, 0%) into this word.
  const raw = balance === 'right' ? 128 : balance;
  if (typeof raw !== 'number' || !(raw & 0x80)) return null;
  const percent = raw & 0x7f;
  return percent <= 100 ? percent / 100 : null;
}

const KINDS: Record<string, SensorKind> = {
  heartRate: 'heartRate', bikePower: 'power', bikeCadence: 'cadence', bikeSpeed: 'speed',
  bikeSpeedCadence: 'speedCadence', strideSpeedDistance: 'foot', footpod: 'foot',
  fitnessEquipment: 'trainer', bikeTrainer: 'trainer',
};

/** External sensors listed in the file. Those without a usable ID cannot be recognised again, so they are skipped. */
function readSensors(rows: Row[]): Sensor[] {
  const found = new Map<string, Sensor>();
  for (const r of rows) {
    const kind = KINDS[String(r.antplusDeviceType ?? r.bleDeviceType ?? '')];
    const ant = r.antplusDeviceType !== undefined && num(r.antDeviceNumber);
    const id = ant || num(r.serialNumber);
    if (!kind || !id) continue;
    const key = `${ant ? 'ant' : 'serial'}:${kind}:${id}`;
    const maker = typeof r.manufacturer === 'string' ? title(r.manufacturer) : '';
    // Files repeat each sensor; keep the entry that names its maker.
    if (!found.has(key) || maker) found.set(key, { key, kind, detail: [maker, id].filter(Boolean).join(' ') });
  }
  return [...found.values()];
}

function readBattery(groups: Record<string, Row[] | undefined>): Recording['battery'] {
  // The record field means an e-bike's battery when one is connected, not the recorder's own.
  const ebike = groups.deviceInfoMesgs?.some((d) => d.antplusDeviceType === 'lightElectricVehicle');
  const reports = groups.batteryMesgs?.length
    ? groups.batteryMesgs.map((r) => [r.timestamp, r.capacity])
    : ebike ? [] : (groups.recordMesgs ?? []).map((r) => [r.timestamp, r.batterySoc]);
  const levels = new Map<number, number>();
  for (const [at, level] of reports) {
    if (at instanceof Date && typeof level === 'number' && level >= 0 && level <= 100) levels.set(Math.round(at.getTime() / 1000), level);
  }
  const rows = [...levels].sort((a, b) => a[0] - b[0]);
  return rows.length > 1 ? { time: rows.map((r) => r[0]), level: rows.map((r) => r[1]) } : null;
}

export function parseFit(buffer: ArrayBuffer): Recording {
  const decoder = new Decoder(Stream.fromArrayBuffer(buffer));
  if (!decoder.isFIT()) throw new Error('This is not a valid FIT file.');
  const { messages, errors } = decoder.read();
  const groups = messages as unknown as Record<string, Row[] | undefined>;
  const records = groups.recordMesgs ?? [];
  // A file cut short still yields the records before the damage, so only fail when there are none.
  if (!records.length) {
    throw new Error(errors.length ? 'This FIT file is damaged.' : 'This FIT file has no workout data.');
  }

  const samples = records.map((r): Sample => {
    const power = num(r.power), right = rightShare(r.leftRightBalance);
    return {
    time: r.timestamp instanceof Date ? r.timestamp.getTime() / 1000 : NaN,
    lat: scale(num(r.positionLat), DEGREES),
    lon: scale(num(r.positionLong), DEGREES),
    heartRate: num(r.heartRate),
    power,
    powerLeft: power === null || right === null ? null : power * (1 - right),
    powerRight: power === null || right === null ? null : power * right,
    cadence: num(r.cadence) === null ? null : num(r.cadence)! + (num(r.fractionalCadence) ?? 0),
    speed: scale(num(r.enhancedSpeed) ?? num(r.speed), 3.6),
    elevation: num(r.enhancedAltitude) ?? num(r.altitude),
    distance: scale(num(r.distance), 1e-3),
    };
  });

  const id = groups.fileIdMesgs?.[0] ?? {};
  const maker = typeof id.manufacturer === 'string' ? title(id.manufacturer) : null;
  const product = id.productName ?? id.garminProduct;
  const model = typeof product === 'string' ? title(product) : null;
  const sport = (groups.sessionMesgs?.[0] ?? groups.sportMesgs?.[0])?.sport;
  return buildRecording(samples, {
    format: 'FIT',
    device: [maker, model].filter(Boolean).join(' ') || null,
    sport: typeof sport === 'string' ? sport : null,
    sensors: readSensors(groups.deviceInfoMesgs ?? []),
    battery: readBattery(groups),
  });
}
