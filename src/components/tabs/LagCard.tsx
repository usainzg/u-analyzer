// Response delay, in the Agreement tab.
import { useMemo } from 'react';
import { signedValue } from '../../lib/shared/format';
import { gpsLag, judge, responseLag, type Lag, type LagMetric, type Verdict } from '../../lib/timing/lag';
import { remember } from '../../lib/shared/remember';
import { CHANNEL_INFO, CHANNELS, type Track } from '../../lib/shared/types';
import type { View } from '../shared/ChannelChart';
import { Swatch } from '../shared/Swatch';
import { ResultTable } from '../shared/ResultTable';

const METRICS: LagMetric[] = [
  'position',
  ...CHANNELS.filter((c) => c !== 'distance' && c !== 'powerLeft' && c !== 'powerRight'),
];
const label = (m: LagMetric) => (m === 'position' ? 'GPS position' : CHANNEL_INFO[m].label);
const seconds = (n: number) => `${Math.abs(n)} s`;

function explain(v: Verdict): string {
  if (!v.judged)
    return 'Only slow-responding metrics to go on, so a wrong clock and a slow sensor look the same here.';
  const parts: string[] = [];
  if (v.clock === null) parts.push('The clock looks right.');
  else {
    parts.push(`This recording runs ${seconds(v.clock)} ${v.clock > 0 ? 'late' : 'early'}.`);
    parts.push(
      v.confirmed
        ? 'More than one metric agrees, so it is most likely the clock.'
        : 'That may be the clock, or the device smoothing its data.',
    );
  }
  for (const s of v.slow)
    parts.push(
      `${label(s.metric)} responds ${seconds(s.seconds)} ${s.seconds > 0 ? 'later' : 'earlier'}${v.clock === null ? '' : ' on top of that'}.`,
    );
  return parts.join(' ');
}

interface Props {
  reference: Track;
  others: Track[];
  view: View;
  onShift: (id: string, offset: number) => void;
}

export function LagCard({ reference, others, view, onShift }: Props) {
  const [from, to] = view.range;
  const rows = useMemo(
    () =>
      others.map((track) => {
        const lags: Partial<Record<LagMetric, Lag | null>> = {};
        for (const m of METRICS)
          lags[m] =
            m === 'position'
              ? remember(
                  track.positions,
                  'gps delay',
                  [track.offset, reference.positions, reference.offset],
                  () => gpsLag(track, reference),
                )
              : remember(
                  track.positions,
                  `${m} delay`,
                  [track.channels[m], track.offset, reference.channels[m], reference.offset, from, to],
                  () => responseLag(track, reference, m, [from, to]),
                );
        return { track, lags, verdict: judge(lags) };
      }),
    [others, reference, from, to],
  );
  const metrics = METRICS.filter((m) => rows.some((r) => r.lags[m]));

  return (
    <section className="card">
      <header>
        <h2>
          Delay behind the reference <small>seconds</small>
        </h2>
      </header>
      {metrics.length === 0 ? (
        <p className="muted">
          There are not enough clear changes in effort or position here to measure a delay.
        </p>
      ) : (
        <>
          <ResultTable>
            <table>
              <thead>
                <tr>
                  <th scope="col">Device</th>
                  {metrics.map((m) => (
                    <th scope="col" key={m}>
                      {label(m)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map(({ track, lags }) => (
                  <tr key={track.id}>
                    <th scope="row">
                      <Swatch slot={track.slot} theme={view.theme} /> {track.name}
                    </th>
                    {metrics.map((m) => {
                      const lag = lags[m];
                      return (
                        <td key={m}>
                          {!lag ? (
                            '–'
                          ) : (
                            <>
                              {signedValue(lag.seconds, 0)}
                              {lag.low !== lag.high && (
                                <small className="muted">
                                  {' '}
                                  ({signedValue(lag.low, 0)} to {signedValue(lag.high, 0)})
                                </small>
                              )}
                            </>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </ResultTable>
          <ul className="verdicts">
            {rows
              .filter((r) => metrics.some((m) => r.lags[m]))
              .map(({ track, verdict }) => (
                <li key={track.id}>
                  <span>
                    <strong>{track.name}:</strong> {explain(verdict)}
                  </span>
                  {verdict.clock !== null && (
                    <button onClick={() => onShift(track.id, track.offset - verdict.clock!)}>
                      Shift by {signedValue(-verdict.clock, 0)} s
                    </button>
                  )}
                </li>
              ))}
          </ul>
        </>
      )}
      <p className="muted note">
        Positive means the device reacts later. Brackets show the middle half of the measurements. GPS
        position always uses the whole workout.
      </p>
    </section>
  );
}
