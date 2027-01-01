# Web Forensic Workbench · P1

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

From the portfolio root, run `python3 -m http.server 8000 --bind 127.0.0.1` for local review. Visit <http://127.0.0.1:8000/tools/forensics/tests/> for 27 checks. Visit <http://127.0.0.1:8000/tools/forensics/> for the interface.

P0 and P1 verified in Chromium 138 on a local static copy. The P0 standalone HTML was also verified. Tests covered known SHA-256 values, multibyte offsets, Unicode markers, invalid encodings, dense and sparse input, hostile-looking synthetic markup, both downloads, cancellation and offline operation. The local static copy was also tested with a 4 MiB file and oversized input. Responsive checks used browser widths from 320 to 1,280 CSS pixels. Physical phones, Safari, and Firefox remain unverified.

## Scope

There are no experimental integrations enabled. The workbench operates independently of any command-line runtime.

## P1 · Practical analysis

- Drop exactly one file into the input panel. The page prevents navigation on all drops, rejects folders, multiple files and oversized inputs, and never opens imported content as executable HTML. A PNG from the clipboard may be pasted into the empty input; its digest covers the clipboard bytes actually supplied by the browser, not necessarily the original screenshot.
- Compare a second explicitly imported file or text sample at aligned, zero-based byte offsets (including insertions/deletions as positional differences). When both are valid UTF-8 and at most 1 Mi UTF-16 units, compare exact LF-separated lines at aligned line numbers. No alignment or edit-distance inference is applied.
- Calculate complete byte frequencies, overlapping adjacent-byte pairs, and Unicode code-point frequencies for valid UTF-8. Repeated-line counts are exact for text up to 1 Mi UTF-16 units. The interface displays bounded previews; the log retains all byte counts and up to 100 details for other frequency results. Raw repeated-line previews are not exported.
- Explicit Base64 and hexadecimal encoding/decoding and Unicode-code-point reversal produce a separate download with its own SHA-256. Base64 requires its standard canonical alphabet and padding; decoders ignore only ASCII spaces, tabs, CR and LF. Invalid data is rejected. No Unicode normalization or grapheme reversal. Source and generic derivative are limited to 4 MiB.
- Crop a static PNG selected as the input. The screenshot must be at most 4 MiB, 4096 pixels per side and 8 megapixels. The crop is a browser-rendered PNG derivative with its own hash (maximum 36 MiB), exact coordinates and source hash in the log. It is not a byte-preserving PNG transformation; ancillary metadata is not copied. The original remains untouched. No screen recording or automatic capture.
- Export the session log as JSON, TXT or Markdown. It retains source hashes, UTC times, operation parameters, bounded results and failed operation messages, up to 100 entries. No persistent storage. The existing per-source inspection reports remain available; session exports can contain sensitive file names and positions.

P2 decision: TERMINUS is a separate experimental x86 browser emulator, not a component of this page. Its project documents file transfer, filesystem isolation and resource controls as unfinished, so the existing P0 shell is not suitable for importing evidence here. No WASM runtime, remote CLI or VM is embedded in the Workbench. See the separate local CLI profile for the alternative.

For the synthetic browser integration checks, install Playwright for Python plus Pillow in an isolated virtual environment, install Chromium with Playwright, and execute `python3 tools/forensics/tests/browser-p1.py` from the portfolio checkout. Set `CHROMIUM_PATH` to an already installed Chromium executable if needed. No investigation data is used.
