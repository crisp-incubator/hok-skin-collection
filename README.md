# HoK Skin Wishlist

A local-first skin wishlist for the China version of Honor of Kings. The runtime uses Python 3's standard library and browser JavaScript modules; it has no third-party runtime dependencies. `server.py` binds to `127.0.0.1` and serves the app, local state, metadata extraction, and image assets.

## Architecture

| Component | Responsibility |
| --- | --- |
| `server.py` | HTTP API, official-page parsing, constrained artwork proxy, atomic state writes |
| `app.js` | Editable interface, filtering, selection, drafts, and export orchestration |
| `computer-store.js` and `storage.js` | Local-file state transport, normalization, and browser preference migration |
| `grouping.js`, `levels.js`, and `statistics.js` | Collection, hero, lane, level, and Tier calculations |
| `image-export.js` | Single-image PNG generation |
| `site_export.py`, `static-viewer.html`, and `static-viewer.js` | Read-only, single-file HTML export |

## Persistence and data model

`data/wishlist.json` stores a `revision`, a `skins` array, and unfinished `drafts`. The server writes through a temporary file and `os.replace`; revisions detect conflicting updates. Legacy skin and draft data in browser storage is migrated to this file. Browser storage retains only the sort and cover-mode preferences. Card selection is held in memory for the current page session.

Each skin has an ID, hero and skin names, Tier 0–5, official level, ownership status, optional notes, source URL, lane assignments, and artwork URLs. `collections` supports multiple series memberships and optional nested subgroups. No hero catalog is bundled; hero names come from saved skins. A skin assigned to multiple lanes or collections appears in each relevant group.

## Metadata and assets

`GET /api/skin` accepts only official `pvp.qq.com/coming/v2/skins/*.shtml` HTTPS pages. The parser extracts names, level, collection metadata, and separate background and portrait artwork URLs. Known exceptions are recorded in `server.py`.

`GET /api/artwork` proxies images from the two supported official image hosts with an 8 MB response limit and no redirects. The same-origin response allows the browser to draw artwork into a PNG canvas.

## Exports

`GET /api/export-site` produces a read-only HTML snapshot with CSS, JavaScript, and skin data inlined. Artwork remains on its original online URLs. JSON backup export preserves the editable data.

PNG export uses five columns and as many rows as needed for the selected or filtered skins, followed by a count tile. Skin tiles contain only artwork, with no labels or spacing. The output is rendered at 3× scale (3,720 pixels wide). Large images are encoded row by row with `CompressionStream('deflate')` to avoid full-canvas height limits. Output size and generation time grow with the number of skins.

## Tests

`npm test` runs the Node.js tests and Python `unittest` suite.
