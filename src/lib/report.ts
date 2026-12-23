import { CHECKS, unevenness, wearName, type TestNotes } from './conditions';
import { clock, day, duration, unit, value } from './format';
import { pathLengthOf, projector, type LatLon } from './gps';
import { GROUPS, MEASURES, show } from './measures';
import { color, dashed } from './palette';
import type { DeviceResult } from './results';
import type { Route } from './route';
import { chartData, gapLimit, timeBounds } from './series';
import { CHANNEL_INFO, type Channel, type Track } from './types';
import { marksOf } from './usage';

type Point = [x: number, y: number];
export interface Circle { at: Point; radius: number }

export interface ReportOptions {
  title: string;
  map: boolean;
  /** Metres to hide around every start and finish; 0 hides nothing. */
  hide: number;
  heart: boolean;
  date: boolean;
  note: boolean;
}

const esc = (s: string) => s.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);
const near = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/**
 * Areas covering at least `hide` metres around every place. Each is moved at random, since the middle of
 * a circle can be worked out from where the tracks stop, and would otherwise be the front door.
 */
export function hiddenAreas(places: Point[], hide: number, random = Math.random): Circle[] {
  if (!hide) return [];
  const out: Circle[] = [];
  for (const p of places) {
    if (out.some((c) => near(c.at, p) + hide <= c.radius)) continue;
    const angle = random() * 2 * Math.PI, shift = hide * (0.2 + 0.6 * random());
    out.push({ at: [p[0] + shift * Math.cos(angle), p[1] + shift * Math.sin(angle)], radius: hide * 1.8 });
  }
  return out;
}

/** Lines cut wherever they touch a hidden area. */
export function outside(lines: Point[][], areas: Circle[]): Point[][] {
  const touches = (a: Point, b: Point) => areas.some(({ at, radius }) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], size = dx * dx + dy * dy;
    const k = size ? Math.min(1, Math.max(0, ((at[0] - a[0]) * dx + (at[1] - a[1]) * dy) / size)) : 0;
    return near(at, [a[0] + k * dx, a[1] + k * dy]) <= radius;
  });
  const out: Point[][] = [];
  for (const line of lines) {
    let run: Point[] = [];
    const close = () => { if (run.length > 1) out.push(run); run = []; };
    for (const p of line) {
      if (touches(p, p)) { close(); continue; }
      if (run.length && touches(run[run.length - 1], p)) close();
      run.push(p);
    }
    close();
  }
  return out;
}

/** Points every few metres, so cutting a long straight does not remove all of it. */
function dense(line: Point[]): Point[] {
  return line.flatMap((p, i) => {
    const next = line[i + 1];
    if (!next) return [p];
    const n = Math.min(2000, Math.ceil(near(p, next) / 10)) || 1;
    return Array.from({ length: n }, (_, k): Point => [p[0] + ((next[0] - p[0]) * k) / n, p[1] + ((next[1] - p[1]) * k) / n]);
  });
}

function trackLines(track: Track, project: (p: LatLon) => Point): Point[][] {
  const limit = gapLimit(track.time), out: Point[][] = [];
  let last = -Infinity;
  track.positions.forEach((p, i) => {
    if (!p) return;
    if (track.time[i] - last > limit) out.push([]);
    out[out.length - 1].push(project(p));
    last = track.time[i];
  });
  return out;
}

const stroke = (t: Track) => `stroke="${color(t.slot, 'light')}"${dashed(t.slot) ? ' stroke-dasharray="6 4"' : ''}`;

/** The tracks on an empty background, or null when nothing is left to show. No coordinates are included. */
export function mapSvg(tracks: Track[], route: Route | null, hide: number, random = Math.random): string | null {
  const first = tracks.map((t) => t.positions.find(Boolean)).find(Boolean);
  if (!first) return null;
  const project = projector(first);
  const drawn = tracks.map((track) => ({ track, lines: trackLines(track, project) })).filter((d) => d.lines.length);
  const path = route ? route.points.map(project) : [];
  const ends = (line: Point[]) => (line.length ? [line[0], line[line.length - 1]] : []);
  const areas = hiddenAreas([...drawn.flatMap((d) => ends(d.lines.flat())), ...ends(path)], hide, random);
  const shown = drawn.map((d) => ({ track: d.track, lines: outside(d.lines, areas) }));
  const known = outside(path.length > 1 ? [dense(path)] : [], areas);
  const all = [...shown.flatMap((s) => s.lines), ...known].flat();
  if (!all.length || !shown.some((s) => s.lines.length)) return null;
  let [west, south, east, north] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of all) { west = Math.min(west, x); east = Math.max(east, x); south = Math.min(south, y); north = Math.max(north, y); }
  const W = 900, pad = 20, wide = Math.max(east - west, 50), tall = Math.max(north - south, 50);
  const scale = Math.min((W - 2 * pad) / wide, 600 / tall), H = tall * scale + 2 * pad + 26;
  const left = (W - wide * scale) / 2;
  const d = (lines: Point[][]) => lines.map((l) => `M${l.map(([x, y]) => `${(left + (x - west) * scale).toFixed(1)} ${(pad + (north - y) * scale).toFixed(1)}`).join('L')}`).join('');
  const bar = [5000, 2000, 1000, 500, 200, 100, 50, 20, 10].find((m) => m * scale < W / 4) ?? 10;
  return `<svg viewBox="0 0 ${W} ${H.toFixed(0)}" role="img" aria-label="Recorded tracks">${
    known.length ? `<path d="${d(known)}" stroke="#191919" stroke-width="5" opacity=".18"/>` : ''}${
    shown.map((s) => `<path d="${d(s.lines)}" ${stroke(s.track)} stroke-width="1.8"/>`).join('')
  }<path d="M${pad} ${(H - 12).toFixed(0)}h${(bar * scale).toFixed(1)}" stroke="#191919" stroke-width="2"/><text x="${(pad + bar * scale + 8).toFixed(0)}" y="${(H - 8).toFixed(0)}">${bar >= 1000 ? `${bar / 1000} km` : `${bar} m`}, north is up</text></svg>`;
}

function steps(low: number, high: number): number[] {
  const rough = (high - low) / 4 || 1, size = 10 ** Math.floor(Math.log10(rough));
  const step = size * ([1, 2, 5, 10].find((k) => k * size >= rough) ?? 10);
  const out: number[] = [];
  for (let v = Math.ceil(low / step) * step; v <= high + step / 1e6; v += step) out.push(Number(v.toFixed(6)));
  return out;
}

/** Keeps the lowest and highest value of every pixel, so peaks survive. */
export function chartSvg(tracks: Track[], channel: Channel, smoothing: number, pace: boolean): string {
  const able = tracks.filter((t) => t.channels[channel]);
  const [time, ...lines] = chartData(able, channel, smoothing);
  const [from, to] = timeBounds(tracks);
  const W = 900, H = 230, left = 52, right = 8, top = 8, bottom = 24;
  let low = Infinity, high = -Infinity;
  for (const line of lines) for (const v of line) if (v !== null && v !== undefined) { low = Math.min(low, v); high = Math.max(high, v); }
  if (high - low < 1) { low -= 0.5; high += 0.5; }
  const px = (t: number) => left + ((t - from) / (to - from)) * (W - left - right);
  const py = (v: number) => H - bottom - ((v - low) / (high - low)) * (H - top - bottom);
  const paths = lines.map((line, n) => {
    let d = '', pen = false, column = -1, kept: { x: number; v: number }[] = [];
    const flush = () => {
      if (!kept.length) return;
      const lowest = kept.reduce((a, b) => (b.v < a.v ? b : a)), highest = kept.reduce((a, b) => (b.v > a.v ? b : a));
      for (const p of lowest === highest ? [lowest] : lowest.x < highest.x ? [lowest, highest] : [highest, lowest]) {
        d += `${pen ? 'L' : 'M'}${p.x.toFixed(1)} ${py(p.v).toFixed(1)}`; pen = true;
      }
      kept = [];
    };
    line.forEach((v, i) => {
      if (v === undefined) return;
      if (v === null) { flush(); pen = false; return; }
      const x = px(time[i]);
      if (Math.floor(x) !== column) { flush(); column = Math.floor(x); }
      kept.push({ x, v });
    });
    flush();
    return `<path d="${d}" ${stroke(able[n])} stroke-width="1.4"/>`;
  });
  const minutes = [1, 2, 5, 10, 15, 30, 60, 120, 240].find((m) => (to - from) / 60 / m <= 8) ?? 480;
  const marks = Array.from({ length: Math.floor((to - from) / 60 / minutes) + 1 }, (_, i) => i * minutes * 60);
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(CHANNEL_INFO[channel].label)} over time">${
    steps(low, high).map((v) => `<path d="M${left} ${py(v).toFixed(1)}H${W - right}" stroke="#e7e7e7"/><text x="${left - 7}" y="${(py(v) + 4).toFixed(1)}" text-anchor="end">${esc(channel === 'speed' && pace ? value(channel, v, true) : String(v))}</text>`).join('')}${
    marks.map((s) => `<text x="${px(from + s).toFixed(1)}" y="${H - 6}" text-anchor="${s ? 'middle' : 'start'}">${duration(s, false)}</text>`).join('')}${paths.join('')}</svg>`;
}

const STYLE = `body{font:15px/1.5 system-ui,sans-serif;color:#191919;background:#fff;max-width:960px;margin:0 auto;padding:28px 20px}h1{font-size:26px;margin:0}h2{font-size:18px;margin:30px 0 8px}p{margin:6px 0}
.m{color:#5f6563;font-size:13px}.k{display:flex;flex-wrap:wrap;gap:4px 20px;margin:12px 0;padding:0;list-style:none}.k svg{width:24px;height:8px;vertical-align:middle;margin-right:6px}
svg{display:block;width:100%;height:auto}.k svg{display:inline-block}path{fill:none;stroke-linejoin:round}text{font-size:12px;fill:#5f6563}.s{overflow-x:auto}table{border-collapse:collapse;width:100%;font-size:14px;font-variant-numeric:tabular-nums}
th,td{padding:7px 8px;text-align:right;border-top:1px solid #dde2e0;vertical-align:top}th:first-child{text-align:left;font-weight:500}thead th{border:0}.t td,.t th{text-align:left}.g th{font-weight:700;padding-top:14px}
.w{background:#fdf3dd;border-radius:8px;padding:8px 10px}section{break-inside:avoid}@media print{body{padding:0}}`;

const CHARTS: Channel[] = ['heartRate', 'speed', 'power', 'elevation'];

/** One page that needs nothing else: no scripts, no outside requests, and no original recordings. */
export function buildReport(
  { tracks, results, route, notes, smoothing, pace }: { tracks: Track[]; results: DeviceResult[]; route: Route | null; notes: TestNotes; smoothing: number; pace: boolean },
  options: ReportOptions, random = Math.random,
): string {
  const [from, to] = timeBounds(tracks);
  const measures = MEASURES.filter((m) => (options.heart || m.group !== 'heart') && results.some((r) => m.of(r) !== null));
  const channels = CHARTS.filter((c) => (options.heart || c !== 'heartRate') && tracks.some((t) => t.channels[c]));
  const map = options.map ? mapSvg(tracks, route, options.hide, random) : null;
  const uneven = unevenness(tracks);
  const heads = tracks.map((t) => `<th scope="col">${esc(t.name)}</th>`).join('');
  const row = (label: string, cells: string[]) => (cells.some(Boolean) ? `<tr><th scope="row">${label}</th>${cells.map((c) => `<td>${esc(c) || '–'}</td>`).join('')}</tr>` : '');
  const about = [duration(to - from), options.date && `${day(from)}, ${clock(from)}`, route && `${(pathLengthOf(route.points) / 1000).toFixed(1)} km known route`].filter(Boolean).join(' · ');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>${esc(options.title)}</title><style>${STYLE}</style></head><body>
<h1>${esc(options.title)}</h1><p class="m">${about}</p>
<ul class="k">${tracks.map((t) => `<li><svg viewBox="0 0 24 8"><path d="M0 4h24" ${stroke(t)} stroke-width="4"/></svg>${esc(t.name)}</li>`).join('')}</ul>
${map ? `<section><h2>Tracks</h2>${map}<p class="m">${route ? 'The grey band is the known route. ' : ''}${options.hide ? `Areas around each start and finish are hidden, by at least ${options.hide} m.` : ''}</p></section>` : options.map && tracks.some((t) => t.positions.some(Boolean)) ? '<section><h2>Tracks</h2><p class="m">The whole track lies in the hidden area around its start and finish.</p></section>' : ''}
<section><h2>Results</h2>${measures.length ? `<div class="s"><table><thead><tr><th scope="col">Measure</th>${heads}</tr></thead><tbody>${
    measures.map((m, i) => `${i && measures[i - 1].group === m.group ? '' : `<tr class="g"><th colspan="${tracks.length + 1}">${GROUPS[m.group]}</th></tr>`}<tr><th scope="row">${esc(m.label)} <span class="m">${esc(m.hint)}, ${m.higherIsBetter ? 'higher' : 'lower'} is better</span></th>${results.map((r) => `<td>${show(m, m.of(r))}</td>`).join('')}</tr>`).join('')
  }</tbody></table></div>` : '<p>Nothing was measured. GPS results need a known route, and heart rate and pace need a reference.</p>'}<p class="m">One workout. Small differences mean little until they repeat.</p></section>
<section><h2>Test conditions</h2><div class="s"><table class="t"><thead><tr><th></th>${heads}</tr></thead><tbody>${
    row('Worn on', tracks.map((t) => (t.wear ? wearName(t.wear) : '')))}${row('Device', tracks.map((t) => t.model.trim() || t.device || ''))}${row('GPS mode', tracks.map((t) => t.mode.trim()))}${row('Software', tracks.map((t) => t.firmware ?? ''))}${row('What was on', tracks.map((t) => marksOf(t).join(', ')))
  }</tbody></table></div>${uneven.map((u) => `<p class="w">${esc(u)}</p>`).join('')}${notes.checks.length ? `<ul>${notes.checks.map((c) => `<li>${esc(CHECKS[c])}</li>`).join('')}</ul>` : ''}${options.note && notes.note.trim() ? `<p>${esc(notes.note.trim()).replace(/\n/g, '<br>')}</p>` : ''}</section>
${channels.map((c) => `<section><h2>${esc(CHANNEL_INFO[c].label)} <span class="m">${unit(c, pace)}${smoothing ? `, ${smoothing} s average` : ''}</span></h2>${chartSvg(tracks, c, smoothing, pace)}</section>`).join('\n')}
<p class="m">Made with <a href="https://usainzg.github.io/u-analyzer/">u-analyzer</a>.</p></body></html>`;
}
