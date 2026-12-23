import { useMemo, useState } from 'react';
import { batteryData, batteryUse } from '../lib/battery';
import type { Track } from '../lib/types';
import type { View } from './ChannelChart';
import { Chart } from './Chart';

export function BatteryChart({ tracks, view }: { tracks: Track[]; view: View }) {
  const [hidden, setHidden] = useState<string[]>([]);
  const data = useMemo(() => batteryData(tracks), [tracks]);
  const use = tracks.flatMap((t) => {
    const u = batteryUse(t);
    return u ? [`${t.name}: ${u.perHour.toFixed(1)}% per hour, about ${Math.round(u.fullHours)} h from a full charge.`] : [];
  });
  return (
    <Chart {...view} title="Battery" unit="%" data={data} note={use.join(' ') || undefined}
      lines={tracks.map((t) => ({ id: t.id, name: t.name, slot: t.slot, hidden: hidden.includes(t.id) }))}
      format={(v) => (v === null || v === undefined ? '–' : v.toFixed(0))}
      onToggle={(id) => setHidden((h) => (h.includes(id) ? h.filter((x) => x !== id) : [...h, id]))} />
  );
}
