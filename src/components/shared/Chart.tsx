// The chart used everywhere: zoom, crosshair, legend and saving an image.
import { useEffect, useRef, useState } from 'react';
import uPlot from 'uplot';
import 'uplot/dist/uPlot.min.css';
import { onCursorTime, setCursorTime } from '../../lib/timing/cursor';
import { chartPicture, download, safeFileName } from '../../lib/sharing/exporting';
import { clock, duration, shortDuration } from '../../lib/shared/format';
import { CHROME, color, dashed, type Theme } from '../../lib/shared/palette';
import type { ChartData } from '../../lib/timing/series';
import { Swatch } from './Swatch';

export type Range = [number, number];
const STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 14400, 28800, 86400];
const DURATIONS = [1, 5, 15, 60, 300, 1200, 3600, 10800, 36000];
const HEIGHT = 210;

/** A labelled stretch of time, shaded behind the lines. */
export interface Band {
  from: number;
  to: number;
  label: string;
}

export interface Line {
  id: string;
  name: string;
  slot: number;
  hidden: boolean;
}

interface Props {
  title: string;
  unit: string;
  note?: string;
  lines: Line[];
  /** x is Unix seconds, or log10 of a duration when `kind` is "duration". */
  data: ChartData;
  format: (v: number | null | undefined) => string;
  kind?: 'time' | 'duration';
  /** Always keep zero in view, for charts where it means agreement. */
  includeZero?: boolean;
  range: Range;
  /** Workout start, the zero of elapsed time. */
  origin: number;
  elapsed: boolean;
  theme: Theme;
  bands?: Band[];
  onRange?: (range: Range | null) => void;
  onToggle: (id: string) => void;
}

export function Chart(props: Props) {
  const {
    title,
    unit,
    note,
    lines,
    data,
    format,
    kind = 'time',
    includeZero = false,
    range,
    origin,
    elapsed,
    theme,
    onToggle,
  } = props;
  const host = useRef<HTMLDivElement>(null);
  const plot = useRef<uPlot>(undefined);
  const live = useRef(props);
  live.current = props;
  const [index, setIndex] = useState<number | null>(null);

  const isTime = kind === 'time';
  const structure = lines.map((l) => `${l.id}:${l.slot}:${l.hidden}`).join('|');
  const xLabel = (x: number) =>
    !isTime ? shortDuration(10 ** x) : elapsed ? duration(x - origin) : clock(x);
  const [from, to] = range;

  useEffect(() => {
    const el = host.current!;
    const { ink, grid } = CHROME[theme];
    const axis = {
      stroke: ink,
      font: '12px system-ui, sans-serif',
      grid: { stroke: grid, width: 1 },
      ticks: { show: false },
    };
    const u = new uPlot(
      {
        width: el.clientWidth,
        height: HEIGHT,
        legend: { show: false },
        padding: [8, 12, 0, 0],
        scales: {
          x: { time: false },
          ...(includeZero && {
            y: {
              range: (_u: uPlot, min: number | null, max: number | null) =>
                uPlot.rangeNum(Math.min(0, min ?? 0), Math.max(0, max ?? 0) || 1, 0.1, true),
            },
          }),
        },
        cursor: {
          y: false,
          drag: { x: isTime, y: false, setScale: false },
          points: { size: 8 },
          // Share the crosshair only; zoom is shared through React state.
          ...(isTime && {
            sync: {
              key: 'u-analyzer',
              filters: { pub: (type: string) => type === 'mousemove' || type === 'mouseleave' },
            },
          }),
          bind: {
            dblclick: () => () => {
              live.current.onRange?.(null);
              return null;
            },
          },
        },
        axes: [
          {
            ...axis,
            size: 30,
            splits: (self, _i, min, max) => {
              if (!isTime) return DURATIONS.map(Math.log10).filter((v) => v >= min && v <= max);
              const wanted = (max - min) / Math.max(2, self.width / 100);
              const step = STEPS.find((s) => s >= wanted) ?? Math.ceil(wanted / 86400) * 86400;
              const base = live.current.elapsed ? live.current.origin : 0;
              const out: number[] = [];
              for (let t = base + Math.ceil((min - base) / step) * step; t <= max; t += step) out.push(t);
              return out;
            },
            values: (_u, ticks) =>
              ticks.map((t) =>
                !isTime
                  ? shortDuration(10 ** t)
                  : live.current.elapsed
                    ? duration(t - live.current.origin)
                    : clock(t),
              ),
          },
          {
            ...axis,
            size: 52,
            values: (_u, ticks) =>
              ticks.map((v) =>
                live.current.format(v).includes(':') ? live.current.format(v) : String(+v.toFixed(3)),
              ),
          },
        ],
        series: [
          {},
          ...lines.map((t) => ({
            stroke: color(t.slot, theme),
            width: 1.75,
            dash: dashed(t.slot) ? [7, 4] : undefined,
            show: !t.hidden,
            spanGaps: false,
            points: { show: false },
          })),
        ],
        hooks: {
          drawClear: [
            (self) => {
              const { ctx, bbox } = self;
              const ratio = devicePixelRatio || 1;
              for (const band of live.current.bands ?? []) {
                const clamp = (t: number) =>
                  Math.min(bbox.left + bbox.width, Math.max(bbox.left, self.valToPos(t, 'x', true)));
                const a = clamp(band.from),
                  b = clamp(band.to);
                if (b - a < 1) continue;
                ctx.save();
                ctx.fillStyle = theme === 'dark' ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.05)';
                ctx.fillRect(a, bbox.top, b - a, bbox.height);
                ctx.fillStyle = ink;
                ctx.font = `${11 * ratio}px system-ui, sans-serif`;
                ctx.textAlign = 'left';
                ctx.textBaseline = 'top';
                if (ctx.measureText(band.label).width + 8 * ratio < b - a)
                  ctx.fillText(band.label, a + 4 * ratio, bbox.top + 3 * ratio);
                ctx.restore();
              }
            },
          ],
          setCursor: [
            (self) => {
              const i = self.cursor.left! >= 0 ? (self.cursor.idx ?? null) : null;
              setIndex(i);
              if (isTime) setCursorTime(i === null ? null : self.data[0][i], 'chart');
            },
          ],
          setSelect: [
            (self) => {
              const { left, width } = self.select;
              if (width < 4) return;
              const a = self.posToVal(left, 'x'),
                b = self.posToVal(left + width, 'x');
              self.setSelect({ left: 0, top: 0, width: 0, height: 0 }, false);
              if (b - a >= 5) live.current.onRange?.([a, b]);
            },
          ],
        },
      },
      data as uPlot.AlignedData,
      el,
    );
    u.setScale('x', { min: live.current.range[0], max: live.current.range[1] });
    plot.current = u;
    const stop = onCursorTime((time, source) => {
      if (!isTime || source !== 'map') return;
      const left = time === null ? -10 : u.valToPos(time, 'x');
      // The third argument (do not publish) is missing from uPlot's type definitions.
      (u.setCursor as (at: { left: number; top: number }, fire: boolean, publish: boolean) => void)(
        { left, top: time === null ? -10 : 10 },
        true,
        false,
      );
    });
    const resize = new ResizeObserver(() => u.setSize({ width: el.clientWidth, height: HEIGHT }));
    resize.observe(el);
    // When the graphics driver resets, the browser empties every canvas. Setting the size draws all of it again.
    const restore = () => u.setSize({ width: el.clientWidth, height: HEIGHT });
    u.ctx.canvas.addEventListener('contextrestored', restore);
    return () => {
      u.ctx.canvas.removeEventListener('contextrestored', restore);
      stop();
      resize.disconnect();
      u.destroy();
      plot.current = undefined;
    };
    // Data and range changes are applied below without rebuilding the chart.
  }, [structure, theme, elapsed, unit, isTime, includeZero]);

  useEffect(() => {
    const u = plot.current!;
    u.batch(() => {
      u.setData(data as uPlot.AlignedData);
      u.setScale('x', { min: from, max: to });
    });
  }, [data, from, to, origin]);

  useEffect(() => plot.current?.redraw(false), [props.bands]);

  const moveCursor = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const u = plot.current!,
      x = data[0];
    const first = u.valToIdx(from),
      last = u.valToIdx(to);
    const step = (e.shiftKey ? 30 : 1) * (e.key === 'ArrowLeft' ? -1 : 1);
    const next = Math.min(last, Math.max(first, (index ?? Math.round((first + last) / 2)) + step));
    u.setCursor({ left: u.valToPos(x[next], 'x'), top: 10 });
  };

  const savePicture = async () => {
    const u = plot.current!;
    const visible = lines
      .filter((l) => !l.hidden)
      .map((l) => ({ name: l.name, color: color(l.slot, theme), dashed: dashed(l.slot) }));
    const picture = await chartPicture(
      u.ctx.canvas,
      u.width,
      `${title} (${unit})`,
      visible,
      theme === 'dark',
    );
    if (picture) download(picture, `${safeFileName(title)}.png`);
  };

  const at = index === null ? undefined : data[0][index];
  return (
    <section className="card chart" aria-label={`${title} chart`}>
      <header>
        <h2>
          {title} <small>{unit}</small>
        </h2>
        <span>
          <time>{at === undefined ? '' : xLabel(at)}</time>
          <button
            className="quiet picture"
            onClick={() => void savePicture()}
            aria-label={`Save ${title} chart as an image`}
          >
            Save image
          </button>
        </span>
      </header>
      {note && <p className="muted note">{note}</p>}
      <ul className="legend">
        {lines.map((t, i) => {
          const { hidden } = t;
          return (
            <li key={t.id}>
              <button
                aria-pressed={!hidden}
                onClick={() => onToggle(t.id)}
                title={hidden ? 'Show on this chart' : 'Hide from this chart'}
              >
                <Swatch slot={t.slot} theme={theme} />
                <span className="legend-name">{t.name}</span>
                <strong>{hidden ? 'hidden' : index === null ? '' : format(data[i + 1]?.[index])}</strong>
              </button>
            </li>
          );
        })}
      </ul>
      <div
        ref={host}
        className="plot"
        tabIndex={0}
        role="group"
        onKeyDown={moveCursor}
        aria-label={`${title} by ${isTime ? 'time' : 'duration'}. Use the left and right arrow keys to read values.`}
      />
    </section>
  );
}
