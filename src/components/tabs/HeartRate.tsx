// The Heart rate tab.
import { useMemo, useRef, useState } from 'react';
import { differenceData } from '../../lib/timing/analysis';
import { duration, signedValue } from '../../lib/shared/format';
import { effortsOf, heartSensor, sameSensor } from '../../lib/measuring/heart';
import { measureHeart } from '../../lib/measuring/results';
import { lineName } from '../../lib/reading/sensors';
import type { ChartData } from '../../lib/timing/series';
import type { Track } from '../../lib/shared/types';
import { ChannelChart, type View } from '../shared/ChannelChart';
import { Chart, type Range } from '../shared/Chart';
import { Swatch } from '../shared/Swatch';
import { ResultTable } from '../shared/ResultTable';
import { HeartEvents } from './HeartEvents';

interface Props {
  tracks: Track[];
  view: View;
  onToggle: (id: string) => void;
  slot: number | null;
  onSlot: (slot: number | null) => void;
}

export function HeartRate({ tracks, view, onToggle, slot, onSlot }: Props) {
  const able = useMemo(() => tracks.filter((t) => t.channels.heartRate), [tracks]);
  const { reference, results } = useMemo(() => measureHeart(tracks, slot), [tracks, slot]);
  const others = useMemo(() => able.filter((t) => t !== reference), [able, reference]);
  const [hidden, setHidden] = useState<string[]>([]);
  const difference = useMemo(
    () =>
      reference && others.length
        ? differenceData(reference, others, 'heartRate', view.smoothing)
        : ([[]] as ChartData),
    [reference, others, view.smoothing],
  );
  // A device listening to the same strap has nothing of its own to judge.
  const judged = useMemo(
    () => (reference ? others.filter((t) => !sameSensor(t, reference)) : []),
    [reference, others],
  );
  const efforts = useMemo(
    () => (reference && judged.length ? effortsOf(reference) : []),
    [reference, judged],
  );
  const bands = useMemo(
    () => efforts.map((e, i) => ({ from: e.from, to: e.peakAt, label: String(i + 1) })),
    [efforts],
  );
  const charts = useRef<HTMLDivElement>(null);
  const showRange = (range: Range) => {
    view.onRange(range);
    if (!charts.current) return;
    // The bar at the top stays in place while scrolling, and takes more rows on a phone.
    const bar = document.querySelector<HTMLElement>('.toolbar')?.offsetHeight ?? 0;
    charts.current.style.scrollMarginTop = `${bar + 8}px`;
    charts.current.scrollIntoView({ block: 'start' });
  };
  const named = (t: Track) => lineName(t, 'heartRate', view.sensorNames);
  const cell = (v: number | null) => (v === null ? '–' : v.toFixed(1));

  return (
    <>
      <section className="card">
        <header>
          <h2>
            Heart rate results <small>whole workout, unsmoothed</small>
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
                  {heartSensor(t) && ' (paired sensor)'}
                </option>
              ))}
            </select>
          </label>
        </div>
        {!reference ? (
          <p>
            Choose which recording to trust, ideally one from a chest strap. No file here says it had a heart
            rate sensor paired.
          </p>
        ) : !others.length ? (
          <p>Add a second recording with heart rate to compare it with {named(reference)}.</p>
        ) : (
          <>
            <ResultTable>
              <table>
                <thead>
                  <tr>
                    <th scope="col">Device</th>
                    <th scope="col">
                      Within 5 bpm<small>of the time</small>
                    </th>
                    <th scope="col">
                      Typical error<small>bpm</small>
                    </th>
                    <th scope="col">
                      Bias<small>bpm</small>
                    </th>
                    <th scope="col">
                      Steady effort<small>error, bpm</small>
                    </th>
                    <th scope="col">
                      Changing effort<small>error, bpm</small>
                    </th>
                    <th scope="col">
                      Delay<small>s</small>
                    </th>
                    <th scope="col">
                      No reading<small>of the time</small>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {others.map((t) => {
                    const r = results.get(t);
                    return (
                      <tr key={t.id}>
                        <th scope="row">
                          <Swatch slot={t.slot} theme={view.theme} /> {named(t)}
                        </th>
                        {r ? (
                          <>
                            <td>{Math.round(r.withinFive * 100)}%</td>
                            <td>{r.error.toFixed(1)}</td>
                            <td>{signedValue(r.bias, 1)}</td>
                            <td>{cell(r.steady)}</td>
                            <td>{cell(r.changing)}</td>
                            <td>{r.lag === null ? '–' : signedValue(r.lag, 0)}</td>
                            <td>{(r.missing * 100).toFixed(1)}%</td>
                          </>
                        ) : (
                          <td colSpan={7}>Too few shared seconds</td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </ResultTable>
            {others.map((t) => {
              const locked = results.get(t)?.cadence ?? 0;
              return (
                locked > 0 && (
                  <p key={t.id} className="warning">
                    <strong>{named(t)}</strong> seems to have followed your cadence instead of your heart for{' '}
                    {duration(locked)}.
                  </p>
                )
              );
            })}
            {others.some((t) => sameSensor(t, reference)) && (
              <p className="warning">
                {others
                  .filter((t) => sameSensor(t, reference))
                  .map(named)
                  .join(', ')}{' '}
                used the same sensor as the reference, so agreement there says nothing about accuracy.
              </p>
            )}
            <p className="muted note">
              Changing effort means your heart rate rose or fell by at least 8 bpm within 30 seconds. Correct
              time shifts first, because they add error. Devices recording a paired sensor are left out of the
              results across workouts, since the sensor did the measuring.
            </p>
          </>
        )}
      </section>
      <div ref={charts}>
        <ChannelChart channel="heartRate" tracks={tracks} view={view} onToggle={onToggle} />
      </div>
      {reference && others.length > 0 && (
        <Chart
          {...view}
          title="Heart rate difference"
          unit="bpm"
          data={difference}
          includeZero
          bands={bands}
          note={`Each device minus ${named(reference)}.`}
          lines={others.map((t) => ({
            id: t.id,
            name: named(t),
            slot: t.slot,
            hidden: hidden.includes(t.id),
          }))}
          format={(v) => (v === null || v === undefined ? '–' : signedValue(v, 0))}
          onToggle={(id) => setHidden((h) => (h.includes(id) ? h.filter((x) => x !== id) : [...h, id]))}
        />
      )}
      {reference && judged.length > 0 && (
        <HeartEvents
          reference={reference}
          others={judged}
          tracks={tracks}
          efforts={efforts}
          view={view}
          named={named}
          onShow={showRange}
        />
      )}
    </>
  );
}
