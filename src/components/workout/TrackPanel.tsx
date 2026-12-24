// The card of one device, on the left: name, time shift, sensors and GPS mode.
import { clock, day, duration, signed } from '../../lib/shared/format';
import type { Theme } from '../../lib/shared/palette';
import { KIND_LABEL, type SensorNames } from '../../lib/reading/sensors';
import type { OffsetSuggestion } from '../../lib/timing/suggestOffset';
import { CHANNEL_INFO, type Track } from '../../lib/shared/types';
import { Swatch } from '../shared/Swatch';

interface Props {
  track: Track;
  isFirst: boolean;
  theme: Theme;
  suggestion: OffsetSuggestion | null | undefined;
  onChange: (patch: Partial<Track>) => void;
  /** Missing for the last recording: a workout needs at least one. */
  onRemove?: () => void;
  /** The name its own device suggests, when that differs from the one in use. */
  suggested?: string;
  sensorNames: SensorNames;
  onNameSensor: (key: string, name: string) => void;
}

export function TrackPanel({
  track,
  isFirst,
  theme,
  suggestion,
  onChange,
  onRemove,
  suggested,
  sensorNames,
  onNameSensor,
}: Props) {
  const start = track.time[0];
  const length = track.time[track.time.length - 1] - start;
  const setOffset = (n: number) => Number.isFinite(n) && onChange({ offset: Math.round(n) });
  return (
    <li className="card track">
      <div className="track-name">
        <Swatch slot={track.slot} theme={theme} />
        <input
          aria-label="Device name"
          value={track.name}
          onChange={(e) => onChange({ name: e.target.value })}
        />
        {onRemove && (
          <button className="quiet" onClick={onRemove} aria-label={`Remove ${track.name}`} title="Remove">
            ✕
          </button>
        )}
      </div>
      <p className="muted" title={track.fileName}>
        {[track.format, track.device, track.firmware && `software ${track.firmware}`]
          .filter(Boolean)
          .join(' · ')}
        <br />
        {day(start)}, {clock(start)} · {duration(length)}
      </p>
      {suggested && (
        <button className="link rename" onClick={() => onChange({ name: suggested })}>
          Name it “{suggested}”
        </button>
      )}
      <div className="offset">
        <label htmlFor={`offset-${track.id}`}>Shift</label>
        <input
          type="range"
          min={-60}
          max={60}
          value={Math.max(-60, Math.min(60, track.offset))}
          aria-label={`Shift ${track.name} by up to a minute`}
          onChange={(e) => setOffset(e.target.valueAsNumber)}
        />
        <input
          id={`offset-${track.id}`}
          type="number"
          step={1}
          value={track.offset}
          onChange={(e) => setOffset(e.target.valueAsNumber)}
        />
        <span>s</span>
      </div>
      {track.channels.power && (
        <label className="check" title="Splits its doubled total back into the left leg it measured">
          <input
            type="checkbox"
            checked={track.leftOnly}
            onChange={(e) => onChange({ leftOnly: e.target.checked })}
          />
          Left-only power meter
        </label>
      )}
      <details>
        <summary>Device and GPS mode{track.mode && `: ${track.mode}`}</summary>
        <label className="sensor">
          <span>Device</span>
          <input
            placeholder={track.device ?? track.name}
            value={track.model}
            onChange={(e) => onChange({ model: e.target.value })}
          />
        </label>
        <label className="sensor">
          <span>GPS mode</span>
          <input
            list="gps-modes"
            placeholder="Not set"
            value={track.mode}
            onChange={(e) => onChange({ mode: e.target.value })}
          />
        </label>
        <p className="muted">Used by the scoreboard. Write them the same way each time.</p>
      </details>
      {track.sensors.length > 0 && (
        <details>
          <summary>Sensors ({track.sensors.length})</summary>
          {track.sensors.map((s) => (
            <label key={s.key} className="sensor">
              <span>
                {KIND_LABEL[s.kind]} <small className="muted">{s.detail}</small>
              </span>
              <input
                placeholder="Give it a name"
                value={sensorNames[s.key] ?? ''}
                onChange={(e) => onNameSensor(s.key, e.target.value)}
              />
            </label>
          ))}
          <p className="muted">Names are remembered for every file that uses the same sensor.</p>
        </details>
      )}
      {!isFirst && suggestion && suggestion.offset !== track.offset && (
        <div className="suggestion">
          <span>
            Best match at <strong>{signed(suggestion.offset)} s</strong>, from{' '}
            {suggestion.source === 'position'
              ? 'GPS position'
              : CHANNEL_INFO[suggestion.source].label.toLowerCase()}
            .{suggestion.source === 'heartRate' && ' This may be sensor lag, not a clock error.'}
          </span>
          <button onClick={() => setOffset(suggestion.offset)}>Apply</button>
        </div>
      )}
    </li>
  );
}
