# Subtitle Review Studio Web

Cloudflare Pages version of a local-first subtitle proofreading workspace.

## Product Boundary

- YouTube videos are embedded through the YouTube iframe player.
- Local videos are opened with browser `File` objects and never uploaded.
- SRT files are parsed, edited, converted, saved, and exported in the browser.
- The Cloudflare Function only reads YouTube metadata for playlist import.
- No account system, no D1/R2/KV user project storage in the first version.

## Development

```powershell
npm install
npm run dev
npm test
npm run build
```

## Cloudflare Pages

Build command:

```powershell
npm run build
```

Build output directory:

```text
dist
```

Environment variable:

```text
YOUTUBE_API_KEY=<your YouTube Data API key>
```

`wrangler.toml` sets the Pages output directory and the default YouTube API base URL.

## Implemented

- Vite + React + TypeScript app shell
- SRT parser and serializer
- Simplified/Traditional conversion via `opencc-js`
- IndexedDB draft save
- YouTube URL parsing
- Cloudflare Pages Function for playlist metadata import
- Batch export plan using video titles
- ZIP export for `.zh-Hans.srt` and `.zh-Hant.srt`
- Unit tests for SRT, export naming, and YouTube URL parsing

## Next Engineering Items

- Add project-package export/import as JSON.
- Add explicit subtitle-to-video rematching UI for mismatched batch imports.
- Add YouTube iframe current-time adapter for live subtitle following.
- Split the OpenCC conversion bundle with dynamic import to reduce first-load JS.
- Add Playwright E2E for import, edit, and ZIP export.
