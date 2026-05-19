# PageBrine

PageBrine is a private, local-first Chrome extension for saving, searching, comparing, and exporting webpages you have already accessed. It stores archive files in a folder you choose on your own device and does not use accounts, telemetry, analytics, remote indexing, or cloud storage.

## Current Status

This repository contains the production MV3 extension source, Chrome Web Store submission materials, and GitHub Pages landing site for PageBrine.

## Development

```bash
npm install
npm run dev
npm run verify
```

Useful commands:

- `npm run build` builds the unpacked MV3 extension into `dist/`.
- `npm run package` creates the Chrome Web Store ZIP.
- `npm run assets:screenshots` regenerates store screenshots from the built extension in demo mode.
- `npm run verify` runs type checks, unit tests, packaging, Playwright checks, build validation, privacy checks, asset checks, and dependency checks.

## Build And Package

```bash
npm run package
```

The Chrome Web Store upload artifact is written to:

```text
release/pagebrine-extension.zip
```

ZIP export includes the selected capture folders, screenshots, sanitized DOM, extracted text, asset manifests, and the search index when the archive folder permission is connected. ZIP import restores the search index and writes capture files back into the selected archive folder when write permission is available.

## Privacy Model

- Archive files stay in the local folder selected by the user.
- PageBrine does not upload archived content, URLs, screenshots, metadata, or search indexes.
- PageBrine does not include analytics, advertising, crash reporting, remote logging, or external API calls.
- Optional advanced features such as encryption are local-only.

## Repository Layout

- `src/` - Manifest V3 extension source.
- `tests/` - Unit and integration tests for archive behavior and UI support code.
- `scripts/` - Build, packaging, and release verification scripts.
- `docs/archive-schema.md` - Archive folder schema.
- `docs/limitations.md` - Browser/platform and roadmap limitations.
- `site/` - Static GitHub Pages site and privacy page.
- `chrome-store/` - Store listing copy, reviewer notes, and required image assets.
- `mockups/` - Product UI references used as the visual baseline.

## License

Apache-2.0. See [LICENSE](LICENSE).
