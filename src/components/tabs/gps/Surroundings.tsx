// Results by surroundings.
import { useMemo } from 'react';
import type { Span } from '../../../lib/timing/analysis';
import { duration } from '../../../lib/shared/format';
import { MIN_FIXES } from '../../../lib/gps/gps';
import { addSection, KINDS, score, SURROUNDINGS, unmarked, type Section } from '../../../lib/gps/sections';
import type { Track, Values } from '../../../lib/shared/types';
import type { View } from '../../shared/ChannelChart';
import { Swatch } from '../../shared/Swatch';
import { ResultTable } from '../../shared/ResultTable';

interface Props {
  tracks: Track[];
  errors: Map<Track, Values>;
  sections: Section[];
  view: View;
  zoomed: boolean;
  bounds: Span;
  onSections: (sections: Section[]) => void;
  at: (time: number) => string;
}

export function Surroundings({ tracks, errors, sections, view, zoomed, bounds, onSections, at }: Props) {
  const [from, to] = view.range;
  const columns = useMemo(() => {
    const marked = KINDS.map((kind) => ({
      key: kind as string,
      label: SURROUNDINGS[kind] as string,
      spans: sections.filter((s) => s.kind === kind).map((s): Span => [s.from, s.to]),
    }));
    return [...marked, { key: 'rest', label: 'Not marked', spans: unmarked(sections, bounds) }].filter(
      (c) => c.spans.length,
    );
  }, [sections, bounds]);
  const rows = useMemo(
    () =>
      tracks.map((track) => ({
        track,
        cells: columns.map((c) => score(track, errors.get(track)!, c.spans)),
      })),
    [tracks, errors, columns],
  );

  return (
    <section className="card">
      <header>
        <h2>Results by surroundings</h2>
      </header>
      <div className="actions" role="group" aria-label="Mark the visible section">
        <span className="muted">
          {zoomed ? `Mark ${at(from)} to ${at(to)} as` : 'Zoom a chart to a stretch, then mark it as'}
        </span>
        {KINDS.map((kind) => (
          <button
            key={kind}
            disabled={!zoomed}
            onClick={() =>
              onSections(
                addSection(sections, {
                  id: crypto.randomUUID(),
                  kind,
                  from: Math.round(from),
                  to: Math.round(to),
                }),
              )
            }
          >
            {SURROUNDINGS[kind]}
          </button>
        ))}
      </div>
      {sections.length > 0 && (
        <>
          <ResultTable>
            <table>
              <thead>
                <tr>
                  <th scope="col">Device</th>
                  {columns.map((c) => (
                    <th scope="col" key={c.key}>
                      {c.label}
                      <small>{duration(c.spans.reduce((n, [a, b]) => n + b - a, 0))}</small>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map(({ track, cells }) => (
                  <tr key={track.id}>
                    <th scope="row">
                      <Swatch slot={track.slot} theme={view.theme} /> {track.name}
                    </th>
                    {cells.map(({ errors: e, lost }, i) => (
                      <td key={columns[i].key}>
                        {e ? (
                          <>
                            {e.median.toFixed(1)} m
                            <small className="muted">95% within {e.p95.toFixed(1)} m</small>
                          </>
                        ) : (
                          <span title={`Fewer than ${MIN_FIXES} positions`}>–</span>
                        )}
                        {lost > 0 && <small className="muted">no signal {duration(lost)}</small>}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </ResultTable>
          <p className="muted note">
            Typical distance from the reference, over all stretches of each kind together.
          </p>
          <ul className="sections">
            {sections.map((s) => (
              <li key={s.id}>
                <button onClick={() => view.onRange([s.from, s.to])} title="Zoom to this section">
                  <strong>{SURROUNDINGS[s.kind]}</strong>{' '}
                  <span className="muted">
                    {at(s.from)} to {at(s.to)}
                  </span>
                </button>
                <button
                  className="quiet"
                  aria-label={`Remove ${SURROUNDINGS[s.kind]} at ${at(s.from)}`}
                  title="Remove"
                  onClick={() => onSections(sections.filter((x) => x.id !== s.id))}
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
