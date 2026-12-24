// The moment under the pointer, shared by all charts and the map.
/** The moment under the pointer, shared by charts and map without re-rendering the whole page. */
export type CursorSource = 'chart' | 'map';
type Listener = (time: number | null, source: CursorSource) => void;

const listeners = new Set<Listener>();
let current: number | null = null;

export function setCursorTime(time: number | null, source: CursorSource) {
  if (time === current) return;
  current = time;
  for (const listener of listeners) listener(time, source);
}

export function onCursorTime(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
