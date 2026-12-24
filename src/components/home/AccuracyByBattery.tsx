// Scoreboard chart of GPS error against battery use.
import { averages, MEASURES } from '../../lib/measuring/measures';
import type { DeviceResult } from '../../lib/measuring/results';

const W = 640,
  H = 300,
  LEFT = 46,
  BOTTOM = 42,
  TOP = 16,
  RIGHT = 20;

/** Round steps that cover zero to the largest value in four or five parts. */
export function ticks(max: number): number[] {
  const rough = max / 4,
    power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((k) => k * power).find((s) => s >= rough)!;
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => +(i * step).toFixed(6));
}

/** Whether a more accurate mode is worth its battery: the best place is the lower left. */
export function AccuracyByBattery({ workouts }: { workouts: DeviceResult[][] }) {
  const [error, battery] = ['error', 'battery'].map((k) => MEASURES.find((m) => m.key === k)!);
  const rows = averages(workouts, [error, battery], true).filter((r) => r.values.error && r.values.battery);
  if (rows.length < 2) return null;
  const points = rows.map((r) => ({
    ...r,
    x: r.values.battery!.value,
    y: r.values.error!.value,
    name: [r.model, r.mode].filter(Boolean).join(', '),
  }));
  const xs = ticks(Math.max(...points.map((p) => p.x)) * 1.1),
    ys = ticks(Math.max(...points.map((p) => p.y)) * 1.1);
  const px = (v: number) => LEFT + (v / xs[xs.length - 1]) * (W - LEFT - RIGHT);
  const py = (v: number) => H - BOTTOM - (v / ys[ys.length - 1]) * (H - TOP - BOTTOM);
  // Labels keep clear of each other by moving down when two points are close.
  let last = -Infinity;
  const labels = [...points]
    .sort((a, b) => py(a.y) - py(b.y))
    .map((p) => {
      last = Math.max(py(p.y), last + 16);
      return { ...p, labelY: last };
    });
  return (
    <figure className="scatter">
      <figcaption>
        <strong>Accuracy against battery use</strong> <span className="muted">Lower left is best.</span>
      </figcaption>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label="Typical GPS error against battery use for each device and GPS mode"
      >
        {ys.map((v) => (
          <g key={v}>
            <line x1={LEFT} x2={W - RIGHT} y1={py(v)} y2={py(v)} className="grid" />
            <text x={LEFT - 8} y={py(v) + 4} textAnchor="end">
              {v}
            </text>
          </g>
        ))}
        {xs.map((v) => (
          <text key={v} x={px(v)} y={H - BOTTOM + 18} textAnchor="middle">
            {v}
          </text>
        ))}
        <text x={(LEFT + W - RIGHT) / 2} y={H - 6} textAnchor="middle">
          Battery use, % per hour
        </text>
        <text transform={`translate(12 ${(TOP + H - BOTTOM) / 2}) rotate(-90)`} textAnchor="middle">
          Typical error, m
        </text>
        {labels.map((p) => {
          const right = px(p.x) < W * 0.62;
          return (
            <g key={p.key}>
              <title>{`${p.name}: ${p.y.toFixed(1)} m, ${p.x.toFixed(1)}% per hour, ${p.values.error!.workouts} workouts`}</title>
              <circle cx={px(p.x)} cy={py(p.y)} r="6" />
              <text
                className="name"
                x={px(p.x) + (right ? 12 : -12)}
                y={p.labelY + 4}
                textAnchor={right ? 'start' : 'end'}
              >
                {p.name}
              </text>
            </g>
          );
        })}
      </svg>
    </figure>
  );
}
