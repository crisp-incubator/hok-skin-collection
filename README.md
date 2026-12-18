# HoK Skin Wishlist

A local-first skin wishlist for the China version of Honor of Kings. The application uses JavaScript throughout, requires Node.js 20 or newer, and has no third-party runtime dependencies. The Node server binds to `127.0.0.1`. Completed requests are logged with their method, path, status, and duration; query strings are omitted.

## Architecture

| Component | Responsibility |
| --- | --- |
| `src/server/server.js` | HTTP API and constrained static-file server |
| `src/server/skin-parser.js` | Official-page metadata extraction and URL validation |
| `src/server/state-store.js` | Revisioned, atomic local-file persistence |
| `src/server/site-export.js` | Read-only, single-file HTML assembly |
| `src/client/app.js` | Editable interface, filtering, selection, drafts, and export orchestration |
| `src/client/domain/` | Skin normalization, grouping, levels, cover choice, and statistics |
| `src/client/ui/` | Reusable filter and shortcut controls |
| `src/client/export/image-export.js` | Single-image PNG generation |
| `src/client/static-viewer.*` | Read-only exported interface |

## Persistence and data model

`data/wishlist.json` stores a `revision`, a `skins` array, and unfinished `drafts`. The server writes through a temporary file and an atomic rename; revisions detect conflicting updates. Legacy skin and draft data in browser storage is migrated to this file. Browser storage retains only the sort and cover-mode preferences. Card selection is held in memory for the current page session.

Each skin has an ID, hero and skin names, Tier 0–5, official level, ownership status, optional notes, source URL, lane assignments, and artwork URLs. `collections` supports multiple series memberships and optional nested subgroups. No hero catalog is bundled; hero names come from saved skins. A skin assigned to multiple lanes or collections appears in each relevant group.

## Metadata and assets

`GET /api/skin` accepts only official `pvp.qq.com/coming/v2/skins/*.shtml` HTTPS pages. The parser extracts names, level, collection metadata, and separate background and portrait artwork URLs. Known exceptions are recorded in `src/server/skin-parser.js`.

`GET /api/artwork` proxies images from the two supported official image hosts with an 8 MB response limit and no redirects. The same-origin response allows the browser to draw artwork into a PNG canvas.

## Exports

`GET /api/export-site` produces a read-only HTML snapshot with CSS, JavaScript, and skin data inlined. Artwork remains on its original online URLs. JSON backup export preserves the editable data.

PNG export chooses its grid from the skin count and artwork aspect ratio, targeting a 4:3 image while limiting empty cells. It contains only artwork, with no count tile, labels, or spacing. Incomplete final rows are transparent. Output resolution adapts between 1× and 3× to keep width within 12,000 pixels and, when possible, area within 100 megapixels. Large images are encoded row by row with `CompressionStream('deflate')` to avoid full-canvas height limits. Output size and generation time grow with the number of skins.

## Tests

`npm test` runs the Node.js test suite, including parser, state, API, export, and client-domain tests.
