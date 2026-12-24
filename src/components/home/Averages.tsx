// Scoreboard tables for everything except GPS.
import { useMemo } from 'react';
import { signedValue } from '../../lib/shared/format';
import { averages, MEASURES, show, type Group } from '../../lib/measuring/measures';
import type { DeviceResult } from '../../lib/measuring/results';
import { markCosts } from '../../lib/measuring/usage';
import { AccuracyByBattery } from './AccuracyByBattery';
import { ResultTable } from '../shared/ResultTable';

const NOTES: Record<Exclude<Group, 'gps'>, string> = {
  elevation: 'Drift needs places you passed twice, and height error needs a known route with elevation.',
  heart:
    'Each workout needs a heart rate reference, chosen in its Heart rate tab. Devices recording a paired strap are left out.',
  pace: "Jitter needs only the device itself. The rest needs a pace reference, chosen in each workout's Pace tab. Different references are not equally good, so compare devices worn together.",
  battery: "Type the levels in a workout's Battery tab when its files have none.",
};

/** Averages for everything except GPS, which has its own table. */
export function Averages({
  workouts,
  group,
  onDevice,
}: {
  workouts: DeviceResult[][];
  group: Exclude<Group, 'gps'>;
  onDevice: (model: string) => void;
}) {
  const measures = useMemo(() => MEASURES.filter((m) => m.group === group), [group]);
  const withMode = group === 'battery';
  const rows = useMemo(() => averages(workouts, measures, withMode), [workouts, measures, withMode]);
  const costs = useMemo(() => (withMode ? markCosts(workouts) : []), [workouts, withMode]);
  return (
    <>
      {rows.length === 0 ? (
        <p>No results yet.</p>
      ) : (
        <ResultTable>
          <table>
            <thead>
              <tr>
                <th scope="col">Device</th>
                {withMode && <th scope="col">GPS mode</th>}
                {measures.map((m) => (
                  <th scope="col" key={m.key}>
                    {m.label}
                    <small>{m.hint}</small>
                  </th>
                ))}
                {group === 'battery' && (
                  <th scope="col">
                    Full battery lasts<small>about, h</small>
                  </th>
                )}
                <th scope="col">Workouts</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const count = Math.max(...Object.values(r.values).map((v) => v!.workouts));
                return (
                  <tr key={r.key}>
                    <th scope="row">
                      <button className="link" onClick={() => onDevice(r.model)}>
                        {r.model}
                      </button>
                    </th>
                    {withMode && <td>{r.mode || '–'}</td>}
                    {measures.map((m) => (
                      <td key={m.key}>{show(m, r.values[m.key]?.value ?? null)}</td>
                    ))}
                    {group === 'battery' && <td>{Math.round(100 / r.values.battery!.value)}</td>}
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
      )}
      <p className="muted note">Every workout counts the same. {NOTES[group]}</p>
      {group === 'battery' && (
        <>
          <h3>What drains the battery</h3>
          {costs.length === 0 ? (
            <p className="note muted">
              Mark what was on in each workout's Battery tab. A device appears here once it has workouts with
              and without the same thing, in the same GPS mode.
            </p>
          ) : (
            <>
              <ResultTable>
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Device</th>
                      <th scope="col">GPS mode</th>
                      <th scope="col">What was on</th>
                      <th scope="col">
                        With<small>% per hour</small>
                      </th>
                      <th scope="col">
                        Without<small>% per hour</small>
                      </th>
                      <th scope="col">
                        Difference<small>% per hour</small>
                      </th>
                      <th scope="col">
                        Full battery<small>with / without, h</small>
                      </th>
                      <th scope="col">
                        Workouts<small>with / without</small>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {costs.map((c) => (
                      <tr key={c.key}>
                        <th scope="row">{c.model}</th>
                        <td>{c.mode || '–'}</td>
                        <td>{c.mark}</td>
                        <td>{c.on.perHour.toFixed(1)}</td>
                        <td>{c.off.perHour.toFixed(1)}</td>
                        <td>
                          <strong>{signedValue(c.on.perHour - c.off.perHour, 1)}</strong>
                        </td>
                        <td>
                          {Math.round(100 / c.on.perHour)} / {Math.round(100 / c.off.perHour)}
                        </td>
                        <td>
                          {c.on.workouts} / {c.off.workouts}
                          {Math.min(c.on.workouts, c.off.workouts) < 3 && (
                            <small className="muted">early result</small>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ResultTable>
              <p className="muted note">
                Things that are often on together cannot be told apart here. For a fair answer, change one
                thing at a time.
              </p>
            </>
          )}
        </>
      )}
      {group === 'battery' && <AccuracyByBattery workouts={workouts} />}
    </>
  );
}
