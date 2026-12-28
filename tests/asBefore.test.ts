import { describe, expect, it } from 'vitest';
import { asBefore } from '../src/lib/comparing/asBefore';
import type { DeviceResult } from '../src/lib/measuring/results';
import type { Route } from '../src/lib/gps/route';
import type { Track } from '../src/lib/shared/types';
import type { WorkoutSummary } from '../src/lib/storage/workouts';

const seq = (n: number) => Array.from({ length: n }, (_, i) => i);
/** Metres east and north of a fixed point. */
const at = (east: number, north: number): [number, number] => [north / 111320, east / 111320];
const line = (north: number, name: string): Route => ({ name, points: [at(0, north), at(3000, north)] });
let slot = 0;
const track = (model: string, extra: Partial<Track> = {}): Track => ({
  id: `${slot}`,
  fileName: model,
  source: new Blob(),
  name: model,
  slot: slot++,
  offset: 0,
  hidden: [],
  leftOnly: false,
  model,
  mode: '',
  format: 'FIT',
  device: null,
  sport: null,
  sensors: [],
  battery: null,
  time: seq(900),
  channels: { heartRate: seq(900).map(() => 120) },
  positions: seq(900).map((i) => at(i * 3, 2)),
  ...extra,
});
const workout = (extra: Partial<WorkoutSummary> = {}, modes: [string, string][] = []): WorkoutSummary => ({
  id: 'w',
  name: 'w',
  savedAt: 0,
  start: 0,
  scores: modes.map(([model, mode]) => ({ model, mode }) as DeviceResult),
  route: null,
  devices: [],
  heartDevice: null,
  speedDevice: null,
  outdated: false,
  ...extra,
});
const open = { route: null, heartSlot: null, speedSlot: null };

describe('set up as before', () => {
  it('recognises the saved route these recordings follow most closely', () => {
    const near = line(0, 'near'),
      lane = line(30, 'next lane'),
      away = line(5000, 'elsewhere'),
      cross: Route = { name: 'crossing', points: [at(1350, -2000), at(1350, 2000)] };
    const saved = [away, cross, lane, near].map((route) => workout({ route }));
    expect(asBefore([track('A')], open, saved)!.route).toBe(near);
    expect(asBefore([track('A')], open, [workout({ route: away }), workout({ route: cross })])).toBeNull();
    // Nothing to offer once a route is chosen.
    expect(asBefore([track('A')], { ...open, route: near }, saved)).toBeNull();
  });
  it('offers the device trusted most recently, if it is here', () => {
    const [a, b] = [track('A'), track('B')];
    const earlier = [
      workout({ heartDevice: 'Strap' }),
      workout({ heartDevice: 'b' }),
      workout({ heartDevice: 'A' }),
    ];
    expect(asBefore([a, b], open, earlier)!.heart).toBe(b);
    expect(asBefore([a, b], { ...open, heartSlot: a.slot }, earlier)).toBeNull();
    // One heart rate has nothing to be compared with.
    expect(asBefore([a, track('B', { channels: {} })], open, earlier)).toBeNull();
  });
  it('leaves two of the same model alone', () => {
    const two = [track('A'), track('A')];
    expect(asBefore(two, open, [workout({ heartDevice: 'A' }, [['A', 'Dual-band']])])).toBeNull();
  });
  it('fills in the GPS mode each device used last, but never replaces one', () => {
    const [a, b, c] = [track('A'), track('B', { mode: 'GPS only' }), track('C')];
    const earlier = [
      workout({}, [
        ['a', 'Dual-band'],
        ['B', 'Dual-band'],
      ]),
      workout({}, [
        ['A', 'Old'],
        ['C', ''],
      ]),
    ];
    expect(asBefore([a, b, c], open, earlier)!.modes).toEqual([{ track: a, mode: 'Dual-band' }]);
  });
});
