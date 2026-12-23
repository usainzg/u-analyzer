import { Encoder, Profile } from '@garmin/fitsdk';
import type { Route } from './route';
import type { Section } from './sections';

const START = Date.UTC(2026, 4, 9, 8, 0, 0);

/** The exact loop the simulated ride follows, three times round. */
export const sampleRoute = (): Route => ({
  name: 'Simulated loop',
  points: Array.from({ length: 541 }, (_, i) => {
    const a = (i / 540) * Math.PI * 2;
    return [45 + 0.01 * Math.sin(a), 5 + (0.05 / 3) * Math.cos(a)];
  }),
});

export const sampleSections = (): Section[] => [
  { id: 'sample-open', kind: 'open', from: START / 1000 + 120, to: START / 1000 + 900 },
  { id: 'sample-trees', kind: 'trees', from: START / 1000 + 980, to: START / 1000 + 1100 },
];

/** Simulated ride recorded by three imaginary devices, so the app can be tried without files. */
export function sampleFiles(): File[] {
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) - 0.5;
  const start = START;
  const n = 2700;
  const truth: { p: number; h: number; c: number; v: number; e: number; d: number; lat: number; lon: number }[] = [];
  let h = 95, d = 0, wander = 0, v = 20;
  for (let i = 0; i < n; i++) {
    const hard = i > 600 && i < 2300 && (i - 600) % 420 < 240;
    wander = wander * 0.97 + rand() * 9;
    const p = Math.max(0, (hard ? 285 : 150) + wander + rand() * 24);
    h += ((hard ? 168 : 128) - h) / 45 + rand() * 0.5;
    v += ((hard ? 37 : 28) - v) / 20 + rand() * 0.4;
    d += v / 3.6;
    const a = (i / n) * Math.PI * 2;
    truth.push({ p, h, c: (hard ? 94 : 84) + rand() * 4, v, d, e: 120 + 45 * Math.sin(a * 2) + 12 * Math.sin(a * 7),
      lat: 45 + 0.01 * Math.sin(3 * a), lon: 5 + (0.05 / 3) * Math.cos(3 * a) });
  }
  const iso = (i: number, shift: number) => new Date(start + (i + shift) * 1000).toISOString();

  const tcx = (name: string, from: number, shift: number, row: (t: (typeof truth)[0], i: number) => string) =>
    new File([`<?xml version="1.0"?><TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2"><Activities><Activity Sport="Biking"><Lap><Track>${
      truth.map((t, i) => (i < from ? '' : row(t, i) && `<Trackpoint><Time>${iso(i, shift)}</Time>${row(t, i)}</Trackpoint>`)).join('')
    }</Track></Lap></Activity></Activities></TrainingCenterDatabase>`], name);
  const ext = (p: number, s: number) => `<Extensions><TPX xmlns="http://www.garmin.com/xmlschemas/ActivityExtension/v2"><Speed>${(s / 3.6).toFixed(2)}</Speed><Watts>${Math.round(p)}</Watts></TPX></Extensions>`;

  const headUnit = () => {
    const encoder = new Encoder();
    const write = (kind: number, message: object) => encoder.onMesg(kind as never, message as never);
    const semicircles = (degrees: number) => Math.round((degrees * 2 ** 31) / 180);
    write(Profile.MesgNum.FILE_ID, { type: 'activity', manufacturer: 'development', timeCreated: new Date(start) });
    const sensor = (deviceIndex: number, antplusDeviceType: number, antDeviceNumber: number) =>
      write(Profile.MesgNum.DEVICE_INFO, { timestamp: new Date(start), deviceIndex, sourceType: 'antplus', deviceType: antplusDeviceType, antDeviceNumber, manufacturer: 'development' });
    sensor(1, 120, 1234);
    sensor(2, 11, 5678);
    for (let i = 0; i < n; i += 300) write(Profile.MesgNum.BATTERY, { timestamp: new Date(start + i * 1000), capacity: 91 - Math.floor(i / 450) });
    truth.forEach((t, i) => write(Profile.MesgNum.RECORD, {
      timestamp: new Date(start + i * 1000), heartRate: Math.round(t.h), power: Math.round(t.p), cadence: Math.round(t.c),
      // Top bit set: the percentage below it is the right leg's share.
      leftRightBalance: 128 + Math.round(48 + 2 * Math.sin(i / 200)),
      speed: t.v / 3.6, altitude: t.e, distance: t.d, positionLat: semicircles(t.lat), positionLong: semicircles(t.lon),
    }));
    write(Profile.MesgNum.SESSION, { timestamp: new Date(start + n * 1000), sport: 'cycling' });
    return encoder.close() as Uint8Array<ArrayBuffer>;
  };

  return [
    new File([headUnit()], 'Head unit + pedals (simulated).fit'),
    tcx('Smart trainer (simulated).tcx', 14, 6, (t) =>
      `<DistanceMeters>${(t.d * 1.012).toFixed(1)}</DistanceMeters><Cadence>${Math.round(t.c)}</Cadence>${ext(t.p * 0.97 - 2, t.v * 1.012)}`),
    new File([`<?xml version="1.0"?><gpx version="1.1" creator="Optical watch (simulated)" xmlns="http://www.topografix.com/GPX/1/1"><trk><type>cycling</type><trkseg>${
      truth.map((t, i) => {
        if (i > 1500 && i < 1590) return '';
        const lagged = truth[Math.max(0, i - 9)].h + (i > 640 && i < 760 ? -22 : 0) + rand() * 3;
        // One bad patch, as under trees: about 35 m off at its worst.
        const stray = i > 1000 && i < 1080 ? 3.2e-4 * Math.sin(((i - 1000) / 80) * Math.PI) : 0;
        return `<trkpt lat="${(t.lat + stray + 4e-5 * Math.sin(i / 37)).toFixed(6)}" lon="${(t.lon + 6e-5 * Math.sin(i / 53)).toFixed(6)}"><ele>${(t.e + 6).toFixed(1)}</ele><time>${iso(i, 0)}</time><extensions><hr>${Math.round(lagged)}</hr></extensions></trkpt>`;
      }).join('')
    }</trkseg></trk></gpx>`], 'Optical watch (simulated).gpx'),
  ];
}
