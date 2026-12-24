// CSV files, chart images and downloads.
import { CHANNEL_INFO, CHANNELS, type Track } from '../shared/types';

/** Quote when needed, and stop spreadsheets from running a name such as "=..." as a formula. */
function cell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** One row per second and one column per device and metric. Raw values with time shifts applied; no positions. */
export function toCsv(tracks: Track[], [from, to]: [number, number], origin: number): string {
  const columns = tracks.flatMap((t) =>
    CHANNELS.filter((c) => t.channels[c]).map((c) => {
      const values = new Map<number, number>();
      t.channels[c]!.forEach((v, i) => {
        if (v !== null) values.set(t.time[i] + t.offset, v);
      });
      return { title: `${t.name} ${CHANNEL_INFO[c].label} (${CHANNEL_INFO[c].unit})`, values };
    }),
  );
  const times = new Set<number>();
  for (const { values } of columns) for (const t of values.keys()) if (t >= from && t <= to) times.add(t);
  const rows = [...times]
    .sort((a, b) => a - b)
    .map((t) =>
      [
        new Date(t * 1000).toISOString().replace('.000', ''),
        t - origin,
        ...columns.map(({ values }) => (values.has(t) ? +values.get(t)!.toFixed(3) : '')),
      ].join(','),
    );
  return (
    [['Time (UTC)', 'Elapsed (s)', ...columns.map((c) => cell(c.title))].join(','), ...rows].join('\r\n') +
    '\r\n'
  );
}

export const safeFileName = (name: string) =>
  name
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-')
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .slice(0, 100) || 'workout';

export function download(data: Blob, fileName: string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(data);
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}

export interface PictureLine {
  name: string;
  color: string;
  dashed: boolean;
}

/** Draw a chart with its title and legend, so the picture makes sense on its own. */
export function chartPicture(
  plot: HTMLCanvasElement,
  cssWidth: number,
  title: string,
  lines: PictureLine[],
  dark: boolean,
): Promise<Blob | null> {
  const ratio = plot.width / cssWidth,
    pad = 16;
  const ink = dark ? '#efefef' : '#191919',
    muted = dark ? '#9c9c9c' : '#666666';
  const canvas = document.createElement('canvas');
  const c = canvas.getContext('2d')!;
  const font = '13px system-ui, sans-serif';
  c.font = font;
  let x = pad,
    y = 54;
  const placed = lines.map((l) => {
    const width = 26 + c.measureText(l.name).width + 18;
    if (x > pad && x + width > cssWidth + pad) {
      x = pad;
      y += 20;
    }
    const at = { ...l, x, y };
    x += width;
    return at;
  });
  const top = lines.length ? y + 16 : 44;
  canvas.width = Math.round((cssWidth + pad * 2) * ratio);
  canvas.height = Math.round((top + pad) * ratio) + plot.height;
  c.scale(ratio, ratio);
  c.fillStyle = dark ? '#191919' : '#ffffff';
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.textBaseline = 'middle';
  c.fillStyle = ink;
  c.font = '600 17px system-ui, sans-serif';
  c.fillText(title, pad, 26);
  c.font = font;
  for (const l of placed) {
    c.strokeStyle = l.color;
    c.lineWidth = 4;
    c.setLineDash(l.dashed ? [5, 3] : []);
    c.beginPath();
    c.moveTo(l.x, l.y);
    c.lineTo(l.x + 18, l.y);
    c.stroke();
    c.fillStyle = muted;
    c.fillText(l.name, l.x + 26, l.y);
  }
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.drawImage(plot, Math.round(pad * ratio), Math.round(top * ratio));
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
}
