// A chart of one metric, such as heart rate, for every device.
import { useMemo } from 'react';
import { unit, value } from '../../lib/shared/format';
import type { Theme } from '../../lib/shared/palette';
import { lineName, type SensorNames } from '../../lib/reading/sensors';
import { remember } from '../../lib/shared/remember';
import { chartData } from '../../lib/timing/series';
import { CHANNEL_INFO, type Channel, type Track } from '../../lib/shared/types';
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

export function ChannelChart({
  channel,
  tracks,
  view,
  onToggle,
}: {
  channel: Channel;
  tracks: Track[];
  view: View;
  onToggle: (id: string) => void;
}) {
  const shown = useMemo(() => tracks.filter((t) => t.channels[channel]), [tracks, channel]);
  const data = useMemo(() => {
    if (!shown.length) return chartData(shown, channel, view.smoothing);
    // Kept while a device is renamed or hidden, and for coming back to a tab.
    const on = [view.smoothing, ...shown.flatMap((t) => [t.channels[channel], t.offset])];
    return remember(shown[0].channels[channel]!, 'chart', on, () =>
      chartData(shown, channel, view.smoothing),
    );
  }, [shown, channel, view.smoothing]);
  return (
    <Chart
      {...view}
      title={CHANNEL_INFO[channel].label}
      unit={unit(channel, view.pace)}
      data={data}
      lines={shown.map((t) => ({
        id: t.id,
        name: lineName(t, channel, view.sensorNames),
        slot: t.slot,
        hidden: t.hidden.includes(channel),
      }))}
      format={(v) => value(channel, v, view.pace)}
      onToggle={onToggle}
    />
  );
}
