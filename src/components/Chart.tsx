import { useEffect, useMemo, useRef, useState } from 'react';
import uPlot from 'uplot';
import 'uplot/dist/uPlot.min.css';
import { clock, duration, unit, value } from '../lib/format';
import { CHROME, color, dashed, type Theme } from '../lib/palette';
import { chartData } from '../lib/series';
import { CHANNEL_INFO, type Channel, type Track } from '../lib/types';
import { Swatch } from './Swatch';

export type Range = [number, number];
const STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 14400, 28800, 86400];
const HEIGHT = 210;

interface Props {
  channel: Channel;
  tracks: Track[];
  window: number;
  range: Range;
  /** Workout start, the zero of elapsed time. */
  origin: number;
  elapsed: boolean;
  pace: boolean;
  theme: Theme;
  onRange: (range: Range | null) => void;
  onToggle: (id: string) => void;
}

export function Chart(props: Props) {
  const { channel, tracks, window, range, origin, elapsed, pace, theme, onToggle } = props;
  const host = useRef<HTMLDivElement>(null);
  const plot = useRef<uPlot>(undefined);
  const live = useRef(props);
  live.current = props;
  const [index, setIndex] = useState<number | null>(null);

  const data = useMemo(() => chartData(tracks, channel, window), [tracks, channel, window]);
  const structure = tracks.map((t) => `${t.id}:${t.slot}:${t.hidden.includes(channel)}`).join('|');
  const [from, to] = range;

  useEffect(() => {
    const el = host.current!;
    const { ink, grid } = CHROME[theme];
    const axis = {
      stroke: ink, font: '12px system-ui, sans-serif',
      grid: { stroke: grid, width: 1 }, ticks: { show: false },
    };
    const u = new uPlot({
      width: el.clientWidth, height: HEIGHT,
      legend: { show: false },
      padding: [8, 12, 0, 0],
      scales: { x: { time: false } },
      cursor: {
        y: false,
        drag: { x: true, y: false, setScale: false },
        points: { size: 8 },
        // Share the crosshair only; zoom is shared through React state.
        sync: { key: 'plumbline', filters: { pub: (type) => type === 'mousemove' || type === 'mouseleave' } },
        bind: { dblclick: () => () => { live.current.onRange(null); return null; } },
      },
      axes: [
        {
          ...axis,
          size: 30,
          splits: (self, _i, min, max) => {
            const wanted = (max - min) / Math.max(2, self.width / 100);
            const step = STEPS.find((s) => s >= wanted) ?? STEPS[STEPS.length - 1];
            const base = live.current.elapsed ? live.current.origin : 0;
            const out: number[] = [];
            for (let t = base + Math.ceil((min - base) / step) * step; t <= max; t += step) out.push(t);
            return out;
          },
          values: (_u, ticks) => ticks.map((t) => (live.current.elapsed ? duration(t - live.current.origin) : clock(t))),
        },
        { ...axis, size: 52, values: (_u, ticks) => ticks.map((v) => (pace && channel === 'speed' ? value(channel, v, true) : String(+v.toFixed(3)))) },
      ],
      series: [
        {},
        ...tracks.map((t) => ({
          stroke: color(t.slot, theme), width: 1.75, dash: dashed(t.slot) ? [7, 4] : undefined,
          show: !t.hidden.includes(channel), spanGaps: false, points: { show: false },
        })),
      ],
      hooks: {
        setCursor: [(self) => setIndex(self.cursor.left! >= 0 ? (self.cursor.idx ?? null) : null)],
        setSelect: [(self) => {
          const { left, width } = self.select;
          if (width < 4) return;
          const a = self.posToVal(left, 'x'), b = self.posToVal(left + width, 'x');
          self.setSelect({ left: 0, top: 0, width: 0, height: 0 }, false);
          if (b - a >= 5) live.current.onRange([a, b]);
        }],
      },
    }, data as uPlot.AlignedData, el);
    u.setScale('x', { min: live.current.range[0], max: live.current.range[1] });
    plot.current = u;
    const resize = new ResizeObserver(() => u.setSize({ width: el.clientWidth, height: HEIGHT }));
    resize.observe(el);
    return () => { resize.disconnect(); u.destroy(); plot.current = undefined; };
    // Data and range changes are applied below without rebuilding the chart.
  }, [structure, theme, elapsed, pace, channel]);

  useEffect(() => {
    const u = plot.current!;
    u.batch(() => {
      u.setData(data as uPlot.AlignedData);
      u.setScale('x', { min: from, max: to });
    });
  }, [data, from, to, origin]);

  const moveCursor = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const u = plot.current!, x = data[0];
    const first = u.valToIdx(from), last = u.valToIdx(to);
    const step = (e.shiftKey ? 30 : 1) * (e.key === 'ArrowLeft' ? -1 : 1);
    const next = Math.min(last, Math.max(first, (index ?? Math.round((first + last) / 2)) + step));
    u.setCursor({ left: u.valToPos(x[next], 'x'), top: 10 });
  };

  const at = index === null ? undefined : data[0][index];
  const { label } = CHANNEL_INFO[channel];
  return (
    <section className="card chart" aria-label={`${label} chart`}>
      <header>
        <h2>{label} <small>{unit(channel, pace)}</small></h2>
        <time>{at === undefined ? '' : elapsed ? duration(at - origin) : clock(at)}</time>
      </header>
      <ul className="legend">
        {tracks.map((t, i) => {
          const hidden = t.hidden.includes(channel);
          return (
            <li key={t.id}>
              <button aria-pressed={!hidden} onClick={() => onToggle(t.id)} title={hidden ? 'Show on this chart' : 'Hide from this chart'}>
                <Swatch slot={t.slot} theme={theme} />
                <span className="legend-name">{t.name}</span>
                <strong>{hidden ? 'hidden' : index === null ? '' : value(channel, data[i + 1]?.[index] as number | null, pace)}</strong>
              </button>
            </li>
          );
        })}
      </ul>
      <div ref={host} className="plot" tabIndex={0} role="group" onKeyDown={moveCursor}
        aria-label={`${label} over time. Use the left and right arrow keys to read values.`} />
    </section>
  );
}
