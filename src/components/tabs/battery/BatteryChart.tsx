// Battery level over time.
import { useMemo, useState } from 'react';
import { apart, toStart } from '../../../lib/timing/apart';
import { batteryData } from '../../../lib/measuring/battery';
import { listed } from '../../../lib/measuring/conditions';
import { timeBounds } from '../../../lib/timing/series';
import type { Track } from '../../../lib/shared/types';
import type { View } from '../../shared/ChannelChart';
import { Chart } from '../../shared/Chart';

export function BatteryChart({ tracks, view }: { tracks: Track[]; view: View }) {
  const [hidden, setHidden] = useState<string[]>([]);
  // Batteries can be compared across days, so recordings that share no time are drawn from their own starts.
  const separate = apart(tracks).length > 0;
  const placed = useMemo(
    () => (separate ? tracks.map((t) => ({ ...t, offset: toStart(tracks[0], t) })) : tracks),
    [tracks, separate],
  );
  const own = separate
    ? {
        range: timeBounds(placed),
        origin: placed[0].time[0] + placed[0].offset,
        elapsed: true,
        onRange: undefined,
      }
    : {};
  const data = useMemo(() => batteryData(placed), [placed]);
  const typed = tracks
    .filter((t) => typeof t.batteryStart === 'number' && typeof t.batteryEnd === 'number')
    .map((t) => t.name);
  return (
    <Chart
      {...view}
      {...own}
      title="Battery"
      unit="%"
      data={data}
      note={
        [
          separate && 'Each device is drawn from its own start.',
          typed.length > 0 &&
            `${listed(typed)}: a straight line between the levels you typed, as nothing is known in between.`,
        ]
          .filter(Boolean)
          .join(' ') || undefined
      }
      lines={tracks.map((t) => ({ id: t.id, name: t.name, slot: t.slot, hidden: hidden.includes(t.id) }))}
      format={(v) => (v === null || v === undefined ? '–' : v.toFixed(0))}
      onToggle={(id) => setHidden((h) => (h.includes(id) ? h.filter((x) => x !== id) : [...h, id]))}
    />
  );
}
