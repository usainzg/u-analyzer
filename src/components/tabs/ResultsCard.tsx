// The Results card in the Overlay tab: the main result of each topic, with links to the tabs behind them.
import { useEffect, useMemo, useState } from 'react';
import { withScores, type Weights } from '../../lib/gps/gpsScore';
import { GROUPS, show, type Group } from '../../lib/measuring/measures';
import { overview } from '../../lib/measuring/overview';
import { measureWorkout, type DeviceResult, type Setup } from '../../lib/measuring/results';
import type { Theme } from '../../lib/shared/palette';
import type { Track } from '../../lib/shared/types';
import type { WorkoutSummary } from '../../lib/storage/workouts';
import { ResultTable } from '../shared/ResultTable';
import { Swatch } from '../shared/Swatch';

interface Props {
  tracks: Track[];
  setup: Setup;
  workoutId: string;
  library: WorkoutSummary[];
  weights: Weights;
  pace: boolean;
  theme: Theme;
  onOpen: (tab: Group) => void;
}

export function ResultsCard({ tracks, setup, workoutId, library, weights, pace, theme, onOpen }: Props) {
  const { route, sections, lapLine, heartSlot, speedSlot } = setup;
  const [measured, setMeasured] = useState<{ tracks: Track[]; results: DeviceResult[] } | null>(null);
  // Measuring takes a moment, so the charts come first, and a slider being dragged is waited for.
  const first = measured === null;
  useEffect(() => {
    const measure = () =>
      setMeasured({
        tracks,
        results: measureWorkout(tracks, { route, sections, lapLine, heartSlot, speedSlot }),
      });
    const timer = setTimeout(measure, first ? 50 : 500);
    return () => clearTimeout(timer);
  }, [tracks, route, sections, lapLine, heartSlot, speedSlot]);

  // Results of devices just added or removed would end up in the wrong column.
  const ready =
    measured?.tracks.length === tracks.length && measured.tracks.every((t, i) => t.id === tracks[i].id);
  const found = useMemo(() => {
    if (!ready) return null;
    const others = library.filter((w) => w.id !== workoutId);
    const all = withScores(
      [
        ...others.map(({ id, route, scores }) => ({ id, route, scores })),
        { id: workoutId, route, scores: measured!.results },
      ],
      weights,
    );
    return overview(measured!.tracks, all.at(-1)!.scores, { route, heartSlot, speedSlot });
  }, [measured, ready, library, workoutId, weights, route, heartSlot, speedSlot]);

  const name = (g: Group) => (g === 'pace' && !pace ? 'Speed' : GROUPS[g]);
  const link = (g: Group) => (
    <button className="link" onClick={() => onOpen(g)}>
      {name(g)}
    </button>
  );
  if (found && !found.lines.length && !found.missing.length) return null;
  return (
    <section className="card results">
      <header>
        <h2>
          Results <small>whole workout</small>
        </h2>
      </header>
      {!found && <p className="muted">Measuring…</p>}
      {found && found.lines.length > 0 && (
        <>
          <ResultTable>
            <table>
              <thead>
                <tr>
                  <th scope="col">Measure</th>
                  {tracks.map((t) => (
                    <th scope="col" key={t.id}>
                      <Swatch slot={t.slot} theme={theme} /> {t.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {found.lines.map(({ measure: m, values, best, reference }) => (
                  <tr key={m.key}>
                    <th scope="row">
                      {link(m.group)} {m.label.toLowerCase().replace(`${GROUPS[m.group].toLowerCase()} `, '')}
                      <small>{m.hint}</small>
                    </th>
                    {values.map((v, i) => (
                      <td key={tracks[i].id}>
                        {v === null && i === reference ? (
                          <span className="muted">reference</span>
                        ) : best.includes(i) ? (
                          <strong>{show(m, v)}</strong>
                        ) : (
                          show(m, v)
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </ResultTable>
          {found.lines.some((l) => l.best.length > 0) && (
            <p className="muted">The best is in bold. Small differences mean little until they repeat.</p>
          )}
        </>
      )}
      {found && found.missing.length > 0 && (
        <ul className="to-measure">
          {found.missing.map((m) => (
            <li key={m.group}>
              To measure {link(m.group)}, {m.what}.
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
