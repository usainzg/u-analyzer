// The road-snapping check.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { LatLon } from '../../../lib/gps/gps';
import {
  cellsOf,
  fetchRoads,
  MAX_CELLS,
  readRoads,
  ROAD_PRIVACY,
  roadCheck,
  type RoadResult,
} from '../../../lib/gps/roads';
import type { Route } from '../../../lib/gps/route';
import type { Track } from '../../../lib/shared/types';
import type { View } from '../../shared/ChannelChart';
import { Swatch } from '../../shared/Swatch';
import { ResultTable } from '../../shared/ResultTable';

/** Kept while moving between tabs, so the same area is not asked for twice. */
let kept: { area: string; roads: LatLon[][] } | null = null;
const VERDICT: Record<RoadResult['verdict'], string> = {
  little: 'Too little road here',
  none: 'No sign of it',
  unclear: 'Cannot tell',
  possible: 'Worth a look',
};

export function RoadCheck({ tracks, route, view }: { tracks: Track[]; route: Route | null; view: View }) {
  const cells = useMemo(() => cellsOf(tracks), [tracks]);
  const area = cells.join(' ');
  const [roads, setRoads] = useState(kept?.area === area ? kept.roads : null);
  const [state, setState] = useState<'idle' | 'busy'>('idle');
  const [problem, setProblem] = useState('');
  const stop = useRef<AbortController>(undefined);
  const file = useRef<HTMLInputElement>(null);
  const shown = useRef(area);
  useEffect(() => {
    if (shown.current !== area) {
      shown.current = area;
      stop.current?.abort();
      setRoads(kept?.area === area ? kept.roads : null);
      setState('idle');
      setProblem('');
    }
  }, [area]);
  useEffect(() => () => stop.current?.abort(), []);
  const results = useMemo(() => (roads ? roadCheck(tracks, roads, route) : []), [tracks, roads, route]);
  const load = async (work: (signal: AbortSignal) => Promise<LatLon[][]>) => {
    const mine = (stop.current = new AbortController());
    setState('busy');
    setProblem('');
    try {
      const found = await work(mine.signal);
      if (mine.signal.aborted) return;
      if (!found.length) throw new Error('No roads for cars were found in this area.');
      kept = { area, roads: found };
      setRoads(found);
    } catch (e) {
      if (!mine.signal.aborted) setProblem((e as Error).message);
    }
    if (!mine.signal.aborted) setState('idle');
  };
  const middle = cells[Math.floor(cells.length / 2)]?.split(',').map((v) => (Number(v) / 100).toFixed(2));
  const percent = (v: number | null) => (v === null ? '–' : `${Math.round(v * 100)}%`);
  return (
    <section className="card roads">
      <header>
        <h2>
          Road-snapping check <small>a hint, not proof</small>
        </h2>
      </header>
      <p className="note">
        Some devices pull the track onto the mapped road. This looks for tracks that sit on a road's middle
        line more neatly than anyone moves.
      </p>
      {roads && (
        <>
          <ResultTable>
            <table>
              <thead>
                <tr>
                  <th scope="col">Device</th>
                  <th scope="col">
                    Near a road<small>km</small>
                  </th>
                  <th scope="col">
                    On its middle line<small>of that</small>
                  </th>
                  <th scope="col">
                    Others on it too<small>same moments</small>
                  </th>
                  {route && (
                    <th scope="col">
                      Off the known route<small>3 m or more, those moments</small>
                    </th>
                  )}
                  <th scope="col">Result</th>
                </tr>
              </thead>
              <tbody>
                {results.map((r) => (
                  <tr key={r.track.id}>
                    <th scope="row">
                      <Swatch slot={r.track.slot} theme={view.theme} /> {r.track.name}
                    </th>
                    <td>{(r.near / 1000).toFixed(1)}</td>
                    <td>{r.near ? percent(r.on / r.near) : '–'}</td>
                    <td>{percent(r.others)}</td>
                    {route && <td>{percent(r.offRoute)}</td>}
                    <td>
                      {r.verdict === 'possible' ? <strong>{VERDICT.possible}</strong> : VERDICT[r.verdict]}
                      {r.longest && (
                        <small>
                          <button
                            className="link"
                            onClick={() => view.onRange([r.longest!.from - 15, r.longest!.to + 15])}
                          >
                            longest stretch, {Math.round(r.longest.metres)} m
                          </button>
                        </small>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ResultTable>
          <p className="muted note">
            On the line means within 1 m for 100 m or more. "Worth a look" also needs{' '}
            {route ? 'those positions to be off the known route' : 'other devices to disagree'}; look at the
            stretch on an aerial photo. "No sign of it" does not rule it out: a device's own map can place
            roads a few metres differently, and paths and trails are not checked, because people really do
            follow those exactly. Roads ©{' '}
            <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">
              OpenStreetMap contributors
            </a>
            .
          </p>
        </>
      )}
      {!roads && (
        <>
          <div className="actions">
            <button
              disabled={state === 'busy' || cells.length > MAX_CELLS}
              onClick={() => void load((signal) => fetchRoads(cells, signal))}
            >
              {state === 'busy' ? 'Looking up roads…' : 'Look up roads'}
            </button>
            <button disabled={state === 'busy'} onClick={() => file.current!.click()}>
              Use a map file
            </button>
            <input
              ref={file}
              type="file"
              hidden
              accept=".osm,.xml,.json"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) void load(async () => readRoads(await f.text()));
              }}
            />
          </div>
          {cells.length > MAX_CELLS && (
            <p className="muted note">This workout covers too large an area to look up.</p>
          )}
          <p className="muted note">
            Looking up roads sends the 1 km squares you passed through, not your track or files, to{' '}
            <a href={ROAD_PRIVACY} target="_blank" rel="noopener">
              private.coffee
            </a>
            , a volunteer service with its own privacy policy. To send nothing from here,{' '}
            <a
              href={`https://www.openstreetmap.org/export#map=15/${middle?.join('/')}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              export the area at openstreetmap.org
            </a>{' '}
            and add that file; opening that link shows them roughly where you were.
          </p>
        </>
      )}
      {problem && (
        <p className="warning" role="alert">
          {problem}
        </p>
      )}
    </section>
  );
}
