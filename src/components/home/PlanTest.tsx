// "Plan a fair test" on the start page.
import { useMemo, useState } from 'react';
import {
  CHECK_KEYS,
  CHECKS,
  fairness,
  lopsided,
  nextPlaces,
  wearName,
  type Fairness,
} from '../../lib/measuring/conditions';
import { sidesOf, type Workout } from '../../lib/comparing/duel';
import { SURROUNDINGS, type Surroundings } from '../../lib/gps/sections';

const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);

/** Whether two devices traded places evenly, in words. */
export function Balance({ f, a, b }: { f: Fairness; a: string; b: string }) {
  if (!f.shared) return null;
  const known = f.left + f.right + f.hand + f.elbow;
  return (
    <>
      {known > 0 && (
        <p className={lopsided(f) ? 'warning' : 'note'}>
          {f.left + f.right > 0 &&
            `On separate wrists, ${a} was on the left ${times(f.left)} and on the right ${times(f.right)}. `}
          {f.hand + f.elbow > 0 &&
            `Sharing a wrist, ${a} was nearer the hand ${times(f.hand)} and nearer the elbow ${times(f.elbow)}. `}
          {lopsided(f)
            ? 'That is lopsided: part of the difference may come from the place, not the device.'
            : 'That is as even as it can be so far.'}
        </p>
      )}
      {f.unknown > 0 && (
        <p className="muted note">
          It is not known where {a} and {b} were worn in {f.unknown} of {f.shared}{' '}
          {f.shared === 1 ? 'workout' : 'workouts'} together. Set it in each workout's Conditions tab.
        </p>
      )}
      {f.modes.length > 1 && (
        <p className="muted note">These workouts mix GPS modes: {f.modes.join(', ')}.</p>
      )}
    </>
  );
}

export function PlanTest({ workouts, onClose }: { workouts: Workout[]; onClose: () => void }) {
  const models = useMemo(
    () =>
      sidesOf(workouts)
        .filter((s) => s.mode === null)
        .map((s) => s.model),
    [workouts],
  );
  const [first, setFirst] = useState('');
  const [second, setSecond] = useState('');
  const [together, setTogether] = useState(false);
  const a = models.includes(first) ? first : models[0];
  const rivals = models.filter((m) => m !== a);
  const b = rivals.includes(second) ? second : rivals[0];
  const f = useMemo(
    () => fairness(workouts, { model: a ?? '', mode: null }, { model: b ?? '', mode: null }),
    [workouts, a, b],
  );
  const [forA, forB] = nextPlaces(f, together);
  const untested = (['open', 'trees', 'city'] as Surroundings[]).filter((k) => !f.surroundings.includes(k));
  return (
    <section className="card plan">
      <header>
        <h2>Plan a fair test</h2>
        <button className="quiet" onClick={onClose} aria-label="Close the test plan">
          ✕
        </button>
      </header>
      {a && b ? (
        <>
          <div className="pickers">
            <label>
              Compare{' '}
              <select value={a} onChange={(e) => setFirst(e.target.value)}>
                {models.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </label>
            <label>
              with{' '}
              <select value={b} onChange={(e) => setSecond(e.target.value)}>
                {rivals.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </label>
            <label>
              <input type="checkbox" checked={together} onChange={(e) => setTogether(e.target.checked)} />{' '}
              Both on one wrist
            </label>
          </div>
          <p>
            <strong>Next time:</strong> {a} on the {wearName(forA).toLowerCase()}; {b} on the{' '}
            {wearName(forB).toLowerCase()}.
          </p>
          <Balance f={f} a={a} b={b} />
          {f.shared > 0 && untested.length > 0 && (
            <p className="muted note">
              No results together yet for: {untested.map((k) => SURROUNDINGS[k].toLowerCase()).join(', ')}.
            </p>
          )}
        </>
      ) : (
        <p>Wear one device on each wrist. Repeat the same route soon after with the wrists swapped.</p>
      )}
      <h3>Before you start</h3>
      <ul className="checks">
        {CHECK_KEYS.map((k) => (
          <li key={k}>
            <label>
              <input type="checkbox" /> {CHECKS[k]}
            </label>
          </li>
        ))}
      </ul>
      <p className="muted note">
        Start all devices within a few seconds of each other, on a route you know well, with open sky, trees
        and tall buildings if you can. These ticks are only for now; tick them again in the workout's
        Conditions tab to keep them.
      </p>
    </section>
  );
}
