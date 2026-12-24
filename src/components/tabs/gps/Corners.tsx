// Error in sharp turns.
import { useMemo } from 'react';
import { duration } from '../../../lib/shared/format';
import { cornerPasses, findCorners, REACH } from '../../../lib/gps/corners';
import { follow, type Route } from '../../../lib/gps/route';
import { routeResult } from '../../../lib/gps/routeResult';
import type { Laps } from '../../../lib/gps/laps';
import type { Track } from '../../../lib/shared/types';
import type { View } from '../../shared/ChannelChart';
import { Swatch } from '../../shared/Swatch';
import { ResultTable } from '../../shared/ResultTable';

const SHOWN = 6;

/** Sharp turns apart from the rest, because smoothing shows there first. */
export function Corners({
  tracks,
  route,
  laps,
  view,
  at,
}: {
  tracks: Track[];
  route: Route;
  laps: Laps | null;
  view: View;
  at: (t: number) => string;
}) {
  const corners = useMemo(() => findCorners(route), [route.points]);
  const rows = useMemo(
    () => tracks.map((track) => ({ track, r: routeResult(route, track, laps)?.corners ?? null })),
    [tracks, route, laps],
  );
  const worst = useMemo(
    () =>
      tracks
        .flatMap((track) =>
          cornerPasses(corners, track, follow(route, track)).passes.map((p) => ({ track, ...p })),
        )
        .sort((a, b) => b.peak - a.peak)
        .slice(0, SHOWN),
    [tracks, route, corners],
  );
  return (
    <section className="card">
      <header>
        <h2>
          Corners{' '}
          <small>
            {corners.length} sharp {corners.length === 1 ? 'turn' : 'turns'} on the route, whole workout
          </small>
        </h2>
      </header>
      {!corners.length ? (
        <p className="muted note">
          This route has no turns of 60° or more. Switchbacks and street corners separate devices best.
        </p>
      ) : (
        <>
          <ResultTable>
            <table>
              <thead>
                <tr>
                  <th scope="col">Device</th>
                  <th scope="col">
                    In corners<small>typical error, m</small>
                  </th>
                  <th scope="col">
                    Elsewhere<small>typical error, m</small>
                  </th>
                  <th scope="col">
                    Furthest off<small>typical corner, m</small>
                  </th>
                  <th scope="col">
                    Cut short<small>5 m or more inside</small>
                  </th>
                  <th scope="col">Times through</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ track, r }) => (
                  <tr key={track.id}>
                    <th scope="row">
                      <Swatch slot={track.slot} theme={view.theme} /> {track.name}
                    </th>
                    {r ? (
                      <>
                        <td>
                          <strong>{r.error.toFixed(1)}</strong>
                        </td>
                        <td>{r.elsewhere.toFixed(1)}</td>
                        <td>{r.peak.toFixed(1)}</td>
                        <td>{Math.round(r.cut * 100)}%</td>
                        <td>{r.passes}</td>
                      </>
                    ) : (
                      <td colSpan={5}>Fewer than three corners followed</td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </ResultTable>
          {worst.length > 0 && (
            <>
              <h3>Worst corners</h3>
              <ol className="spots">
                {worst.map((p) => (
                  <li key={`${p.track.id}-${p.from}`}>
                    <button
                      onClick={() => view.onRange([p.from - 15, p.to + 15])}
                      title="Zoom the map and charts to this corner"
                    >
                      <Swatch slot={p.track.slot} theme={view.theme} />
                      <span className="legend-name">{p.track.name}</span>
                      <strong>{p.peak.toFixed(0)} m</strong>
                      <span className="muted">
                        {corners[p.corner].turn > 0 ? 'right' : 'left'} turn of{' '}
                        {Math.round(Math.abs(corners[p.corner].turn))}°, at {at(p.from)}, for{' '}
                        {duration(p.to - p.from + 1)}
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
            </>
          )}
          <p className="muted note">
            A corner is {REACH} m of route on either side of a turn of 60° or more. Worse in corners than
            elsewhere suggests a device smooths its track. You may cut a corner yourself, so compare devices
            rather than trusting one number. The route line must follow the real corner closely.
          </p>
        </>
      )}
    </section>
  );
}
