import { expect, it } from 'vitest';

const guides = import.meta.glob<string>(['../docs/*.md', '../README.md'], {
  query: '?raw',
  import: 'default',
  eager: true,
});
const code = import.meta.glob<string>(['../src/**/*.{ts,tsx,css}', '../tests/*.ts'], {
  query: '?raw',
  import: 'default',
  eager: true,
});
// A file cannot load itself.
const here = 'tests/docs.test.ts';
const text = Object.values(guides).join('\n');

it('only mentions files that exist', () => {
  const named = [...text.matchAll(/\b(?:src|tests)\/[\w/.-]+\.(?:tsx|ts|css)\b/g)].map((m) => m[0]);
  expect(named.length).toBeGreaterThan(100);
  expect(
    [...new Set(named)].filter(
      (f) => f !== here && !(`../${f}` in code || f.replace('tests/', './') in code),
    ),
  ).toEqual([]);
});

it('only mentions names that are in the code', () => {
  const all = Object.values(code).join('\n');
  const named = [...text.matchAll(/`([A-Z][A-Z_]{3,}|[a-z]+[A-Z]\w+|[A-Z][a-z]+[A-Z]\w+)`/g)].map(
    (m) => m[1],
  );
  expect(named.length).toBeGreaterThan(20);
  expect([...new Set(named)].filter((n) => !new RegExp(`\\b${n}\\b`).test(all))).toEqual([]);
});

it('lists every file with what it does', () => {
  const list = guides['../docs/files.md'];
  const wrong = Object.entries(code)
    .filter(([f]) => /src\/(components|lib)\//.test(f))
    .filter(([f, source]) => !list.includes(`](${f}) | ${/^\/\/ (.+)/.exec(source)?.[1]} |`));
  expect(
    wrong.map(([f]) => f),
    'The file list is out of date: run npm run format',
  ).toEqual([]);
});
