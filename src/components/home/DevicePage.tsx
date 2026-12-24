// The Device tab.
import { useMemo, useState } from 'react';
import {
  againstOthers,
  history,
  sidesOf,
  valueOf,
  versions,
  type Moment,
  type Workout,
} from '../../lib/comparing/duel';
import { day, signedValue } from '../../lib/shared/format';
import { GROUPS, MEASURES, show, type Measure } from '../../lib/measuring/measures';
import { KINDS, SURROUNDINGS } from '../../lib/gps/sections';
import { ticks } from './AccuracyByBattery';
import { ResultTable } from '../shared/ResultTable';

const mean = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);
const fullName = (m: Measure) =>
  m.label.startsWith(GROUPS[m.group]) ? m.label : `${GROUPS[m.group]}: ${m.label.toLowerCase()}`;
const W = 760,
  H = 250,
  LEFT = 44,
  RIGHT = 20,
  TOP = 26,
  BOTTOM = 30;

function Trend({ moments, measure }: { moments: Moment[]; measure: Measure }) {
  const [from, to] = [moments[0].start, moments[moments.length - 1].start];
  const ys = ticks(Math.max(...moments.map((m) => m.value), 10 ** -measure.digits) * 1.05);
  const px = (t: number) => LEFT + 10 + ((t - from) / Math.max(1, to - from)) * (W - LEFT - RIGHT - 20);
  const py = (v: number) => H - BOTTOM - (v / ys[ys.length - 1]) * (H - TOP - BOTTOM);
  const changes = versions(moments);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${measure.label} over time`}>
      {ys.map((v) => (
        <g key={v}>
          <line x1={LEFT} x2={W - RIGHT} y1={py(v)} y2={py(v)} className="grid" />
          <text x={LEFT - 8} y={py(v) + 4} textAnchor="end">
            {v}
          </text>
        </g>
      ))}
      {changes.length > 1 &&
        changes.map((c, i) => (
          <g key={c.from}>
            {i > 0 && (
              <line x1={px(c.from) - 5} x2={px(c.from) - 5} y1={TOP - 6} y2={H - BOTTOM} className="change" />
            )}
            <text x={i ? px(c.from) : LEFT + 4} y={12}>
              {c.firmware}
            </text>
          </g>
        ))}
      {changes.map((c) => (
        <polyline key={c.from} points={c.moments.map((m) => `${px(m.start)},${py(m.value)}`).join(' ')} />
      ))}
      {moments.map((m) => (
        <circle key={m.id} cx={px(m.start)} cy={py(m.value)} r="5">
          <title>
            {[
              `${m.name}, ${day(m.start)}: ${show(measure, m.value)} ${measure.unit === '%' ? '' : measure.unit}`,
              m.modes.join(', '),
              m.firmware && `software ${m.firmware}`,
            ]
              .filter(Boolean)
              .join('; ')}
          </title>
        </circle>
      ))}
      <text x={LEFT + 10} y={H - 8}>
        {day(from)}
      </text>
      {to > from && (
        <text x={W - RIGHT} y={H - 8} textAnchor="end">
          {day(to)}
        </text>
      )}
    </svg>
  );
}

export function DevicePage({
  workouts,
  model,
  onModel,
}: {
  workouts: Workout[];
  model: string;
  onModel: (model: string) => void;
}) {
  const sides = useMemo(() => sidesOf(workouts), [workouts]);
  const models = sides.filter((s) => s.mode === null).map((s) => s.model);
  const name = models.find((m) => m.toLowerCase() === model.toLowerCase()) ?? models[0];
  const [wanted, setWanted] = useState('score');
  const mine = useMemo(
    () => workouts.filter((w) => w.scores.some((r) => r.model.toLowerCase() === name?.toLowerCase())),
    [workouts, name],
  );
  const modes = sides.filter((s) => s.model === name && s.mode !== null);
  const rows = useMemo(
    () =>
      MEASURES.flatMap((m) => {
        const all = mine
          .map((w) => valueOf(w, { model: name, mode: null }, m))
          .filter((v): v is number => v !== null);
        return all.length
          ? [
              {
                m,
                count: all.length,
                average: mean(all),
                byMode: modes.map((side) =>
                  mean(mine.map((w) => valueOf(w, side, m)).filter((v): v is number => v !== null)),
                ),
                against: againstOthers(mine, name, m),
              },
            ]
          : [];
        // eslint-disable-next-line react-hooks/exhaustive-deps -- the modes follow from the workouts and the name.
      }),
    [mine, name],
  );
  const chosen = rows.find((r) => r.m.key === wanted) ?? rows[0];
  const moments = useMemo(() => (chosen ? history(mine, name, chosen.m) : []), [mine, name, chosen]);
  const steps = versions(moments);
  const surroundings = KINDS.flatMap((kind) => {
    const found = mine
      .flatMap((w) => w.scores)
      .filter((r) => r.model.toLowerCase() === name.toLowerCase() && r.places[kind])
      .map((r) => r.places[kind]!);
    return found.length
      ? [
          {
            kind,
            count: found.length,
            median: mean(found.map((p) => p.median))!,
            p95: mean(found.map((p) => p.p95))!,
          },
        ]
      : [];
  }).sort((a, b) => a.median - b.median);

  if (!name) return null;
  return (
    <section className="card">
      <header>
        <h2>
          {name}{' '}
          <small>
            {mine.length} {mine.length === 1 ? 'workout' : 'workouts'}
          </small>
        </h2>
      </header>
      <div className="pickers">
        <label>
          Device
          <select value={name} onChange={(e) => onModel(e.target.value)}>
            {models.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </label>
      </div>
      {!chosen ? (
        <p>
          Nothing has been measured for this device yet. GPS needs a known route, heart rate a reference, and
          battery its levels.
        </p>
      ) : (
        <>
          <ResultTable>
            <table>
              <thead>
                <tr>
                  <th scope="col">Measure</th>
                  <th scope="col">Average</th>
                  {modes.map((s) => (
                    <th scope="col" key={s.mode}>
                      {s.mode || 'Mode not set'}
                    </th>
                  ))}
                  <th scope="col">
                    Against others<small>same workouts</small>
                  </th>
                  <th scope="col">Workouts</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ m, count, average, byMode, against }) => {
                  const better =
                    against && (m.higherIsBetter ? against.difference > 0 : against.difference < 0);
                  const level = !against || Number(Math.abs(against.difference).toFixed(m.digits)) === 0;
                  return (
                    <tr key={m.key}>
                      <th scope="row">
                        {fullName(m)}{' '}
                        <small className="muted">{m.unit === 'points' ? 'of 100' : m.unit}</small>
                      </th>
                      <td>
                        <strong>{show(m, average)}</strong>
                      </td>
                      {byMode.map((v, i) => (
                        <td key={modes[i].mode}>{show(m, v)}</td>
                      ))}
                      <td>
                        {!against ? (
                          '–'
                        ) : (
                          <>
                            {signedValue(against.difference, m.digits)}
                            <small className="muted">
                              {level ? 'the same' : better ? 'better' : 'worse'}
                            </small>
                          </>
                        )}
                      </td>
                      <td>
                        {count}
                        {count < 3 && <small className="muted">early result</small>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </ResultTable>

          {surroundings.length > 0 && (
            <>
              <h3>By surroundings</h3>
              <ResultTable>
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Surroundings</th>
                      <th scope="col">
                        Typical error<small>m</small>
                      </th>
                      <th scope="col">
                        95% within<small>m</small>
                      </th>
                      <th scope="col">Results</th>
                    </tr>
                  </thead>
                  <tbody>
                    {surroundings.map((s) => (
                      <tr key={s.kind}>
                        <th scope="row">{SURROUNDINGS[s.kind]}</th>
                        <td>{s.median.toFixed(1)}</td>
                        <td>{s.p95.toFixed(1)}</td>
                        <td>{s.count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ResultTable>
            </>
          )}

          <h3>Over time</h3>
          <div className="pickers">
            <label>
              Measure
              <select value={chosen.m.key} onChange={(e) => setWanted(e.target.value)}>
                {rows.map(({ m }) => (
                  <option key={m.key} value={m.key}>
                    {fullName(m)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <figure className="scatter trend">
            <Trend moments={moments} measure={chosen.m} />
          </figure>
          {steps.length > 1 ? (
            <>
              <ResultTable>
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Software</th>
                      <th scope="col">First workout</th>
                      <th scope="col">Average</th>
                      <th scope="col">Workouts</th>
                    </tr>
                  </thead>
                  <tbody>
                    {steps.map((v) => (
                      <tr key={v.from}>
                        <th scope="row">{v.firmware ?? 'Not in the file'}</th>
                        <td>{day(v.from)}</td>
                        <td>{show(chosen.m, v.average)}</td>
                        <td>{v.moments.length}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ResultTable>
              <p className="muted note">
                Routes, weather and modes also change between workouts, so repeat the same route before
                crediting an update.
              </p>
            </>
          ) : (
            <p className="muted note">
              {steps[0]?.firmware
                ? `All on software ${steps[0].firmware}.`
                : 'These files do not say which software the device ran.'}{' '}
              Updates will be marked on the chart.
            </p>
          )}
        </>
      )}
    </section>
  );
}
