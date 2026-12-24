import { expect, it } from 'vitest';
import { nameFor, unlike } from '../src/lib/reading/readTrack';

it('names a device when the file is only a number', () => {
  const coros = 'COROS APEX 4 46mm';
  for (const f of [
    '479960878494548173.fit',
    '479960878494548173 (1).fit',
    '12345678901_ACTIVITY.fit',
    'activity_12345678901.tcx',
    '479960878494548173.fit.gz',
  ])
    expect(nameFor(f, coros)).toBe(coros);
  expect(nameFor('Morning_Trail_Run.fit', 'Suunto')).toBe('Morning_Trail_Run');
  expect(nameFor('2026-08-29 run.gpx', coros)).toBe('2026-08-29 run');
  expect(nameFor('479960878494548173.fit', null)).toBe('479960878494548173');
});
it('tells two of the same model apart', () => {
  expect(unlike('A', ['B'])).toBe('A');
  expect(unlike('A', ['A', 'A (2)'])).toBe('A (3)');
});
