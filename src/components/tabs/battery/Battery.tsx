// The Battery tab: results and typed levels.
import { batteryGap, batteryResult, hasLevels } from '../../../lib/measuring/battery';
import { listed } from '../../../lib/measuring/conditions';
import { duration } from '../../../lib/shared/format';
import type { Track } from '../../../lib/shared/types';
import type { WorkoutSummary } from '../../../lib/storage/workouts';
import { BatteryChart } from './BatteryChart';
import type { View } from '../../shared/ChannelChart';
import { Marks } from './Marks';
import { Projected } from './Projected';
import { Swatch } from '../../shared/Swatch';
import { ResultTable } from '../../shared/ResultTable';

export function Battery({
  tracks,
  view,
  known,
  library,
  workoutId,
  onChange,
}: {
  known: string[];
  library: WorkoutSummary[];
  workoutId: string;
  tracks: Track[];
  view: View;
  onChange: (id: string, change: Partial<Track>) => void;
}) {
  const powered = tracks.filter(hasLevels);
  const silent = tracks.filter(
    (t) => !t.battery && !(typeof t.batteryStart === 'number' && typeof t.batteryEnd === 'number'),
  );
  const read = (text: string) =>
    text.trim() === '' ? null : Math.min(100, Math.max(0, Math.round(Number(text) || 0)));
  return (
    <>
      <section className="card">
        <header>
          <h2>Battery results</h2>
        </header>
        {silent.length > 0 && (
          <p className="warning" role="status">
            <strong>{listed(silent.map((t) => t.name))}: no battery level in the file.</strong> Some watches
            do not write it. If you noted the battery percentage before and after the workout, type both below
            to see the use per hour and the projected battery life.
          </p>
        )}
        <ResultTable>
          <table>
            <thead>
              <tr>
                <th scope="col">Device</th>
                <th scope="col">GPS mode</th>
                <th scope="col">Recorded</th>
                <th scope="col">
                  At the start<small>%</small>
                </th>
                <th scope="col">
                  At the end<small>%</small>
                </th>
                <th scope="col">
                  Use<small>% per hour</small>
                </th>
                <th scope="col">
                  Full battery lasts<small>about, h</small>
                </th>
              </tr>
            </thead>
            <tbody>
              {tracks.map((t) => {
                const r = batteryResult(t);
                const levels = t.battery?.level;
                return (
                  <tr key={t.id}>
                    <th scope="row">
                      <Swatch slot={t.slot} theme={view.theme} /> {t.name}
                    </th>
                    <td>{t.mode || '–'}</td>
                    <td>{duration(t.time[t.time.length - 1] - t.time[0])}</td>
                    <td>
                      <input
                        className="level"
                        type="number"
                        min={0}
                        max={100}
                        aria-label={`Battery of ${t.name} at the start`}
                        placeholder={levels ? String(levels[0]) : 'e.g. 90'}
                        value={t.batteryStart ?? ''}
                        onChange={(e) => onChange(t.id, { batteryStart: read(e.target.value) })}
                      />
                    </td>
                    <td>
                      <input
                        className="level"
                        type="number"
                        min={0}
                        max={100}
                        aria-label={`Battery of ${t.name} at the end`}
                        placeholder={levels ? String(levels[levels.length - 1]) : 'e.g. 85'}
                        value={t.batteryEnd ?? ''}
                        onChange={(e) => onChange(t.id, { batteryEnd: read(e.target.value) })}
                      />
                    </td>
                    {r ? (
                      <>
                        <td>{`${r.perHour.toFixed(1)} ± ${r.margin.toFixed(1)}`}</td>
                        <td>{Math.round(r.fullHours)}</td>
                      </>
                    ) : (
                      <td colSpan={2} className="muted">
                        {batteryGap(t)}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </ResultTable>
        <p className="muted note">
          Plain grey numbers come from the file, and what you type replaces them. For the next workout, note
          each device's battery just before and after. Levels are whole percents, so short workouts leave a
          lot of doubt, shown after ±. The first level and the last one it reports are used.
        </p>
      </section>
      <Projected
        tracks={tracks}
        theme={view.theme}
        library={library}
        workoutId={workoutId}
        onChange={onChange}
      />
      {powered.length > 0 && <BatteryChart tracks={powered} view={view} />}
      <Marks tracks={tracks} known={known} theme={view.theme} onChange={onChange} />
    </>
  );
}
