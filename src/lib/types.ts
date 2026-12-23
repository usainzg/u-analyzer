export const CHANNELS = ['heartRate', 'power', 'powerLeft', 'powerRight', 'cadence', 'speed', 'elevation', 'distance'] as const;
export type Channel = (typeof CHANNELS)[number];

/** null means the device recorded no value at that moment. */
export type Values = (number | null)[];

/** One device's recording. Values are exactly what the file contained (after unit conversion). */
export interface Recording {
  format: 'FIT' | 'TCX' | 'GPX';
  device: string | null;
  sport: string | null;
  /** Unix seconds, whole, strictly increasing. */
  time: number[];
  channels: Partial<Record<Channel, Values>>;
  /** Kept for the map; one entry per time. */
  positions: ([lat: number, lon: number] | null)[];
}

export interface Track extends Recording {
  id: string;
  fileName: string;
  name: string;
  /** Fixed for the life of the track, so hiding others never recolours it. */
  slot: number;
  /** Seconds added to every timestamp. */
  offset: number;
  hidden: (Channel | 'map')[];
  /** The meter measures the left leg and doubles it. */
  leftOnly: boolean;
}

export const CHANNEL_INFO: Record<Channel, { label: string; unit: string; digits: number }> = {
  heartRate: { label: 'Heart rate', unit: 'bpm', digits: 0 },
  power: { label: 'Power', unit: 'W', digits: 0 },
  powerLeft: { label: 'Left leg power', unit: 'W', digits: 0 },
  powerRight: { label: 'Right leg power', unit: 'W', digits: 0 },
  cadence: { label: 'Cadence', unit: 'rpm', digits: 0 },
  speed: { label: 'Speed', unit: 'km/h', digits: 1 },
  elevation: { label: 'Elevation', unit: 'm', digits: 0 },
  distance: { label: 'Distance', unit: 'km', digits: 2 },
};
