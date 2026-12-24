// Pictures of the map, with legend, scale and credits.
import { Map as MapView, type StyleSpecification } from 'maplibre-gl';
import type { Box } from './hiding';

/** Pixels saved. The map is drawn at half that and doubled, so lines and place names stay readable when shrunk. */
export const SIZES = {
  article: { label: 'Article, 1600 × 900', width: 1600, height: 900 },
  thumbnail: { label: 'Video thumbnail, 1280 × 720', width: 1280, height: 720 },
  square: { label: 'Square post, 1080 × 1080', width: 1080, height: 1080 },
  tall: { label: 'Tall story, 1080 × 1920', width: 1080, height: 1920 },
} as const;
export type Size = keyof typeof SIZES;
const RATIO = 2,
  PATIENCE = 25_000;

export interface Rendered {
  canvas: HTMLCanvasElement;
  metresPerPixel: number;
  credits: string;
  /** Some of the background did not arrive. */
  partial: boolean;
  /** Pixel of a place given as longitude and latitude. */
  place: (at: [lon: number, lat: number]) => [x: number, y: number];
}

const plain = (html: string) =>
  new DOMParser().parseFromString(html, 'text/html').body.textContent?.trim() ?? '';

/** Draws a map out of sight at the size asked for, waiting for its background. */
export async function renderMap(
  style: StyleSpecification,
  bounds: Box,
  size: Size,
  photo: boolean,
  signal: AbortSignal,
): Promise<Rendered> {
  const { width, height } = SIZES[size];
  const host = document.createElement('div');
  host.style.cssText = `position:fixed;left:-9999px;top:0;width:${width / RATIO}px;height:${height / RATIO}px`;
  document.body.append(host);
  // Asking for photos one level deeper makes them as sharp as the picture. Maps would get tiny names instead.
  const sources = photo
    ? Object.fromEntries(
        Object.entries(style.sources).map(([id, s]) => [
          id,
          s.type === 'raster' ? { ...s, tileSize: (s.tileSize ?? 256) / RATIO } : s,
        ]),
      )
    : style.sources;
  let map: MapView | undefined;
  try {
    const m = (map = new MapView({
      container: host,
      style: { ...style, sources },
      bounds,
      fitBoundsOptions: { padding: 45, maxZoom: 21 },
      pixelRatio: RATIO,
      interactive: false,
      attributionControl: false,
      fadeDuration: 0,
      canvasContextAttributes: { preserveDrawingBuffer: true },
    }));
    let partial = false;
    m.on('error', () => {
      partial = true;
    });
    await new Promise<void>((resolve, reject) => {
      const late = setTimeout(() => {
        partial = true;
        resolve();
      }, PATIENCE);
      m.once('idle', () => {
        clearTimeout(late);
        resolve();
      });
      signal.addEventListener('abort', () => {
        clearTimeout(late);
        reject(new DOMException('', 'AbortError'));
      });
    });
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d')!.drawImage(m.getCanvas(), 0, 0, width, height);
    const credits = [
      ...new Set(
        Object.keys(sources)
          .map((id) => plain((m.getSource(id) as { attribution?: string } | undefined)?.attribution ?? ''))
          .filter(Boolean),
      ),
    ].join(' | ');
    const { lat } = m.getCenter(),
      zoom = m.getZoom(),
      corner = m.unproject([0, 0]);
    // Positions must outlive the map, so keep the simple sum behind them. North is always up here.
    const world = 512 * 2 ** zoom * RATIO;
    const y = (v: number) =>
      (0.5 - Math.log(Math.tan(Math.PI / 4 + (v * Math.PI) / 360)) / (2 * Math.PI)) * world;
    return {
      canvas,
      partial,
      credits,
      metresPerPixel: (40_075_016.686 * Math.cos((lat * Math.PI) / 180)) / world,
      place: ([lon, la]) => [((lon - corner.lng) / 360) * world, y(la) - y(corner.lat)],
    };
  } finally {
    map?.remove();
    host.remove();
  }
}

export interface Dressing {
  title: string;
  legend: { name: string; color: string }[];
  scale: boolean;
  marks: { at: [lon: number, lat: number]; text: string }[];
}

/** The map with its title, legend, scale and credits. Credits are always there: the providers require them. */
export function dress(base: Rendered, { title, legend, scale, marks }: Dressing): HTMLCanvasElement {
  const canvas = document.createElement('canvas'),
    { width, height } = base.canvas;
  canvas.width = width;
  canvas.height = height;
  const c = canvas.getContext('2d')!,
    pad = 24;
  const font = (size: number, weight = 400) => {
    c.font = `${weight} ${size}px system-ui, sans-serif`;
  };
  const panel = (x: number, y: number, w: number, h: number) => {
    c.fillStyle = 'rgba(255,255,255,0.92)';
    c.beginPath();
    c.roundRect(x, y, w, h, 10);
    c.fill();
  };
  const fit = (text: string, most: number) => {
    if (c.measureText(text).width <= most) return text;
    let end = text.length;
    while (end > 1 && c.measureText(`${text.slice(0, end)}…`).width > most) end--;
    return `${text.slice(0, end)}…`;
  };
  c.drawImage(base.canvas, 0, 0);
  c.textBaseline = 'middle';

  for (const { at, text } of marks) {
    const [x, y] = base.place(at);
    if (x < 0 || y < 0 || x > width || y > height) continue;
    c.beginPath();
    c.arc(x, y, 22, 0, 2 * Math.PI);
    c.fillStyle = '#191919';
    c.fill();
    c.strokeStyle = '#ffffff';
    c.lineWidth = 4;
    c.stroke();
    font(24, 600);
    c.fillStyle = '#ffffff';
    c.textAlign = 'center';
    c.fillText(text, x, y + 1);
    c.textAlign = 'left';
  }
  if (title.trim()) {
    font(38, 600);
    const text = fit(title.trim(), width - 4 * pad);
    panel(pad, pad, c.measureText(text).width + 2 * pad, 68);
    c.fillStyle = '#191919';
    c.fillText(text, 2 * pad, pad + 35);
  }
  // Credits run along the bottom, on as many lines as they need.
  font(17);
  const lines: string[] = [];
  for (const word of base.credits.split(/\s+/).filter(Boolean)) {
    const last = lines[lines.length - 1];
    if (last !== undefined && c.measureText(`${last} ${word}`).width < width - pad)
      lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  const foot = lines.length * 22 + (lines.length ? 10 : 0);
  if (lines.length) {
    c.fillStyle = 'rgba(255,255,255,0.85)';
    c.fillRect(0, height - foot, width, foot);
    c.fillStyle = '#333333';
    lines.forEach((l, i) => c.fillText(l, pad / 2, height - foot + 16 + i * 22));
  }
  const bottom = height - foot - pad;
  if (legend.length) {
    font(26);
    const names = legend.map((l) => fit(l.name, width * 0.6)),
      w = Math.max(...names.map((n) => c.measureText(n).width)) + 60 + 2 * pad,
      h = names.length * 38 + 20;
    panel(pad, bottom - h, w, h);
    names.forEach((name, i) => {
      const y = bottom - h + 29 + i * 38;
      c.strokeStyle = legend[i].color;
      c.lineWidth = 8;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(pad + 22, y);
      c.lineTo(pad + 58, y);
      c.stroke();
      c.fillStyle = '#191919';
      c.fillText(name, pad + 78, y + 1);
    });
  }
  if (scale) {
    const most = width * 0.2 * base.metresPerPixel;
    const size = 10 ** Math.floor(Math.log10(most)),
      metres = ([5, 2, 1].find((k) => k * size <= most) ?? 1) * size,
      long = metres / base.metresPerPixel;
    const text = metres >= 1000 ? `${metres / 1000} km` : `${Number(metres.toPrecision(1))} m`;
    font(24);
    const w = Math.max(long, c.measureText(text).width) + 2 * pad;
    panel(width - pad - w, bottom - 66, w, 66);
    c.fillStyle = '#191919';
    c.textAlign = 'center';
    c.fillText(text, width - pad - w / 2, bottom - 44);
    c.textAlign = 'left';
    c.strokeStyle = '#191919';
    c.lineWidth = 4;
    c.lineCap = 'butt';
    const x = width - pad - w / 2 - long / 2,
      y = bottom - 16;
    c.beginPath();
    c.moveTo(x, y - 9);
    c.lineTo(x, y);
    c.lineTo(x + long, y);
    c.lineTo(x + long, y - 9);
    c.stroke();
  }
  return canvas;
}
