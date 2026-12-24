// The Agreement tab: how closely devices match on any metric.
import { useMemo, useState } from 'react';
import {
  agreement,
  curveDurations,
  differenceData,
  dropouts,
  pairs,
  powerCurve,
  MIN_PAIRS,
} from '../../lib/timing/analysis';
import { clock, duration, signedValue } from '../../lib/shared/format';
import { lineName } from '../../lib/reading/sensors';
import type { ChartData } from '../../lib/timing/series';
import { CHANNEL_INFO, CHANNELS, type Channel, type Track } from '../../lib/shared/types';
import { AgreementPlot } from './AgreementPlot';
import type { View } from '../shared/ChannelChart';
import { Chart } from '../shared/Chart';
import { LagCard } from './LagCard';
import { Swatch } from '../shared/Swatch';
import { ResultTable } from '../shared/ResultTable';

const POWER: Channel[] = ['power', 'powerLeft', 'powerRight'];

function useHidden() {
  const [hidden, setHidden] = useState<string[]>([]);
  return [
    hidden,
    (id: string) => setHidden((h) => (h.includes(id) ? h.filter((x) => x !== id) : [...h, id])),
  ] as const;
}

export function Agreement({
  tracks,
  view,
  zoomed,
  onShift,
}: {
  tracks: Track[];
  view: View;
  zoomed: boolean;
  onShift: (id: string, offset: number) => void;
}) {
  const [referenceId, setReferenceId] = useState('');
  const [wantedChannel, setChannel] = useState<Channel>('heartRate');
  const [focusId, setFocusId] = useState('');
  const [hiddenDiff, toggleDiff] = useHidden();
  const [hiddenCurve, toggleCurve] = useHidden();

  const channels = CHANNELS.filter((c) => tracks.filter((t) => t.channels[c]).length > 1);
  const channel = channels.includes(wantedChannel) ? wantedChannel : channels[0];
  const able = useMemo(() => tracks.filter((t) => channel && t.channels[channel]), [tracks, channel]);
  const reference = able.find((t) => t.id === referenceId) ?? able[0];
  const others = useMemo(() => able.filter((t) => t !== reference), [able, reference]);
  const focus = others.find((t) => t.id === focusId) ?? others[0];
  const [from, to] = view.range;
  const named = (t: Track, c: Channel = channel) => lineName(t, c, view.sensorNames);

  const rows = useMemo(
    () =>
      others.map((track) => {
        const data = pairs(reference, track, channel, [from, to]);
        return { track, data, stats: agreement(data), missing: dropouts(track, channel, [from, to]) };
      }),
    [others, reference, channel, from, to],
  );
  const difference = useMemo(
    () => (reference ? differenceData(reference, others, channel, view.smoothing) : ([[]] as ChartData)),
    [reference, others, channel, view.smoothing],
  );

  // Delay covers every metric, so devices that lack the chosen one still count.
  const rest = useMemo(() => tracks.filter((t) => t !== reference), [tracks, reference]);

  const curveChannel: Channel = POWER.includes(channel) ? channel : 'power';
  const powered = useMemo(() => tracks.filter((t) => t.channels[curveChannel]), [tracks, curveChannel]);
  const curve = useMemo(() => {
    const durations = curveDurations(Math.max(1, Math.floor(to - from) + 1));
    return [
      durations.map(Math.log10),
      ...powered.map((t) => powerCurve(t, curveChannel, [from, to], durations)),
    ] as ChartData;
  }, [powered, curveChannel, from, to]);

  if (!reference || !focus) {
    return (
      <section className="card">
        <p>Add at least two recordings that share a metric, such as heart rate, to compare their accuracy.</p>
      </section>
    );
  }

  const { label, unit, digits } = CHANNEL_INFO[channel];
  // One more decimal than the raw value: averages are finer than single samples.
  const fine = digits + 1;
  const focused = rows.find((r) => r.track === focus)!;
  const at = (t: number) => (view.elapsed ? duration(t - view.origin) : clock(t));

  return (
    <>
      <section className="card">
        <header>
          <h2>
            Agreement with the reference{' '}
            <small>{zoomed ? 'selected section' : 'whole workout'}, unsmoothed</small>
          </h2>
        </header>
        <div className="pickers">
          <label>
            Metric
            <select value={channel} onChange={(e) => setChannel(e.target.value as Channel)}>
              {channels.map((c) => (
                <option key={c} value={c}>
                  {CHANNEL_INFO[c].label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Reference
            <select value={reference.id} onChange={(e) => setReferenceId(e.target.value)}>
              {able.map((t) => (
                <option key={t.id} value={t.id}>
                  {named(t)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <ResultTable>
          <table>
            <thead>
              <tr>
                <th scope="col">Device</th>
                <th scope="col">
                  Bias<small>average difference, {unit}</small>
                </th>
                <th scope="col">
                  Typical error<small>mean absolute, {unit}</small>
                </th>
                <th scope="col">
                  95% of differences<small>between, {unit}</small>
                </th>
                <th scope="col">
                  Correlation<small>1 is a perfect match</small>
                </th>
                <th scope="col">
                  Missing data<small>dropouts, time</small>
                </th>
                <th scope="col">
                  Compared<small>shared seconds</small>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ track, stats, missing, data }) => (
                <tr key={track.id}>
                  <th scope="row">
                    <Swatch slot={track.slot} theme={view.theme} /> {named(track)}
                  </th>
                  {stats ? (
                    <>
                      <td>
                        {signedValue(stats.bias, fine)}
                        {stats.biasPercent !== null &&
                          channel !== 'elevation' &&
                          ` (${signedValue(stats.biasPercent, 1)}%)`}
                      </td>
                      <td>{stats.meanAbsoluteError.toFixed(fine)}</td>
                      <td>
                        {signedValue(stats.limits[0], fine)} to {signedValue(stats.limits[1], fine)}
                      </td>
                      <td>{stats.correlation === null ? '–' : stats.correlation.toFixed(3)}</td>
                    </>
                  ) : (
                    <td colSpan={4}>Fewer than {MIN_PAIRS} shared seconds here</td>
                  )}
                  <td>{missing.count ? `${missing.count}, ${duration(missing.seconds)}` : 'None'}</td>
                  <td>{data.length}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </ResultTable>
        <p className="muted note">
          These numbers show how closely devices agree with the one you chose, not which is right. Pick the
          one you trust most, and correct time shifts first.
        </p>
      </section>

      <LagCard reference={reference} others={rest} view={view} onShift={onShift} />

      <Chart
        {...view}
        title={`${label} difference`}
        unit={unit}
        data={difference}
        includeZero
        note={`Each device minus ${named(reference)}. Zero means they agree.`}
        lines={others.map((t) => ({
          id: t.id,
          name: named(t),
          slot: t.slot,
          hidden: hiddenDiff.includes(t.id),
        }))}
        format={(v) => (v === null || v === undefined ? '–' : signedValue(v, digits))}
        onToggle={toggleDiff}
      />

      <section className="card">
        <header>
          <h2>Does the error depend on the level?</h2>
        </header>
        <div className="pickers">
          <label>
            Device
            <select value={focus.id} onChange={(e) => setFocusId(e.target.value)}>
              {others.map((t) => (
                <option key={t.id} value={t.id}>
                  {named(t)}
                </option>
              ))}
            </select>
          </label>
        </div>
        {focused.stats ? (
          <AgreementPlot
            title={`${label}: ${named(focus)} minus ${named(reference)}`}
            data={focused.data}
            slot={focus.slot}
            theme={view.theme}
            unit={unit}
            digits={fine}
            describe={at}
          />
        ) : (
          <p className="muted">There are too few shared seconds in this section.</p>
        )}
      </section>

      {powered.length > 0 && (
        <Chart
          {...view}
          kind="duration"
          range={[0, curve[0][curve[0].length - 1]]}
          onRange={undefined}
          title={curveChannel === 'power' ? 'Power curve' : `${CHANNEL_INFO[curveChannel].label} curve`}
          unit="W"
          data={curve}
          note="Highest average power held for each duration. Missing data counts as zero."
          lines={powered.map((t) => ({
            id: t.id,
            name: named(t, curveChannel),
            slot: t.slot,
            hidden: hiddenCurve.includes(t.id),
          }))}
          format={(v) => (v === null || v === undefined ? '–' : v.toFixed(0))}
          onToggle={toggleCurve}
        />
      )}
    </>
  );
}
