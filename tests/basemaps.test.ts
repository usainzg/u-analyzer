import { expect, it } from 'vitest';
import { BASEMAPS, basemapsAt, readTileAddress } from '../src/lib/gps/basemaps';

const photos = (lat: number, lon: number) =>
  basemapsAt([lat, lon])
    .filter((b) => b.kind === 'photo')
    .map((b) => b.id);
it('offers only backgrounds that cover the workout', () => {
  expect(photos(40.4, -3.7)).toEqual(['photo-es']);
  expect(photos(28.3, -16.5)).toEqual(['photo-es']);
  expect(photos(48.9, 2.3)).toEqual(['photo-fr']);
  expect(photos(39.7, -105)).toEqual(['photo-us']);
  expect(photos(-33.9, 151.2)).toEqual([]);
  expect(basemapsAt(null).map((b) => b.id)).toEqual(['streets', 'topo', 'cycling']);
});
it('credits every tiled background', () => {
  for (const b of BASEMAPS)
    if (!b.vector) {
      expect(b.credit).not.toBe('');
      expect(readTileAddress(b.url)).toBe(b.url);
    }
});
it('accepts only secure tile addresses that can work', () => {
  expect(readTileAddress(' https://a.example/{z}/{x}/{y}.png?key=1 ')).toBe(
    'https://a.example/{z}/{x}/{y}.png?key=1',
  );
  for (const bad of [
    'http://a.example/{z}/{x}/{y}.png',
    'https://a.example/{z}/{x}.png',
    'javascript:{z}{x}{y}',
    '',
  ])
    expect(readTileAddress(bad)).toBeNull();
});
