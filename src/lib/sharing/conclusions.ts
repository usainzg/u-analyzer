// What the reviewer wrote about each device.
const KEY = 'u-analyzer.conclusions';
export const MAX_CONCLUSION = 4000;

/** What the person wrote about each device, by its name. */
export type Conclusions = Record<string, string>;

export const readConclusions = (v: unknown): Conclusions =>
  v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(
        Object.entries(v)
          .filter((e): e is [string, string] => typeof e[1] === 'string' && e[1].trim() !== '')
          .map(([k, text]) => [k, text.slice(0, MAX_CONCLUSION)]),
      )
    : {};

export function loadConclusions(): Conclusions {
  try {
    return readConclusions(JSON.parse(localStorage.getItem(KEY) ?? '{}'));
  } catch {
    return {};
  }
}
export function saveConclusions(all: Conclusions) {
  try {
    localStorage.setItem(KEY, JSON.stringify(readConclusions(all)));
  } catch {
    /* Still on the page being written. */
  }
}
/** Restoring never replaces something written here. */
export const addConclusions = (found: Conclusions) => saveConclusions({ ...found, ...loadConclusions() });
