// A fast reader for plain XML. Anything unusual is left to the browser.
/** Just enough of an XML element for workout files. */
export interface Node {
  /** Without its prefix: vendors use different ones for the same extension. */
  name: string;
  attributes: string;
  children: Node[];
  text: string;
}

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = (s: string) =>
  s.includes('&')
    ? s.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (_, hex, dec, name) =>
        name ? NAMED[name] : String.fromCodePoint(hex ? parseInt(hex, 16) : Number(dec)),
      )
    : s;
const encode = (s: string) => s.replace(/[&"]/g, (c) => (c === '&' ? '&amp;' : '&quot;'));

export const local = (name: string) => name.slice(name.indexOf(':') + 1);
export const textOf = (n: Node): string =>
  n.children.length ? n.text + n.children.map(textOf).join('') : n.text;
const patterns = new Map<string, RegExp>();
export function attribute(n: Node, name: string): string | null {
  let pattern = patterns.get(name);
  if (!pattern)
    patterns.set(name, (pattern = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`)));
  const found = pattern.exec(n.attributes);
  return found ? decode(found[1] ?? found[2]) : null;
}

const TAG = /<([^\s\/>!?<="'&]+)((?:\s+[^\s=>\/<"']+\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*(\/?)>/y;
const ODD = /&(?!(?:amp|lt|gt|quot|apos|#\d{1,6}|#x[\da-fA-F]{1,5});)/;

/**
 * Reads plain, well-formed XML many times faster than the browser, which builds a whole document. Returns null for
 * anything out of the ordinary, damaged files included, so that the browser stays the judge of those.
 */
export function quickRead(source: string): Node | null {
  if (ODD.test(source)) return null;
  const top: Node = { name: '', attributes: '', children: [], text: '' };
  const open: Node[] = [top],
    names: string[] = [''];
  let at = 0;
  while (at < source.length) {
    const next = source.indexOf('<', at),
      here = open[open.length - 1];
    const text = source.slice(at, next < 0 ? source.length : next);
    if (text.trim()) {
      if (open.length === 1) return null;
      here.text += decode(text);
    }
    if (next < 0) break;
    const kind = source[next + 1];
    if (kind === '/') {
      const end = source.indexOf('>', next);
      if (end < 0 || open.length === 1 || source.slice(next + 2, end).trimEnd() !== names[names.length - 1])
        return null;
      open.pop();
      names.pop();
      at = end + 1;
    } else if (kind === '?' || kind === '!') {
      const comment = source.startsWith('<!--', next);
      // Quoted sections and document types are legal, but rare enough to leave to the browser.
      if (kind === '!' && !comment) return null;
      const end = source.indexOf(comment ? '-->' : '?>', next + (comment ? 4 : 2));
      if (end < 0) return null;
      at = end + (comment ? 3 : 2);
    } else {
      TAG.lastIndex = next;
      const tag = TAG.exec(source);
      if (!tag) return null;
      const node: Node = { name: local(tag[1]), attributes: tag[2], children: [], text: '' };
      here.children.push(node);
      if (!tag[3]) {
        open.push(node);
        names.push(tag[1]);
      }
      at = TAG.lastIndex;
    }
  }
  return open.length === 1 && top.children.length === 1 ? top.children[0] : null;
}

function fromBrowser(el: Element): Node {
  return {
    name: el.localName,
    attributes: [...el.attributes].map((a) => ` ${a.name}="${encode(a.value)}"`).join(''),
    children: [...el.children].map(fromBrowser),
    text: [...el.childNodes]
      .filter((n) => n.nodeType === 3 || n.nodeType === 4)
      .map((n) => n.nodeValue)
      .join(''),
  };
}

export function readXml(source: string): Node {
  const plain = source.replace(/^\uFEFF?\s*/, ''),
    quick = quickRead(plain);
  if (quick) return quick;
  const doc = new DOMParser().parseFromString(plain, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length)
    throw new Error('This file is damaged: its XML is not valid.');
  return fromBrowser(doc.documentElement);
}
