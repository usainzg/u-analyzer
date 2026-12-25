// Sorts and cleans samples, whatever file they came from.
import { CHANNELS, type Channel, type Recording } from '../shared/types';

export type Sample = {
  time: number;
  lat?: number | null;
  lon?: number | null;
  accuracy?: number | null;
} & Partial<Record<Channel, number | null | undefined>>;

export const isFootSport = (sport: string | null) => /run|walk|hik/i.test(sport ?? '');

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** Sort samples, merge those sharing a second, and drop channels that hold no data. */
export function buildRecording(
  samples: Sample[],
  meta: Pick<Recording, 'format' | 'device' | 'sport'> &
    Partial<Pick<Recording, 'sensors' | 'battery' | 'firmware' | 'pauses'>>,
): Recording {
  const bySecond = new Map<number, Sample>();
  for (const s of samples) {
    if (!Number.isFinite(s.time)) continue;
    const time = Math.round(s.time);
    const merged: Sample = { ...bySecond.get(time), time };
    for (const key of [...CHANNELS, 'lat', 'lon', 'accuracy'] as const) {
      const v = num(s[key]);
      if (v !== null) merged[key] = v;
    }
    bySecond.set(time, merged);
  }
  const rows = [...bySecond.values()].sort((a, b) => a.time - b.time);
  if (rows.length < 2)
    throw new Error(
      'No timestamped data points were found in this file. If it is a planned route, load it as a known route in the GPS tab.',
    );

  const channels: Recording['channels'] = {};
  for (const c of CHANNELS) {
    const values = rows.map((r) => num(r[c]));
    if (values.some((v) => v !== null)) channels[c] = values;
  }
  if (channels.cadence && isFootSport(meta.sport)) channels.cadence = toStepsPerMinute(channels.cadence);

  const accuracy = rows.map((r) => num(r.accuracy));
  return {
    sensors: [],
    battery: null,
    ...meta,
    time: rows.map((r) => r.time),
    channels,
    positions: rows.map((r) => (num(r.lat) !== null && num(r.lon) !== null ? [r.lat!, r.lon!] : null)),
    ...(accuracy.some((v) => v !== null) && { accuracy }),
  };
}

/** Most files store foot cadence for one leg, some store both; tell them apart by the median. */
function toStepsPerMinute(values: (number | null)[]) {
  const moving = values.filter((v): v is number => v !== null && v > 0).sort((a, b) => a - b);
  const median = moving[Math.floor(moving.length / 2)] ?? 0;
  return median > 0 && median < 120 ? values.map((v) => (v === null ? null : v * 2)) : values;
}
