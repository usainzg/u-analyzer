// The Head to head tab.
import { useMemo, useState } from 'react';
import { fairness } from '../../lib/measuring/conditions';
import { duel, sidesOf, ENOUGH, type Duel, type Side, type Workout } from '../../lib/comparing/duel';
import { signedValue } from '../../lib/shared/format';
import { Balance } from './PlanTest';
import { GROUPS, MEASURES, show, type Group } from '../../lib/measuring/measures';
import { ResultTable } from '../shared/ResultTable';

const sideName = (s: Side) => (s.mode === null ? s.model : `${s.model}, ${s.mode || 'mode not set'}`);

export function HeadToHead({ workouts }: { workouts: Workout[] }) {
  const sides = useMemo(() => sidesOf(workouts), [workouts]);
  const [first, setFirst] = useState('');
  const [second, setSecond] = useState('');
  const key = (s: Side) => JSON.stringify([s.model, s.mode]);
  // A device cannot be compared with itself, unless in two different modes.
  const rivalsFor = (one: Side | undefined) =>
    sides.filter(
      (s) => one && s !== one && (s.model !== one.model || (s.mode !== null && one.mode !== null)),
    );
  // Until something is chosen, start with two that can be compared.
  const start = useMemo(() => {
    const meets = (one: Side) =>
      rivalsFor(one).find((other) => MEASURES.some((m) => duel(workouts, one, other, m)));
    const chosen = sides.find((s) => key(s) === first);
    const one = chosen ?? sides.find((s) => meets(s)) ?? sides[0];
    return { one, other: one && meets(one) };
  }, [workouts, sides, first]);
  const a = start.one;
  const rivals = rivalsFor(a);
  const b = rivals.find((s) => key(s) === second) ?? start.other ?? rivals[0];
  const rows = useMemo(
    () =>
      a && b
        ? MEASURES.flatMap((m) => {
            const d = duel(workouts, a, b, m);
            return d ? [{ m, d }] : [];
          })
        : [],
    [workouts, a, b],
  );
  const f = useMemo(() => (a && b ? fairness(workouts, a, b) : null), [workouts, a, b]);
  const pairs = rows.reduce<Duel['pairs']>(
    (most, { d }) => (d.by === 'workout' && d.pairs.length > most.length ? d.pairs : most),
    [],
  );

  if (!a || !sides.some((s) => s.model !== sides[0].model || s.mode !== null)) {
    return (
      <section className="card">
        <h2>Head to head</h2>
        <p className="note">
          Save workouts with at least two devices, or one device in two GPS modes, to compare them here.
        </p>
      </section>
    );
  }
  const nameA = sideName(a),
    nameB = b ? sideName(b) : '';
  const verdict = ({ verdict: v, winsA, winsB, pairs: { length: n }, by }: Duel) => {
    const unit = by === 'workout' ? (n === 1 ? 'workout' : 'workouts') : n === 1 ? 'route' : 'routes';
    const won =
      winsA === winsB
        ? `Even: ${winsA} each, of ${n} ${unit}`
        : `${winsA > winsB ? nameA : nameB} better in ${Math.max(winsA, winsB)} of ${n} ${unit}`;
    return {
      won,
      how:
        v === 'early'
          ? 'Too early to say'
          : v === 'even'
            ? 'No clear difference'
            : `Clear: ${v === 'a' ? nameA : nameB}`,
    };
  };

  return (
    <section className="card duel">
      <header>
        <h2>Head to head</h2>
      </header>
      <div className="pickers">
        <label>
          Compare
          <select value={key(a)} onChange={(e) => setFirst(e.target.value)}>
            {sides.map((s) => (
              <option key={key(s)} value={key(s)}>
                {sideName(s)}
              </option>
            ))}
          </select>
        </label>
        <label>
          with
          <select value={b ? key(b) : ''} onChange={(e) => setSecond(e.target.value)}>
            {rivals.map((s) => (
              <option key={key(s)} value={key(s)}>
                {sideName(s)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {rows.length === 0 ? (
        <p>These two share no workout, and no known route, that measures the same thing.</p>
      ) : (
        <>
          <ResultTable>
            <table>
              <thead>
                <tr>
                  <th scope="col">Measure</th>
                  <th scope="col">
                    {nameA}
                    <small>average</small>
                  </th>
                  <th scope="col">
                    {nameB}
                    <small>average</small>
                  </th>
                  <th scope="col">
                    Difference<small>with 95% range</small>
                  </th>
                  <th scope="col">Result</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ m, d }, i) => {
                  const { won, how } = verdict(d);
                  const heading = i === 0 || rows[i - 1].m.group !== m.group;
                  return [
                    heading && (
                      <tr key={m.group} className="group">
                        <th scope="colgroup" colSpan={5}>
                          {GROUPS[m.group as Group]}
                        </th>
                      </tr>
                    ),
                    <tr key={m.key}>
                      <th scope="row">
                        {m.label}{' '}
                        <small className="muted">
                          {m.unit === 'points' ? 'of 100' : m.unit}, {m.higherIsBetter ? 'higher' : 'lower'}{' '}
                          is better
                        </small>
                      </th>
                      <td>{show(m, d.a)}</td>
                      <td>{show(m, d.b)}</td>
                      <td>
                        {signedValue(d.difference, m.digits)}
                        {d.range && (
                          <small className="muted">
                            {signedValue(d.range[0], m.digits)} to {signedValue(d.range[1], m.digits)}
                          </small>
                        )}
                      </td>
                      <td className="result">
                        {d.verdict === 'a' || d.verdict === 'b' ? <strong>{how}</strong> : how}
                        <small className="muted">
                          {won}
                          {d.by === 'route' && ', on different days'}
                        </small>
                      </td>
                    </tr>,
                  ];
                })}
              </tbody>
            </table>
          </ResultTable>
          {f && <Balance f={f} a={nameA} b={nameB} />}
          <p className="muted note">
            Averages cover only what both have in common. "Clear" needs at least {ENOUGH} comparisons and a
            range that leaves out zero. With this many rows, one can still look clear by luck, so trust
            results that repeat.
            {rows.some(({ d }) => d.by === 'route') &&
              ' These two were never worn together for some measures, so those compare the same route on different days, when conditions also differed.'}
          </p>
          {pairs.length > 0 && (
            <p className="muted note">
              Worn together on:{' '}
              {pairs
                .slice(0, 12)
                .map((p) => p.name)
                .join('; ')}
              {pairs.length > 12 && `; and ${pairs.length - 12} more`}.
            </p>
          )}
        </>
      )}
    </section>
  );
}
