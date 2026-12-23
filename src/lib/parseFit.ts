import { Decoder, Stream } from '@garmin/fitsdk';
import { buildRecording, type Sample } from './recording';
import type { Recording } from './types';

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
  });
}
