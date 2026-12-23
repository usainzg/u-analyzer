import { batteryResult } from '../lib/battery';
import { duration } from '../lib/format';
import type { Track } from '../lib/types';
import { BatteryChart } from './BatteryChart';
import type { View } from './ChannelChart';
import { Marks } from './Marks';
import { Projected } from './Projected';
import { Swatch } from './Swatch';

export function Battery({ tracks, view, known, onChange }: { known: string[]; tracks: Track[]; view: View; onChange: (id: string, change: Partial<Track>) => void }) {
  const powered = tracks.filter((t) => t.battery);
  const read = (text: string) => (text.trim() === '' ? null : Math.min(100, Math.max(0, Math.round(Number(text) || 0))));
  return <>
    <section className="card">
      <header><h2>Battery results</h2></header>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">Device</th>
              <th scope="col">GPS mode</th>
              <th scope="col">Recorded</th>
              <th scope="col">At the start<small>%</small></th>
              <th scope="col">At the end<small>%</small></th>
              <th scope="col">Use<small>% per hour</small></th>
              <th scope="col">Full battery lasts<small>about, h</small></th>
            </tr>
          </thead>
          <tbody>
            {tracks.map((t) => {
              const r = batteryResult(t);
              const levels = t.battery?.level;
              return (
                <tr key={t.id}>
                  <th scope="row"><Swatch slot={t.slot} theme={view.theme} /> {t.name}</th>
                  <td>{t.mode || '–'}</td>
                  <td>{duration(t.time[t.time.length - 1] - t.time[0])}</td>
                  <td><input className="level" type="number" min={0} max={100} aria-label={`Battery of ${t.name} at the start`} placeholder={levels ? String(levels[0]) : ''}
                    value={t.batteryStart ?? ''} onChange={(e) => onChange(t.id, { batteryStart: read(e.target.value) })} /></td>
                  <td><input className="level" type="number" min={0} max={100} aria-label={`Battery of ${t.name} at the end`} placeholder={levels ? String(levels[levels.length - 1]) : ''}
                    value={t.batteryEnd ?? ''} onChange={(e) => onChange(t.id, { batteryEnd: read(e.target.value) })} /></td>
                  <td>{r ? `${r.perHour.toFixed(1)} ± ${r.margin.toFixed(1)}` : '–'}</td>
                  <td>{r ? Math.round(r.fullHours) : '–'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="muted note">
        Grey numbers come from the file. Type your own when there are none: note each device's battery just before and after the workout.
        Levels are whole percents, so short workouts leave a lot of doubt, shown after ±. The first level and the last one it reports are used.
      </p>
    </section>
    <Projected tracks={tracks} theme={view.theme} />
    <Marks tracks={tracks} known={known} theme={view.theme} onChange={onChange} />
    {powered.length > 0 && <BatteryChart tracks={powered} view={view} />}
  </>;
}
