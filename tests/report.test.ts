import { describe, expect, it } from 'vitest';
import { NO_NOTES } from '../src/lib/measuring/conditions';
import { areasFor, cutLines, endsOf, frame, isHidden, outside } from '../src/lib/sharing/hiding';
import { projector } from '../src/lib/gps/gps';
import { readTrack } from '../src/lib/reading/readTrack';
import { buildReport, chartSvg, mapSvg, type ReportOptions } from '../src/lib/sharing/report';
import { measureWorkout } from '../src/lib/measuring/results';
import { sampleFiles, sampleRoute } from '../src/lib/reading/sample';
import type { Track } from '../src/lib/shared/types';

const options: ReportOptions = { title: 'Test', map: true, hide: 500, heart: true, date: false, note: false };
const open = () =>
  Promise.all(sampleFiles().map(async (f, slot) => ({ ...(await readTrack(f, f.name)), slot })));
const setup = { route: sampleRoute(), sections: [], lapLine: null, heartSlot: null, speedSlot: null };
const make = (tracks: Track[], o: Partial<ReportOptions> = {}, notes = NO_NOTES) =>
  buildReport(
    { tracks, results: measureWorkout(tracks, setup), route: setup.route, notes, smoothing: 0, pace: false },
    { ...options, ...o },
  );

describe('hiding places', () => {
  it('always covers the distance asked for, away from the middle', () => {
    for (let n = 0; n < 100; n++) {
      const at: [number, number] = [n / 2, 5],
        [c] = areasFor([at], 500),
        off = Math.hypot(...projector(at)(c.at));
      expect(c.radius - off).toBeGreaterThanOrEqual(499);
      expect(off).toBeGreaterThan(90);
    }
    expect(
      areasFor(
        [
          [45, 7],
          [45.2, 7],
        ],
        500,
      ),
    ).toHaveLength(2);
    expect(areasFor([[45, 7]], 0)).toEqual([]);
  });
  it('hides a place the same way every time, or pictures together would give it away', () => {
    const [first] = areasFor([[45.5, 8]], 500);
    for (let n = 0; n < 20; n++) expect(areasFor([[45.5, 8]], 500)).toEqual([first]);
    expect(JSON.parse(localStorage.getItem('u-analyzer.hidden')!)).toContainEqual(first);
    // A start a few steps away is covered by the same area, unless that would show too much.
    const [other] = areasFor([[45.5001, 8]], 500);
    expect(Math.hypot(...projector([45.5001, 8])(other.at))).toBeLessThanOrEqual(other.radius - 500 + 1);
  });
  it('cuts map lines and gives back the same coordinates', () => {
    const area = { at: [45, 5] as [number, number], radius: 100, hide: 50 };
    const cut = cutLines(
      [
        [
          [4.99, 45],
          [5.01, 45],
        ],
      ],
      [area],
    );
    expect(cut).toHaveLength(2);
    expect(cut[0][0][0]).toBeCloseTo(4.99, 9);
    for (const [lon, lat] of cut.flat()) expect(isHidden([lat, lon], [area])).toBe(false);
    expect(
      cutLines(
        [
          [
            [1, 2],
            [3, 4],
          ],
        ],
        [],
      ),
    ).toEqual([
      [
        [1, 2],
        [3, 4],
      ],
    ]);
    expect(
      endsOf(
        [],
        [
          [1, 2],
          [3, 4],
          [5, 6],
        ],
      ),
    ).toEqual([
      [1, 2],
      [5, 6],
    ]);
  });
  it('frames the tracks in view, not the whole view', () => {
    const view: [number, number, number, number] = [0, 0, 9, 9];
    expect(
      frame(
        [
          [
            [1, 1],
            [8, 4],
            [20, 20],
          ],
        ],
        view,
      ),
    ).toEqual([1, 1, 8, 4]);
    expect(
      frame(
        [
          [
            [4, 5],
            [4, 5],
          ],
        ],
        view,
      ),
    ).toEqual([2.5, 3.5, 5.5, 6.5]);
    expect(frame([[[20, 20]]], view)).toEqual(view);
  });
  it('cuts lines, also where a long step jumps across', () => {
    const area = [{ at: [0, 0] as [number, number], radius: 100 }];
    expect(
      outside(
        [
          [
            [-300, 0],
            [-200, 0],
            [200, 0],
            [300, 0],
          ],
        ],
        area,
      ),
    ).toEqual([
      [
        [-300, 0],
        [-200, 0],
      ],
      [
        [200, 0],
        [300, 0],
      ],
    ]);
    expect(
      outside(
        [
          [
            [-50, 0],
            [0, 0],
            [50, 0],
          ],
        ],
        area,
      ),
    ).toEqual([]);
  });
  it('draws nothing near the start on any pass, and nothing at all when everything is near it', async () => {
    const [head] = await open();
    const count = (s: string | null) => (s?.match(/[ML]/g) ?? []).length;
    const whole = count(mapSvg([head], null, 0)),
      cut = count(mapSvg([head], null, 500));
    expect(cut).toBeGreaterThan(0);
    // Three laps pass the start, so each loses its share of a 7.6 km loop.
    expect(cut).toBeLessThan(whole * 0.92);
    expect(mapSvg([head], null, 5000)).toBeNull();
  });
});

describe('the report', () => {
  it('leaves out coordinates, dates, serial numbers and notes unless asked', async () => {
    const tracks = await open(),
      notes = { checks: ['waited' as const], note: 'Rain <b>' };
    const page = make(tracks, {}, notes);
    expect(page).not.toMatch(/45\.0\d|5\.01\d/);
    expect(page).not.toContain('2026');
    expect(page).not.toMatch(/1234|5678/);
    expect(page).not.toContain('Rain');
    expect(page).toContain('Waited for a GPS signal');
    const more = make(tracks, { date: true, note: true, map: false }, notes);
    expect(more).toContain('2026');
    expect(more).toContain('Rain &#60;b&#62;');
    expect(more).not.toContain('Recorded tracks');
  });
  it('can leave heart rate out everywhere', async () => {
    const tracks = await open();
    expect(make(tracks)).toContain('Heart rate');
    const page = make(tracks, { heart: false });
    expect(page.replace(/Heart rate strap/g, '')).not.toContain('Heart rate');
  });
  it('escapes names and holds no scripts or outside addresses', async () => {
    const tracks = (await open()).map((t) => ({ ...t, name: '<img src=x onerror=alert(1)>"' }));
    const page = make(tracks, { title: '<script>alert(1)</script>' });
    expect(page).not.toMatch(/<script|<img/);
    expect(page.match(/https?:\/\/[^"<\s]+/g)).toEqual(['https://usainzg.github.io/u-analyzer/']);
    expect(page.length).toBeLessThan(900_000);
  });
  it('keeps the highest and lowest value and breaks at gaps', () => {
    const n = 20000,
      heartRate = Array.from({ length: n }, (_, i) => (i === 7777 ? 200 : i > 9000 && i < 9500 ? null : 100));
    const t = {
      slot: 0,
      offset: 0,
      time: heartRate.map((_, i) => i),
      channels: { heartRate },
      positions: [],
    } as unknown as Track;
    const d = chartSvg([t], 'heartRate', 0, false).match(/<path d="([^"]+)" stroke="#257de0"/)![1];
    expect(d).toContain(' 8.0');
    expect(d.match(/M/g)).toHaveLength(2);
  });
});
