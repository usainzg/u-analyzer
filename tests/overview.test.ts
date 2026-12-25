import { describe, expect, it } from 'vitest';
import { overview } from '../src/lib/measuring/overview';
import { measureWorkout, type Setup } from '../src/lib/measuring/results';
import { sampleFiles, sampleRoute } from '../src/lib/reading/sample';
import { readTrack } from '../src/lib/reading/readTrack';
import type { Track } from '../src/lib/shared/types';

const none: Setup = { route: null, sections: [], lapLine: null, heartSlot: null, speedSlot: null };
const open = () =>
  Promise.all(sampleFiles().map(async (f, slot) => ({ ...(await readTrack(f, f.name)), slot })));
const look = (tracks: Track[], setup: Setup = none) => overview(tracks, measureWorkout(tracks, setup), setup);
const line = (o: ReturnType<typeof look>, key: string) => o.lines.find((l) => l.measure.key === key);
const levels = (t: Track, batteryStart: number, batteryEnd: number): Track => ({
  ...t,
  batteryStart,
  batteryEnd,
});

describe('results overview', () => {
  it('shows GPS results once there is a route, and asks for one before', async () => {
    const tracks = await open();
    expect(look(tracks).missing.map((m) => m.group)).toContain('gps');
    expect(line(look(tracks), 'error')).toBeUndefined();
    const known = look(tracks, { ...none, route: sampleRoute() });
    expect(known.missing.map((m) => m.group)).not.toContain('gps');
    const { values, best } = line(known, 'error')!;
    expect(best).toEqual([0]);
    expect(values[0]!).toBeLessThan(values[2]!);
    // The trainer has no GPS.
    expect(values[1]).toBeNull();
  });
  it('marks the device the others are judged against', async () => {
    const tracks = await open(),
      heart = line(look(tracks, { ...none, heartSlot: 0 }), 'heart5')!;
    expect(heart.reference).toBe(0);
    expect(heart.values[0]).toBeNull();
    expect(heart.values[2]).toBeGreaterThan(0);
  });
  it('asks which device to trust when none has a strap', async () => {
    const tracks = (await open()).map((t) => ({ ...t, sensors: [] }));
    expect(look(tracks).missing.map((m) => m.group)).toContain('heart');
    expect(look(tracks, { ...none, heartSlot: 0 }).missing.map((m) => m.group)).not.toContain('heart');
    // A single device has nothing to be compared with.
    expect(look([tracks[0]]).missing.map((m) => m.group)).not.toContain('heart');
  });
  it('names a battery winner only when whole percents are enough to tell', async () => {
    const [a, b, c] = (await open()).map((t) => ({ ...t, battery: null }));
    expect(look([a, b, c]).missing.map((m) => m.group)).toContain('battery');
    expect(line(look([a, levels(b, 90, 80), levels(c, 90, 79)]), 'battery')!.best).toEqual([]);
    const clear = look([a, levels(b, 90, 80), levels(c, 90, 60)]);
    expect(line(clear, 'battery')!.best).toEqual([1]);
    expect(clear.missing.map((m) => m.group)).not.toContain('battery');
  });
});
