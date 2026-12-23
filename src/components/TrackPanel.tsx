import { clock, day, duration, signed } from '../lib/format';
import type { Theme } from '../lib/palette';
import type { OffsetSuggestion } from '../lib/suggestOffset';
import { CHANNEL_INFO, type Track } from '../lib/types';
import { Swatch } from './Swatch';

interface Props {
  track: Track;
  isFirst: boolean;
  theme: Theme;
  suggestion: OffsetSuggestion | null | undefined;
  onChange: (patch: Partial<Track>) => void;
  onRemove: () => void;
}

export function TrackPanel({ track, isFirst, theme, suggestion, onChange, onRemove }: Props) {
  const start = track.time[0];
  const length = track.time[track.time.length - 1] - start;
  const setOffset = (n: number) => Number.isFinite(n) && onChange({ offset: Math.round(n) });
  return (
    <li className="card track">
      <div className="track-name">
        <Swatch slot={track.slot} theme={theme} />
        <input aria-label="Device name" value={track.name} onChange={(e) => onChange({ name: e.target.value })} />
        <button className="quiet" onClick={onRemove} aria-label={`Remove ${track.name}`} title="Remove">✕</button>
      </div>
      <p className="muted" title={track.fileName}>
        {[track.format, track.device].filter(Boolean).join(' · ')}<br />
        {day(start)}, {clock(start)} · {duration(length)}
      </p>
      <div className="offset">
        <label htmlFor={`offset-${track.id}`}>Shift</label>
        <input type="range" min={-60} max={60} value={Math.max(-60, Math.min(60, track.offset))}
          aria-label={`Shift ${track.name} by up to a minute`} onChange={(e) => setOffset(e.target.valueAsNumber)} />
        <input id={`offset-${track.id}`} type="number" step={1} value={track.offset} onChange={(e) => setOffset(e.target.valueAsNumber)} />
        <span>s</span>
      </div>
      {track.channels.power && (
        <label className="check" title="Splits its doubled total back into the left leg it measured">
          <input type="checkbox" checked={track.leftOnly} onChange={(e) => onChange({ leftOnly: e.target.checked })} />
          Left-only power meter
        </label>
      )}
      {!isFirst && suggestion && suggestion.offset !== track.offset && (
        <div className="suggestion">
          <span>
            Best match at <strong>{signed(suggestion.offset)} s</strong>, from {CHANNEL_INFO[suggestion.channel].label.toLowerCase()}.
            {suggestion.channel === 'heartRate' && ' This may be sensor lag, not a clock error.'}
          </span>
          <button onClick={() => setOffset(suggestion.offset)}>Apply</button>
        </div>
      )}
    </li>
  );
}
