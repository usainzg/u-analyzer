import { describe, expect, it } from 'vitest';
import type { Workout } from '../src/lib/duel';
import { bestOf, MEASURES } from '../src/lib/measures';
import type { DeviceResult } from '../src/lib/results';
import { batteryLives, buildReview, companions, reviewable, rivalsOf, summary } from '../src/lib/review';

const measure = (key: string) => MEASURES.find((m) => m.key === key)!;
const r = (model: string, median: number, extra: Partial<DeviceResult> = {}): DeviceResult => ({
  file: 0, model, mode: '', places: { all: { median, p95: 5, lost: 0 } }, firmware: null, claimed: null, route: null, elevation: null, heart: null, battery: null, ...extra,
});
const w = (n: number, scores: DeviceResult[]): Workout => ({ id: String(n), name: `Secret street ${n}`, start: 1.8e9 + n * 86400, route: { name: 'Home loop', points: [[45.123, 5.456], [45.2, 5.5]] }, scores });
const use = (perHour: number, hours: number) => ({ start: 100, end: 100 - perHour * hours, hours, perHour, margin: 1 / hours, fullHours: 100 / perHour, typed: true });
const six = [[2, 4], [3, 4.5], [2.5, 4], [3, 5.2], [2, 3.8], [2.2, 3.9]].map(([a, b], i) => w(i, [r('A', a, { firmware: '1.2' }), r('B', b)]));
const options = { title: 'A review', model: 'A', others: ['B'], conclusion: '' };

describe('the review page', () => {
  it('sums up wins and losses from the point of view of the device', () => {
    const [good] = rivalsOf(six, 'A', ['B']), [bad] = rivalsOf(six, 'B', ['A']);
    expect(summary(good)).toEqual({ better: ['GPS: typical error'], worse: [], even: ['GPS: 95% within', 'GPS: no signal'], early: [] });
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
  it('escapes everything typed in', () => {
    const bad = '<img src=x onerror=alert(1)>';
    const page = buildReview([w(1, [r(bad, 1, { mode: bad, firmware: bad, battery: use(5, 2) }), r(`${bad}2`, 2)])], { title: bad, model: bad, others: [`${bad}2`], conclusion: `${bad}\nnext` });
    expect(page).not.toMatch(/<img|<script/);
    expect(page).toContain('<br>next');
    expect(page.match(/https?:\/\/[^"<\s]+/g)).toEqual(['https://usainzg.github.io/u-analyzer/']);
  });
  it('adds up battery use by mode, with flat workouts and the newest claim', () => {
    const lives = batteryLives([
      w(1, [r('A', 1, { mode: 'All', battery: use(4, 2), batteryClaim: 30 })]), w(3, [r('a', 1, { mode: 'all', batteryFlat: 2, batteryClaim: 40 })]),
      w(2, [r('A', 1, { mode: 'GPS', battery: use(2, 5) })]), w(4, [r('B', 1, { batteryFlat: 1 })]),
    ], ['A', 'B']);
    expect(lives.map((l) => [l.mode.toLowerCase(), l.life, l.hours, l.workouts, l.claim])).toEqual([['all', 50, 4, 2, 40], ['gps', 50, 5, 1, null]]);
  });
  it('offers the most tested device, and first those worn with it', () => {
    const all = [w(1, [r('A', 1), r('C', 1)]), w(2, [r('A', 1), r('C', 1)]), w(3, [r('B', 1)]), w(4, [r('A', 1)])];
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
