// When heart rate went wrong, and the hard efforts, in the Heart rate tab.
import { useMemo, useState } from 'react';
import { cadenceFor } from '../../lib/measuring/heart';
import {
  CLIMB,
  effortSummary,
  followed,
  heartMoments,
  REASONS,
  type Effort,
} from '../../lib/measuring/heartEvents';
import { clock, duration, signedValue } from '../../lib/shared/format';
import type { Track } from '../../lib/shared/types';
import { pairs } from '../../lib/timing/analysis';
import type { View } from '../shared/ChannelChart';
import type { Range } from '../shared/Chart';
import { ResultTable } from '../shared/ResultTable';
import { Swatch } from '../shared/Swatch';

const LIMITS = [10, 15, 20, 30];
const SHOWN = 8;

interface Props {
  reference: Track;
  others: Track[];
  tracks: Track[];
  efforts: Effort[];
  view: View;
  named: (t: Track) => string;
  /** Zooms the charts and brings them into sight. */
  onShow: (range: Range) => void;
}

const lateness = (s: number) =>
  Math.round(s) === 0 ? 'on time' : `${Math.abs(s).toFixed(0)} s ${s > 0 ? 'late' : 'early'}`;

export function HeartEvents({ reference, others, tracks, efforts, view, named, onShow }: Props) {
  const [limit, setLimit] = useState(LIMITS[0]);
  const at = (t: number) => (view.elapsed ? duration(t - view.origin) : clock(t));

  const moments = useMemo(
    () =>
      others
        .flatMap((track) =>
          heartMoments(
            pairs(reference, track, 'heartRate', [-Infinity, Infinity]),
            cadenceFor(track, tracks),
            limit,
          ).map((m) => ({ ...m, track })),
        )
        // Long and large ones first.
        .sort((a, b) => Math.abs(b.peak) * (b.to - b.from) - Math.abs(a.peak) * (a.to - a.from)),
    [reference, others, tracks, limit],
  );
  const results = useMemo(
    () => others.map((track) => ({ track, each: followed(efforts, track) })),
    [others, efforts],
  );

  return (
    <>
      <section className="card">
        <header>
          <h2>
            When it went wrong <small>whole workout</small>
          </h2>
          <label className="muted">
            Off by at least{' '}
            <select value={limit} onChange={(e) => setLimit(Number(e.target.value))}>
              {LIMITS.map((l) => (
                <option key={l} value={l}>
                  {l} bpm
                </option>
              ))}
            </select>
          </label>
        </header>
        {moments.length === 0 ? (
          <p className="muted">No device was off by {limit} bpm for ten seconds or longer.</p>
        ) : (
          <ol className="spots">
            {moments.slice(0, SHOWN).map((m, i) => (
              <li key={`${m.track.id}-${m.from}`}>
                <button
                  onClick={() => onShow([m.from - 60, m.to + 60])}
                  title="Zoom the charts to this moment"
                >
                  <span className="spot-number">{i + 1}</span>
                  <Swatch slot={m.track.slot} theme={view.theme} />
                  <span className="legend-name">{named(m.track)}</span>
                  <strong>{signedValue(m.peak, 0)} bpm</strong>
                  <span>{REASONS[m.reason]}</span>
                  <span className="muted">
                    at {at(m.from)}, for {duration(m.to - m.from + 1)}
                  </span>
                </button>
              </li>
            ))}
          </ol>
        )}
        <p className="muted note">
          {moments.length > SHOWN && `Showing the ${SHOWN} largest of ${moments.length}. `}
          The reason is the likeliest one, judged from the reference, the cadence and the time.
        </p>
      </section>

      {efforts.length > 0 && (
        <section className="card">
          <header>
            <h2>
              Hard efforts <small>whole workout</small>
            </h2>
          </header>
          <ul className="verdicts">
            {results.map(({ track, each }) => {
              const s = effortSummary(each);
              return (
                <li key={track.id}>
                  <Swatch slot={track.slot} theme={view.theme} /> <strong>{named(track)}</strong>{' '}
                  {s
                    ? `came within 5 bpm of the peak in ${s.reached} of ${s.count}${s.count < efforts.length ? ' it recorded in full' : ''}${
                        s.late === null ? '' : `, usually ${lateness(s.late)}`
                      }.`
                    : 'recorded too little of them.'}
                </li>
              );
            })}
          </ul>
          <ResultTable>
            <table>
              <thead>
                <tr>
                  <th scope="col">Effort</th>
                  <th scope="col">
                    Peak<small>{named(reference)}, bpm</small>
                  </th>
                  {others.map((t) => (
                    <th key={t.id} scope="col">
                      {named(t)}
                      <small>at the peak, bpm</small>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {efforts.map((e, i) => (
                  <tr key={e.from}>
                    <th scope="row">
                      <button
                        className="link"
                        onClick={() => onShow([e.from - 30, e.to + 30])}
                        title="Zoom the charts to this effort"
                      >
                        {i + 1}, at {at(e.from)}
                      </button>
                    </th>
                    <td>{e.peak.toFixed(0)}</td>
                    {results.map(({ track, each }) => {
                      const r = each[i];
                      return (
                        <td key={track.id}>
                          {r ? signedValue(r.peak, 0) : '–'}
                          {r?.late != null && <small>{lateness(r.late)}</small>}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </ResultTable>
          <p className="muted note">
            An effort starts where the reference climbs at least {CLIMB} bpm within a minute, and lasts until
            it climbs again. Warming up is left out. Late and early are measured halfway up. The numbers match
            those on the difference chart.
          </p>
        </section>
      )}
    </>
  );
}
