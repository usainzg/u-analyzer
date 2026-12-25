// Known route: load, draw or reuse one.
import { useRef, useState } from 'react';
import { download, safeFileName } from '../../../lib/sharing/exporting';
import type { LatLon } from '../../../lib/gps/gps';
import { laneLength, LANES, type Oval } from '../../../lib/gps/oval';
import { readRoute, routeLength, routeToGpx, type Route } from '../../../lib/gps/route';

interface Props {
  route: Route | null;
  /** Points placed so far, or null when not drawing. */
  draft: LatLon[] | null;
  onDraft: (draft: LatLon[] | null) => void;
  onRoute: (route: Route | null) => void;
  /** Routes used in other saved workouts. */
  saved: Route[];
  /** Set when the laps look like a running track. */
  running: {
    lane: number;
    onLane: (lane: number) => void;
    oval: Oval | null;
    /** The same track in an earlier workout. */
    before: Route | undefined;
    inUse: boolean;
  } | null;
}

const km = (route: Route) => `${(routeLength(route) / 1000).toFixed(2)} km`;

export function RouteTools({ route, draft, onDraft, onRoute, saved, running }: Props) {
  const picker = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState('');

  const load = async (file: File | undefined) => {
    if (!file) return;
    try {
      onRoute(await readRoute(file));
      setProblem('');
    } catch (e) {
      setProblem(`${file.name}: ${e instanceof Error ? e.message : 'could not be read.'}`);
    }
  };

  const reuse = saved.length > 0 && (
    <select aria-label="Use a saved route" value="" onChange={(e) => onRoute(saved[Number(e.target.value)])}>
      <option value="" disabled>
        Use a saved route
      </option>
      {saved.map((r, i) => (
        <option key={i} value={i}>
          {r.name} ({km(r)})
        </option>
      ))}
    </select>
  );

  return (
    <section className="card">
      <input
        ref={picker}
        type="file"
        hidden
        accept=".gpx,.tcx,.fit,.xml"
        onChange={(e) => {
          void load(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <header>
        <h2>Known route</h2>
      </header>
      {draft ? (
        <>
          <p>
            Click the map to place points along the path you really took. Zoom in, and add a point at every
            bend.
          </p>
          <div className="actions">
            <span className="muted">
              {draft.length} {draft.length === 1 ? 'point' : 'points'}
              {draft.length > 1 && `, ${km({ name: '', points: draft })}`}
            </span>
            <button onClick={() => onDraft(draft.slice(0, -1))} disabled={!draft.length}>
              Undo
            </button>
            <button
              className="primary"
              disabled={draft.length < 2}
              onClick={() => {
                onRoute({ name: route?.name ?? 'Drawn route', points: draft });
                onDraft(null);
              }}
            >
              Use this route
            </button>
            <button onClick={() => onDraft(null)}>Cancel</button>
          </div>
          <p className="muted note">
            Choose a map background first. A drawn route is only as accurate as the map under it.
          </p>
        </>
      ) : route ? (
        <div className="actions">
          <input
            aria-label="Route name"
            value={route.name}
            onChange={(e) => onRoute({ ...route, name: e.target.value })}
          />
          <span className="muted">{km(route)}</span>
          <button onClick={() => onDraft(route.points)}>Continue drawing</button>
          <button
            onClick={() =>
              download(
                new Blob([routeToGpx(route)], { type: 'application/gpx+xml' }),
                `${safeFileName(route.name)}.gpx`,
              )
            }
          >
            Download GPX
          </button>
          <button onClick={() => picker.current!.click()}>Replace</button>
          {reuse}
          <button className="quiet" onClick={() => onRoute(null)}>
            Remove
          </button>
        </div>
      ) : (
        <>
          <p className="muted">
            Judge every device against the path you really took, instead of against another device. Use the
            same route in later workouts to compare days.
          </p>
          <div className="actions">
            <button onClick={() => picker.current!.click()}>Load route file</button>
            <button onClick={() => onDraft([])}>Draw on the map</button>
            {reuse}
          </div>
        </>
      )}
      {running && !draft && (
        <div className="running-track">
          <p>
            <strong>These laps look like a 400 m running track.</strong>{' '}
            {running.inUse
              ? 'Every device is judged against its real shape and length.'
              : 'Use the track itself to judge every device against its real shape and length.'}
          </p>
          <div className="actions">
            <select
              aria-label="Lane you ran in"
              value={running.lane}
              onChange={(e) => running.onLane(Number(e.target.value))}
            >
              {LANES.map((l) => (
                <option key={l} value={l}>
                  Lane {l}, {laneLength(l).toFixed(1)} m
                </option>
              ))}
            </select>
            {running.inUse ? (
              <span className="muted">In use</span>
            ) : (
              <button
                className={route ? undefined : 'primary'}
                disabled={!running.oval}
                onClick={() => onRoute(running.before ?? running.oval!.route)}
              >
                {running.before ? 'Use this track again' : 'Use the track'}
              </button>
            )}
          </div>
          <p className="muted note">
            {!running.oval
              ? 'Your laps do not fit this lane.'
              : running.before && !running.inUse
                ? 'You ran on this track before. Using the same one lets the app compare the days.'
                : `Placed where it fits all devices best, typically ${running.oval.apart.toFixed(1)} m from them. An error they all share, such as every track shifted the same way, does not show, so compare it with an aerial photo on the map.`}
          </p>
        </div>
      )}
      {problem && (
        <p className="note" role="alert">
          {problem}
        </p>
      )}
    </section>
  );
}
