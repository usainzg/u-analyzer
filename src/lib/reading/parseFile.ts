// Opens a file: works out whether it is FIT, TCX or GPX and calls the right reader.
import { isFit } from './fit';
import { parseFit } from './parseFit';
import { parseXml } from './parseXml';
import type { Recording } from '../shared/types';

/** Detects the format from the content, because exported files are often misnamed. */
export async function parseFile(file: Blob): Promise<Recording> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
    return parseFile(await new Response(file.stream().pipeThrough(new DecompressionStream('gzip'))).blob());
  }
  if (bytes[0] === 0x50 && bytes[1] === 0x4b)
    throw new Error('This is a ZIP archive. Unzip it and add the file inside.');
  if (isFit(buffer)) return parseFit(buffer);
  const source = new TextDecoder().decode(buffer);
  if (/^\uFEFF?\s*</.test(source)) return parseXml(source);
  throw new Error('Unsupported file. Use FIT, TCX or GPX.');
}
