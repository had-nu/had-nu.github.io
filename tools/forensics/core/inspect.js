import { sha256 } from './integrity.js';
import { marker, codeLabel } from './unicode.js';

export const limit = 4 * 1024 * 1024;
export const textStep = 512;
export const hexStep = 256;
export const markerStep = 16;

export function checkSize(n) {
  if (n > limit) throw new RangeError('Input exceeds 4 MiB. Nothing was analysed or truncated.');
}

export function asBytes(text) {
  checkSize(text.length);
  if (/[\uD800-\uDFFF]/u.test(text)) throw new TypeError('An unpaired UTF-16 surrogate cannot be encoded as UTF-8.');
  const bytes = new TextEncoder().encode(text);
  checkSize(bytes.length);
  return bytes;
}

export function hex(value, width = 2) {
  return value.toString(16).toUpperCase().padStart(width, '0');
}

export function hexRows(bytes, page, columns = 16) {
  if (![4, 8, 16].includes(columns)) throw new RangeError('Unsupported hex width.');
  const rows = [];
  const start = page * hexStep;
  for (let offset = start; offset < Math.min(bytes.length, start + hexStep); offset += columns) {
    const row = bytes.subarray(offset, offset + columns);
    const ascii = Array.from(row, value => value >= 32 && value < 127 ? String.fromCharCode(value) : '.').join('');
    rows.push({ offset, values: Array.from(row, value => hex(value)), ascii });
  }
  return rows;
}

function width(cp) {
  return cp < 128 ? 1 : cp < 2048 ? 2 : cp < 65536 ? 3 : 4;
}

export async function inspect(bytes, source, signal) {
  checkSize(bytes.byteLength);
  const utc = new Date().toISOString();
  const hash = await sha256(bytes);
  signal?.throwIfAborted();
  const record = { bytes, source, hash, utc, text: null, points: null, count: null, anchors: [], categories: {} };
  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch (error) {
    if (error instanceof TypeError) return record;
    throw error;
  }
  let byte = 0, unit = 0, point = 0, count = 0;
  let lastYield = performance.now();
  while (unit < text.length) {
    if (point % textStep === 0) {
      record.anchors.push({ unit, byte, point, count });
      if (performance.now() - lastYield > 18) {
        await new Promise(resolve => setTimeout(resolve, 0));
        signal?.throwIfAborted();
        lastYield = performance.now();
      }
    }
    const cp = text.codePointAt(unit);
    const item = marker(cp, byte);
    if (item) {
      count++;
      const kind = item[1];
      record.categories[kind] = (record.categories[kind] || 0) + 1;
    }
    unit += cp > 65535 ? 2 : 1;
    byte += width(cp);
    point++;
  }
  if (byte !== bytes.length) throw new Error('UTF-8 byte mapping failed. Import the original again.');
  return Object.assign(record, { text, count, points: point });
}

export function textWindow(record, page) {
  const start = record.anchors[page];
  if (!start) return [];
  let { unit, byte, point } = start;
  const end = record.anchors[page + 1]?.unit ?? record.text.length;
  const items = [];
  let plain = unit;
  while (unit < end) {
    const cp = record.text.codePointAt(unit);
    const entry = marker(cp, byte);
    const units = cp > 65535 ? 2 : 1;
    if (entry) {
      if (unit > plain) items.push({ literal: record.text.slice(plain, unit) });
      items.push({
        code: codeLabel(cp), name: entry[0], category: entry[1],
        byte, utf16: unit, point,
        hex: Array.from(record.bytes.subarray(byte, byte + width(cp)), v => hex(v)).join(' ')
      });
      plain = unit + units;
    }
    point++;
    unit += units;
    byte += width(cp);
  }
  if (end > plain) items.push({ literal: record.text.slice(plain, end) });
  return items;
}

export function findings(record, start, length) {
  const list = [];
  if (!record.count || start >= record.count) return list;
  const anchors = record.anchors;
  let low = 0, high = anchors.length;
  while (low + 1 < high) {
    const mid = (low + high) >>> 1;
    if (anchors[mid].count <= start) low = mid;
    else high = mid;
  }
  for (let j = low; j < anchors.length && list.length < length; j++) {
    let n = anchors[j].count;
    if (n === (anchors[j + 1]?.count ?? record.count)) continue;
    for (const item of textWindow(record, j)) {
      if (item.code && n++ >= start) list.push(item);
      if (list.length === length) break;
    }
  }
  return list;
}
