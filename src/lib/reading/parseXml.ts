// Turns a TCX or GPX file into a recording.
import { attribute, readXml, textOf, type Node } from './readXml';
import { buildRecording, type Sample } from './recording';
import type { Recording } from '../shared/types';

function all(root: Node, name: string, out: Node[] = []): Node[] {
  for (const n of root.children) {
    if (n.name === name) out.push(n);
    all(n, name, out);
  }
  return out;
}
function first(root: Node, name: string): Node | undefined {
  for (const n of root.children) {
    const found = n.name === name ? n : first(n, name);
    if (found) return found;
  }
}
const words = (n: Node | undefined) => (n && textOf(n).trim()) || null;

/** The first element of each name inside a point. One visit, because long files have tens of thousands of points. */
function contents(point: Node): Map<string, Node> {
  const found = new Map<string, Node>();
  const visit = (parent: Node) => {
    for (const n of parent.children) {
      if (!found.has(n.name)) found.set(n.name, n);
      visit(n);
    }
  };
  visit(point);
  return found;
}

function firstNumber(from: Node | Map<string, Node>, ...names: string[]): number | null {
  for (const name of names) {
    const t = words(from instanceof Map ? from.get(name) : first(from, name));
    if (t !== null && Number.isFinite(Number(t))) return Number(t);
  }
  return null;
}
const scale = (v: number | null, k: number) => (v === null ? null : v * k);
const seconds = (from: Map<string, Node>, name: string) => Date.parse(words(from.get(name)) ?? '') / 1000;

export function parseXml(source: string): Recording {
  const root = readXml(source);
  if (root.name === 'TrainingCenterDatabase') return parseTcx(root);
  if (root.name === 'gpx') return parseGpx(root);
  throw new Error('This XML file is neither TCX nor GPX.');
}

function parseTcx(doc: Node): Recording {
  const samples = all(doc, 'Trackpoint').map((point): Sample => {
    const p = contents(point),
      hr = p.get('HeartRateBpm');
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
  const creator = first(doc, 'Creator');
  const activity = first(doc, 'Activity');
  return buildRecording(samples, {
    format: 'TCX',
    device: creator ? words(first(creator, 'Name')) : null,
    firmware:
      creator && firstNumber(creator, 'VersionMajor') !== null
        ? `${firstNumber(creator, 'VersionMajor')}.${firstNumber(creator, 'VersionMinor') ?? 0}`
        : null,
    sport: activity ? attribute(activity, 'Sport') : null,
  });
}

function parseGpx(doc: Node): Recording {
  const samples = all(doc, 'trkpt').map((point): Sample => {
    const p = contents(point);
    return {
      time: seconds(p, 'time'),
      lat: Number(attribute(point, 'lat') ?? NaN),
      lon: Number(attribute(point, 'lon') ?? NaN),
      heartRate: firstNumber(p, 'hr', 'heartrate'),
      power: firstNumber(p, 'power', 'PowerInWatts'),
      cadence: firstNumber(p, 'cad', 'cadence'),
      speed: scale(firstNumber(p, 'speed'), 3.6),
      elevation: firstNumber(p, 'ele'),
      distance: null,
    };
  });
  const track = first(doc, 'trk');
  return buildRecording(samples, {
    format: 'GPX',
    device: attribute(doc, 'creator'),
    sport: track ? words(first(track, 'type')) : null,
  });
}
