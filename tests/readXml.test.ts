import { afterEach, describe, expect, it, vi } from 'vitest';
import { firstAtLeast, middleOf, ordered } from '../src/lib/shared/numbers';
import { parseXml } from '../src/lib/reading/parseXml';
import { attribute, quickRead, readXml, textOf } from '../src/lib/reading/readXml';

const point = (s: number, extra = '') =>
  `<trkpt lat="45.1" lon='5.${s}'><ele>1${s}</ele><time>2026-01-01T10:00:0${s}Z</time>${extra}</trkpt>`;
const gpx = (inside: string) =>
  `<?xml version="1.0"?>\n<gpx creator="Watch &amp; Co"><trk>${inside}<trkseg>${point(1, '<extensions><a:TPX xmlns:a="x"><a:hr> 120 </a:hr></a:TPX></extensions>')}${point(2)}</trkseg></trk></gpx>`;

describe('reading XML', () => {
  afterEach(() => vi.restoreAllMocks());
  it('reads ordinary files without the browser', () => {
    const slow = vi.spyOn(DOMParser.prototype, 'parseFromString');
    const r = parseXml(
      `\uFEFF ${gpx('<!-- <trkpt> --><name>A &lt; B</name><type>running</type><link href="x>y"/>')}`,
    );
    expect(slow).not.toHaveBeenCalled();
    expect(r).toMatchObject({
      device: 'Watch & Co',
      sport: 'running',
      positions: [
        [45.1, 5.1],
        [45.1, 5.2],
      ],
    });
    expect(r.channels.heartRate).toEqual([120, null]);
    expect(r.channels.elevation).toEqual([11, 12]);
  });
  it('leaves anything odd to the browser, with the same result', () => {
    for (const odd of ['<type><![CDATA[running]]></type>', '<type>running</type><desc>&#1114111;</desc>']) {
      expect(quickRead(gpx(odd))).toBeNull();
      expect(parseXml(gpx(odd)).sport).toBe('running');
    }
  });
  it('still refuses damaged files', () => {
    const good = gpx('');
    for (const bad of [
      good.slice(0, 200),
      `${good}<gpx/>`,
      `${good}x`,
      gpx('<name>A & B</name>'),
      gpx('<b></c>'),
      gpx('<b a="<"/>'),
      '',
    ]) {
      expect(quickRead(bad)).toBeNull();
      expect(() => parseXml(bad)).toThrow(/damaged/);
    }
    expect(() => parseXml('<a><b/></a>')).toThrow(/neither/);
  });
  it('finds whole attribute names only', () => {
    const n = readXml('<a xlat="1" lat = "2" b:lon="3"><c>4<d>5</d></c></a>');
    expect([attribute(n, 'lat'), attribute(n, 'lon'), textOf(n)]).toEqual(['2', null, '45']);
  });
});

it('orders numbers as numbers', () => {
  expect([...ordered([10, 9, -1, 100])]).toEqual([-1, 9, 10, 100]);
  expect(middleOf([3, 1, 2])).toBe(2);
  expect(middleOf([])).toBeUndefined();
  expect([0, 2, 3, 9].map((v) => firstAtLeast([1, 2, 4], v))).toEqual([0, 1, 2, 3]);
});
