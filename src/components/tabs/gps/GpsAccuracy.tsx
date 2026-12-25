// The GPS tab. The other files in this folder are its cards.
import { Suspense, useMemo, useState } from 'react';
import { clock, duration, signedValue } from '../../../lib/shared/format';
import { deviation, gpsStats, worstSpots, MIN_FIXES, type LatLon } from '../../../lib/gps/gps';
import { gpsScore, otherDays, type Weights } from '../../../lib/gps/gpsScore';
import { gpsLag } from '../../../lib/timing/lag';
import { remember } from '../../../lib/shared/remember';
import { measureGps } from '../../../lib/measuring/results';
import { dayVariation, lapsOf } from '../../../lib/gps/routeResult';
import type { Place } from '../../../lib/gps/places';
import { follow, nearRoute, OFF_ROUTE, type Route } from '../../../lib/gps/route';
import { SURROUNDINGS, type Section } from '../../../lib/gps/sections';
import { alignedData } from '../../../lib/timing/series';
import type { Track, Values } from '../../../lib/shared/types';
import type { WorkoutSummary } from '../../../lib/storage/workouts';
import type { View } from '../../shared/ChannelChart';
import { Chart, type Range } from '../../shared/Chart';
import { Corners } from './Corners';
import { LapsCard } from './LapsCard';
import { RoadCheck } from './RoadCheck';
import { newPlace, Places } from './Places';
import { ScoreCard } from './ScoreCard';
import { RouteTools } from './RouteTools';
import { findOval, sameOval } from '../../../lib/gps/oval';
import { Surroundings } from './Surroundings';
import { Swatch } from '../../shared/Swatch';
import { TrackMap } from '../../shared/LazyMap';
import { ResultTable } from '../../shared/ResultTable';

const LIMITS = [5, 10, 20, 50];
const SHOWN = 8;

const ROUTE = 'route';

interface Props {
  tracks: Track[];
  view: View;
  bounds: Range;
  zoomed: boolean;
  onToggleMap: (id: string) => void;
  route: Route | null;
  onRoute: (route: Route | null) => void;
  sections: Section[];
  onSections: (sections: Section[]) => void;
  lapLine: LatLon | null;
  onLapLine: (line: LatLon | null) => void;
  savedRoutes: Route[];
  workoutId: string;
  library: WorkoutSummary[];
  weights: Weights;
  onWeights: (w: Weights) => void;
  places: Place[];
  onPlaces: (places: Place[]) => void;
  verdicts: Record<string, string>;
  onVerdict: (id: string, text: string) => void;
}

export function GpsAccuracy({
  tracks,
  view,
  bounds,
  zoomed,
  onToggleMap,
  route,
  onRoute,
  sections,
  onSections,
  lapLine,
  onLapLine,
  savedRoutes,
  workoutId,
  library,
  weights,
  onWeights,
  places,
  onPlaces,
  verdicts,
  onVerdict,
}: Props) {
  const [referenceId, setReferenceId] = useState(ROUTE);
  const [draft, setDraft] = useState<LatLon[] | null>(null);
  const [placingLap, setPlacingLap] = useState(false);
  const [placingSpot, setPlacingSpot] = useState(false);
  const [added, setAdded] = useState<string | null>(null);
  const [closeUp, setCloseUp] = useState<Place | null>(null);
  const [limit, setLimit] = useState(10);
  const [hidden, setHidden] = useState<string[]>([]);
  // The route is the default reference whenever there is one.
  const known = route && referenceId === ROUTE ? route : null;
  const points = known?.points;
  const reference = known ? null : (tracks.find((t) => t.id === referenceId) ?? tracks[0]);
  const referenceName = known ? known.name : reference!.name;
  const others = useMemo(() => tracks.filter((t) => t !== reference), [tracks, reference]);
  const [from, to] = view.range;

  const errors = useMemo(
    () =>
      new Map<Track, Values>(
        others.map((t) => [
          t,
          known
            ? follow(known, t).map((m) => m && m.distance)
            : remember(t.positions, 'deviation', [t.offset, reference!.positions, reference!.offset], () =>
                deviation(reference!, t),
              ),
        ]),
      ),
    // Renaming the route changes nothing about the errors.
    [others, reference, points],
  );
  const lags = useMemo(
    () =>
      new Map(
        others.map((t) => [
          t,
          reference &&
            remember(t.positions, 'gps delay', [t.offset, reference.positions, reference.offset], () =>
              gpsLag(t, reference),
            ),
        ]),
      ),
    [others, reference],
  );
  const data = useMemo(
    () => alignedData(others, (t) => errors.get(t)!, view.smoothing),
    [others, errors, view.smoothing],
  );
  const rows = useMemo(
    () =>
      others.map((track) => ({ track, stats: gpsStats(reference, track, errors.get(track)!, [from, to]) })),
    [others, reference, errors, from, to],
  );
  // Spots cover the whole workout, so the list stays put while you zoom from one to the next.
  const spots = useMemo(
    () =>
      others
        .flatMap((t) => worstSpots(t, errors.get(t)!, limit, [bounds[0], bounds[1]]))
        .sort((a, b) => b.peak - a.peak),
    [others, errors, limit, bounds],
  );
  const listed = useMemo(() => spots.slice(0, SHOWN), [spots]);
  const at = (t: number) => (view.elapsed ? duration(t - view.origin) : clock(t));

  // One device times the laps for everyone, so all are judged on the same physical laps.
  const found = useMemo(() => lapsOf(reference ?? tracks[0], lapLine), [reference, tracks, lapLine]);
  const [lane, setLane] = useState(1);
  const oval = useMemo(() => findOval(tracks, found, lane), [tracks, found, lane]);
  // Laps in an outer lane may not fit lane 1, but still are on a track.
  const onTrack = useMemo(
    () => oval !== null || [1, 4, 7].some((l) => l !== lane && findOval(tracks, found, l)),
    [oval, tracks, found, lane],
  );
  const measured = useMemo(
    () => (known ? measureGps(tracks, { route: known, sections, lapLine }) : []),
    [tracks, known, sections, lapLine],
  );
  const scoreRows = useMemo(
    () =>
      measured.map((r) => {
        const others = r.route ? otherDays(library, workoutId, known!, r) : [];
        return {
          track: tracks[r.file],
          claimed: r.claimed,
          score: gpsScore(r, weights, others.length ? dayVariation(r.route!.profile, others) : null),
        };
      }),
    [measured, tracks, known, library, workoutId, weights],
  );
  const bands = useMemo(
    () => sections.map((x) => ({ from: x.from, to: x.to, label: SURROUNDINGS[x.kind] })),
    [sections],
  );
  const comparable = others.length > 0;

  return (
    <div className="overlay with-map">
      <Suspense fallback={<section className="card map muted">Loading map…</section>}>
        <TrackMap
          tracks={tracks}
          range={view.range}
          bounds={bounds}
          theme={view.theme}
          onToggle={onToggleMap}
          spots={listed}
          route={draft ?? points}
          lapLine={lapLine ?? (found && found.laps.length > 1 ? found.line : null)}
          placing={draft ? 'route' : 'lap'}
          onPlace={
            draft
              ? (p) => setDraft((d) => [...(d ?? []), p])
              : placingLap
                ? (p) => {
                    onLapLine(p);
                    setPlacingLap(false);
                  }
                : placingSpot
                  ? (p) => {
                      const place = newPlace(p);
                      onPlaces([...places, place]);
                      setAdded(place.id);
                      setPlacingSpot(false);
                    }
                  : undefined
          }
          places={places}
          closeUp={closeUp}
          onCloseUp={() => setCloseUp(null)}
        />
      </Suspense>
      <div className="stack">
        <RouteTools
          route={route}
          draft={draft}
          saved={savedRoutes}
          running={
            onTrack
              ? {
                  lane,
                  onLane: setLane,
                  oval,
                  before: oval ? sameOval(savedRoutes, oval) : undefined,
                  inUse: Boolean(route && oval && sameOval([route], oval)),
                }
              : null
          }
          onDraft={(d) => {
            setDraft(d);
            setPlacingLap(false);
            setPlacingSpot(false);
          }}
          onRoute={(next) => {
            if (next && next.points !== route?.points) setReferenceId(ROUTE);
            onRoute(next);
          }}
        />
        {!comparable && (
          <section className="card">
            <p>Add a second recording with GPS, or a known route, to measure accuracy.</p>
          </section>
        )}
        <LapsCard
          tracks={tracks}
          errors={errors}
          found={found}
          route={known}
          view={view}
          chosenLine={lapLine !== null}
          placing={placingLap}
          onPlacing={(on) => {
            setPlacingLap(on);
            if (on) {
              setDraft(null);
              setPlacingSpot(false);
            }
          }}
          onAutomatic={() => onLapLine(null)}
        />
        {known && <ScoreCard rows={scoreRows} weights={weights} onWeights={onWeights} theme={view.theme} />}
        {comparable && (
          <Places
            tracks={tracks}
            errors={errors}
            reference={reference}
            route={known}
            view={view}
            places={places}
            onPlaces={onPlaces}
            verdicts={verdicts}
            onVerdict={onVerdict}
            added={added}
            placing={placingSpot}
            onPlacing={(on) => {
              setPlacingSpot(on);
              if (on) {
                setDraft(null);
                setPlacingLap(false);
              }
            }}
            onPicture={setCloseUp}
          />
        )}
        {known && <Corners tracks={tracks} route={known} laps={found} view={view} at={at} />}
        {comparable && (
          <>
            <section className="card">
              <header>
                <h2>
                  {known ? 'Distance from the known route' : 'Distance from the reference track'}{' '}
                  <small>{zoomed ? 'selected section' : 'whole workout'}, unsmoothed</small>
                </h2>
              </header>
              <div className="pickers">
                <label>
                  Reference
                  <select
                    value={known ? ROUTE : reference!.id}
                    onChange={(e) => setReferenceId(e.target.value)}
                  >
                    {route && <option value={ROUTE}>Known route: {route.name}</option>}
                    {tracks.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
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
                        Typical<small>median, m</small>
                      </th>
                      <th scope="col">
                        95% within<small>m</small>
                      </th>
                      <th scope="col">
                        Worst<small>m</small>
                      </th>
                      <th scope="col">
                        Within 5 m<small>of fixes</small>
                      </th>
                      <th scope="col">
                        Track length<small>{known ? 'km' : 'km, difference'}</small>
                      </th>
                      <th scope="col">
                        Lost signal<small>times, total</small>
                      </th>
                      {!known && (
                        <th scope="col">
                          Delay<small>overall, s</small>
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map(({ track, stats }) => {
                      const lag = lags.get(track);
                      return (
                        <tr key={track.id}>
                          <th scope="row">
                            <Swatch slot={track.slot} theme={view.theme} /> {track.name}
                          </th>
                          {stats ? (
                            <>
                              <td>{stats.median.toFixed(1)}</td>
                              <td>{stats.p95.toFixed(1)}</td>
                              <td>{stats.worst.toFixed(1)}</td>
                              <td>{Math.round(stats.withinFive * 100)}%</td>
                              <td>
                                {(stats.length / 1000).toFixed(2)}
                                {stats.lengthPercent !== null && ` (${signedValue(stats.lengthPercent, 1)}%)`}
                              </td>
                              <td>
                                {stats.missing.count
                                  ? `${stats.missing.count}, ${duration(stats.missing.seconds)}`
                                  : 'None'}
                              </td>
                            </>
                          ) : (
                            <td colSpan={6}>Fewer than {MIN_FIXES} comparable positions here</td>
                          )}
                          {!known && <td>{lag ? signedValue(lag.seconds, 0) : '–'}</td>}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </ResultTable>
              <p className="muted note">
                Measured sideways to the reference path, so a delay does not count as a position error.{' '}
                {known
                  ? `Positions more than ${OFF_ROUTE} m away count as off the route and are left out${nearRoute(known) < OFF_ROUTE ? `, and so is a minute or longer more than ${nearRoute(known).toFixed(0)} m away, such as warming up beside it` : ''}. If you kept to one side of the path, part of the distance is real.`
                  : 'The reference has errors of its own: these numbers show disagreement, not which device is right.'}
              </p>
            </section>

            <Chart
              {...view}
              title="Distance from reference"
              unit="m"
              data={data}
              includeZero
              note={`How far each device is from the path of ${referenceName}.`}
              bands={bands}
              lines={others.map((t) => ({
                id: t.id,
                name: t.name,
                slot: t.slot,
                hidden: hidden.includes(t.id),
              }))}
              format={(v) => (v === null || v === undefined ? '–' : v.toFixed(1))}
              onToggle={(id) => setHidden((h) => (h.includes(id) ? h.filter((x) => x !== id) : [...h, id]))}
            />

            <Surroundings
              tracks={others}
              errors={errors}
              sections={sections}
              view={view}
              zoomed={zoomed}
              bounds={bounds}
              onSections={onSections}
              at={at}
            />

            <section className="card">
              <header>
                <h2>
                  Worst spots <small>whole workout</small>
                </h2>
                <label className="muted">
                  Further than{' '}
                  <select value={limit} onChange={(e) => setLimit(Number(e.target.value))}>
                    {LIMITS.map((l) => (
                      <option key={l} value={l}>
                        {l} m
                      </option>
                    ))}
                  </select>
                </label>
              </header>
              {listed.length === 0 ? (
                <p className="muted">No device strays more than {limit} m for five seconds or longer.</p>
              ) : (
                <ol className="spots">
                  {listed.map((s, i) => (
                    <li key={`${s.track.id}-${s.from}`}>
                      <button
                        onClick={() => view.onRange([s.from - 30, s.to + 30])}
                        title="Zoom the map and charts to this spot"
                      >
                        <span className="spot-number">{i + 1}</span>
                        <Swatch slot={s.track.slot} theme={view.theme} />
                        <span className="legend-name">{s.track.name}</span>
                        <strong>{s.peak.toFixed(0)} m</strong>
                        <span className="muted">
                          at {at(s.from)}, for {duration(s.to - s.from + 1)}
                        </span>
                      </button>
                    </li>
                  ))}
                </ol>
              )}
              {spots.length > SHOWN && (
                <p className="muted note">
                  Showing the {SHOWN} largest of {spots.length}.
                </p>
              )}
            </section>
          </>
        )}
        <RoadCheck tracks={tracks} route={known} view={view} />
      </div>
    </div>
  );
}
