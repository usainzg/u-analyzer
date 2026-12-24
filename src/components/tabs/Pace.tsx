// The Pace tab, called Speed for sports not done on foot.
import { useMemo, useState } from 'react';
import { differenceData } from '../../lib/timing/analysis';
import { duration, signedValue, value } from '../../lib/shared/format';
import { footSensor, speedSensor } from '../../lib/measuring/pace';
import { measurePace } from '../../lib/measuring/results';
import { lineName } from '../../lib/reading/sensors';
import type { ChartData } from '../../lib/timing/series';
import type { Track } from '../../lib/shared/types';
import { ChannelChart, type View } from '../shared/ChannelChart';
import { Chart } from '../shared/Chart';
import { Swatch } from '../shared/Swatch';
import { ResultTable } from '../shared/ResultTable';

interface Props {
  tracks: Track[];
  view: View;
  onToggle: (id: string) => void;
  slot: number | null;
  onSlot: (slot: number | null) => void;
}

/** Average moving speed in km/h, to say what a percentage means in pace. */
const usual = (t: Track) => {
  const v = t.channels.speed!.filter((x): x is number => x !== null && x >= 4);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};

export function Pace({ tracks, view, onToggle, slot, onSlot }: Props) {
  const able = useMemo(() => tracks.filter((t) => t.channels.speed), [tracks]);
  const { reference, results } = useMemo(() => measurePace(tracks, slot), [tracks, slot]);
  const others = useMemo(() => able.filter((t) => t !== reference), [able, reference]);
  const [hidden, setHidden] = useState<string[]>([]);
  const difference = useMemo(
    () =>
      reference && others.length
        ? differenceData(reference, others, 'speed', view.smoothing)
        : ([[]] as ChartData),
    [reference, others, view.smoothing],
  );
  const named = (t: Track) => lineName(t, 'speed', view.sensorNames);
  const word = view.pace ? 'pace' : 'speed',
    Word = view.pace ? 'Pace' : 'Speed';
  const speed = reference && usual(reference);
  const without = tracks.filter((t) => !t.channels.speed);
  const foot = able.filter(footSensor);
  return (
    <>
      <section className="card">
        <header>
          <h2>
            {Word} results <small>whole workout, unsmoothed</small>
          </h2>
        </header>
        <div className="pickers">
          <label>
            Reference
            <select value={reference?.slot ?? ''} onChange={(e) => onSlot(Number(e.target.value))}>
              {!reference && (
                <option value="" disabled>
                  Choose the one you trust
                </option>
              )}
              {able.map((t) => (
                <option key={t.id} value={t.slot}>
                  {named(t)}
                  {speedSensor(t) && ' (speed sensor)'}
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
                <th scope="col">
                  Jitter<small>% of speed</small>
                </th>
                <th scope="col">
                  Typical error<small>% of speed</small>
                </th>
                <th scope="col">
                  Bias<small>+ is too fast, %</small>
                </th>
                <th scope="col">
                  Delay<small>s</small>
                </th>
                <th scope="col">
                  False stops<small>times, total</small>
                </th>
              </tr>
            </thead>
            <tbody>
              {able.map((t) => {
                const r = results.get(t),
                  a = r?.against;
                return (
                  <tr key={t.id}>
                    <th scope="row">
                      <Swatch slot={t.slot} theme={view.theme} /> {named(t)}
                    </th>
                    <td>{r?.jitter == null ? '–' : r.jitter.toFixed(1)}</td>
                    {t === reference ? (
                      <td colSpan={4} className="muted">
                        The reference
                      </td>
                    ) : a ? (
                      <>
                        <td>{a.error.toFixed(1)}</td>
                        <td>{signedValue(a.bias, 1)}</td>
                        <td>{a.delay === null ? '–' : signedValue(a.delay, 0)}</td>
                        <td>{a.stops.count ? `${a.stops.count}, ${duration(a.stops.seconds)}` : 'None'}</td>
                      </>
                    ) : (
                      <td colSpan={4}>
                        {reference
                          ? 'Too few shared seconds'
                          : able.length > 1
                            ? 'Choose a reference'
                            : 'Needs a second device'}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </ResultTable>
        {view.pace && speed !== null && (
          <p className="note">
            At your average moving pace of {value('speed', speed, true)} min/km, 1% is about{' '}
            {(36 / speed).toFixed(1)} s per kilometre.
          </p>
        )}
        {reference && speedSensor(reference) === null && others.length > 0 && (
          <p className="muted note">
            The reference has errors of its own, so these numbers show disagreement unless you know it was
            right.
          </p>
        )}
        {foot.length > 0 && (
          <p className="muted note">
            {foot.map(named).join(', ')} had a foot sensor, which may have supplied its {word} instead of GPS.
          </p>
        )}
        {without.length > 0 && (
          <p className="muted note">
            {without.map((t) => t.name).join(', ')}: no {word} in the file. It is not worked out from
            positions, because that would not be what the device showed you.
          </p>
        )}
        <p className="muted note">
          Jitter is how much the number wobbles around its own 15-second average. A device can look calm by
          averaging more, and then it reacts late, so read jitter and delay together. Correct time shifts
          first. A false stop is three seconds or more at a standstill while the reference kept moving.
          Devices with a wheel sensor or trainer are left out of the results across workouts.
        </p>
      </section>
      <ChannelChart channel="speed" tracks={tracks} view={view} onToggle={onToggle} />
      {reference && others.length > 0 && (
        <Chart
          {...view}
          title="Speed difference"
          unit="km/h"
          data={difference}
          includeZero
          note={`Each device minus ${named(reference)}. Above zero is too fast.`}
          lines={others.map((t) => ({
            id: t.id,
            name: named(t),
            slot: t.slot,
            hidden: hidden.includes(t.id),
          }))}
          format={(v) => (v === null || v === undefined ? '–' : signedValue(v, 1))}
          onToggle={(id) => setHidden((h) => (h.includes(id) ? h.filter((x) => x !== id) : [...h, id]))}
        />
      )}
    </>
  );
}
