// The small coloured line beside a device name.
import { color, dashed, type Theme } from '../../lib/shared/palette';

export function Swatch({ slot, theme }: { slot: number; theme: Theme }) {
  return (
    <svg className="swatch" width="18" height="4" aria-hidden="true">
      <line
        x1="0"
        y1="2"
        x2="18"
        y2="2"
        stroke={color(slot, theme)}
        strokeWidth="4"
        strokeDasharray={dashed(slot) ? '5 3' : undefined}
      />
    </svg>
  );
}
