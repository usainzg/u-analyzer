// Keeps a slow result until something it depends on changes.
/** Typing a name must not repeat slow work, so results are kept until something they depend on changes. */
const kept = new WeakMap<object, Map<string, { on: unknown[]; value: unknown }>>();

/** The latest value of some work about `owner`, done again only when an item in `on` is no longer the same one. */
export function remember<T>(owner: object, name: string, on: unknown[], work: () => T): T {
  let mine = kept.get(owner);
  if (!mine) kept.set(owner, (mine = new Map()));
  const old = mine.get(name);
  if (old && old.on.length === on.length && old.on.every((v, i) => v === on[i])) return old.value as T;
  const value = work();
  mine.set(name, { on, value });
  return value;
}
