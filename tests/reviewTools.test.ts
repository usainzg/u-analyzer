import { expect, it } from 'vitest';
import { apart, otherDay, toStart } from '../src/lib/timing/apart';
import { tableContent } from '../src/lib/sharing/copyTable';
import { kth } from '../src/lib/shared/numbers';
import type { Track } from '../src/lib/shared/types';

const track = (from: number, length: number, offset = 0) =>
  ({ time: [from, from + length], offset }) as Track;

it('finds recordings that share no time, and lines them up', () => {
  const a = track(1000, 3600, 5),
    late = track(4000, 3600),
    other = track(9_000_000, 3600);
  expect(apart([a, late])).toEqual([]);
  expect(apart([a, late, other])).toEqual([other]);
  const moved = { ...other, offset: toStart(a, other) };
  expect(moved.time[0] + moved.offset).toBe(a.time[0] + a.offset);
  expect(apart([a, moved])).toEqual([]);
  // Still another day, so the page keeps saying so.
  expect(otherDay([a, late, moved])).toEqual([moved]);
  expect(apart([a])).toEqual([]);
});

it('copies a table with its units, typed values and merged cells', () => {
  const host = document.createElement('div');
  host.innerHTML = `<table><thead><tr><th>Device</th><th>Bias<small>average, bpm</small></th><th>Start<small>%</small></th></tr></thead>
    <tbody><tr><th><svg><title>dash</title></svg> A &lt;b&gt;</th><td>+3<small class="muted"> (+1 to +5)</small></td><td><input placeholder="73"></td></tr>
    <tr><th>B</th><td colspan="2">Too few</td></tr><tr><th>C</th><td>1</td><td><input placeholder="e.g. 90"></td></tr></tbody></table>`;
  const table = host.querySelector('table')!;
  const { text, html } = tableContent(table);
  expect(text.split('\n')).toEqual([
    'Device\tBias (average, bpm)\tStart (%)',
    'A <b>\t+3 (+1 to +5)\t73',
    'B\tToo few\t',
    'C\t1\t',
  ]);
  expect(html).toContain('A &lt;b&gt;');
  expect(html).toContain('colspan="2"');
  expect(html).not.toMatch(/<(svg|input|small|b)\b/);
  table.querySelector('input')!.value = '90';
  expect(tableContent(table).text).toContain('+5)\t90');
});

it('picks the same middle value as sorting does', () => {
  for (let n = 1; n < 60; n++) {
    // Many equal values, which are where such shortcuts go wrong.
    const values = Array.from({ length: n }, (_, i) => (i * 7919) % 13);
    const sorted = [...values].sort((a, b) => a - b);
    for (const k of [0, Math.floor((n - 1) / 2), n - 1])
      expect(kth(Float64Array.from([...values, -1]), n, k)).toBe(sorted[k]);
  }
});
