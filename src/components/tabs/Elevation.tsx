// The Elevation tab.
import { useMemo, useState } from 'react';
import { signedValue } from '../../lib/shared/format';
import { routeHeight } from '../../lib/measuring/elevation';
import { measureElevation } from '../../lib/measuring/results';
import type { Route } from '../../lib/gps/route';
import { alignedData } from '../../lib/timing/series';
import type { Track } from '../../lib/shared/types';
import { ChannelChart, type View } from '../shared/ChannelChart';
import { Chart } from '../shared/Chart';
import { Swatch } from '../shared/Swatch';
import { ResultTable } from '../shared/ResultTable';

export function Elevation({
  tracks,
  route,
  view,
  onToggle,
}: {
  tracks: Track[];
  route: Route | null;
  view: View;
  onToggle: (id: string) => void;
}) {
  const results = useMemo(() => measureElevation(tracks, route), [tracks, route]);
  const able = useMemo(() => tracks.filter((t) => t.channels.elevation), [tracks]);
  const known = route?.elevations ? route : null;
  const placed = useMemo(
    () => able.filter((t) => results.get(t)?.error !== null && results.has(t)),
    [able, results],
  );
  const [hidden, setHidden] = useState<string[]>([]);
  const against = useMemo(
    () =>
      known && placed.length
        ? alignedData(placed, (t) => routeHeight(known, t), Math.max(5, view.smoothing))
        : null,
    [known, placed, view.smoothing],
  );
  const cell = (v: number | null, digits = 1) => (v === null ? '–' : v.toFixed(digits));

  return (
    <>
      <section className="card">
        <header>
          <h2>
            Elevation results <small>the time all devices share</small>
          </h2>
        </header>
        <ResultTable>
          <table>
            <thead>
              <tr>
                <th scope="col">Device</th>
                <th scope="col">
                  Climb<small>m</small>
                </th>
                <th scope="col">
                  Descent<small>m</small>
                </th>
                <th scope="col">
                  Drift<small>same place again, m</small>
                </th>
                <th scope="col">
                  Noise<small>typical jump, m</small>
                </th>
                {known && (
                  <>
                    <th scope="col">
                      Offset<small>from the route, m</small>
                    </th>
                    <th scope="col">
                      Height error<small>typical, m</small>
                    </th>
                  </>
                )}
              </tr>
            </thead>
            <tbody>
              {able.map((t) => {
                const r = results.get(t);
                return (
                  <tr key={t.id}>
                    <th scope="row">
                      <Swatch slot={t.slot} theme={view.theme} /> {t.name}
                    </th>
                    {r ? (
                      <>
                        <td>{r.climb.toFixed(0)}</td>
                        <td>{r.descent.toFixed(0)}</td>
                        <td>{cell(r.drift)}</td>
                        <td>{cell(r.noise, 2)}</td>
                        {known && (
                          <>
                            <td>{r.offset === null ? '–' : signedValue(r.offset, 1)}</td>
                            <td>{cell(r.error)}</td>
                          </>
                        )}
                      </>
                    ) : (
                      <td colSpan={known ? 6 : 4}>Too little elevation in the shared time</td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </ResultTable>
        <p className="muted note">
          Climb and descent are recalculated the same way for every device, ignoring changes under 3 m, so
          they can differ from what the device showed. Drift is how much the height changes when you pass the
          same place again, so it needs laps or an out-and-back with GPS.
          {known
            ? ' Route heights often come from a terrain model, which can be several metres out itself.'
            : ' For the height error, use a known route whose file includes elevation.'}
        </p>
      </section>
      <ChannelChart channel="elevation" tracks={tracks} view={view} onToggle={onToggle} />
      {against && (
        <Chart
          {...view}
          title="Height against the route"
          unit="m"
          data={against}
          includeZero
          note="Device height minus the route's height at the same place."
          lines={placed.map((t) => ({ id: t.id, name: t.name, slot: t.slot, hidden: hidden.includes(t.id) }))}
          format={(v) => (v === null || v === undefined ? '–' : signedValue(v, 1))}
          onToggle={(id) => setHidden((h) => (h.includes(id) ? h.filter((x) => x !== id) : [...h, id]))}
        />
      )}
    </>
  );
}
