// Loads the map only when it is needed, because it is large.
import { lazy } from 'react';

/** The map library is large, so it is fetched only when a recording has GPS. */
export const loadMap = () => import('./TrackMap');

/** Starting the first map can hold up the page, so let the charts appear before it. */
const painted = () =>
  new Promise<void>((done) => {
    requestAnimationFrame(() => setTimeout(done));
    setTimeout(done, 500);
  });

export const TrackMap = lazy(async () => {
  const map = await loadMap();
  await painted();
  return map;
});
