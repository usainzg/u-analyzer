import { useState } from 'react';
import { batteryResult, levelAfter, project, type Projection } from '../lib/battery';
import { color, type Theme } from '../lib/palette';
import type { Track } from '../lib/types';
import { ticks } from './AccuracyByBattery';
import { Swatch } from './Swatch';
import { ResultTable } from './ResultTable';

const W = 760, H = 260, LEFT = 46, RIGHT = 20, TOP = 14, BOTTOM = 42;
const range = (p: Projection) => (p.high === null ? `${Math.round(p.low)} or more` : `${Math.round(p.low)} to ${Math.round(p.high)}`);
const clamp = (v: string, low: number, high: number) => Math.min(high, Math.max(low, Number(v) || 0));

/** How long each device would last if it kept draining as it did in this workout. */
export function Projected({ tracks, theme }: { tracks: Track[]; theme: Theme }) {
  const [start, setStart] = useState('100');
  const [length, setLength] = useState('10');
  const rows = tracks.flatMap((track) => { const r = batteryResult(track); return r ? [{ track, r }] : []; });
  if (!rows.length) return null;
  const from = clamp(start, 1, 100), hours = clamp(length, 0, 1000);
  const xs = ticks(Math.max(...rows.map(({ r }) => project(r, from).hours), hours) * 1.15), end = xs[xs.length - 1];
  const px = (h: number) => LEFT + (h / end) * (W - LEFT - RIGHT), py = (v: number) => H - BOTTOM - (v / 100) * (H - TOP - BOTTOM);
  /** Line from the starting level down to empty, or to the edge of the chart. */
  const line = (rate: number) => {
    const stop = rate > 0 ? Math.min(end, from / rate) : end;
    return [[0, from], [stop, from - Math.max(0, rate) * stop]].map(([h, v]) => `${px(h)},${py(v)}`);
  };
  return (
    <section className="card">
      <header><h2>Projected battery life</h2></header>
      <div className="pickers">
        <label>Starting at <input className="level" type="number" min={1} max={100} value={start} onChange={(e) => setStart(e.target.value)} /> %</label>
        <label>Workout of <input className="level" type="number" min={0} max={1000} value={length} onChange={(e) => setLength(e.target.value)} /> hours</label>
      </div>
      <ResultTable>
        <table>
          <thead>
            <tr>
              <th scope="col">Device</th>
              <th scope="col">Lasts about<small>h, from {from}%</small></th>
              <th scope="col">Likely range<small>h</small></th>
              <th scope="col">Left after {hours} h<small>%</small></th>
              <th scope="col">When this workout ended<small>h still left</small></th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ track, r }) => {
              const life = project(r, from), left = levelAfter(r, from, hours);
              return (
                <tr key={track.id}>
                  <th scope="row"><Swatch slot={track.slot} theme={theme} /> {track.name}</th>
                  <td><strong>{Math.round(life.hours)}</strong></td>
                  <td>{range(life)}</td>
                  <td>{left.level === 0 ? 'Empty' : <>{Math.round(left.level)}<small className="muted">{Math.round(left.low)} to {Math.round(left.high)}</small></>}</td>
                  <td>{Math.round(project(r, r.end).hours)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </ResultTable>
      <figure className="scatter projected">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Projected battery level over time, starting at ${from}%`}>
          {[0, 25, 50, 75, 100].map((v) => <g key={v}><line x1={LEFT} x2={W - RIGHT} y1={py(v)} y2={py(v)} className="grid" /><text x={LEFT - 8} y={py(v) + 4} textAnchor="end">{v}</text></g>)}
          {xs.map((v) => <text key={v} x={px(v)} y={H - BOTTOM + 18} textAnchor="middle">{v}</text>)}
          <text x={(LEFT + W - RIGHT) / 2} y={H - 6} textAnchor="middle">Hours of recording</text>
          <text transform={`translate(12 ${(TOP + H - BOTTOM) / 2}) rotate(-90)`} textAnchor="middle">Battery, %</text>
          {rows.map(({ track, r }) => {
            const slow = line(r.perHour - r.margin), corner = r.perHour > r.margin && from / (r.perHour - r.margin) > end ? [`${px(end)},${py(0)}`] : r.perHour <= r.margin ? [`${px(end)},${py(0)}`] : [];
            return <polygon key={track.id} points={[...line(r.perHour + r.margin), ...corner, ...slow.reverse()].join(' ')} fill={color(track.slot, theme)} opacity="0.14" />;
          })}
          {hours > 0 && hours <= end && <line x1={px(hours)} x2={px(hours)} y1={TOP} y2={H - BOTTOM} className="change" />}
          {rows.map(({ track, r }) => (
            <polyline key={track.id} points={line(r.perHour).join(' ')} fill="none" stroke={color(track.slot, theme)} strokeWidth="2">
              <title>{`${track.name}: about ${Math.round(project(r, from).hours)} h`}</title>
            </polyline>
          ))}
        </svg>
      </figure>
      <p className="muted note">
        This assumes the battery keeps draining as it did here, with the same things switched on. The shaded range comes only from levels being whole
        percents, so longer workouts narrow it. Batteries often drain unevenly near empty, so leave some room.
      </p>
    </section>
  );
}
