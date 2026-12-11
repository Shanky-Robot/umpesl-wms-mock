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
| epanet-js | 0.9.0 | MIT | Build-time hydraulic solve only (dev); the app ships precomputed JSON |

Data and assets
- **OpenStreetMap** raster tiles (online only): © OpenStreetMap contributors, ODbL. Offline fallback style is bundled.
- **Voltas-main** delivered network data and decoder: MIT (© 2026 viveksridhar-ux).
- **Inter, Roboto Mono, Noto Sans Devanagari** fonts embedded in the v1.2 kit CSS: SIL Open Font License 1.1.
- Instrument images: taken from the v1.2 HTML (`__IMG__`, Module 2 Final UI); project-owned design assets.
