import { clearTools, setSource } from './p1-ui.js';
import { markerStep, hexStep, textStep, inspect, asBytes, checkSize, hexRows, textWindow, findings, hex } from './core/inspect.js';
import { reportLimit, makeReport, formatReport, provenance } from './core/export.js';
import { safeName } from './core/unicode.js';

const byId = id => document.getElementById(id);
const input = byId('input');
const fileInput = byId('file');
const view = byId('view');
const buttons = [...document.querySelectorAll('[data-view]')];
const sample = 'Record 01\nReference: TX\u200B-204\nAmount:\u00A0125.00 EUR\nStatus: review\u2060ed';
const number = n => n.toLocaleString('en-US');
const urls = new Set();
let current = null, pending = null, mode = 'hex', selected = null;
let pages = { hex: 0, text: 0, unicode: 0 };
let pageCount = 1;

function element(tag, value, css) {
  const node = document.createElement(tag);
  if (value !== undefined) node.textContent = value;
  if (css) node.className = css;
  return node;
}

function status(message, error = false) {
  byId('status').classList.toggle('error', error);
  byId('status').textContent = message;
}

function release(url) {
  URL.revokeObjectURL(url);
  urls.delete(url);
}

function controls() {
  const busy = Boolean(pending);
  byId('choose').disabled = busy || Boolean(input.value.length);
  byId('sample').disabled = busy || Boolean(input.value.length);
  input.readOnly = busy;
  byId('run').disabled = busy || !input.value.length;
  byId('reset').disabled = !busy && !current && !input.value.length && !byId('status').classList.contains('error');
  byId('size').textContent = input.value ? number(input.value.length) + ' UTF-16 units · 4 MiB max' : 'Drop one file here · 4 MiB max';
}

function clearSession(announce = true) {
  pending?.abort();
  clearTools();
  pending = current = selected = null;
  pages = { hex: 0, text: 0, unicode: 0 };
  mode = 'hex';
  pageCount = 1;
  for (const url of urls) release(url);
  input.value = fileInput.value = byId('page').value = '';
  byId('page').removeAttribute('max');
  for (const id of ['view','filename','metrics','digest','origin','date','range','pages','badge','encoding','explain','export-note']) {
    byId(id).replaceChildren();
  }
  byId('result').hidden = true;
  byId('sample').hidden = byId('input-panel').hidden = byId('scope').hidden = false;
  byId('source-title').textContent = 'Input';
  status(announce ? 'Session cleared. This cannot guarantee erasure from device memory or remove downloads.' : '');
  controls();
  if (announce) input.focus();
}

async function start(kind, value) {
  if (pending) return;
  const task = new AbortController();
  pending = task;
  controls();
  status('Inspecting locally…');
  try {
    let bytes, name;
    if (kind === 'file' || kind === 'clipboard-image') {
      checkSize(value.size);
      name = value.name;
      bytes = new Uint8Array(await value.arrayBuffer());
      if (bytes.length !== value.size) throw new Error('The file changed while being read. Select it again.');
    } else {
      name = kind === 'example' ? 'Synthetic record' : 'Text input';
      bytes = asBytes(value);
    }
    task.signal.throwIfAborted();
    const inspected = await inspect(bytes, { kind, name }, task.signal);
    if (pending !== task) return;
    current = inspected;
    input.value = '';
    showResult();
    setSource(inspected);
  } catch (error) {
    if (pending !== task) return;
    status(error instanceof DOMException ? 'Unable to read or inspect this input. Check file access and try again.' : error.message, true);
  } finally {
    if (pending === task) {
      pending = null;
      controls();
    }
  }
}

function showResult() {
  const r = current;
  const valid = r.text !== null;
  byId('sample').hidden = byId('input-panel').hidden = byId('scope').hidden = true;
  byId('result').hidden = false;
  byId('source-title').textContent = r.source.kind === 'example' ? 'Example inspection' : 'Inspection';
  byId('filename').textContent = safeName(r.source.name);
  byId('date').textContent = r.utc.replace('T', ' ').slice(0, 19) + ' UTC';
  byId('digest').textContent = r.hash;
  byId('origin').textContent = provenance(r.source.kind);
  byId('metrics').replaceChildren();
  for (const [label, amount] of [['Bytes', r.bytes.length], ['UTF-16 units', r.text?.length], ['Code points', r.points], ['Markers', r.count]]) {
    const group = element('div');
    group.append(element('dt', label), element('dd', amount == null ? '—' : number(amount)));
    byId('metrics').append(group);
  }
  byId('encoding').textContent = valid ? 'Valid UTF-8' : 'Invalid UTF-8';
  byId('badge').textContent = valid ? number(r.count) : '';
  byId('export-note').textContent = r.count > reportLimit
    ? 'Totals cover every marker. Reports include details for the first ' + number(reportLimit) + ' only.'
    : 'Includes source details and hash' + (r.count ? ' plus all marker positions.' : '.');
  for (const button of buttons) button.disabled = !valid && button.dataset.view !== 'hex';
  status(valid ? '' : 'Invalid UTF-8. Text and Unicode views are unavailable. The hash and hex view cover all original bytes.', !valid);
  showView('hex');
  byId('source-title').tabIndex = -1;
  byId('source-title').focus({ preventScroll: true });
}

function setViewInfo(total, step, unit, hint) {
  pageCount = Math.max(1, Math.ceil(total / step));
  const page = pages[mode];
  const start = step * page;
  byId('page').value = page + 1;
  byId('page').max = pageCount;
  byId('pager').hidden = pageCount === 1;
  byId('pages').textContent = 'of ' + number(pageCount);
  byId('prev').disabled = !page;
  byId('next').disabled = page + 1 >= pageCount;
  byId('range').textContent = total ? unit + ' ' + number(start) + '–' + number(Math.min(total, start + step) - 1) + ' of ' + number(total) : '0 ' + unit.toLowerCase();
  byId('explain').textContent = hint;
}

const compact = window.matchMedia('(max-width: 760px)');
const narrow = window.matchMedia('(max-width: 465px)');
for (const media of [compact, narrow]) media.addEventListener('change', () => {
  if (current && mode === 'hex') showView(mode);
});

function showHex() {
  const columns = narrow.matches ? 4 : compact.matches ? 8 : 16;
  const table = element('table', undefined, 'hex');
  table.setAttribute('aria-label', 'Hex dump with hexadecimal byte offsets and printable ASCII');
  const top = table.createTHead().insertRow();
  for (const label of ['Offset', ...Array.from({ length: columns }, (_, i) => hex(i)), 'ASCII']) top.append(element('th', label));
  const body = table.createTBody();
  for (const row of hexRows(current.bytes, pages.hex, columns)) {
    const tr = body.insertRow();
    tr.append(element('th', hex(row.offset, 8)));
    const ascii = element('td');
    for (let j = 0; j < columns; j++) {
      const offset = row.offset + j;
      const active = selected && offset >= selected.byte && offset < selected.byte + selected.hex.split(' ').length;
      tr.append(element('td', row.values[j] || '', active ? 'hit' : ''));
      if (row.values[j]) ascii.append(element(active ? 'mark' : 'span', row.ascii[j]));
    }
    tr.append(ascii);
  }
  if (current.bytes.length) view.append(table);
  else view.append(element('p', 'This file contains no bytes.', 'empty'));
  setViewInfo(current.bytes.length, hexStep, 'Bytes',
    'Offsets start at zero. The first column is hexadecimal. Dots stand in for bytes outside printable ASCII.');
  if (selected && view.querySelector('td.hit')) {
    byId('explain').textContent = selected.code + ' at byte ' + number(selected.byte) + ' · ' + selected.hex +
      (Math.floor(selected.byte / hexStep) !== Math.floor((selected.byte + selected.hex.split(' ').length - 1) / hexStep)
        ? ' · This sequence spans two pages.' : ' · Highlighted in hex and ASCII.');
  }
}

function jump(item) {
  selected = item;
  pages.hex = Math.floor(item.byte / hexStep);
  showView('hex');
  byId('panel').focus({ preventScroll: true });
  byId('panel').scrollIntoView({ block: 'nearest' });
  view.querySelector('td.hit')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function showText() {
  const pre = element('pre', undefined, 'decoded');
  for (const item of textWindow(current, pages.text)) {
    if (!item.code) {
      pre.append(document.createTextNode(item.literal));
      continue;
    }
    const label = element('mark', item.code);
    label.title = item.name + ' · byte ' + item.byte;
    pre.append(label);
    if (item.code === 'U+000A') pre.append('\n');
  }
  view.append(current.points ? pre : element('p', 'No text to display.', 'empty'));
  setViewInfo(current.points, textStep, 'Code points',
    'Markers are shown as code labels. A line feed also starts a new line. Open Unicode to inspect individual positions.');
}

function showMarkers() {
  if (current.count) {
    const table = element('table', undefined, 'markers');
    table.setAttribute('aria-label', 'Unicode markers in source order');
    const top = table.createTHead().insertRow();
    const headings = ['Character', 'Byte', 'UTF-16', 'Point', 'UTF-8 bytes'];
    for (const label of headings) top.append(element('th', label));
    const body = table.createTBody();
    for (const item of findings(current, pages.unicode * markerStep, markerStep)) {
      const tr = body.insertRow();
      const title = element('th');
      title.scope = 'row';
      title.append(element('code', item.code), element('span', item.category), element('b', item.name));
      tr.append(title);
      for (const value of [item.byte, item.utf16, item.point]) {
        const cell = tr.insertCell();
        cell.dataset.title = headings[cell.cellIndex];
        cell.append(String(value));
      }
      const action = element('button', item.hex);
      action.type = 'button';
      action.setAttribute('aria-label', 'Show ' + item.hex + ' at byte ' + item.byte + ' in hex');
      action.addEventListener('click', () => jump(item));
      const bytes = tr.insertCell();
      bytes.dataset.title = headings[4];
      bytes.append(action);
    }
    view.append(table);
  } else {
    view.append(element('p', 'No characters from the selected Unicode categories were found.', 'empty'));
  }
  setViewInfo(current.count, markerStep, 'Markers',
    'Byte, UTF-16 unit and code point positions start at zero. Select a byte sequence to locate it in hex. Formatting may be intentional.');
}

function showView(which) {
  if (!current) return;
  mode = which;
  for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.view === mode));
  view.classList.toggle('short-list', mode === 'unicode' && current.count <= 6);
  view.replaceChildren();
  view.scrollLeft = view.scrollTop = 0;
  if (mode === 'hex') showHex();
  if (mode === 'text') showText();
  if (mode === 'unicode') showMarkers();
}

function go(page) {
  if (Number.isInteger(page) && page >= 0 && page < pageCount && page !== pages[mode]) {
    pages[mode] = page;
    showView(mode);
  }
  byId('page').value = pages[mode] + 1;
}

function download(type) {
  if (!current) return;
  const body = formatReport(makeReport(current), type);
  const mime = type === 'json' ? 'application/json' : 'text/plain';
  const url = URL.createObjectURL(new Blob([body], { type: mime + ';charset=utf-8' }));
  urls.add(url);
  const link = element('a');
  link.href = url;
  link.download = 'inspection-' + current.utc.replace(/[:.-]/g, '') + '.' + type;
  link.click();
  setTimeout(() => release(url), 1500);
}

input.addEventListener('input', () => { status(''); controls(); });
input.addEventListener('paste', event => {
  if (!event.clipboardData) return;
  const screenshot = [...event.clipboardData.files].find(f=>f.type==='image/png');
  if(screenshot && !input.value && !current && !pending){event.preventDefault();start('clipboard-image',screenshot);return;}
  const pasted = event.clipboardData.getData('text/plain');
  try {
    checkSize(pasted.length);
    asBytes(input.value.slice(0, input.selectionStart) + pasted + input.value.slice(input.selectionEnd));
  } catch (error) {
    event.preventDefault();
    status(error.message, true);
    controls();
  }
});
input.addEventListener('keydown', e => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); byId('run').click(); }
});
byId('choose').addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', () => {
  const file = fileInput.files[0];
  fileInput.value = '';
  if (file) start('file', file);
});
byId('run').addEventListener('click', () => start('text', input.value));
byId('sample').addEventListener('click', () => start('example', sample));
byId('reset').addEventListener('click', () => clearSession());
for (const button of buttons) button.addEventListener('click', () => showView(button.dataset.view));
byId('prev').addEventListener('click', () => go(pages[mode] - 1));
byId('next').addEventListener('click', () => go(pages[mode] + 1));
byId('page').addEventListener('change', e => go(Number(e.target.value) - 1));
byId('page').addEventListener('keydown', e => {
  if (e.key === 'Enter') { e.preventDefault(); go(Number(e.target.value) - 1); }
});
for (const type of ['json', 'txt']) byId(type).addEventListener('click', () => download(type));
window.addEventListener('pagehide', () => clearSession(false));
const dropPanel=byId('input-panel');
for (const event of ['dragover','drop']) document.addEventListener(event, e => e.preventDefault());
dropPanel.addEventListener('dragover',e=>{
  if(!pending&&!current&&!input.value&&e.dataTransfer.types.includes('Files')){
    e.dataTransfer.dropEffect='copy';dropPanel.classList.add('drop-active');
  }else e.dataTransfer.dropEffect='none';
});
dropPanel.addEventListener('dragleave',e=>{if(!dropPanel.contains(e.relatedTarget))dropPanel.classList.remove('drop-active')});
dropPanel.addEventListener('drop',e=>{
  dropPanel.classList.remove('drop-active');
  if(pending||current||input.value)return;
  const files=e.dataTransfer.files;
  if(files.length!==1){status('Drop exactly one file, not a folder or URL.',true);controls();return;}
  const item=e.dataTransfer.items[0];
  if(item?.webkitGetAsEntry?.()?.isDirectory){status('Folders are not supported.',true);controls();return;}
  start('file',files[0]);
});
clearSession(false);
