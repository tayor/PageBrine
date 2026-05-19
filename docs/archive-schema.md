# PageBrine Archive Schema

PageBrine writes human-inspectable files into the user-selected archive folder.

```text
PageBrine Archive/
  pagebrine-manifest.json
  index/
    search-index.json
    url-index.json
  captures/
    example.com/
      2026/
        05/
          2026-05-15T08-30-22-000Z_000001000002/
            metadata.json
            content.txt
            article.json
            dom.html
            screenshot.png
            thumbnail.png
            assets-manifest.json
```

## `pagebrine-manifest.json`

Tracks archive-level metadata:

- `schemaVersion`
- `archiveName`
- `createdAt`
- `updatedAt`
- `extensionVersion`
- `captureCount`
- `indexVersion`
- `encryption`

## `metadata.json`

Tracks capture-level evidence:

- `captureId`
- `capturedAt`
- `url`
- `normalizedUrl`
- `canonicalUrl`
- `domain`
- `title`
- `language`
- `captureStatus`
- `captureWarnings`
- `browser`
- `viewport`
- `files`
- `hashes`
- `tags`
- `notes`
- `collectionIds`
- `favorite`
- `encrypted`
- `screenshotMode`

## Capture Files

- `content.txt`: extracted visible text.
- `article.json`: article-like parsed content.
- `dom.html`: sanitized DOM snapshot with scripts and event handlers removed.
- `screenshot.png`: captured screenshot. Visible viewport is guaranteed; full-page beta may be partial.
- `thumbnail.png`: current capture thumbnail.
- `assets-manifest.json`: referenced images, stylesheets, scripts, fonts, and links. Default behavior records references without refetching remote assets. Already-loaded canvas-readable images may be saved under `assets/images/`.
- `ocr.txt`: text found by the browser's local OCR API when available.
- `*.enc`: encrypted versions of text, article, DOM, OCR, and other local text files when encrypted capture mode is enabled.

## Index Files

- `index/search-index.json`: local search documents used by the extension.
- `index/url-index.json`: captures grouped by normalized URL for version history.

The search index is rebuildable from capture folders that contain `metadata.json` and `content.txt`.
