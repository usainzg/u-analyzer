// Colours of the devices, and the most devices allowed.
export type Theme = 'light' | 'dark';

// This order keeps neighbouring lines distinguishable with colour-vision deficiency.
const SERIES: Record<Theme, string[]> = {
  light: ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'],
  dark: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'],
};
export const CHROME: Record<Theme, { ink: string; grid: string }> = {
  light: { ink: '#666666', grid: '#e7e7e7' },
  dark: { ink: '#9c9c9c', grid: '#303030' },
};

export const MAX_TRACKS = 16;
export const color = (slot: number, theme: Theme) => SERIES[theme][slot % 8];
/** Slots 9–16 repeat the colours with a dashed line. */
export const dashed = (slot: number) => slot >= 8;
