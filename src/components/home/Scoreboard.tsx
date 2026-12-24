// The Scoreboard tab.
import { useMemo, useState } from 'react';
import type { Weights } from '../../lib/gps/gpsScore';
import { averages, deviceKey, GROUPS, MEASURES, type Group } from '../../lib/measuring/measures';
import { signedValue } from '../../lib/shared/format';
import { standings, type Place } from '../../lib/comparing/scoreboard';
import { KINDS, SURROUNDINGS } from '../../lib/gps/sections';
import type { WorkoutSummary } from '../../lib/storage/workouts';
import { Averages } from './Averages';
import { WeightEditor } from '../tabs/gps/ScoreCard';
import { ResultTable } from '../shared/ResultTable';

const FEW = 3;

export function Scoreboard({
  workouts,
  weights,
  onWeights,
  onDevice,
}: {
  onDevice: (model: string) => void;
  workouts: WorkoutSummary[];
  weights: Weights;
  onWeights: (w: Weights) => void;
}) {
  const [wantedGroup, setGroup] = useState<Group>('gps');
  const all = useMemo(() => workouts.map((w) => w.scores), [workouts]);
  const groups = (Object.keys(GROUPS) as Group[]).filter(
    (g) =>
      averages(
        all,
        MEASURES.filter((m) => m.group === g),
        false,
      ).length,
  );
  const group = groups.includes(wantedGroup) ? wantedGroup : groups[0];
  const [wanted, setPlace] = useState<Place>('all');
  const scored = useMemo(() => all.filter((w) => w.some((s) => s.places.all)), [all]);
  const places = KINDS.filter((k) => scored.some((s) => s.some((x) => x.places[k])));
  const place = wanted === 'all' || places.includes(wanted) ? wanted : 'all';
  const scores = useMemo(
    () =>
      new Map(
        averages(
          scored,
          MEASURES.filter((m) => m.key === 'score'),
          true,
        ).map((r) => [r.key, r.values.score!.value]),
      ),
    [scored],
  );
  const partial = useMemo(
    () =>
      new Set(
        scored
          .flat()
          .filter((r) => r.gps?.missing.length)
          .map((r) => deviceKey(r)),
      ),
    [scored],
  );
  const rows = useMemo(() => {
    const all = standings(scored, place).map((r) => ({
      ...r,
      key: deviceKey(r),
      score: scores.get(deviceKey(r)) ?? null,
    }));
    // The score covers whole workouts, so it orders the table only when nothing is filtered.
    return place === 'all' ? all.sort((a, b) => (b.score ?? -1) - (a.score ?? -1)) : all;
  }, [scored, place, scores]);

  if (!group)
    return (
      <section className="card">
        <h2>Device scoreboard</h2>
        <p className="note">
          Nothing to compare yet. In a workout, add a known route, choose a heart rate reference, or type
          battery levels.
        </p>
      </section>
    );
  const chooser = (
    <label>
      Compare
      <select value={group} onChange={(e) => setGroup(e.target.value as Group)}>
        {groups.map((g) => (
          <option key={g} value={g}>
            {GROUPS[g]}
          </option>
        ))}
      </select>
    </label>
  );
  if (group !== 'gps')
    return (
      <section className="card scoreboard">
        <header>
          <h2>Device scoreboard</h2>
        </header>
        <div className="pickers">{chooser}</div>
        <Averages workouts={all} group={group} onDevice={onDevice} />
      </section>
    );

  return (
    <section className="card scoreboard">
      <header>
        <h2>
          Device scoreboard{' '}
          <small>
            {scored.length} {scored.length === 1 ? 'workout' : 'workouts'} with a known route
          </small>
        </h2>
      </header>
      <div className="pickers">
        {chooser}
        <label>
          Surroundings
          <select value={place} onChange={(e) => setPlace(e.target.value as Place)}>
            <option value="all">Everything</option>
            {places.map((k) => (
              <option key={k} value={k}>
                {SURROUNDINGS[k]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <ResultTable>
        <table>
          <thead>
            <tr>
              <th scope="col">Device</th>
              <th scope="col">GPS mode</th>
              {place === 'all' && (
                <th scope="col">
                  GPS score<small>average, of 100</small>
                </th>
              )}
              <th scope="col">
                Typical error<small>average, m</small>
              </th>
              <th scope="col">
                Best to worst<small>workouts, m</small>
              </th>
              <th scope="col">
                95% within<small>average, m</small>
              </th>
              <th scope="col">
                Against others<small>same workouts, m</small>
              </th>
              <th scope="col">
                No signal<small>of the time</small>
              </th>
              <th scope="col">Workouts</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key}>
                <th scope="row">
                  <button className="link" onClick={() => onDevice(r.model)}>
                    {r.model}
                  </button>
                </th>
                <td>{r.mode || '–'}</td>
                {place === 'all' && (
                  <td>
                    {r.score === null ? '–' : <strong className="score">{Math.round(r.score)}</strong>}
                    {partial.has(r.key) && <small className="muted">some parts missing</small>}
                  </td>
                )}
                <td>{r.median.toFixed(1)}</td>
                <td>{r.workouts > 1 ? `${r.best.toFixed(1)} to ${r.worst.toFixed(1)}` : '–'}</td>
                <td>{r.p95.toFixed(1)}</td>
                <td>{r.againstOthers === null ? '–' : signedValue(r.againstOthers, 1)}</td>
                <td>{(r.lost * 100).toFixed(1)}%</td>
                <td>
                  {r.workouts}
                  {r.workouts < FEW && <small className="muted">early result</small>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </ResultTable>
      <p className="muted note">
        Every workout counts the same. Devices tested on different routes are not directly comparable, so
        trust "against others" most: it compares typical error only between devices worn on the same workout,
        and negative is better.
      </p>
      <WeightEditor weights={weights} onWeights={onWeights} />
    </section>
  );
}
