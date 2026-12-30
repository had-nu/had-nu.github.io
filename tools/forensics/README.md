# Web Forensic Workbench · P0

Inspect one local file or a text sample. Start with **Load example**, open **Unicode**, then select the bytes next to **ZERO WIDTH SPACE**. The hex view highlights `E2 80 8B` starting at byte 23. **Clear session** returns to the input screen.

## Implemented

- **Import file** reads the selected file once, including any BOM and original line endings. Its SHA-256 covers the bytes read from the file. The tool has no file write API.
- **Inspect text** uses the UTF-8 bytes of the text received in the field. The OS or browser may change clipboard content or line endings before inspection. Use the original file for file-level verification. Clear a draft to switch to file input. Ctrl+Enter or Cmd+Enter starts inspection.
- **Hex** displays 256 bytes per page, with hexadecimal row offsets, hexadecimal column indices and printable ASCII. A dot substitutes for each byte outside 0x20 through 0x7E. The display adapts to 4, 8 or 16 bytes per row.
- **Text** decodes strict UTF-8 with the BOM preserved. It shows 512 code points per page. Selected markers appear as labels. A line feed also starts a new line. Pages may split a grapheme cluster.
- **Unicode** lists markers in source order. The decimal byte offset, UTF-16 unit index and Unicode code point index are all zero-based. None measures visible glyphs. Select a byte sequence to jump to hex. If a sequence crosses a page boundary, use Next to see the rest.
- **Export JSON** and **Export TXT** generate a local report when requested. It includes the source name and type, hash scope, size, SHA-256, UTC timestamps from the device clock, decoding policy, totals, categories and marker details. JSON retains the file name. The display and TXT escape special filename characters. Reports omit raw input but can still disclose sensitive data.

## Boundaries

The 4 MiB limit applies to file bytes or the received UTF-8 representation. Oversized inputs are rejected in full. Empty files are accepted. Invalid UTF-8 leaves the digest and hex view available, with unavailable text metrics represented by null in JSON. No charset guessing or Unicode normalization is applied. Unpaired input surrogates are rejected.

All markers can be paged through. Each report includes detail for up to the first 1,000 markers and a count of the remainder. This bounds download size on dense input. Use the complete totals and check the omitted count before drawing conclusions.

The local table uses selected and reformatted Unicode Character Database 15.1.0 data from UnicodeData, NameAliases, PropList and DerivedCoreProperties. It covers Cc, Cf, default ignorables, whitespace except ordinary U+0020, variation selectors, bidirectional controls and U+2800. Local labels group findings for display. Reserved default ignorables have an unassigned label. This selection cannot detect every visually deceptive character. Line endings, joining and variation selectors are common in ordinary text. No intent or risk score is inferred. The Unicode copyright and permission notice is included in `core/unicode.js`.

## Operation and privacy

Open `/tools/forensics/` over HTTPS or localhost. This static page uses native modules, browser File APIs, TextDecoder, TextEncoder and Web Crypto. The page reuses the site's local fonts, CSS and seal. No build step, backend, service worker, analytics, package installation or VM is needed.

After static assets load, inspection and downloads run in this tab. The CSP blocks connections. No input is rendered as executable HTML. No session records are written to browser storage. Clearing a session or leaving the page removes application references, clears the UI, cancels pending display updates and revokes temporary download URLs. The browser controls memory, clipboard, extensions, downloads and caches. Clearing the page cannot ensure secure erasure. Keep originals separately and inspect sensitive material only in an appropriate environment.

## Components and verification

- `app.js` handles user input, view state, accessible rendering and explicit downloads.
- `core/inspect.js` handles byte views, UTF-8 decoding and sparse position indexes. `core/integrity.js` calculates the digest.
- `core/unicode.js` provides the marker table. `core/export.js` constructs and serializes the inspection record.
- `tests/` uses synthetic fixtures and browser APIs. No real investigation data is included.

From the portfolio root, run `python3 -m http.server 8000 --bind 127.0.0.1` for local review. Visit <http://127.0.0.1:8000/tools/forensics/tests/> for 19 checks. Visit <http://127.0.0.1:8000/tools/forensics/> for the interface.

Verified in Chromium 138 on a local static copy and in the standalone HTML. Tests covered known SHA-256 values, multibyte offsets, Unicode markers, invalid encodings, dense and sparse input, hostile-looking synthetic markup, both downloads, cancellation and offline operation. The local static copy was also tested with a 4 MiB file and oversized input. Responsive checks used browser widths from 320 to 1,280 CSS pixels. Physical phones, Safari, Firefox and the hosted deployment remain unverified.

## Scope

There are no experimental integrations enabled. Comparison, frequencies, transformations, operation history and capture belong to a future review. TERMINUS integration and any local alternative are separate decisions. The workbench operates independently today.
