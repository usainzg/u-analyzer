/** In order, smallest first. Typed arrays sort numbers several times faster than a comparison function does. */
export const ordered = (values: Iterable<number>) => Float64Array.from(values).sort();

/** The middle value, or undefined without any. */
export const middleOf = (values: Iterable<number>): number => { const v = ordered(values); return v[Math.floor(v.length / 2)]; };

/** Index of the first item at or after a value, in a list already in order. */
export function firstAtLeast(list: ArrayLike<number>, value: number): number {
  let low = 0, high = list.length;
  while (low < high) { const mid = (low + high) >> 1; if (list[mid] < value) low = mid + 1; else high = mid; }
  return low;
}
