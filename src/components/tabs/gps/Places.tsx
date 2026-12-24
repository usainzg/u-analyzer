// Key places.
import { useMemo, useState } from 'react';
import type { Span } from '../../../lib/timing/analysis';
import { duration } from '../../../lib/shared/format';
import type { LatLon } from '../../../lib/gps/gps';
import { color, dashed } from '../../../lib/shared/palette';
import { closeUp, MAX_PLACES, MAX_VERDICT, placeReport, RADII, type Place } from '../../../lib/gps/places';
import type { Route } from '../../../lib/gps/route';
import type { Track, Values } from '../../../lib/shared/types';
import type { View } from '../../shared/ChannelChart';
import { Swatch } from '../../shared/Swatch';
import { ResultTable } from '../../shared/ResultTable';

interface Props {
  tracks: Track[];
  errors: Map<Track, Values>;
  reference: Track | null;
  route: Route | null;
  view: View;
  places: Place[];
  onPlaces: (places: Place[]) => void;
  verdicts: Record<string, string>;
  onVerdict: (id: string, text: string) => void;
  /** The place just added, shown even if nobody passed it. */
  added: string | null;
  placing: boolean;
  onPlacing: (on: boolean) => void;
  onPicture: (place: Place) => void;
}

const metres = (v: number) => (v < 10 ? v.toFixed(1) : v.toFixed(0));

export function Places({
  tracks,
  errors,
  reference,
  route,
  view,
  places,
  onPlaces,
  verdicts,
  onVerdict,
  added,
  placing,
  onPlacing,
  onPicture,
}: Props) {
  // Renaming must not repeat the work, so it hangs on where the places are and nothing else.
  const where = places.map((p) => `${p.id} ${p.at} ${p.radius}`).join('|');
  const reports = useMemo(
    () =>
      new Map(
        places.map((p) => {
          const report = placeReport(p, tracks, errors, reference, route);
          return [p.id, { ...report, drawing: closeUp(p, tracks, report.spans, route) }];
        }),
      ),
    [where, tracks, errors, reference, route?.points],
  );
  const [open, setOpen] = useState(true);
  const shown = places.filter((p) => p.id === added || reports.get(p.id)!.spans.length > 0);
  const edit = (id: string, part: Partial<Place>) =>
    onPlaces(places.map((p) => (p.id === id ? { ...p, ...part } : p)));
  const remove = (p: Place) => {
    if (confirm(`Remove "${p.name || 'this place'}" from every workout that passes it?`))
      onPlaces(places.filter((x) => x.id !== p.id));
  };
  const zoomTo = (spans: Span[]) => view.onRange([Math.floor(spans[0][0]) - 10, Math.ceil(spans[0][1]) + 10]);

  return (
    <section className="card places">
      <header>
        <h2>Key places {shown.length > 0 && <small>{shown.length} on this workout</small>}</h2>
        {shown.length > 0 && (
          <button className="quiet" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? 'Hide' : 'Show'}
          </button>
        )}
      </header>
      {!shown.length && (
        <p className="muted">
          Name a spot worth writing about, such as a bridge, a tunnel or a narrow street. It then shows up on
          every workout that passes it, with each device's error there.
        </p>
      )}
      <div className="actions">
        {placing ? (
          <>
            <span>Click the spot on the map.</span>
            <button onClick={() => onPlacing(false)}>Cancel</button>
          </>
        ) : (
          <button disabled={places.length >= MAX_PLACES} onClick={() => onPlacing(true)}>
            Add a place
          </button>
        )}
      </div>
      {open &&
        shown.map((p) => {
          const { spans, results, drawing } = reports.get(p.id)!;
          return (
            <article key={p.id} aria-label={p.name || 'Unnamed place'}>
              <div className="actions">
                <input
                  aria-label="Name of the place"
                  autoFocus={p.id === added && !p.name}
                  placeholder="Name this place"
                  maxLength={80}
                  value={p.name}
                  onChange={(e) => edit(p.id, { name: e.target.value })}
                />
                <select
                  aria-label="Size of the place"
                  value={p.radius}
                  onChange={(e) => edit(p.id, { radius: Number(e.target.value) })}
                >
                  {RADII.map((r) => (
                    <option key={r} value={r}>
                      {r} m around it
                    </option>
                  ))}
                </select>
                <button className="quiet" onClick={() => remove(p)}>
                  Remove
                </button>
              </div>
              {!spans.length ? (
                <p className="muted">
                  {reference ? `${reference.name} did not pass` : 'No device passed'} here
                  {route ? ' along the known route' : ''}. Choose a larger size, or remove it and click closer
                  to the path.
                </p>
              ) : (
                <>
                  <div className="place">
                    <svg
                      viewBox="0 0 200 150"
                      role="img"
                      aria-label={`Tracks within ${p.radius} m of ${p.name || 'this place'}`}
                    >
                      <circle cx="100" cy="75" r={drawing.radius} className="around" />
                      {drawing.route && <path d={drawing.route} className="known" />}
                      {drawing.lines.map((l) => (
                        <path
                          key={l.slot}
                          d={l.path}
                          stroke={color(l.slot, view.theme)}
                          strokeDasharray={dashed(l.slot) ? '5 3' : undefined}
                        />
                      ))}
                    </svg>
                    <ResultTable>
                      <table>
                        <thead>
                          <tr>
                            <th scope="col">Device</th>
                            <th scope="col">
                              Typical<small>m off</small>
                            </th>
                            <th scope="col">
                              Furthest<small>m off</small>
                            </th>
                            <th scope="col">
                              Without signal<small>while moving</small>
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {reference && (
                            <tr>
                              <th scope="row">
                                <Swatch slot={reference.slot} theme={view.theme} /> {reference.name}
                              </th>
                              <td colSpan={3}>Reference</td>
                            </tr>
                          )}
                          {results.map((r) => (
                            <tr key={r.track.id}>
                              <th scope="row">
                                <Swatch slot={r.track.slot} theme={view.theme} /> {r.track.name}
                              </th>
                              {r.typical === null && !r.away ? (
                                <td colSpan={2}>Too few positions</td>
                              ) : (
                                <>
                                  <td>
                                    <strong>{r.typical === null ? '–' : metres(r.typical)}</strong>
                                  </td>
                                  <td>{r.away ? 'Over 200' : metres(r.worst!)}</td>
                                </>
                              )}
                              <td>{r.missing >= 1 ? duration(Math.round(r.missing)) : 'None'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </ResultTable>
                  </div>
                  <textarea
                    aria-label={`Verdict for ${p.name || 'this place'}`}
                    placeholder="Your verdict for this workout"
                    rows={2}
                    maxLength={MAX_VERDICT}
                    value={verdicts[p.id] ?? ''}
                    onChange={(e) => onVerdict(p.id, e.target.value)}
                  />
                  <div className="actions">
                    <button onClick={() => zoomTo(spans)}>Show on the map</button>
                    <button onClick={() => onPicture(p)}>Save close-up</button>
                    <span className="muted">
                      {spans.length === 1
                        ? 'Passed once'
                        : `Passed ${spans.length} times, all counted together`}
                    </span>
                  </div>
                </>
              )}
            </article>
          );
        })}
      {shown.length > 0 && (
        <p className="muted note">
          All devices are judged over the same moments, against{' '}
          {route ? 'the known route' : `${reference?.name ?? 'the reference'}, which has errors of its own`}.
          A few seconds in one place say little: repeat the route before drawing conclusions.
        </p>
      )}
    </section>
  );
}

/** Where a click put a new place. */
export const newPlace = (at: LatLon): Place => ({ id: crypto.randomUUID(), name: '', at, radius: 50 });
