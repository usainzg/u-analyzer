// A small reader and writer for the FIT format itself.
/**
 * A small reader and writer for the FIT format: just the messages and fields this app uses.
 * Written from the public format description, so the published app contains no third-party FIT code.
 */

export type FitValue = number | string;
/** Values by field number, unscaled. Fields holding the format's "no value" marker are left out. */
export type FitRow = Record<number, FitValue>;

export const MESSAGE = {
  fileId: 0,
  sport: 12,
  session: 18,
  record: 20,
  event: 21,
  deviceInfo: 23,
  creator: 49,
  battery: 104,
} as const;
const WANTED = new Set<number>(Object.values(MESSAGE));

/** Field number of the timestamp, in every message that has one. */
export const TIMESTAMP = 253;
/** FIT counts seconds from 1989-12-31 00:00 UTC. */
export const FIT_EPOCH = 631065600;

export const isFit = (buffer: ArrayBuffer) =>
  buffer.byteLength >= 14 && String.fromCharCode(...new Uint8Array(buffer, 8, 4)) === '.FIT';

interface Field {
  num: number;
  size: number;
  type: number;
}
interface Definition {
  message: number;
  little: boolean;
  fields: Field[];
  size: number;
}

/** Size in bytes, "no value" marker and reader for each base type, by the low five bits of its code. */
const TYPES: Record<
  number,
  [size: number, none: number, read: (v: DataView, at: number, little: boolean) => number]
> = {
  0: [1, 0xff, (v, at) => v.getUint8(at)],
  1: [1, 0x7f, (v, at) => v.getInt8(at)],
  2: [1, 0xff, (v, at) => v.getUint8(at)],
  3: [2, 0x7fff, (v, at, l) => v.getInt16(at, l)],
  4: [2, 0xffff, (v, at, l) => v.getUint16(at, l)],
  5: [4, 0x7fffffff, (v, at, l) => v.getInt32(at, l)],
  6: [4, 0xffffffff, (v, at, l) => v.getUint32(at, l)],
  8: [4, NaN, (v, at, l) => v.getFloat32(at, l)],
  9: [8, NaN, (v, at, l) => v.getFloat64(at, l)],
  10: [1, 0, (v, at) => v.getUint8(at)],
  11: [2, 0, (v, at, l) => v.getUint16(at, l)],
  12: [4, 0, (v, at, l) => v.getUint32(at, l)],
};
const STRING = 7;

function readField(view: DataView, at: number, { size, type }: Field, little: boolean): FitValue | null {
  if ((type & 31) === STRING) {
    const bytes = new Uint8Array(view.buffer, view.byteOffset + at, size);
    const end = bytes.indexOf(0);
    return new TextDecoder().decode(end < 0 ? bytes : bytes.subarray(0, end)) || null;
  }
  const known = TYPES[type & 31];
  // Lists are not used by any field this app reads.
  if (!known || known[0] !== size) return null;
  const value = known[2](view, at, little);
  return Number.isNaN(value) || value === known[1] ? null : value;
}

/** Reads as far as the file is intact. `damaged` tells whether it ended early or made no sense. */
export function readFit(buffer: ArrayBuffer): { rows: Map<number, FitRow[]>; damaged: boolean } {
  const rows = new Map<number, FitRow[]>();
  const view = new DataView(buffer);
  let at = 0;
  // Several FIT files may simply follow one another.
  while (at < buffer.byteLength) {
    const header = view.getUint8(at);
    if (header < 12 || at + header > buffer.byteLength || !isFit(buffer.slice(at, at + Math.max(14, header))))
      return { rows, damaged: true };
    // A recording that was never closed properly states a length of zero.
    const stated = at + header + (view.getUint32(at + 4, true) || buffer.byteLength - at - header);
    const end = Math.min(stated, buffer.byteLength);
    const intact = readMessages(view, at + header, end, rows);
    if (!intact || stated > buffer.byteLength) return { rows, damaged: true };
    at = stated + 2; // the checksum
  }
  return { rows, damaged: false };
}

function readMessages(view: DataView, from: number, end: number, rows: Map<number, FitRow[]>): boolean {
  const definitions: (Definition | undefined)[] = [];
  let at = from,
    clock = 0;
  while (at < end) {
    const head = view.getUint8(at++);
    const compressed = (head & 0x80) !== 0;
    if (!compressed && head & 0x40) {
      if (at + 5 > end) return false;
      const little = view.getUint8(at + 1) === 0;
      const message = view.getUint16(at + 2, little);
      const count = view.getUint8(at + 4);
      at += 5;
      if (at + count * 3 > end) return false;
      const fields = Array.from({ length: count }, (_, i): Field => ({
        num: view.getUint8(at + i * 3),
        size: view.getUint8(at + i * 3 + 1),
        type: view.getUint8(at + i * 3 + 2),
      }));
      at += count * 3;
      let size = fields.reduce((n, f) => n + f.size, 0);
      if (head & 0x20) {
        // Fields added by third-party apps: only their size matters, to step over them.
        if (at + 1 > end) return false;
        const extra = view.getUint8(at++);
        if (at + extra * 3 > end) return false;
        for (let i = 0; i < extra; i++) size += view.getUint8(at + i * 3 + 1);
        at += extra * 3;
      }
      definitions[head & 15] = { message, little, fields, size };
      continue;
    }
    const definition = definitions[compressed ? (head >> 5) & 3 : head & 15];
    if (!definition || at + definition.size > end) return false;
    const row: FitRow = {};
    let offset = at;
    for (const field of definition.fields) {
      if (WANTED.has(definition.message) || field.num === TIMESTAMP) {
        const value = readField(view, offset, field, definition.little);
        if (value !== null) row[field.num] = value;
      }
      offset += field.size;
    }
    at += definition.size;
    if (compressed) {
      // Only the last five bits of the time are stored; they count on from the last full time.
      if (clock) row[TIMESTAMP] = clock += ((head & 31) - (clock & 31) + 32) & 31;
    } else if (typeof row[TIMESTAMP] === 'number') clock = row[TIMESTAMP];
    if (WANTED.has(definition.message)) {
      const list = rows.get(definition.message);
      if (list) list.push(row);
      else rows.set(definition.message, [row]);
    }
  }
  return true;
}

function checksum(bytes: Uint8Array): number {
  let crc = 0;
  for (const byte of bytes) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = crc & 1 ? (crc >> 1) ^ 0xa001 : crc >> 1;
  }
  return crc;
}

const WRITE = {
  enum: [1, 0x00],
  uint8: [1, 0x02],
  uint16: [2, 0x84],
  sint32: [4, 0x85],
  uint32: [4, 0x86],
  uint16z: [2, 0x8b],
} as const;
export type FitColumn = [field: number, type: keyof typeof WRITE];

/** Writes a FIT file, one definition per table. Used for the simulated ride. */
export function writeFit(
  tables: { message: number; columns: FitColumn[]; rows: number[][] }[],
): Uint8Array<ArrayBuffer> {
  const out: number[] = [];
  const put = (value: number, size: number) => {
    for (let i = 0; i < size; i++) out.push(Math.floor(value / 256 ** i) & 255);
  };
  for (const { message, columns, rows } of tables) {
    out.push(0x40, 0, 0);
    put(message, 2);
    out.push(columns.length);
    for (const [field, type] of columns) out.push(field, WRITE[type][0], WRITE[type][1]);
    for (const row of rows) {
      out.push(0);
      row.forEach((value, i) => put(Math.round(value), WRITE[columns[i][1]][0]));
    }
  }
  const body = Uint8Array.from(out);
  const file = new Uint8Array(14 + body.length + 2);
  const view = new DataView(file.buffer);
  file.set([14, 0x20]);
  view.setUint16(2, 2100, true);
  view.setUint32(4, body.length, true);
  file.set(
    [...'.FIT'].map((c) => c.charCodeAt(0)),
    8,
  );
  view.setUint16(12, checksum(file.subarray(0, 12)), true);
  file.set(body, 14);
  view.setUint16(14 + body.length, checksum(file.subarray(0, 14 + body.length)), true);
  return file;
}
