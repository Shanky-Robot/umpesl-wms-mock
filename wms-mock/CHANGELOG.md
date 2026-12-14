# Changelog – UMPESL WMS Phase 1 clickable mock

## v1.2 (13-12-2026) – BA build prompt v1.2

### Added
- **Hydraulic model (HYD)** pages: home (WEB-M4-21), simulation runs (WEB-M4-22), model elements (WEB-M4-23). Now interactive: validation (M4-07), version comparison (M4-08), run set-up (M4-11), recommendations (advice only, M4-13), pilot calibration with maker-checker and field-data alarm limits (M4-14). Hydraulic model settings (ADD-06).
- **Digital Twin and Forecasting (DTW)**: overview, network state (run chip, time scrubber, Live / Model / Difference, layers), pressure profile (Proposed), model health with drift flag, supply and demand, tank outlook, anomalies, maintenance outlook (EXP), pump operating points (EXP), water quality, Scenarios (Phase 2 cards) and twin settings (WEB-DTW-01…14). Interactive Forecasts (WEB-M5-14) with Prophet / ARIMA, MAPE and readiness gate, and Playback (WEB-M5-15).
- Twin links on existing pages: "Replay this alarm" and "Show on twin" (alarm detail), "Open in Digital Twin" (loss event, GIS map), "View in twin" (asset detail, simulation runs), forecast tile on the ULB dashboard.
- **Instrument graphs** for every instrument type. Trends workspace (M2-100). Tag drawer opened from any `[data-tag]`. **Electrical equipment** Live / Simulated / Datasheet graphs with overlay. Electrical alerts (EN-04, EN-05, R3, M2-16) on the alarm console. **Equipment datasheets** library (ADD-05) with the 13 pump sets and 3-point fit.
- Static screens made interactive: uploads and versions with GIS / .inp tabs (WEB-M4-05), intake gates (M4-06), layer settings (M4-02), export (M4-17), supply-demand (M5-07), anomaly review (M5-10), leak-likelihood heatmap (M5-13), access review (M1-19), support access (M1-21), recycle bin (M1-36). New pump run status and schedule (ADD-07, TP-40).
- Dashboard cards: demand forecast, model vs live, network state.
- Responsive layout (1440 / 1280 / 1024 / 768 / 390). Tables become cards on a phone; the three graphs become tabs. Viewport preview in Demo controls.
- Demo controls: twin run, "Inject model drift", "Jump to burst event", forecast readiness sliders and flags, scheduled refresh, calculated expected values, efficiency flag, fault injection, viewport preview.
- `/__coverage` page, v1.2 section on `/__checks`, `scripts/gap-audit.ts`, `tests/scripts/smoke-v12.cjs`, `tests/scripts/checks-v12.cjs`.
- `npm run build` also writes `dist/UMPESL_WMS_Mock_v1.2.html`.

### Changed
- Menu: Water Network gets "Hydraulic model". New "Digital Twin" group. Settings "GIS and model" splits into GIS, Hydraulic model, Digital Twin and Energy groups. Module codes are shown (Proposed).
- M4 screens carry module GIS, HYD or DTW. Requirement and screen IDs are unchanged.
- Jhansi burst story aligned to 02:40 IST on 08-12-2026 (LE-JHS-0412, ALM-JHS-2208).

### Fixed
- Duplicate alarm IDs in the seed (React key warnings). SEED_VERSION s10.
