// The main data types: Recording, Track and the channels they hold.
import type { Wear } from '../measuring/conditions';

export const CHANNELS = [
  'heartRate',
  'power',
  'powerLeft',
  'powerRight',
  'cadence',
  'speed',
  'elevation',
  'distance',
] as const;
export type Channel = (typeof CHANNELS)[number];

/** null means the device recorded no value at that moment. */
export type Values = (number | null)[];

export type SensorKind = 'heartRate' | 'power' | 'cadence' | 'speed' | 'speedCadence' | 'foot' | 'trainer';

export interface Sensor {
  /** Identifies the physical sensor, so its name carries over to other files. */
  key: string;
  kind: SensorKind;
  /** What the file says about it, such as "Garmin 12345". */
  detail: string;
}

/** One device's recording. Values are exactly what the file contained (after unit conversion). */
export interface Recording {
  format: 'FIT' | 'TCX' | 'GPX';
  device: string | null;
  sport: string | null;
  /** Unix seconds, whole, strictly increasing. */
  time: number[];
  channels: Partial<Record<Channel, Values>>;
  /** Kept for the map; one entry per time. */
  sensors: Sensor[];
  /** Battery percentage reports, if the device writes them. */
  battery: { time: number[]; level: number[] } | null;
  positions: ([lat: number, lon: number] | null)[];
  /** Accuracy the device claims for each position, in metres. */
  accuracy?: Values;
  firmware?: string | null;
  /** When the timer was stopped and started again, if the file says so. */
  pauses?: [from: number, to: number][];
}

export interface Track extends Recording {
  id: string;
  fileName: string;
  /** The original file, untouched. */
  source: Blob;
  name: string;
  /** Fixed for the life of the track, so hiding others never recolours it. */
  slot: number;
  /** Seconds added to every timestamp. */
  offset: number;
  hidden: (Channel | 'map')[];
  /** The meter measures the left leg and doubles it. */
  leftOnly: boolean;
  /** Device name for the scoreboard; empty means use what the file says. */
  model: string;
  /** Satellite mode it recorded with, in the user's words. */
  mode: string;
  /** Battery percentages typed in by hand. */
  batteryStart?: number | null;
  batteryEnd?: number | null;
  /** Hours the maker promises, typed in by hand. */
  batteryClaim?: number | null;
  /** What was switched on, as ticked by the user. Left out until they change it. */
  usage?: string[];
  /** Where it was worn, when the user said so. */
  wear?: Wear | null;
}

export const CHANNEL_INFO: Record<Channel, { label: string; unit: string; digits: number }> = {
  heartRate: { label: 'Heart rate', unit: 'bpm', digits: 0 },
  power: { label: 'Power', unit: 'W', digits: 0 },
  powerLeft: { label: 'Left leg power', unit: 'W', digits: 0 },
  powerRight: { label: 'Right leg power', unit: 'W', digits: 0 },
  cadence: { label: 'Cadence', unit: 'per min', digits: 0 },
  speed: { label: 'Speed', unit: 'km/h', digits: 1 },
  elevation: { label: 'Elevation', unit: 'm', digits: 0 },
  distance: { label: 'Distance', unit: 'km', digits: 2 },
};
