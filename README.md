# The Earth Archive

An independent project to make historical public environmental records accessible and easier to preserve. The project is not affiliated with the EPA, Harvard, or the Internet Archive.

## Website

This is a static website. Open `index.html` locally or publish from the `main` branch root using GitHub Pages. No paid hosting, database, or build tools are required. Full archive search uses a remote read-only index; serve via HTTP(S) rather than opening the file directly.

## What's included

- Accessible responsive navigation, a curated starter catalog, and a full-archive interface at `archive.html`.
- Remote search of PDF and HTML records in Harvard's publicly available full-text index; browse the indexed documents without keywords.
- Individual filename and URL search at `files.html` across WACZ capture indexes, with HTTP byte-range extraction of individual captured payloads. Counts may differ from the reported unique-file inventory; failed packages, damaged or missing capture payloads, and unusually large files are reported rather than silently omitted.
- All 14 published WACZ preservation packages covering 345,455 unique files in Harvard's December 22, 2026 inventory. The packages can be downloaded or opened in ReplayWeb.page.
- CSV export for the starter catalog or the current full-archive results page, and downloadable JSON record metadata.
- Direct links to original EPA addresses and Harvard's preserved copies; capture dates and archive package identifiers for provenance.
- An explanation of the 2026 planned EPA archive retirement and the review status as reported on December 30, 2026.

## Scope and preservation

Our local catalog and package manifest are metadata, **not a complete independent copy of the EPA archive**. Not every file is indexed for full-text search. The published preservation packages include additional file types. Full archive availability depends on the credited external providers. Original archived documents are hosted by credited preservation providers. For preservation packages and original files, see the Source Cooperative collection below. Some historic documents or interactive features may be incomplete.

## Credited sources

- [U.S. EPA Web Archive](https://archive.epa.gov/)
- [Harvard Law School Library, Public Data Project: EPA Archive Mirror](https://lil.law.harvard.edu/epa-archive-mirror/)
- [Harvard's archive announcement, December 11, 2026](https://lil.law.harvard.edu/blog/2026/12/11/announcing-the-epa-archive-mirror/)
- [Source Cooperative: Harvard EPA archive packages and methodology](https://source.coop/harvard-lil/epa-archive)
- [Internet Archive: EPA Archive Search](https://wayback-labs.sf.archive.org/epa/)
- [Environmental Data and Governance Initiative statement](https://envirodatagov.org/environmental-and-public-health-groups-warn-epa-archive-closure-threatens-access-to-decades-of-pollution-records/)
- [EPA ECHO facility search](https://echo.epa.gov/)

## File organization

- `index.html` - interface, starter catalog, search and export tools.
- `data/catalog.json` - downloadable machine-readable catalog. Keep it synchronized with the inline fallback catalog when adding entries.
- `archive.html` and `assets/full-archive.js` - full archive search, package browsing and download interface.
- `files.html`, `assets/file-search.js`, `assets/file-worker.js`, `assets/wacz-files.js` - file-level search and download from WACZ CDX indexes; requires a modern browser with HTTP range and decompression support. Use preserved viewer if a capture cannot be extracted.
- `data/collection.json` - source package manifest, sizes and integrity checksums.
- `assets/vendor/` - Apache-2.0 sql.js-httpvfs client and worker (version 0.8.12); runtime WebAssembly loaded from pinned jsDelivr URL.
- `.nojekyll` - serve the static files directly.

Verify sources and preserve original capture details before adding entries. Never present a linked record as independently stored.
