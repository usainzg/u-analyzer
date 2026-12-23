import { useMemo, useState } from 'react';
import { signedValue } from '../lib/format';
import { standings, type Place } from '../lib/scoreboard';
import { KINDS, SURROUNDINGS } from '../lib/sections';
import type { WorkoutSummary } from '../lib/workouts';

const FEW = 3;

export function Scoreboard({ workouts }: { workouts: WorkoutSummary[] }) {
  const [wanted, setPlace] = useState<Place>('all');
  const scored = useMemo(() => workouts.map((w) => w.scores).filter((s) => s.length), [workouts]);
  const places = KINDS.filter((k) => scored.some((s) => s.some((x) => x.places[k])));
  const place = wanted === 'all' || places.includes(wanted) ? wanted : 'all';
  const rows = useMemo(() => standings(scored, place), [scored, place]);

  return (
    <section className="card scoreboard">
      <header><h2>Device scoreboard <small>{scored.length} {scored.length === 1 ? 'workout' : 'workouts'} with a known route</small></h2></header>
      <div className="pickers">
        <label>Surroundings
          <select value={place} onChange={(e) => setPlace(e.target.value as Place)}>
            <option value="all">Everything</option>
            {places.map((k) => <option key={k} value={k}>{SURROUNDINGS[k]}</option>)}
          </select>
        </label>
      </div>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">Device</th>
              <th scope="col">GPS mode</th>
              <th scope="col">Typical error<small>average, m</small></th>
              <th scope="col">Best to worst<small>workouts, m</small></th>
              <th scope="col">95% within<small>average, m</small></th>
              <th scope="col">Against others<small>same workouts, m</small></th>
              <th scope="col">No signal<small>of the time</small></th>
              <th scope="col">Workouts</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={`${r.model}|${r.mode}`}>
                <th scope="row">{r.model}</th>
                <td>{r.mode || '–'}</td>
                <td><strong>{r.median.toFixed(1)}</strong></td>
                <td>{r.workouts > 1 ? `${r.best.toFixed(1)} to ${r.worst.toFixed(1)}` : '–'}</td>
                <td>{r.p95.toFixed(1)}</td>
                <td>{r.againstOthers === null ? '–' : signedValue(r.againstOthers, 1)}</td>
                <td>{(r.lost * 100).toFixed(1)}%</td>
                <td>{r.workouts}{r.workouts < FEW && <small className="muted">early result</small>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted note">
        Every workout counts the same. Devices tested on different routes are not directly comparable, so trust "against others" most: it
        compares only devices worn on the same workout, and negative is better.
      </p>
    </section>
  );
}
