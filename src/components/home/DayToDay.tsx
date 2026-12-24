// The Same route over days tab.
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { compareDays, isSteady, MAX_DAYS, routeKey, type Consistency } from '../../lib/gps/consistency';
import { clock, day } from '../../lib/shared/format';
import type { Theme } from '../../lib/shared/palette';
import { readTrack } from '../../lib/reading/readTrack';
import type { Route } from '../../lib/gps/route';
import { timeBounds } from '../../lib/timing/series';
import { loadWorkout, type WorkoutSummary } from '../../lib/storage/workouts';
import { Swatch } from '../shared/Swatch';
import { ResultTable } from '../shared/ResultTable';

const TrackMap = lazy(() => import('../shared/TrackMap'));

interface Entry {
  workout: string;
  file: number;
  start: number;
}
interface Group {
  key: string;
  route: Route;
  model: string;
  mode: string;
  entries: Entry[];
}

/** Every device and mode recorded on the same route in at least two workouts. */
export function dayGroups(workouts: WorkoutSummary[]): Group[] {
  const groups = new Map<string, Group>();
  for (const w of workouts) {
    if (!w.route) continue;
    const path = routeKey(w.route);
    for (const s of w.scores) {
      if (!s.places.all) continue;
      const key = JSON.stringify([path, s.model.toLowerCase(), s.mode.toLowerCase()]);
      const group = groups.get(key) ?? { key, route: w.route, model: s.model, mode: s.mode, entries: [] };
      if (!group.entries.some((e) => e.workout === w.id))
        group.entries.push({ workout: w.id, file: s.file, start: w.start });
      groups.set(key, group);
    }
  }
  return [...groups.values()]
    .filter((g) => g.entries.length > 1)
    .sort((a, b) => b.entries.length - a.entries.length);
}

function explain(result: Consistency): string {
  const { error, variation, best, worst } = result;
  const start = `Typically ${error.toFixed(1)} m from the route, ranging from ${best.toFixed(1)} to ${worst.toFixed(1)} m between days.`;
  if (worst < 1 && variation < 1) return `${start} Steady and close.`;
  return isSteady(result)
    ? `${start} The error is mostly the same each day. That can be the device, but also your side of the road or a route line that is slightly off.`
    : `${start} The error changes noticeably from day to day, so a single workout says little about this device.`;
}

export function DayToDay({ workouts, theme }: { workouts: WorkoutSummary[]; theme: Theme }) {
  const groups = useMemo(() => dayGroups(workouts), [workouts]);
  const [wanted, setWanted] = useState('');
  const [hidden, setHidden] = useState<string[]>([]);
  const [result, setResult] = useState<{ key: string; data: Consistency | null; problem?: string } | null>(
    null,
  );
  const group = groups.find((g) => g.key === wanted) ?? groups[0];

  useEffect(() => {
    if (!group) return;
    let stale = false;
    setResult(null);
    (async () => {
      const newest = [...group.entries]
        .sort((a, b) => b.start - a.start)
        .slice(0, MAX_DAYS)
        .reverse();
      const tracks = await Promise.all(
        newest.map(async (entry, slot) => {
          const saved = (await loadWorkout(entry.workout))?.files[entry.file];
          if (!saved) throw new Error('a saved workout is missing.');
          const track = await readTrack(saved.data, saved.fileName, saved.settings);
          const start = track.time[0] + track.offset;
          return { ...track, slot, name: `${day(start)}, ${clock(start)}`, hidden: [] };
        }),
      );
      return compareDays(group.route, tracks);
    })().then(
      (data) => {
        if (!stale) setResult({ key: group.key, data });
      },
      (e) => {
        if (!stale)
          setResult({
            key: group.key,
            data: null,
            problem: e instanceof Error ? e.message : 'the files could not be read.',
          });
      },
    );
    return () => {
      stale = true;
    };
  }, [group]);

  const data = result?.key === group?.key ? result?.data : null;
  const tracks = useMemo(
    () =>
      (data?.days ?? []).map((d) => ({
        ...d.track,
        hidden: hidden.includes(d.track.id) ? ['map' as const] : [],
      })),
    [data, hidden],
  );
  const bounds = useMemo(() => (tracks.length ? timeBounds(tracks) : null), [tracks]);

  if (!group) return null;
  return (
    <section className="card">
      <header>
        <h2>Same route, different days</h2>
      </header>
      <div className="pickers">
        <label>
          Device and route
          <select value={group.key} onChange={(e) => setWanted(e.target.value)}>
            {groups.map((g) => (
              <option key={g.key} value={g.key}>
                {g.model}
                {g.mode && `, ${g.mode}`} on {g.route.name} ({g.entries.length} workouts)
              </option>
            ))}
          </select>
        </label>
      </div>
      {!result ? (
        <p className="muted">Comparing days…</p>
      ) : !data ? (
        <p>
          {result.problem
            ? `These days could not be compared: ${result.problem}`
            : 'Fewer than two of these days have enough positions on the route.'}
        </p>
      ) : (
        <>
          <p>{explain(data)}</p>
          <ResultTable>
            <table>
              <thead>
                <tr>
                  <th scope="col">Day</th>
                  <th scope="col">
                    From the route<small>typical, m</small>
                  </th>
                  <th scope="col">
                    95% within<small>m</small>
                  </th>
                  <th scope="col">
                    Within 5 m<small>of fixes</small>
                  </th>
                  <th scope="col">
                    From the other days<small>typical, m</small>
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.days.map((d) => (
                  <tr key={d.track.id}>
                    <th scope="row">
                      <Swatch slot={d.track.slot} theme={theme} /> {d.track.name}
                    </th>
                    <td>{d.route!.median.toFixed(1)}</td>
                    <td>{d.route!.p95.toFixed(1)}</td>
                    <td>{Math.round(d.route!.withinFive * 100)}%</td>
                    <td>{d.otherDays === null ? '–' : d.otherDays.toFixed(1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ResultTable>
          <p className="muted note">
            Travel to and from the route is left out.
            {group.entries.length > MAX_DAYS && ` Showing the newest ${MAX_DAYS} of ${group.entries.length}.`}
          </p>
          {bounds && (
            <Suspense fallback={<p className="muted">Loading map…</p>}>
              <TrackMap
                key={group.key}
                tracks={tracks}
                range={bounds}
                bounds={bounds}
                theme={theme}
                route={group.route.points}
                onToggle={(id) => setHidden((h) => (h.includes(id) ? h.filter((x) => x !== id) : [...h, id]))}
              />
            </Suspense>
          )}
        </>
      )}
    </section>
  );
}
