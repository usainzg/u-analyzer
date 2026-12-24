// Copies a table for an article or spreadsheet.
/** What a cell says, with small print in brackets and typed-in boxes read as text. */
function said(cell: Element): string {
  const copy = cell.cloneNode(true) as Element;
  // A copy of a box loses what was typed, so read the original.
  const boxes = cell.querySelectorAll('input');
  copy
    .querySelectorAll('input')
    .forEach((box, i) =>
      box.replaceWith(boxes[i].value || (/^\d/.test(boxes[i].placeholder) ? boxes[i].placeholder : '')),
    );
  copy.querySelectorAll('svg, button.quiet').forEach((x) => x.remove());
  copy.querySelectorAll('small').forEach((s) => {
    const text = s.textContent!.trim();
    s.replaceWith(!text ? '' : /^[(+−]/.test(text) ? ` ${text}` : ` (${text})`);
  });
  return copy.textContent!.replace(/\s+/g, ' ').trim();
}

/** A results table as plain HTML for articles and documents, and as tab-separated text for spreadsheets. */
export function tableContent(table: HTMLTableElement): { html: string; text: string } {
  const out = document.createElement('table'),
    lines: string[] = [];
  for (const row of table.rows) {
    const line: string[] = [],
      to = out.insertRow();
    for (const cell of row.cells) {
      const text = said(cell),
        made = document.createElement(cell.tagName.toLowerCase()) as HTMLTableCellElement;
      made.textContent = text;
      if (cell.colSpan > 1) made.colSpan = cell.colSpan;
      to.append(made);
      line.push(text, ...new Array<string>(cell.colSpan - 1).fill(''));
    }
    lines.push(line.join('\t'));
  }
  return { html: out.outerHTML, text: lines.join('\n') };
}

export async function copyTable(table: HTMLTableElement): Promise<void> {
  const { html, text } = tableContent(table);
  if (typeof ClipboardItem === 'undefined') return navigator.clipboard.writeText(text);
  await navigator.clipboard.write([
    new ClipboardItem({
      'text/html': new Blob([html], { type: 'text/html' }),
      'text/plain': new Blob([text], { type: 'text/plain' }),
    }),
  ]);
}
