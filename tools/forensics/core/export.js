import { findings } from './inspect.js';
import { ucdVersion, safeName } from './unicode.js';

export const reportLimit = 1000;

export function provenance(kind) {
  if (kind === 'file') return 'SHA-256 covers the original file bytes, including any line endings and byte order mark.';
  if (kind === 'clipboard-image') return 'SHA-256 covers the PNG bytes exposed by the browser clipboard; these may differ from the original capture file.';
  if (kind === 'example') return 'Synthetic example. SHA-256 covers the UTF-8 bytes of the sample.';
  return 'SHA-256 covers the UTF-8 representation received in this text field. The source file or clipboard may differ.';
}

export function makeReport(record) {
  const markers = findings(record, 0, reportLimit);
  return {
    schema: 'web-forensic-workbench/1',
    operation: 'inspect',
    inspectionUtc: record.utc,
    exportUtc: new Date().toISOString(),
    source: { ...record.source, sizeBytes: record.bytes.length, sha256: record.hash, scope: provenance(record.source.kind) },
    parameters: { decoder: 'UTF-8, strict, preserve BOM', normalization: 'none', unicode: ucdVersion,
      positions: 'zero-based byte, UTF-16 unit and Unicode code point', limitMarkers: reportLimit },
    result: { validUTF8: record.text !== null, utf16Units: record.text?.length ?? null,
      codePoints: record.points, markerCount: record.count, categories: record.count === null ? null : record.categories,
      omitted: record.count === null ? null : record.count - markers.length, markers }
  };
}

export function formatReport(report, type) {
  if (type === 'json') {
    return JSON.stringify(report, null, 2).replace(/[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069\u2028\u2029]/g,
      c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
  }
  const { source, result, parameters } = report;
  const lines = [
    'Web Forensic Workbench / P1', 'Operation: ' + report.operation,
    'Inspection UTC: ' + report.inspectionUtc, 'Export UTC: ' + report.exportUtc,
    'Input: ' + safeName(source.name), 'Source type: ' + source.kind,
    'Bytes: ' + source.sizeBytes, 'SHA-256: ' + source.sha256, source.scope,
    'Decoder: ' + parameters.decoder, 'Normalization: ' + parameters.normalization,
    'Unicode: ' + parameters.unicode, 'Positions: ' + parameters.positions,
    'UTF-8: ' + (result.validUTF8 ? 'valid' : 'invalid (Unicode analysis unavailable)')
  ];
  if (result.validUTF8) {
    lines.push('UTF-16 units: ' + result.utf16Units, 'Code points: ' + result.codePoints,
      'Markers: ' + result.markerCount, 'By category: ' + JSON.stringify(result.categories),
      'Detail limit: ' + parameters.limitMarkers, 'Markers omitted: ' + result.omitted,
      '', 'Byte\tUTF-16\tPoint\tCode\tName\tCategory\tHex');
    for (const m of result.markers) {
      lines.push([m.byte, m.utf16, m.point, m.code, m.name, m.category, m.hex].join('\t'));
    }
  }
  return lines.join('\n') + '\n';
}
