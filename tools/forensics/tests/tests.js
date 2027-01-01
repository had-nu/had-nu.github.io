import { transform, compareBytes, compareLines, frequencies, strictText, validateCrop } from '../core/operations.js';
import { asBytes, checkSize, inspect, limit, findings, textWindow, hexRows } from '../core/inspect.js';
import { makeReport, formatReport } from '../core/export.js';
import { safeName, ucdVersion } from '../core/unicode.js';

const summary = document.getElementById('summary');
const list = document.getElementById('checks');
let passed = 0, failed = 0;
async function test(label, fn) {
  const item = document.createElement('li');
  try {
    await fn();
    item.textContent = 'PASS · ' + label;
    passed++;
  } catch (e) {
    item.textContent = 'FAIL · ' + label + ' · ' + e.message;
    failed++;
  }
  list.append(item);
}
function ok(truth) {
  if (!truth) throw new Error('assertion failed');
}
function equal(value, expected) {
  if (JSON.stringify(value) !== JSON.stringify(expected)) throw new Error('expected ' + expected + ', got ' + value);
}
async function rejects(fn, kind) {
  try { await fn(); } catch (e) { equal(e.name, kind); return; }
  throw new Error('expected ' + kind);
}
const file = { name: 'sample.bin', kind: 'file' };
const text = s => inspect(asBytes(s), { name: 'Text input', kind: 'text' });
const read = a => inspect(Uint8Array.from(a), file);
const all = record => findings(record, 0, record.count);

await test('SHA-256 of abc', async () => {
  equal((await text('abc')).hash, 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});
await test('Empty file is valid UTF-8 with no markers', async () => {
  const r = await read([]);
  equal(r.hash, 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  equal([r.text, r.count, r.points, all(r), hexRows(r.bytes, 0)], ['', 0, 0, [], []]);
});
await test('Supplementary character before a zero-width space', async () => {
  const r = await text('A😀\u200BB');
  equal(r.hash, '8dd79886f5754fdd6c3a53596429bb5bd7394dfc7f07f119564755ab6613ff08');
  equal([r.bytes.length, r.text.length, r.points, r.count], [9, 5, 4, 1]);
  equal(all(r)[0], {code:'U+200B', name:'ZERO WIDTH SPACE', category:'Zero width', byte:5, utf16:3, point:2, hex:'E2 80 8B'});
});
await test('Strict decoding preserves initial byte order mark', async () => {
  const r = await read([239,187,191,65]);
  equal(r.hash, '4d91bc408f19af2e9483a216ae71673e0ee456ece7a12998dd207e504f4f19a6');
  equal([r.text, all(r)[0].name, all(r)[0].byte], ['\uFEFFA','BYTE ORDER MARK',0]);
  equal(all(await text('A\uFEFF'))[0].name, 'ZERO WIDTH NO-BREAK SPACE');
});
await test('Invalid UTF-8 preserves raw bytes and reports unavailable fields', async () => {
  const r = await read([195,40]);
  equal(r.hash, 'eddf68639913a3cb8331cdfe7f87559e0beccf2c289c0d90ac4d89b3204004f8');
  equal([r.text, r.points, r.count, makeReport(r).result.categories], [null,null,null,null]);
  equal(hexRows(r.bytes,0)[0].values, ['C3','28']);
  ok(formatReport(makeReport(r), 'txt').includes('UTF-8: invalid'));
});
await test('Truncated, overlong, surrogate and out-of-range UTF-8 rejected', async () => {
  for (const data of [[0xe2,0x82],[0xc0,0x80],[0xed,0xa0,0x80],[0xf4,0x90,0x80,0x80]]) {
    equal((await read(data)).text, null);
  }
  equal((await read([0xef,0xbf,0xbd])).text, '\uFFFD');
});
await test('Unpaired UTF-16 surrogates cannot silently change', async () => {
  for (const c of ['\uD800', '\uDFFF']) await rejects(() => asBytes(c), 'TypeError');
});
await test('CRLF and LF remain distinct in file bytes', async () => {
  const a = await read([65,13,10]), b = await read([65,10]);
  ok(a.hash !== b.hash);
  equal(all(a).map(m => m.byte), [1,2]);
  equal(all(b).map(m => m.code), ['U+000A']);
});
await test('Ordinary spaces and accents, no normalization', async () => {
  const a = await text('a é'), b = await text('a e\u0301');
  equal([a.count,b.count,a.points,b.points], [0,0,3,4]);
  ok(a.hash !== b.hash);
});
await test('NUL, spacing, bidi, joiners and variation selectors have neutral labels', async () => {
  const r = await text('\0\u00A0\u202E\u2066\u2069👩\u200D💻\u{E0100}');
  equal(all(r).map(m => m.code), ['U+0000','U+00A0','U+202E','U+2066','U+2069','U+200D','U+E0100']);
  equal(all(r).at(-1).hex, 'F3 A0 84 80');
  equal(r.categories.Direction,3);
  equal(ucdVersion, '15.1.0');
});
await test('Printable ASCII boundaries and byte offsets', () => {
  const bytes = Uint8Array.from([0,31,32,33,126,127,255]);
  equal(hexRows(bytes,0)[0].ascii, '.. !~..');
  for (const n of [4,8,16]) {
    const data = Uint8Array.from({ length: 270 }, (_,i) => i);
    const rows = hexRows(data,0,n);
    equal([rows.length, rows[1].offset, rows.at(-1).values.at(-1)], [256/n, n, 'FF']);
    equal(hexRows(data,1,n)[0].offset, 256);
  }
});
await test('Marker bytes can span hex pages', async () => {
  const r = await text('x'.repeat(255)+'\u200B');
  equal([all(r)[0].byte, hexRows(r.bytes,0).at(-1).values.at(-1), hexRows(r.bytes,1)[0].values], [255,'E2',['80','8B']]);
});
await test('Sparse indexes after a supplementary character', async () => {
  const r = await text('\0'+'x'.repeat(510)+'😀'+'a'.repeat(4096)+'\u2060');
  equal(textWindow(r,0).at(-1).literal.at(-1), '😀'.at(-1));
  const m = findings(r,1,1)[0];
  equal([m.point,m.utf16,m.byte],[4608,4609,4611]);
  equal(findings(r,2,1),[]);
});
await test('Dense markers and export limit', async () => {
  const r = await text('\t'.repeat(2050));
  const out = makeReport(r).result;
  equal([out.markerCount, out.markers.length, out.omitted, out.categories.Control], [2050,1000,1050,2050]);
  equal(findings(r,2048,16).map(m => m.byte),[2048,2049]);
});
await test('Exact limit accepted and oversized input refused', async () => {
  checkSize(limit);
  await rejects(() => checkSize(limit + 1), 'RangeError');
  await rejects(() => asBytes('é'.repeat(limit / 2 + 1)), 'RangeError');
  await rejects(() => inspect(new Uint8Array(limit + 1), file), 'RangeError');
});
await test('Source bytes unchanged after every view and report', async () => {
  const bytes = Uint8Array.from([65,0,10,9,66]), copy = bytes.slice();
  const r = await inspect(bytes,file);
  textWindow(r,0);
  hexRows(bytes,0);
  all(r);
  for (const type of ['json','txt']) formatReport(makeReport(r),type);
  equal([...bytes],[...copy]);
});
await test('Hash scope, inspection UTC and export UTC are explicit', async () => {
  const a = makeReport(await text('abc')), b = makeReport(await read([97,98,99]));
  equal(a.source.sha256,b.source.sha256);
  ok(a.source.scope !== b.source.scope);
  ok(a.inspectionUtc.endsWith('Z') && a.exportUtc.endsWith('Z'));
  equal(a.parameters.normalization, 'none');
});
await test('Reports omit raw content and handle misleading filenames', async () => {
  const name = 'sample\u202Etest\n.bin';
  const r = await inspect(asBytes('unpublished text\t'), {name,kind:'file'});
  const report = makeReport(r);
  const a = formatReport(report,'json'), b = formatReport(report,'txt');
  equal(safeName(name),'sample[U+202E]test[U+000A].bin');
  equal(JSON.parse(a).source.name,name);
  ok(b.includes(safeName(name)));
  ok(![a,b].some(s => s.includes('\u202E') || s.includes('unpublished text')));
});
await test('Clear can interrupt a pending inspection', async () => {
  const task = new AbortController();
  const result = inspect(asBytes('abc'),file,task.signal);
  task.abort();
  await rejects(() => result,'AbortError');
});
await test('P1: byte comparison includes missing offsets and invisible bytes', () => {
  const a=asBytes('a\u200bb'),b=asBytes('ab');
  const r=compareBytes(a,b);
  equal([r.differingOffsets,r.first,r.last,r.identical],[4,1,4,false]);
  equal(compareBytes(a,a).identical,true);
});
await test('P1: LF-aligned line comparisons retain CR', () => {
  const r=compareLines('a\r\nb','a\nb\nc');
  equal([r.leftLines,r.rightLines,r.differingLines],[2,3,2]);
});
await test('P1: byte, pair, Unicode and repeated-line frequency', () => {
  const r=frequencies(asBytes('aa\naa\n😀'),'aa\naa\n😀');
  equal(r.bytes.rows[0],{value:'61',count:4});
  equal(r.adjacentBytePairs.rows.find(x=>x.value==='6161'),{value:'6161',count:2});
  equal(r.characters.rows[0],{value:'U+0061',count:4});
  equal(r.repeatedLines.rows[0].count,2);
});
await test('P1: canonical Base64 and hexadecimal round-trip', () => {
  const input=asBytes('A😀\u200B');
  for(const [enc,dec] of [['base64-encode','base64-decode'],['hex-encode','hex-decode']]){
    equal([...transform(transform(input,enc),dec)],[...input]);
  }
});
await test('P1: malformed encodings rejected, including invalid padding bits', async () => {
  for(const bad of ['YQ=','Y===','YR==','!!AA'])await rejects(()=>transform(asBytes(bad),'base64-decode'),'Error');
  for(const bad of ['A','GG'])await rejects(()=>transform(asBytes(bad),'hex-decode'),'Error');
});
await test('P1: reversal by code point, no byte mutation', () => {
  const a=asBytes('A😀B');const before=a.slice();
  equal(strictText(transform(a,'reverse-text')),'B😀A');equal([...a],[...before]);
});
await test('P1: oversized transformed output rejected', async () => {
  await rejects(()=>transform(new Uint8Array(limit),'hex-encode'),'RangeError');
});
await test('P1: crop rectangles are bounded and non-empty', async () => {
  equal(validateCrop(10,10,{x:1,y:2,w:3,h:4}),{x:1,y:2,w:3,h:4});
  await rejects(()=>validateCrop(10,10,{x:9,y:2,w:3,h:4}),'Error');
});
summary.textContent = passed + ' passed · ' + failed + ' failed';
summary.dataset.result = failed ? 'fail' : 'pass';
