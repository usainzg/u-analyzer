import { useMemo } from 'react';
import { unit, value } from '../lib/format';
import type { Theme } from '../lib/palette';
import { lineName, type SensorNames } from '../lib/sensors';
import { chartData } from '../lib/series';
import { CHANNEL_INFO, type Channel, type Track } from '../lib/types';
import { Chart, type Range } from './Chart';

/** Everything the time-based charts share. */
export interface View {
  range: Range;
  origin: number;
  elapsed: boolean;
  pace: boolean;
  smoothing: number;
  theme: Theme;
  sensorNames: SensorNames;
  onRange: (range: Range | null) => void;
}

export function ChannelChart({ channel, tracks, view, onToggle }: {
  channel: Channel; tracks: Track[]; view: View; onToggle: (id: string) => void;
}) {
  const shown = useMemo(() => tracks.filter((t) => t.channels[channel]), [tracks, channel]);
  const data = useMemo(() => chartData(shown, channel, view.smoothing), [shown, channel, view.smoothing]);
  return (
    <Chart {...view} title={CHANNEL_INFO[channel].label} unit={unit(channel, view.pace)} data={data}
      lines={shown.map((t) => ({ id: t.id, name: lineName(t, channel, view.sensorNames), slot: t.slot, hidden: t.hidden.includes(channel) }))}
      format={(v) => value(channel, v, view.pace)} onToggle={onToggle} />
  );
}
