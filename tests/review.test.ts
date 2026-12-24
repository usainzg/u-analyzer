import { describe, expect, it } from 'vitest';
import { ENOUGH, type Workout } from '../src/lib/comparing/duel';
import { bestOf, MEASURES } from '../src/lib/measuring/measures';
import type { DeviceResult } from '../src/lib/measuring/results';
import { addConclusions, loadConclusions, saveConclusions } from '../src/lib/sharing/conclusions';
import {
  batteryLives,
  buildReview,
  chartable,
  companions,
  evidence,
  reviewable,
  rivalsOf,
  stillToTest,
  summary,
} from '../src/lib/sharing/review';

const measure = (key: string) => MEASURES.find((m) => m.key === key)!;
const r = (model: string, median: number, extra: Partial<DeviceResult> = {}): DeviceResult => ({
  file: 0,
  model,
  mode: '',
  places: { all: { median, p95: 5, lost: 0 } },
  firmware: null,
  claimed: null,
  route: null,
  elevation: null,
  heart: null,
  battery: null,
  ...extra,
});
const w = (n: number, scores: DeviceResult[]): Workout => ({
  id: String(n),
  name: `Secret street ${n}`,
  start: 1.8e9 + n * 86400,
  route: {
    name: 'Home loop',
    points: [
      [45.123, 5.456],
      [45.2, 5.5],
    ],
  },
  scores,
});
const use = (perHour: number, hours: number) => ({
  start: 100,
  end: 100 - perHour * hours,
  hours,
  perHour,
  margin: 1 / hours,
  fullHours: 100 / perHour,
  typed: true,
});
const six = [
  [2, 4],
  [3, 4.5],
  [2.5, 4],
  [3, 5.2],
  [2, 3.8],
  [2.2, 3.9],
].map(([a, b], i) => w(i, [r('A', a, { firmware: '1.2' }), r('B', b)]));
const options = { title: 'A review', model: 'A', others: ['B'], conclusion: '' };

describe('the review page', () => {
  it('sums up wins and losses from the point of view of the device', () => {
    const [good] = rivalsOf(six, 'A', ['B']),
      [bad] = rivalsOf(six, 'B', ['A']);
    expect(summary(good)).toEqual({
      better: ['GPS: typical error'],
      worse: [],
      even: ['GPS: 95% within', 'GPS: no signal'],
      early: [],
    });
    expect(summary(bad).worse).toEqual(['GPS: typical error']);
    expect(summary(rivalsOf(six.slice(0, 2), 'A', ['B'])[0]).early).toContain('GPS: typical error');
    expect(buildReview(six, options)).toContain('<b>Clearly better:</b> GPS: typical error');
  });
  it('gives nothing away about where and when', () => {
    const page = buildReview(six, options);
    expect(page).not.toMatch(/Secret|Home loop|45\.1|5\.45|20[23]\d/);
    expect(page).toContain('tested in 6 workouts');
    expect(page).toContain('1.2');
  });
  it('shows every shared workout, oldest first, without saying when', () => {
    const mixed = [w(5, [r('A', 3), r('B', 1)]), w(1, [r('A', 2), r('B', 4)]), w(3, [r('A', 9)])];
    expect(evidence(mixed, ['A', 'B'], measure('error'))).toEqual([
      [2, 4],
      [3, 1],
    ]);
    expect(chartable(mixed.slice(1), ['A', 'B'])).toEqual([]);
    const page = buildReview(six, { ...options, chart: 'error' });
    expect(page.match(/<title>[AB], workout/g)).toHaveLength(12);
    expect(page).not.toMatch(/Secret|Home loop|45\.1|5\.45|20[23]\d|NaN|Infinity/);
    expect(buildReview(six, options)).not.toContain('in every workout');
    // All values the same must still give a scale.
    expect(
      buildReview([w(1, [r('A', 0), r('B', 0)]), w(2, [r('A', 0), r('B', 0)])], {
        ...options,
        chart: 'error',
      }),
    ).not.toMatch(/NaN|Infinity/);
  });
  it('says what is still missing, and stops when it is done', () => {
    const early = stillToTest(six.slice(0, 2), 'A', ['B']);
    expect(early[0]).toContain(`together ${ENOUGH - 2} more times`);
    expect(early.join()).toMatch(
      /2 of their 2 workouts together.*No battery result for A and B.*GPS mode is missing/,
    );
    expect(early.join()).not.toContain('known route');
    const full = (model: string, on: 'left' | 'right', rate: number): DeviceResult =>
      r(model, 2, {
        mode: 'All',
        wear: { on, spot: null },
        battery: use(rate, 4),
        batteryClaim: 40,
        places: {
          all: { median: 2, p95: 5, lost: 0 },
          open: { median: 2, p95: 5, lost: 0 },
          trees: { median: 2, p95: 5, lost: 0 },
          city: { median: 2, p95: 5, lost: 0 },
        },
      });
    const done = Array.from({ length: 6 }, (_, i) =>
      w(i, [full('A', i % 2 ? 'left' : 'right', 3), full('B', i % 2 ? 'right' : 'left', 6)]),
    );
    expect(stillToTest(done, 'A', ['B'])).toEqual([]);
    const oneSided = done.map((x) => ({ ...x, scores: [full('A', 'left', 3), full('B', 'right', 6)] }));
    expect(stillToTest(oneSided, 'A', ['B'])).toEqual([
      'Swap places next time: A on the right wrist, B on the left wrist. They have not traded places evenly.',
    ]);
  });
  it('restores conclusions without replacing any written here', () => {
    saveConclusions({ A: 'mine', B: '' });
    addConclusions({ A: 'older', B: 'theirs' });
    expect(loadConclusions()).toEqual({ A: 'mine', B: 'theirs' });
  });
  it('escapes everything typed in', () => {
    const bad = '<img src=x onerror=alert(1)>';
    const page = buildReview(
      [w(1, [r(bad, 1, { mode: bad, firmware: bad, battery: use(5, 2) }), r(`${bad}2`, 2)])],
      { title: bad, model: bad, others: [`${bad}2`], conclusion: `${bad}\nnext` },
    );
    expect(page).not.toMatch(/<img|<script/);
    expect(page).toContain('<br>next');
    expect(page.match(/https?:\/\/[^"<\s]+/g)).toEqual(['https://usainzg.github.io/u-analyzer/']);
  });
  it('adds up battery use by mode, with flat workouts and the newest claim', () => {
    const lives = batteryLives(
      [
        w(1, [r('A', 1, { mode: 'All', battery: use(4, 2), batteryClaim: 30 })]),
        w(3, [r('a', 1, { mode: 'all', batteryFlat: 2, batteryClaim: 40 })]),
        w(2, [r('A', 1, { mode: 'GPS', battery: use(2, 5) })]),
        w(4, [r('B', 1, { batteryFlat: 1 })]),
      ],
      ['A', 'B'],
    );
    expect(lives.map((l) => [l.mode.toLowerCase(), l.life, l.hours, l.workouts, l.claim])).toEqual([
      ['all', 50, 4, 2, 40],
      ['gps', 50, 5, 1, null],
    ]);
  });
  it('offers the most tested device, and first those worn with it', () => {
    const all = [
      w(1, [r('A', 1), r('C', 1)]),
      w(2, [r('A', 1), r('C', 1)]),
      w(3, [r('B', 1)]),
      w(4, [r('A', 1)]),
    ];
    expect(reviewable(all)[0]).toBe('A');
    expect(companions(all, 'A')).toEqual(['C', 'B']);
    expect(buildReview(all, { ...options, others: [] })).not.toContain('In short');
  });
});

describe('the best value in a row', () => {
  it('follows what is shown, in the right direction', () => {
    expect(bestOf(measure('error'), [2.04, null, 1.96, 3])).toEqual([0, 2]);
    expect(bestOf(measure('score'), [80, 90])).toEqual([1]);
    expect(bestOf(measure('error'), [2.01, 2.02])).toEqual([]);
    expect(bestOf(measure('error'), [2, null])).toEqual([]);
  });
});
