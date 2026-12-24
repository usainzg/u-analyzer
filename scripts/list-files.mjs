// Writes docs/files.md from the first line of every file. Run by "npm run format".
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const files = readdirSync('src', { recursive: true })
  .map((f) => `src/${f.replaceAll('\\', '/')}`)
  .filter((f) => /^src\/(components|lib)\/.*\.tsx?$/.test(f))
  .sort();
const folders = new Map();
for (const f of files) {
  const [, says] = /^\/\/ (.+)/.exec(readFileSync(f, 'utf8')) ?? [];
  if (!says) throw new Error(`${f} needs a first line saying what it does, such as: // The Battery tab.`);
  const folder = f.slice(0, f.lastIndexOf('/'));
  folders.set(folder, [
    ...(folders.get(folder) ?? []),
    `| [${f.slice(folder.length + 1)}](../${f}) | ${says} |`,
  ]);
}
const parts = [...folders].map(
  ([folder, rows]) => `## ${folder}\n\n| File | What it does |\n| --- | --- |\n${rows.join('\n')}\n`,
);
writeFileSync(
  'docs/files.md',
  `# File list\n\nMade from the first line of each file by \`npm run format\`, so change it there.\n\n${parts.join('\n')}`,
);
