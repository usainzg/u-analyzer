// The scatter chart in the Agreement tab.
import { useEffect, useMemo, useRef, useState } from 'react';
import { agreement, type Pair } from '../../lib/timing/analysis';
import { chartPicture, download, safeFileName } from '../../lib/sharing/exporting';
import { signedValue } from '../../lib/shared/format';
import { CHROME, color, type Theme } from '../../lib/shared/palette';

const HEIGHT = 280;
const PAD = { left: 52, right: 92, top: 12, bottom: 30 };

function ticks(min: number, max: number, wanted: number): number[] {
  const raw = (max - min) / wanted,
    power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((k) => k * power).find((s) => s >= raw)!;
  const out: number[] = [];
  for (let k = Math.ceil(min / step); k * step <= max; k++) out.push(+(k * step).toPrecision(12));
  return out;
}

interface Props {
  title: string;
  data: Pair[];
  slot: number;
  theme: Theme;
  unit: string;
  digits: number;
  describe: (time: number) => string;
}

/** Bland–Altman plot: does the error change with the size of the value? */
export function AgreementPlot({ title, data, slot, theme, unit, digits, describe }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<Pair | null>(null);
  const [resets, setResets] = useState(0);
  const stats = useMemo(() => agreement(data), [data]);

  useEffect(() => {
    const observer = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    observer.observe(canvas.current!.parentElement!);
    return () => observer.disconnect();
  }, []);

  // When the graphics driver resets, the browser empties every canvas, so draw it again.
  useEffect(() => {
    const el = canvas.current!,
      again = () => setResets((n) => n + 1);
    el.addEventListener('contextrestored', again);
    return () => el.removeEventListener('contextrestored', again);
  }, []);

  const scale = useMemo(() => {
    if (!stats || !width) return null;
    let x0 = Infinity,
      x1 = -Infinity,
      y0 = Math.min(0, stats.limits[0]),
      y1 = Math.max(0, stats.limits[1]);
    for (const p of data) {
      const x = (p.value + p.reference) / 2,
        y = p.value - p.reference;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
    const px = (x1 - x0 || 1) * 0.04,
      py = (y1 - y0 || 1) * 0.08;
    x0 -= px;
    x1 += px;
    y0 -= py;
    y1 += py;
    const w = width - PAD.left - PAD.right,
      h = HEIGHT - PAD.top - PAD.bottom;
    return {
      x0,
      x1,
      y0,
      y1,
      x: (v: number) => PAD.left + ((v - x0) / (x1 - x0)) * w,
      y: (v: number) => PAD.top + (1 - (v - y0) / (y1 - y0)) * h,
    };
  }, [data, stats, width]);

  useEffect(() => {
    const el = canvas.current!;
    if (!scale || !stats) return;
    const ratio = devicePixelRatio || 1;
    el.width = width * ratio;
    el.height = HEIGHT * ratio;
    const c = el.getContext('2d')!;
    c.scale(ratio, ratio);
    c.clearRect(0, 0, width, HEIGHT);
    const { ink, grid } = CHROME[theme];
    const right = width - PAD.right,
      bottom = HEIGHT - PAD.bottom;
    c.font = '12px system-ui, sans-serif';
    c.lineWidth = 1;
    const line = (x1: number, y1: number, x2: number, y2: number) => {
      c.beginPath();
      c.moveTo(x1, y1);
      c.lineTo(x2, y2);
      c.stroke();
    };
    c.strokeStyle = grid;
    c.fillStyle = ink;
    c.textAlign = 'right';
    c.textBaseline = 'middle';
    for (const t of ticks(scale.y0, scale.y1, 5)) {
      line(PAD.left, scale.y(t), right, scale.y(t));
      c.fillText(String(t), PAD.left - 8, scale.y(t));
    }
    c.textAlign = 'center';
    c.textBaseline = 'top';
    for (const t of ticks(scale.x0, scale.x1, Math.max(2, width / 110))) {
      line(scale.x(t), PAD.top, scale.x(t), bottom);
      c.fillText(String(t), scale.x(t), bottom + 8);
    }

    c.fillStyle = color(slot, theme);
    c.globalAlpha = Math.max(0.12, Math.min(0.6, 400 / data.length));
    for (const p of data) {
      c.beginPath();
      c.arc(scale.x((p.value + p.reference) / 2), scale.y(p.value - p.reference), 2.5, 0, 7);
      c.fill();
    }
    c.globalAlpha = 1;

    c.strokeStyle = c.fillStyle = theme === 'dark' ? '#efefef' : '#191919';
    c.textAlign = 'left';
    c.textBaseline = 'middle';
    // Keep the three labels apart when the lines nearly touch.
    const marks = [stats.limits[1], stats.bias, stats.limits[0]].map((v) => ({ v, at: scale.y(v) }));
    marks[0].at = Math.min(marks[0].at, marks[1].at - 14);
    marks[2].at = Math.max(marks[2].at, marks[1].at + 14);
    marks.forEach(({ v, at }, i) => {
      c.setLineDash(i === 1 ? [] : [6, 4]);
      line(PAD.left, scale.y(v), right, scale.y(v));
      c.fillText(`${i === 1 ? 'mean' : 'limit'} ${signedValue(v, digits)}`, right + 6, at);
    });
    c.setLineDash([]);
    if (hover) {
      c.fillStyle = color(slot, theme);
      c.lineWidth = 2;
      c.beginPath();
      c.arc(scale.x((hover.value + hover.reference) / 2), scale.y(hover.value - hover.reference), 5, 0, 7);
      c.fill();
      c.stroke();
    }
  }, [scale, stats, data, slot, theme, digits, width, hover, resets]);

  const find = (e: React.PointerEvent) => {
    if (!scale) return;
    const box = canvas.current!.getBoundingClientRect();
    const mx = e.clientX - box.left,
      my = e.clientY - box.top;
    let best: Pair | null = null,
      nearest = 24 ** 2;
    for (const p of data) {
      const d = (scale.x((p.value + p.reference) / 2) - mx) ** 2 + (scale.y(p.value - p.reference) - my) ** 2;
      if (d < nearest) {
        nearest = d;
        best = p;
      }
    }
    setHover(best);
  };

  return (
    <>
      <button
        className="quiet picture"
        onClick={async () => {
          const picture = await chartPicture(
            canvas.current!,
            width,
            `${title} (${unit})`,
            [],
            theme === 'dark',
          );
          if (picture) download(picture, `${safeFileName(title)}.png`);
        }}
      >
        Save image
      </button>
      <p className="readout" aria-live="off">
        {hover ? (
          <>
            {describe(hover.time)}: <strong>{hover.value.toFixed(digits)}</strong> against{' '}
            {hover.reference.toFixed(digits)} {unit} (
            <strong>{signedValue(hover.value - hover.reference, digits)}</strong>)
          </>
        ) : (
          'Point at a dot to see that second.'
        )}
      </p>
      <div className="agreement">
        <canvas
          ref={canvas}
          style={{ width: '100%', height: HEIGHT }}
          role="img"
          onPointerMove={find}
          onPointerLeave={() => setHover(null)}
          aria-label="Difference from the reference against the average of both devices. The table above holds the same statistics."
        />
      </div>
      <p className="muted axis-note">
        Average of both devices, {unit} (across) · difference from the reference, {unit} (up)
      </p>
    </>
  );
}
