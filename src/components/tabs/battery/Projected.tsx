// Projected battery life, which lasts longest, and the maker's claim.
import { useMemo, useState } from 'react';
import {
  batteryFlat,
  batteryResult,
  batteryVerdict,
  levelAfter,
  pool,
  project,
  readClaim,
  type Projection,
} from '../../../lib/measuring/battery';
import { color, type Theme } from '../../../lib/shared/palette';
import { deviceKey } from '../../../lib/measuring/measures';
import { modelOf } from '../../../lib/comparing/scoreboard';
import type { Track } from '../../../lib/shared/types';
import type { WorkoutSummary } from '../../../lib/storage/workouts';
import { ticks } from '../../home/AccuracyByBattery';
import { Swatch } from '../../shared/Swatch';
import { ResultTable } from '../../shared/ResultTable';

const W = 760,
  H = 260,
  LEFT = 46,
  RIGHT = 20,
  TOP = 14,
  BOTTOM = 42;
const range = (p: Projection) =>
  p.high === null ? `${Math.round(p.low)} or more` : `${Math.round(p.low)} to ${Math.round(p.high)}`;
const clamp = (v: string, low: number, high: number) => Math.min(high, Math.max(low, Number(v) || 0));

/** A workout too short to see the level drop, as a result of nothing used. */
const flat = (hours: number | null | undefined) => (hours ? [{ perHour: 0, hours }] : []);

/** How long each device would last if it kept draining as it did in this workout. */
export function Projected({
  tracks,
  theme,
  library,
  workoutId,
  onChange,
}: {
  tracks: Track[];
  theme: Theme;
  library: WorkoutSummary[];
  workoutId: string;
  onChange: (id: string, change: Partial<Track>) => void;
}) {
  const [every, setEvery] = useState(true);
  const [start, setStart] = useState('100');
  const [length, setLength] = useState('10');
  // The same device in the same GPS mode, in other workouts.
  const rest = useMemo(
    () =>
      library
        .filter((w) => w.id !== workoutId)
        .sort((a, b) => b.start - a.start)
        .flatMap((w) => w.scores),
    [library, workoutId],
  );
  const found = tracks.map((track) => {
    const key = deviceKey({ model: modelOf(track), mode: track.mode.trim() }),
      others = rest.filter((s) => deviceKey(s) === key);
    const here = batteryResult(track),
      before = others.flatMap((s) => (s.battery ? [s.battery] : flat(s.batteryFlat)));
    return {
      track,
      here,
      still: flat(batteryFlat(track)),
      before,
      inherited: others.find((s) => s.batteryClaim)?.batteryClaim ?? null,
    };
  });
  const more = found.some((f) => f.before.length),
    pooled = more && every;
  const rows = found.flatMap(({ track, here, still, before, inherited }) => {
    const used = [...(here ? [here] : []), ...(pooled ? [...still, ...before] : [])];
    return used.some((u) => u.perHour > 0)
      ? [
          {
            track,
            here,
            r: pool(used),
            workouts: used.length,
            claim: track.batteryClaim ?? inherited,
            inherited,
          },
        ]
      : [];
  });
  if (!rows.length) return null;
  const verdict = batteryVerdict(rows.map(({ r }) => r)),
    said = verdict && { best: rows[verdict.best], next: rows[verdict.next] };
  const life = (r: { perHour: number }) => Math.round(100 / r.perHour);
  const from = clamp(start, 1, 100),
    hours = clamp(length, 0, 1000);
  const xs = ticks(Math.max(...rows.map(({ r }) => project(r, from).hours), hours) * 1.15),
    end = xs[xs.length - 1];
  const px = (h: number) => LEFT + (h / end) * (W - LEFT - RIGHT),
    py = (v: number) => H - BOTTOM - (v / 100) * (H - TOP - BOTTOM);
  /** Line from the starting level down to empty, or to the edge of the chart. */
  const line = (rate: number) => {
    const stop = rate > 0 ? Math.min(end, from / rate) : end;
    return [
      [0, from],
      [stop, from - Math.max(0, rate) * stop],
    ].map(([h, v]) => `${px(h)},${py(v)}`);
  };
  return (
    <section className="card">
      <header>
        <h2>Projected battery life</h2>
      </header>
      {verdict && said && (
        <p className="verdict">
          {verdict.clear ? (
            <>
              <strong>{said.best.track.name} lasts longest:</strong> about {life(said.best.r)} h from a full
              battery, against {life(said.next.r)} h for {said.next.track.name}. The gap is larger than the
              doubt.
            </>
          ) : (
            <>
              <strong>Too close to call</strong> between {said.best.track.name}, about {life(said.best.r)} h,
              and {said.next.track.name}, about {life(said.next.r)} h. Whole percents leave more doubt than
              the gap between them.
              {verdict.needed
                ? ` About ${verdict.needed} h of recording with each would settle a gap this size.`
                : ' A gap this small makes little difference in use.'}
            </>
          )}
        </p>
      )}
      <div className="pickers">
        {more && (
          <label>
            Based on
            <select value={every ? 'all' : 'one'} onChange={(e) => setEvery(e.target.value === 'all')}>
              <option value="all">All workouts with each device</option>
              <option value="one">This workout</option>
            </select>
          </label>
        )}
        <label>
          Starting at{' '}
          <input
            className="level"
            type="number"
            min={1}
            max={100}
            value={start}
            onChange={(e) => setStart(e.target.value)}
          />{' '}
          %
        </label>
        <label>
          Workout of{' '}
          <input
            className="level"
            type="number"
            min={0}
            max={1000}
            value={length}
            onChange={(e) => setLength(e.target.value)}
          />{' '}
          hours
        </label>
      </div>
      <ResultTable>
        <table>
          <thead>
            <tr>
              <th scope="col">Device</th>
              <th scope="col">
                Lasts about<small>h, from {from}%</small>
              </th>
              <th scope="col">
                Likely range<small>h</small>
              </th>
              <th scope="col">
                Left after {hours} h<small>%</small>
              </th>
              <th scope="col">
                After this workout<small>h still left</small>
              </th>
              <th scope="col">
                Maker says<small>h</small>
              </th>
              <th scope="col">
                Reached<small>of the claim</small>
              </th>
              {pooled && (
                <th scope="col">
                  Workouts<small>total h</small>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ track, r, here, claim, inherited, workouts }) => {
              const life = project(r, from),
                full = project(r),
                left = levelAfter(r, from, hours);
              return (
                <tr key={track.id}>
                  <th scope="row">
                    <Swatch slot={track.slot} theme={theme} /> {track.name}
                  </th>
                  <td>
                    <strong>{Math.round(life.hours)}</strong>
                  </td>
                  <td>{range(life)}</td>
                  <td>
                    {left.level === 0 ? (
                      'Empty'
                    ) : (
                      <>
                        {Math.round(left.level)}
                        <small className="muted">
                          {Math.round(left.low)} to {Math.round(left.high)}
                        </small>
                      </>
                    )}
                  </td>
                  <td>{here ? Math.round(project(r, here.end).hours) : '–'}</td>
                  <td>
                    <input
                      className="level"
                      type="number"
                      min={1}
                      max={5000}
                      aria-label={`Battery life the maker of ${track.name} promises, in hours`}
                      placeholder={inherited ? String(inherited) : 'e.g. 40'}
                      value={track.batteryClaim ?? ''}
                      onChange={(e) =>
                        onChange(track.id, { batteryClaim: readClaim(e.target.valueAsNumber) })
                      }
                    />
                  </td>
                  <td>
                    {claim ? (
                      <>
                        <strong>{Math.round((full.hours / claim) * 100)}%</strong>
                        <small className="muted">
                          {Math.round((full.low / claim) * 100)}%{' '}
                          {full.high === null ? 'or more' : `to ${Math.round((full.high / claim) * 100)}%`}
                        </small>
                      </>
                    ) : (
                      '–'
                    )}
                  </td>
                  {pooled && (
                    <td>
                      {workouts}
                      <small className="muted">{r.hours.toFixed(1)} h</small>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </ResultTable>
      <figure className="scatter projected">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={`Projected battery level over time, starting at ${from}%`}
        >
          {[0, 25, 50, 75, 100].map((v) => (
            <g key={v}>
              <line x1={LEFT} x2={W - RIGHT} y1={py(v)} y2={py(v)} className="grid" />
              <text x={LEFT - 8} y={py(v) + 4} textAnchor="end">
                {v}
              </text>
            </g>
          ))}
          {xs.map((v) => (
            <text key={v} x={px(v)} y={H - BOTTOM + 18} textAnchor="middle">
              {v}
            </text>
          ))}
          <text x={(LEFT + W - RIGHT) / 2} y={H - 6} textAnchor="middle">
            Hours of recording
          </text>
          <text transform={`translate(12 ${(TOP + H - BOTTOM) / 2}) rotate(-90)`} textAnchor="middle">
            Battery, %
          </text>
          {rows.map(({ track, r }) => {
            const slow = line(r.perHour - r.margin),
              corner =
                r.perHour > r.margin && from / (r.perHour - r.margin) > end
                  ? [`${px(end)},${py(0)}`]
                  : r.perHour <= r.margin
                    ? [`${px(end)},${py(0)}`]
                    : [];
            return (
              <polygon
                key={track.id}
                points={[...line(r.perHour + r.margin), ...corner, ...slow.reverse()].join(' ')}
                fill={color(track.slot, theme)}
                opacity="0.14"
              />
            );
          })}
          {hours > 0 && hours <= end && (
            <line x1={px(hours)} x2={px(hours)} y1={TOP} y2={H - BOTTOM} className="change" />
          )}
          {rows.map(({ track, r }) => (
            <polyline
              key={track.id}
              points={line(r.perHour).join(' ')}
              fill="none"
              stroke={color(track.slot, theme)}
              strokeWidth="2"
            >
              <title>{`${track.name}: about ${Math.round(project(r, from).hours)} h`}</title>
            </polyline>
          ))}
        </svg>
      </figure>
      <p className="muted note">
        This assumes the battery keeps draining as it did here, with the same things switched on. The shaded
        range comes only from levels being whole percents, so longer workouts narrow it. Batteries often drain
        unevenly near empty, so leave some room.
        {pooled &&
          ' All workouts means every saved one with the same device and GPS mode, whatever was switched on, added together.'}{' '}
        Use the maker's figure for the GPS mode you recorded with. It is remembered for that device and mode.
      </p>
    </section>
  );
}
