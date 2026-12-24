// Stretches marked as open sky, trees or city, and the error in each.
import { missing, type Span } from '../timing/analysis';
import { summarise, type ErrorSummary } from './gps';
import type { Track, Values } from '../shared/types';

export const SURROUNDINGS = {
  open: 'Open sky',
  trees: 'Trees',
  city: 'City',
  tunnel: 'Tunnel or bridge',
  other: 'Other',
} as const;
export type Surroundings = keyof typeof SURROUNDINGS;
export const KINDS = Object.keys(SURROUNDINGS) as Surroundings[];

/** A stretch of the workout, in Unix seconds. */
export interface Section {
  id: string;
  kind: Surroundings;
  from: number;
  to: number;
}

/** Mark a stretch. The newest mark wins, so whatever it covers is trimmed or split. */
export function addSection(all: Section[], added: Section): Section[] {
  const kept = all.flatMap((s): Section[] => {
    if (s.to <= added.from || s.from >= added.to) return [s];
    return [
      ...(s.from < added.from ? [{ ...s, to: added.from }] : []),
      ...(s.to > added.to ? [{ ...s, id: crypto.randomUUID(), from: added.to }] : []),
    ];
  });
  return [...kept, added].sort((a, b) => a.from - b.from);
}

/** What is left of the workout once every marked stretch is taken out. */
export function unmarked(sections: Section[], [from, to]: Span): Span[] {
  const out: Span[] = [];
  let at = from;
  for (const s of [...sections].sort((a, b) => a.from - b.from)) {
    if (s.from > at) out.push([at, Math.min(s.from, to)]);
    at = Math.max(at, s.to);
  }
  if (at < to) out.push([at, to]);
  return out.filter(([a, b]) => b > a);
}

export interface SectionScore {
  errors: ErrorSummary | null;
  lost: number;
}

/** One device over several stretches taken together. */
export function score(track: Track, values: Values, spans: Span[]): SectionScore {
  return {
    errors: summarise(track, values, spans),
    lost: spans.reduce(
      (sum, span) => sum + missing(track, (i) => track.positions[i] !== null, span).seconds,
      0,
    ),
  };
}
