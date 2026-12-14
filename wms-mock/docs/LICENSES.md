# Licences of added dependencies (wms-mock)

All are free and open-source. No API keys, no paid SDKs, no proprietary tiles.

| Package | Version | Licence | Use |
|---|---|---|---|
| react, react-dom | 18.3.1 | MIT | UI |
| react-router-dom | 6.30.6 | MIT | Routing (same major as cortex-base) |
| @medusajs/ui | 4.2.14 | MIT | Components (public build of the forked kit) |
| @medusajs/icons | 2.22.7 | MIT | Icons |
| @medusajs/ui-preset | 2.22.7 | MIT | Tailwind preset / tokens |
| msw | 3.0.10 | MIT | Mock API (service worker + in-page fallback) |
| @faker-js/faker | 10.6.0 | MIT | Seed data (fixed seed, en_IN) |
| maplibre-gl | 6.22.0 | BSD-3-Clause | Maps (OSM raster tiles online, bundled offline style) |
| @turf/turf | 7.5.1 | MIT | Geo helpers |
| echarts | 6.1.0 | Apache-2.0 | Charts |
| @xyflow/react | 13.1.0 | MIT | P&ID builder canvas |
| driver.js | 1.14.0 | MIT | Guided tours |
| i18next, react-i18next | 27.2.12, 18.0.3 | MIT | Hindi / English |
| date-fns, date-fns-tz | 4.4.0, 3.2.0 | MIT | Dates (IST) |
| zod, react-hook-form | 4.6.7, 7.93.0 | MIT | Forms / validation |
| vite, @vitejs/plugin-react | 6.4.6, 4.7.0 | MIT | Build (dev) |
| tailwindcss, postcss, autoprefixer | 3.4.19, 8.5.35, 10.7.1 | MIT | CSS (dev) |
| typescript | 5.9.3 | Apache-2.0 | Types (dev) |
| @playwright/test | 1.63.0 | Apache-2.0 | E2E tests (dev) |
| epanet-js | 0.9.0 | MIT | EPANET in the browser. v1.4 pins its EPANET **2.2** engine (`epanet-js/engines/v2.2`, the EPANET toolkit is MIT) in a Web Worker for every run, the upload trial run and the build-time base results (D-63). The 2.2 WebAssembly is embedded as a generated base64 module (`src/wms/modules/hyd/engine22.wasm.ts`). |
| @mlightcad/libredwg-web (LibreDWG) | 0.9.11 | **GPL-3.0** | DWG reader (WebAssembly) for the Proposed DWG import (D-59), vendored in `src/wms/modules/v13/dwg/vendor/` with its licence. Licence to be cleared before production (OQ-D4). |

Data and assets
- **OpenStreetMap** data: © OpenStreetMap contributors, ODbL 1.0. v1.4 bundles an offline street extract for the five pilot towns (`src/wms/modules/ghm/streets/*.json`, built by `scripts/v14/build-streets.mjs`), credited in every map's attribution. Online raster tiles are Proposed and off (V14-Q5) and must follow the OSM tile usage policy if switched on.
- **EPyT** 2.3.5.4 (EUPL-1.2) and **pyproj** 3.6.1 (MIT): build / test time only, for the model QA (`scripts/v14/check-models.py`). Not shipped; their outputs (`hyd/data/qa.json`, MODEL_QA.md) are committed.
- **Delivered EPANET models** (`.inp`, UMPESL): bundled gzip + base64 in `ghm/inp/models.ts` as samples; title lines other than Scenario and Date, and any line that looks like personal data, are dropped (`scripts/v14/sources.mjs`).
- **Voltas-main** delivered network data and decoder: MIT (© 2026 viveksridhar-ux). The GIS map tools in `src/wms/modules/ghm/gisTools.ts` and `GisPanels.tsx` follow its behaviour (theming, map filter, GIS QA, trace, connection lines, print sheet). They are rewritten in TypeScript; no code was copied verbatim.
- **Plus Jakarta Sans** 5.3.1 (v1.5, Figma font): SIL Open Font License 1.1, self-hosted woff2 via `@fontsource/plus-jakarta-sans` (no Google Fonts call).
- **Material Symbols** 0.51.0 (v1.5, Figma icon names): Apache License 2.0, SVGs from `@material-symbols/svg-400` (dev dependency; only icons that are imported get bundled).
- **Inter, Roboto Mono, Noto Sans Devanagari** fonts embedded in the v1.2 kit CSS: SIL Open Font License 1.1.
- Instrument images: taken from the v1.2 HTML (`__IMG__`, Module 2 Final UI); project-owned design assets.
