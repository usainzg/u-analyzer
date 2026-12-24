import { useMemo } from 'react';
import { unit, value } from '../lib/format';
import type { Theme } from '../lib/palette';
import { CHANNEL_INFO, type Channel, type Track } from '../lib/types';
import type { Range } from './Chart';
import { Swatch } from './Swatch';
import { ResultTable } from './ResultTable';

interface Props {
  tracks: Track[];
  channels: Channel[];
  range: Range;
  zoomed: boolean;
  pace: boolean;
  theme: Theme;
}

function stats(track: Track, channel: Channel, [from, to]: Range) {
  const values = track.channels[channel]?.filter((v, i): v is number => {
    const t = track.time[i] + track.offset;
    return v !== null && t >= from && t <= to;
  });
  if (!values?.length) return null;
  let sum = 0,
    max = -Infinity;
  for (const v of values) {
    sum += v;
    if (v > max) max = v;
  }
  return { avg: sum / values.length, max, covered: values[values.length - 1] - values[0] };
}

export function Summary({ tracks, channels, range, zoomed, pace, theme }: Props) {
  const [from, to] = range,
    shown = channels.join();
  // The rest of the page changes with every letter typed; these numbers do not.
  const rows = useMemo(
    () => tracks.map((t) => channels.map((c) => stats(t, c, [from, to]))),
    [tracks, shown, from, to],
  );
  return (
    <section className="card">
      <header>
        <h2>
          Summary <small>{zoomed ? 'selected section' : 'whole workout'}, unsmoothed</small>
        </h2>
      </header>
      <ResultTable>
        <table>
          <thead>
            <tr>
              <th scope="col">Device</th>
              {channels.map((c) => (
                <th scope="col" key={c}>
                  {CHANNEL_INFO[c].label}
                  <small>
                    {c === 'distance' ? 'covered' : 'avg / max'}, {unit(c, pace)}
                  </small>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {tracks.map((t, row) => (
              <tr key={t.id}>
                <th scope="row">
                  <Swatch slot={t.slot} theme={theme} /> {t.name}
                </th>
                {channels.map((c, column) => {
                  const s = rows[row][column];
                  return (
                    <td key={c}>
                      {!s
                        ? '–'
                        : c === 'distance'
                          ? value(c, s.covered, pace)
                          : `${value(c, s.avg, pace)} / ${value(c, s.max, pace)}`}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </ResultTable>
    </section>
  );
}
