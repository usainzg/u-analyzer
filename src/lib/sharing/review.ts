// Builds the review page about one device, and the list of what is still to test.
import { batteryVerdict, pool, project, type BatteryResult } from '../measuring/battery';
import { fairness, listed, lopsided, nextPlaces, wearName } from '../measuring/conditions';
import { duel, sidesOf, ENOUGH, valueOf, type Duel, type Side, type Workout } from '../comparing/duel';
import { signedValue } from '../shared/format';
import { deviceKey, GROUPS, MEASURES, show, type Measure } from '../measuring/measures';
import { color } from '../shared/palette';
import { esc, STYLE } from './report';
import { SURROUNDINGS, type Surroundings } from '../gps/sections';

export const nameOf = (m: Measure) =>
  m.label.startsWith(GROUPS[m.group]) ? m.label : `${GROUPS[m.group]}: ${m.label.toLowerCase()}`;

export interface Rival {
  model: string;
  rows: { m: Measure; d: Duel }[];
}

/** One device against each of the others, only on what each pair has in common. */
export function rivalsOf(workouts: Workout[], model: string, others: string[]): Rival[] {
  const side = (m: string): Side => ({ model: m, mode: null });
  return others.map((o) => ({
    model: o,
    rows: MEASURES.flatMap((m) => {
      const d = duel(workouts, side(model), side(o), m);
      return d ? [{ m, d }] : [];
    }),
  }));
}

export interface BatteryLife {
  model: string;
  mode: string;
  workouts: number;
  hours: number;
  life: number;
  low: number;
  high: number | null;
  claim: number | null;
}

/** Battery life of each device in each GPS mode, over every workout. The newest claim typed in counts. */
export function batteryLives(workouts: Workout[], models: string[]): BatteryLife[] {
  const found = new Map<
    string,
    { model: string; mode: string; used: Pick<BatteryResult, 'perHour' | 'hours'>[]; claim: number | null }
  >();
  for (const r of [...workouts].sort((a, b) => b.start - a.start).flatMap((w) => w.scores)) {
    const key = deviceKey(r),
      entry = found.get(key) ?? { model: r.model, mode: r.mode, used: [], claim: null };
    if (r.battery) entry.used.push(r.battery);
    // A workout too short to see a drop still counts, as nothing used.
    else if (r.batteryFlat) entry.used.push({ perHour: 0, hours: r.batteryFlat });
    entry.claim ??= r.batteryClaim ?? null;
    found.set(key, entry);
  }
  return models.flatMap((model) =>
    [...found.values()]
      .filter((e) => e.model.toLowerCase() === model.toLowerCase() && e.used.some((u) => u.perHour > 0))
      .map(({ mode, used, claim }) => {
        const all = pool(used),
          { hours: life, low, high } = project(all);
        return { model, mode, workouts: used.length, hours: all.hours, life, low, high, claim };
      }),
  );
}

/** What the comparison with one rival comes down to. */
export function summary({ rows }: Rival) {
  const names = (v: Duel['verdict']) => rows.filter(({ d }) => d.verdict === v).map(({ m }) => nameOf(m));
  return { better: names('a'), worse: names('b'), even: names('even'), early: names('early') };
}

const times = (n: number, by: Duel['by']) =>
  `${n} ${by === 'workout' ? 'workout' : 'route'}${n === 1 ? '' : 's'}`;
const distinct = (v: (string | null)[]) =>
  [...new Set(v.filter(Boolean) as string[])]
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    .join(', ');

export interface ReviewOptions {
  title: string;
  model: string;
  others: string[];
  /** The reviewer's own words. */ conclusion: string;
  /** Measure shown for every workout, by its key, or none. */ chart?: string;
}

/** Each workout's value for every device, oldest first. Workouts with fewer than two of them compare nothing. */
export function evidence(workouts: Workout[], models: string[], m: Measure): (number | null)[][] {
  return [...workouts]
    .sort((a, b) => a.start - b.start)
    .map((w) => models.map((model) => valueOf(w, { model, mode: null }, m)))
    .filter((row) => row.filter((v) => v !== null).length > 1);
}

/** Measures that at least two workouts compare, so a chart says something. */
export const chartable = (workouts: Workout[], models: string[]) =>
  MEASURES.filter((m) => evidence(workouts, models, m).length > 1);

/** Shapes as well as colours, for readers who cannot tell the colours apart. */
const mark = (i: number, x: number, y: number) => {
  const [a, b] = [x.toFixed(1), y.toFixed(1)],
    fill = `style="fill:${color(i, 'light')}" stroke="#fff" stroke-width="1.5"`;
  return [
    `<circle cx="${a}" cy="${b}" r="5.5" ${fill}/>`,
    `<path d="M${a} ${b}m-5-5h10v10h-10z" ${fill}/>`,
    `<path d="M${a} ${b}m0-6.5l6.5 11.5h-13z" ${fill}/>`,
    `<path d="M${a} ${b}m0-7l7 7-7 7-7-7z" ${fill}/>`,
  ][i % 4];
};

function evidenceChart(workouts: Workout[], models: string[], m: Measure): string {
  const rows = evidence(workouts, models, m),
    W = 900,
    H = 260,
    left = 52,
    right = 12,
    top = 12,
    bottom = 40;
  const all = rows.flat().filter((v): v is number => v !== null);
  // Scores sit near their top, where a scale from zero would hide the differences. Errors are read from zero.
  const least = m.higherIsBetter ? Math.min(...all) : 0,
    most = Math.max(...all, least + 10 ** -m.digits);
  const rough = (most - least) / 4,
    size = 10 ** Math.floor(Math.log10(rough)),
    step = size * [1, 2, 5, 10].find((k) => k * size >= rough)!;
  const low = Math.floor(least / step) * step,
    high = Math.ceil(most / step - 1e-9) * step;
  const px = (i: number) => left + ((i + 0.5) / rows.length) * (W - left - right),
    py = (v: number) => H - bottom - ((v - low) / (high - low)) * (H - top - bottom);
  const lines = Array.from({ length: Math.round((high - low) / step) + 1 }, (_, i) =>
    Number((low + i * step).toFixed(6)),
  );
  const every = Math.ceil(rows.length / 25),
    apart = Math.min(9, (W - left - right) / rows.length / (models.length + 1));
  return `<ul class="k">${models.map((name, i) => `<li><svg viewBox="0 0 24 16" style="height:16px">${mark(i, 12, 8)}</svg>${esc(name)}</li>`).join('')}</ul>
<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(nameOf(m))} in each workout">${lines
    .map(
      (v) =>
        `<path d="M${left} ${py(v).toFixed(1)}H${W - right}" stroke="#e7e7e7"/><text x="${left - 7}" y="${(py(v) + 4).toFixed(1)}" text-anchor="end">${v}</text>`,
    )
    .join('')}${rows
    .map(
      (row, w) =>
        `${w % every ? '' : `<text x="${px(w).toFixed(1)}" y="${H - bottom + 17}" text-anchor="middle">${w + 1}</text>`}${row.map((v, i) => (v === null ? '' : `<g><title>${esc(models[i])}, workout ${w + 1}: ${show(m, v)}</title>${mark(i, px(w) + (i - (models.length - 1) / 2) * apart, py(v))}</g>`)).join('')}`,
    )
    .join(
      '',
    )}<text x="${(left + W - right) / 2}" y="${H - 4}" text-anchor="middle">Workout, oldest first</text></svg>`;
}

/** What would make the comparisons firmer, most useful first. For the reviewer only, never on the page. */
export function stillToTest(workouts: Workout[], model: string, others: string[]): string[] {
  const out: string[] = [],
    times = (n: number) => (n === 1 ? 'once more' : `${n} more times`),
    side = (m: string): Side => ({ model: m, mode: null });
  for (const { model: other, rows } of rivalsOf(workouts, model, others)) {
    const f = fairness(workouts, side(model), side(other)),
      compared = Math.max(0, ...rows.filter(({ d }) => d.by === 'workout').map(({ d }) => d.pairs.length));
    if (compared < ENOUGH)
      out.push(
        `Wear ${model} and ${other} together ${times(ENOUGH - compared)}. A result is clear only after ${ENOUGH} workouts with both.`,
      );
    if (f.shared && !rows.some(({ m }) => m.key === 'error'))
      out.push(
        `Add a known route to a workout with ${model} and ${other}, in its GPS tab. Without one, their GPS accuracy cannot be compared.`,
      );
    if (lopsided(f)) {
      const [a, b] = nextPlaces(f, Math.abs(f.left - f.right) <= 1);
      out.push(
        `Swap places next time: ${model} on the ${wearName(a).toLowerCase()}, ${other} on the ${wearName(b).toLowerCase()}. They have not traded places evenly.`,
      );
    }
    if (f.unknown)
      out.push(
        `Say where ${model} and ${other} were worn in ${f.unknown} of their ${f.shared} ${f.shared === 1 ? 'workout' : 'workouts'} together, in the Conditions tab.`,
      );
    const missing = f.surroundings.length
      ? (['open', 'trees', 'city'] as Surroundings[]).filter((k) => !f.surroundings.includes(k))
      : [];
    if (missing.length)
      out.push(
        `No results for ${model} and ${other} together in: ${missing.map((k) => SURROUNDINGS[k].toLowerCase()).join(', ')}.`,
      );
  }
  const models = [model, ...others],
    lives = batteryLives(workouts, models);
  const dry = models.filter((m) => !lives.some((l) => l.model === m)),
    unclaimed = [...new Set(lives.filter((l) => !l.claim).map((l) => l.model))];
  if (dry.length)
    out.push(
      `No battery result for ${listed(dry)}. Note the level before and after a workout, and type both in its Battery tab.`,
    );
  if (unclaimed.length)
    out.push(
      `Type the battery life the maker promises for ${listed(unclaimed)}, in the Battery tab, to compare it with yours.`,
    );
  for (const other of others) {
    const [a, b] = [model, other].map((m) => lives.filter((l) => l.model === m));
    if (a.length !== 1 || b.length !== 1) continue;
    const v = batteryVerdict(
      [a[0], b[0]].map((l) => ({ perHour: 100 / l.life, margin: 100 / l.low - 100 / l.life })),
    );
    if (v && !v.clear && v.needed)
      out.push(
        `Battery life of ${model} and ${other} is too close to call. About ${v.needed} h of recording with each would settle a gap this size.`,
      );
  }
  const results = workouts.flatMap((w) => w.scores),
    noMode = models.filter((m) => results.some((r) => r.model.toLowerCase() === m.toLowerCase() && !r.mode));
  if (noMode.length)
    out.push(
      `The GPS mode is missing in some workouts with ${listed(noMode)}. Set it under "Device and GPS mode".`,
    );
  return out;
}

/** One page about a device over every workout. Names of workouts and routes, dates and places are left out. */
export function buildReview(
  workouts: Workout[],
  { title, model, others, conclusion, chart }: ReviewOptions,
): string {
  const models = [model, ...others],
    rivals = rivalsOf(workouts, model, others),
    lives = batteryLives(workouts, models);
  const results = models.map((m) =>
    workouts.flatMap((w) => w.scores).filter((r) => r.model.toLowerCase() === m.toLowerCase()),
  );
  const charted = chartable(workouts, models).find((m) => m.key === chart);
  const count = (m: string) =>
    workouts.filter((w) => w.scores.some((r) => r.model.toLowerCase() === m.toLowerCase())).length;
  const point = (label: string, names: string[]) =>
    names.length ? `<li><b>${label}</b> ${esc(names.join(', '))}</li>` : '';
  const short = rivals
    .map((r) => {
      const s = summary(r);
      return `<h3>Against ${esc(r.model)}</h3>${r.rows.length ? `<ul>${point('Clearly better:', s.better)}${point('Clearly worse:', s.worse)}${point('No clear difference:', s.even)}${point('Too early to say:', s.early)}</ul>` : '<p>No workout or known route in common that measures the same thing.</p>'}`;
    })
    .join('');
  const table = (r: Rival) =>
    `<section><h2>${esc(model)} and ${esc(r.model)}</h2><div class="s"><table><thead><tr><th scope="col">Measure</th><th scope="col">${esc(model)}</th><th scope="col">${esc(r.model)}</th><th scope="col">Difference<br><span class="m">95% range</span></th><th scope="col">Result</th></tr></thead><tbody>${r.rows
      .map(({ m, d }, i) => {
        const winner = d.verdict === 'a' ? model : d.verdict === 'b' ? r.model : null;
        const cell = (v: number, won: boolean) => `<td>${won ? `<b>${show(m, v)}</b>` : show(m, v)}</td>`;
        return `${i && r.rows[i - 1].m.group === m.group ? '' : `<tr class="g"><th colspan="5">${GROUPS[m.group]}</th></tr>`}<tr><th scope="row">${esc(m.label)} <span class="m">${esc(m.hint)}, ${m.higherIsBetter ? 'higher' : 'lower'} is better</span></th>${cell(d.a, d.verdict === 'a')}${cell(d.b, d.verdict === 'b')}<td>${signedValue(d.difference, m.digits)}${d.range ? `<br><span class="m">${signedValue(d.range[0], m.digits)} to ${signedValue(d.range[1], m.digits)}</span>` : ''}</td><td>${winner ? `<b>${esc(winner)}</b>` : d.verdict === 'even' ? 'No clear difference' : 'Too early'}<br><span class="m">${times(d.pairs.length, d.by)}${d.by === 'route' ? ', different days' : ''}</span></td></tr>`;
      })
      .join('')}</tbody></table></div></section>`;
  const share = (v: number, claim: number) => `${Math.round((v / claim) * 100)}%`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>${esc(title)}</title><style>${STYLE}</style></head><body>
<h1>${esc(title)}</h1><p class="m">${esc(model)}, tested in ${times(count(model), 'workout')}${others.length ? ` and compared with ${esc(others.join(', '))}` : ''}</p>
${conclusion.trim() ? `<section><h2>Conclusion</h2><p>${esc(conclusion.trim()).replace(/\n/g, '<br>')}</p></section>` : ''}
${rivals.length ? `<section><h2>In short</h2>${short}<p class="m">A difference is clear when it holds over at least ${ENOUGH} comparisons and its 95% range leaves out zero. With many measures, one can still look clear by luck.</p></section>` : ''}
${charted ? `<section><h2>${esc(nameOf(charted))} in every workout</h2>${evidenceChart(workouts, models, charted)}<p class="m">${esc(charted.label)}, ${esc(charted.hint)}. ${charted.higherIsBetter ? 'Higher' : 'Lower'} is better. Only workouts that measured at least two of these devices are shown.</p></section>` : ''}
${
  lives.length
    ? `<section><h2>Battery life</h2><div class="s"><table><thead><tr><th scope="col">Device</th><th scope="col">GPS mode</th><th scope="col">Full battery lasts</th><th scope="col">Maker says</th><th scope="col">Reached</th><th scope="col">Measured over</th></tr></thead><tbody>${lives
        .map(
          (b) =>
            `<tr><th scope="row">${esc(b.model)}</th><td>${esc(b.mode) || '–'}</td><td><b>about ${Math.round(b.life)} h</b><br><span class="m">${Math.round(b.low)} ${b.high === null ? 'or more' : `to ${Math.round(b.high)}`}</span></td><td>${b.claim ? `${b.claim} h` : '–'}</td><td>${b.claim ? `${share(b.life, b.claim)}<br><span class="m">${share(b.low, b.claim)} ${b.high === null ? 'or more' : `to ${share(b.high, b.claim)}`}</span>` : '–'}</td><td>${b.hours.toFixed(1)} h<br><span class="m">${times(b.workouts, 'workout')}</span></td></tr>`,
        )
        .join(
          '',
        )}</tbody></table></div><p class="m">Projected from the use while recording. The range comes from levels being whole percents. Different things may have been switched on in each workout.</p></section>`
    : ''
}
${rivals
  .filter((r) => r.rows.length)
  .map(table)
  .join('\n')}
<section><h2>What was tested</h2><div class="s"><table class="t"><thead><tr><th scope="col">Device</th><th scope="col">Workouts</th><th scope="col">GPS modes</th><th scope="col">Software</th></tr></thead><tbody>${models
    .map(
      (m, i) =>
        `<tr><th scope="row">${esc(m)}</th><td>${count(m)}</td><td>${esc(distinct(results[i].map((r) => r.mode))) || '–'}</td><td>${esc(distinct(results[i].map((r) => r.firmware))) || '–'}</td></tr>`,
    )
    .join(
      '',
    )}</tbody></table></div><p class="m">Averages cover only the workouts both devices recorded. Where they were never worn together, the same route on different days is compared instead, which is weaker evidence.</p></section>
<p class="m">Made with <a href="https://usainzg.github.io/u-analyzer/">u-analyzer</a>.</p></body></html>`;
}

/** Devices that can be reviewed, most tested first. */
export function reviewable(workouts: Workout[]): string[] {
  const times = new Map<string, number>();
  for (const w of workouts)
    for (const m of new Set(w.scores.map((r) => r.model.toLowerCase())))
      times.set(m, (times.get(m) ?? 0) + 1);
  return sidesOf(workouts)
    .filter((s) => s.mode === null)
    .map((s) => s.model)
    .sort((a, b) => times.get(b.toLowerCase())! - times.get(a.toLowerCase())!);
}

/** Other devices, those worn together with this one most often first. */
export function companions(workouts: Workout[], model: string): string[] {
  const has = (w: Workout, m: string) => w.scores.some((r) => r.model.toLowerCase() === m.toLowerCase());
  const together = (m: string) => workouts.filter((w) => has(w, model) && has(w, m)).length;
  return reviewable(workouts)
    .filter((m) => m !== model)
    .sort((a, b) => together(b) - together(a));
}
