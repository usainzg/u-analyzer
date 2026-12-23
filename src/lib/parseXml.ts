import { buildRecording, type Sample } from './recording';
import type { Recording } from './types';

// Vendors use different prefixes for the same extension, so match on local names only.
const all = (el: Document | Element, name: string) => [...el.getElementsByTagNameNS('*', name)];
const text = (el: Document | Element, name: string) => all(el, name)[0]?.textContent?.trim() || null;

function firstNumber(el: Element, ...names: string[]): number | null {
  for (const name of names) {
    const t = text(el, name);
    if (t !== null && Number.isFinite(Number(t))) return Number(t);
  }
  return null;
}
const scale = (v: number | null, k: number) => (v === null ? null : v * k);
const seconds = (el: Element, name: string) => Date.parse(text(el, name) ?? '') / 1000;

export function parseXml(source: string): Recording {
  const doc = new DOMParser().parseFromString(source.replace(/^\uFEFF?\s*/, ''), 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('This file is damaged: its XML is not valid.');
  const root = doc.documentElement.localName;
  if (root === 'TrainingCenterDatabase') return parseTcx(doc);
  if (root === 'gpx') return parseGpx(doc);
  throw new Error('This XML file is neither TCX nor GPX.');
}

function parseTcx(doc: Document): Recording {
  const samples = all(doc, 'Trackpoint').map((p): Sample => {
    const hr = all(p, 'HeartRateBpm')[0];
    return {
      time: seconds(p, 'Time'),
      lat: firstNumber(p, 'LatitudeDegrees'),
      lon: firstNumber(p, 'LongitudeDegrees'),
      heartRate: hr ? firstNumber(hr, 'Value') : null,
      power: firstNumber(p, 'Watts'),
      cadence: firstNumber(p, 'Cadence', 'RunCadence'),
      speed: scale(firstNumber(p, 'Speed'), 3.6),
      elevation: firstNumber(p, 'AltitudeMeters'),
      distance: scale(firstNumber(p, 'DistanceMeters'), 1e-3),
    };
  });
  const creator = all(doc, 'Creator')[0];
  return buildRecording(samples, {
    format: 'TCX',
    device: creator ? text(creator, 'Name') : null,
    firmware: creator && firstNumber(creator, 'VersionMajor') !== null ? `${firstNumber(creator, 'VersionMajor')}.${firstNumber(creator, 'VersionMinor') ?? 0}` : null,
    sport: all(doc, 'Activity')[0]?.getAttribute('Sport') ?? null,
  });
}

function parseGpx(doc: Document): Recording {
  const samples = all(doc, 'trkpt').map((p): Sample => ({
    time: seconds(p, 'time'),
    lat: Number(p.getAttribute('lat') ?? NaN),
    lon: Number(p.getAttribute('lon') ?? NaN),
    heartRate: firstNumber(p, 'hr', 'heartrate'),
    power: firstNumber(p, 'power', 'PowerInWatts'),
    cadence: firstNumber(p, 'cad', 'cadence'),
    speed: scale(firstNumber(p, 'speed'), 3.6),
    elevation: firstNumber(p, 'ele'),
    distance: null,
  }));
  const track = all(doc, 'trk')[0];
  return buildRecording(samples, {
    format: 'GPX',
    device: doc.documentElement.getAttribute('creator'),
    sport: track ? text(track, 'type') : null,
  });
}
