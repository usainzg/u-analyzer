// The Results card in the Overlay tab: the main result of each topic, with links to the tabs behind them.
import { useEffect, useMemo, useState } from 'react';
import { asBefore, type AsBefore } from '../../lib/comparing/asBefore';
import { listed } from '../../lib/measuring/conditions';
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
  onAsBefore: (found: AsBefore) => void;
}

export function ResultsCard({
  tracks,
  setup,
  workoutId,
  library,
  weights,
  pace,
  theme,
  onOpen,
  onAsBefore,
}: Props) {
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

  const [declined, setDeclined] = useState(false);
  const before = useMemo(
    () =>
      ready && !declined
        ? asBefore(
            tracks,
            { route, heartSlot, speedSlot },
            library.filter((w) => w.id !== workoutId),
          )
        : null,
    [tracks, ready, declined, library, workoutId, route, heartSlot, speedSlot],
  );
  const missing = found?.missing.filter(
    (m) => !(m.group === 'gps' && before?.route) && !(m.group === 'heart' && before?.heart),
  );

  const name = (g: Group) => (g === 'pace' && !pace ? 'Speed' : GROUPS[g]);
  const link = (g: Group) => (
    <button className="link" onClick={() => onOpen(g)}>
      {name(g)}
    </button>
  );
  if (found && !found.lines.length && !found.missing.length && !before) return null;
  return (
    <section className="card results">
      <header>
        <h2>
          Results <small>whole workout</small>
        </h2>
      </header>
      {before && (
        <div className="warning as-before" role="status">
          <strong>Set up as before?</strong>
          <ul>
            {before.route && (
              <li>
                Known route: <b>{before.route.name}</b>, which these recordings follow
              </li>
            )}
            {before.heart && (
              <li>
                Heart rate reference: <b>{before.heart.name}</b>
              </li>
            )}
            {before.speed && (
              <li>
                {name('pace')} reference: <b>{before.speed.name}</b>
              </li>
            )}
            {before.modes.length > 0 && (
              <li>GPS mode: {listed(before.modes.map((m) => `${m.mode} on ${m.track.name}`))}</li>
            )}
          </ul>
          <button onClick={() => onAsBefore(before)}>Use these</button>{' '}
          <button className="quiet" onClick={() => setDeclined(true)}>
            No, thanks
          </button>
        </div>
      )}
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
      {missing && missing.length > 0 && (
        <ul className="to-measure">
          {missing.map((m) => (
            <li key={m.group}>
              To measure {link(m.group)}, {m.what}.
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
