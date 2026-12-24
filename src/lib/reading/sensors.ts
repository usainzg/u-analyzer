// Paired sensors: which one supplied each metric, and the names given to them.
import type { Channel, Sensor, SensorKind, Track } from '../shared/types';

export const KIND_LABEL: Record<SensorKind, string> = {
  heartRate: 'Heart rate',
  power: 'Power',
  cadence: 'Cadence',
  speed: 'Speed',
  speedCadence: 'Speed and cadence',
  foot: 'Foot pod',
  trainer: 'Trainer',
};

/** Which paired sensor most likely supplied a metric, best first. */
const SOURCES: Partial<Record<Channel, SensorKind[]>> = {
  heartRate: ['heartRate'],
  power: ['power', 'trainer'],
  powerLeft: ['power'],
  powerRight: ['power'],
  cadence: ['cadence', 'speedCadence'],
  speed: ['speed', 'speedCadence'],
};

export type SensorNames = Record<string, string>;

export function sensorFor(track: Track, channel: Channel): Sensor | null {
  for (const kind of SOURCES[channel] ?? []) {
    const found = track.sensors.filter((s) => s.kind === kind);
    // With two of a kind the file does not say which one was used, so do not guess.
    if (found.length) return found.length === 1 ? found[0] : null;
  }
  return null;
}

/** Name to show on one metric's chart: the sensor the user named, if there is one, plus its recorder. */
export function lineName(track: Track, channel: Channel, names: SensorNames): string {
  const sensor = sensorFor(track, channel);
  const name = sensor && names[sensor.key];
  return name ? `${name} · ${track.name}` : track.name;
}

// Named after the app's first title. Changing it would lose what people have saved.
const KEY = 'plumbline.sensors';

export function loadSensorNames(): SensorNames {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    if (!stored || typeof stored !== 'object') return {};
    return Object.fromEntries(
      Object.entries(stored).filter((e): e is [string, string] => typeof e[1] === 'string'),
    );
  } catch {
    return {};
  }
}

export function saveSensorNames(names: SensorNames) {
  try {
    localStorage.setItem(
      KEY,
      JSON.stringify(Object.fromEntries(Object.entries(names).filter(([, v]) => v.trim()))),
    );
  } catch {
    /* Private windows may refuse storage; the names still work until the page closes. */
  }
}
