// Repeated laps.
import { useMemo } from 'react';
import { duration, signedValue } from '../../../lib/shared/format';
import { summarise } from '../../../lib/gps/gps';
import { countedLaps, MAX_LAPS, type Laps } from '../../../lib/gps/laps';
import { lapLength, type Route } from '../../../lib/gps/route';
import { repeatabilityOf } from '../../../lib/gps/routeResult';
import type { Track, Values } from '../../../lib/shared/types';
import type { View } from '../../shared/ChannelChart';
import { Swatch } from '../../shared/Swatch';
import { ResultTable } from '../../shared/ResultTable';

interface Props {
  tracks: Track[];
  errors: Map<Track, Values>;
  found: Laps | null;
  route: Route | null;
  view: View;
  chosenLine: boolean;
  placing: boolean;
  onPlacing: (placing: boolean) => void;
  onAutomatic: () => void;
}

export function LapsCard({
  tracks,
  errors,
  found,
  route,
  view,
  chosenLine,
  placing,
  onPlacing,
  onAutomatic,
}: Props) {
  const laps = found?.laps ?? [];
  const rows = useMemo(
    () =>
      tracks.map((track) => ({
        track,
        result: found && repeatabilityOf(track, found),
        perLap: (found?.laps ?? []).map((lap) =>
          errors.has(track) ? summarise(track, errors.get(track)!, [lap]) : null,
        ),
      })),
    [tracks, errors, found],
  );

  const counted = useMemo(
    () => new Map(tracks.map((t) => [t, countedLaps(t, found?.laps ?? [])])),
    [tracks, found],
  );
  const anyCounted = [...counted.values()].some((c) => c.some((v) => v !== null));
  const average = (v: (number | null)[]) => {
    const known = v.filter((x) => x !== null);
    return known.length ? known.reduce((a, b) => a + b, 0) / known.length : null;
  };
  // Only when the laps really are laps of the known route, not of a part of it.
  const once = route && lapLength(route);
  const lengths = rows.flatMap((r) => (r.result ? [r.result.averageLength] : []));
  const real = once && lengths.some((l) => Math.abs(l / once - 1) < 0.15) ? once : null;
  const length = (v: number | null) =>
    v === null ? (
      '–'
    ) : (
      <>
        {v.toFixed(0)}
        {real && <small>{signedValue((v / real - 1) * 100, 1)}%</small>}
      </>
    );

  return (
    <section className="card">
      <header>
        <h2>
          Repeated laps{' '}
          <small>{laps.length > 0 && `${laps.length} ${laps.length === 1 ? 'lap' : 'laps'}`}</small>
        </h2>
      </header>
      <div className="actions">
        {placing ? (
          <>
            <span>Click the map where each lap begins.</span>
            <button onClick={() => onPlacing(false)}>Cancel</button>
          </>
        ) : (
          <>
            <button onClick={() => onPlacing(true)}>Set lap line on the map</button>
            {chosenLine && <button onClick={onAutomatic}>Find it automatically</button>}
          </>
        )}
      </div>
      {laps.length < 2 ? (
        <p className="muted">
          {laps.length ? 'Only one full lap was found here.' : 'No repeated laps were found.'} With two or
          more laps of the same loop, this shows whether each device draws the same path every time.
        </p>
      ) : (
        <>
          <ResultTable>
            <table>
              <thead>
                <tr>
                  <th scope="col">Device</th>
                  <th scope="col">
                    Between laps<small>typical, m</small>
                  </th>
                  <th scope="col">
                    95% within<small>m</small>
                  </th>
                  <th scope="col">
                    Lap length<small>by GPS, m</small>
                  </th>
                  {anyCounted && (
                    <th scope="col">
                      Counted<small>by the device, m</small>
                    </th>
                  )}
                  <th scope="col">
                    Length varies by<small>longest minus shortest, m</small>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ track, result }) => (
                  <tr key={track.id}>
                    <th scope="row">
                      <Swatch slot={track.slot} theme={view.theme} /> {track.name}
                    </th>
                    {result ? (
                      <>
                        <td>{result.median.toFixed(1)}</td>
                        <td>{result.p95.toFixed(1)}</td>
                        <td>{length(result.averageLength)}</td>
                        {anyCounted && <td>{length(average(counted.get(track)!))}</td>}
                        <td>{result.spread.toFixed(0)}</td>
                      </>
                    ) : (
                      <td colSpan={anyCounted ? 5 : 4}>Not enough positions</td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </ResultTable>
          {real && (
            <p>
              One lap of {route!.name} is <strong>{real.toFixed(0)} m</strong>.
            </p>
          )}
          <p className="muted note">
            {anyCounted && 'Lengths are averages per lap. "Counted" is the distance shown on the device. '}
            Part of the variation is you taking a slightly different line each lap. Every device shares that,
            so compare devices with each other.
            {found!.skipped > 0 &&
              ` ${found!.skipped} ${found!.skipped === 1 ? 'round was' : 'rounds were'} left out for an unusual length${laps.length === MAX_LAPS ? ' or for being past the limit' : ''}.`}
          </p>
          <details>
            <summary>Lap by lap</summary>
            <ResultTable>
              <table>
                <thead>
                  <tr>
                    <th scope="col">Lap</th>
                    <th scope="col">Time</th>
                    {tracks.map((t) => (
                      <th scope="col" key={t.id}>
                        {t.name}
                        <small>length, typical error</small>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {laps.map((lap, i) => (
                    <tr key={lap[0]}>
                      <th scope="row">
                        <button onClick={() => view.onRange(lap)} title="Zoom to this lap">
                          {i + 1}
                        </button>
                      </th>
                      <td>{duration(lap[1] - lap[0])}</td>
                      {rows.map(({ track, result, perLap }) => (
                        <td key={track.id}>
                          {result ? `${result.lengths[i].toFixed(0)} m` : '–'}
                          {perLap[i] && `, ${perLap[i]!.median.toFixed(1)} m`}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </ResultTable>
          </details>
        </>
      )}
    </section>
  );
}
