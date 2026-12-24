import { expect, it } from 'vitest';
import { areasFor, cutSources, isHidden, type LonLat } from '../src/lib/sharing/hiding';

it('hides the start and finish in every layer of a picture', () => {
  const line: LonLat[] = Array.from({ length: 400 }, (_, i) => [5 + i * 1e-4, 45]);
  const data = {
    type: 'FeatureCollection' as const,
    features: [
      {
        type: 'Feature' as const,
        properties: {},
        geometry: { type: 'MultiLineString' as const, coordinates: [line] },
      },
      {
        type: 'Feature' as const,
        properties: {},
        geometry: { type: 'Point' as const, coordinates: line[0] },
      },
    ],
  };
  const source = { type: 'geojson' as const, data };
  const areas = areasFor(
    [
      [45, 5],
      [45, line[399][0]],
    ],
    500,
  );
  const { sources, tracks } = cutSources(
    { paths: source, whole: source, route: source, 'added later': source },
    areas,
  );
  expect(tracks.length).toBeGreaterThan(0);
  for (const s of Object.values(sources)) {
    const { features } = (s as unknown as { data: typeof data }).data;
    expect(features).toHaveLength(1);
    const points = (features[0].geometry.coordinates as LonLat[][]).flat();
    expect(points.length).toBeGreaterThan(10);
    expect(points.some(([lon, lat]) => isHidden([lat, lon], areas))).toBe(false);
  }
});
