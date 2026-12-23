import { lazy, Suspense, useMemo, useState } from 'react';
import { clock, duration, signedValue } from '../lib/format';
import { deviation, gpsStats, worstSpots, MIN_FIXES } from '../lib/gps';
import { gpsLag } from '../lib/lag';
import { alignedData } from '../lib/series';
import type { Track, Values } from '../lib/types';
import type { View } from './ChannelChart';
import { Chart, type Range } from './Chart';
import { Swatch } from './Swatch';

const TrackMap = lazy(() => import('./TrackMap'));
const LIMITS = [5, 10, 20, 50];
const SHOWN = 8;

interface Props { tracks: Track[]; view: View; bounds: Range; zoomed: boolean; onToggleMap: (id: string) => void }

export function GpsAccuracy({ tracks, view, bounds, zoomed, onToggleMap }: Props) {
  const [referenceId, setReferenceId] = useState('');
  const [limit, setLimit] = useState(10);
  const [hidden, setHidden] = useState<string[]>([]);
  const reference = tracks.find((t) => t.id === referenceId) ?? tracks[0];
  const others = useMemo(() => tracks.filter((t) => t !== reference), [tracks, reference]);
  const [from, to] = view.range;

  const errors = useMemo(() => new Map<Track, Values>(others.map((t) => [t, deviation(reference, t)])), [others, reference]);
  const lags = useMemo(() => new Map(others.map((t) => [t, gpsLag(t, reference)])), [others, reference]);
  const data = useMemo(() => alignedData(others, (t) => errors.get(t)!, view.smoothing), [others, errors, view.smoothing]);
  const rows = useMemo(
    () => others.map((track) => ({ track, stats: gpsStats(reference, track, errors.get(track)!, [from, to]) })),
    [others, reference, errors, from, to]);
  // Spots cover the whole workout, so the list stays put while you zoom from one to the next.
  const spots = useMemo(
    () => others.flatMap((t) => worstSpots(t, errors.get(t)!, limit, [bounds[0], bounds[1]])).sort((a, b) => b.peak - a.peak),
    [others, errors, limit, bounds]);
  const listed = useMemo(() => spots.slice(0, SHOWN), [spots]);
  const at = (t: number) => (view.elapsed ? duration(t - view.origin) : clock(t));

  if (tracks.length < 2) {
    return <section className="card"><p>Add at least two recordings with GPS to compare where they place you.</p></section>;
  }

  return (
    <div className="overlay with-map">
      <Suspense fallback={<section className="card map muted">Loading map…</section>}>
        <TrackMap tracks={tracks} range={view.range} bounds={bounds} theme={view.theme} onToggle={onToggleMap} spots={listed} />
      </Suspense>
      <div className="stack">
        <section className="card">
          <header><h2>Distance from the reference track <small>{zoomed ? 'selected section' : 'whole workout'}, unsmoothed</small></h2></header>
          <div className="pickers">
            <label>Reference
              <select value={reference.id} onChange={(e) => setReferenceId(e.target.value)}>
                {tracks.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </label>
          </div>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">Device</th>
                  <th scope="col">Typical<small>median, m</small></th>
                  <th scope="col">95% within<small>m</small></th>
                  <th scope="col">Worst<small>m</small></th>
                  <th scope="col">Within 5 m<small>of fixes</small></th>
                  <th scope="col">Track length<small>km, difference</small></th>
                  <th scope="col">Lost signal<small>times, total</small></th>
                  <th scope="col">Delay<small>overall, s</small></th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ track, stats }) => {
                  const lag = lags.get(track);
                  return (
                    <tr key={track.id}>
                      <th scope="row"><Swatch slot={track.slot} theme={view.theme} /> {track.name}</th>
                      {stats ? <>
                        <td>{stats.median.toFixed(1)}</td>
                        <td>{stats.p95.toFixed(1)}</td>
                        <td>{stats.worst.toFixed(1)}</td>
                        <td>{Math.round(stats.withinFive * 100)}%</td>
                        <td>{(stats.length / 1000).toFixed(2)}{stats.lengthPercent !== null && ` (${signedValue(stats.lengthPercent, 1)}%)`}</td>
                        <td>{stats.missing.count ? `${stats.missing.count}, ${duration(stats.missing.seconds)}` : 'None'}</td>
                      </> : <td colSpan={6}>Fewer than {MIN_FIXES} comparable positions here</td>}
                      <td>{lag ? signedValue(lag.seconds, 0) : '–'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="muted note">
            Measured sideways to the reference path, so a delay does not count as a position error. The reference has errors of its own:
            these numbers show disagreement, not which device is right.
          </p>
        </section>

        <Chart {...view} title="Distance from reference" unit="m" data={data} includeZero
          note={`How far each device is from the path of ${reference.name}.`}
          lines={others.map((t) => ({ id: t.id, name: t.name, slot: t.slot, hidden: hidden.includes(t.id) }))}
          format={(v) => (v === null || v === undefined ? '–' : v.toFixed(1))}
          onToggle={(id) => setHidden((h) => (h.includes(id) ? h.filter((x) => x !== id) : [...h, id]))} />

        <section className="card">
          <header>
            <h2>Worst spots <small>whole workout</small></h2>
            <label className="muted">Further than{' '}
              <select value={limit} onChange={(e) => setLimit(Number(e.target.value))}>
                {LIMITS.map((l) => <option key={l} value={l}>{l} m</option>)}
              </select>
            </label>
          </header>
          {listed.length === 0 ? <p className="muted">No device strays more than {limit} m for five seconds or longer.</p> : (
            <ol className="spots">
              {listed.map((s, i) => (
                <li key={`${s.track.id}-${s.from}`}>
                  <button onClick={() => view.onRange([s.from - 30, s.to + 30])} title="Zoom the map and charts to this spot">
                    <span className="spot-number">{i + 1}</span>
                    <Swatch slot={s.track.slot} theme={view.theme} />
                    <span className="legend-name">{s.track.name}</span>
                    <strong>{s.peak.toFixed(0)} m</strong>
                    <span className="muted">at {at(s.from)}, for {duration(s.to - s.from + 1)}</span>
                  </button>
                </li>
              ))}
            </ol>
          )}
          {spots.length > SHOWN && <p className="muted note">Showing the {SHOWN} largest of {spots.length}.</p>}
        </section>
      </div>
    </div>
  );
}
