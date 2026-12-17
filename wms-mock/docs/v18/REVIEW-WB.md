# v1.8 – Water balance, NRW, energy and analytics prompt: review against PRD v2.4.1

Prompt received 17-12-2026 (M5-01..10, EN-01..09, TP-11..20, W-24..26, W-33, W-35, W-36, W-46). Most of it was built in steps 6–7 and BA v1.2–v1.7.

| Item | PRD | Verdict | Result |
|---|---|---|---|
| IWA balance per DMA and Sub-DMA (SIV, billed and unbilled authorised, apparent and real losses, NRW m³ and %, loss cost at ₹/kL) | M5-01..03, M5-06 | Valid | Done before (`/water-balance`, IWA card, ADD-09). |
| Completeness beside NRW; "Indicative" below the threshold (e.g. Farrukhabad) | M5-02, CA-14 | Valid | Done before (Data column and badge on the DMA page). |
| "Includes estimates" pill and hatched segments | M5-02 | Valid | Done before (pill on the DMA page; hatching in the IWA card). |
| Lakhimpur unmetered Sub-DMAs "Not measurable", never 0 % | M5-03 | Valid | Done before. |
| Version history when late meter data arrives | M5-02 | Valid | Done before (v2 link in the day table lists the versions; old kept). Kept inline, not a drawer. |
| NRW target 20 % with 15 % KPI and 10 % economic level references | PRD 8.12, 15.2 | Valid | Target line was there. **Added** the 15 % and 10 % reference lines (D-140). |
| MNF: lowest 60-min mean in 02:00–04:00 IST (editable); intermittent supply "not applicable", never 0 | M5-04, F-11 | Valid | MNF and window done. **Added** "N/A – supply off" for an intermittent DMA (Bareilly DMA-02, supplied 05–09 and 17–21) (D-141). |
| Burst rule: pressure drop ≥ 0.35 m (0.5 psi) with flow > 150 % of the same-hour 7-day baseline; categories; lost volume | M6-07, F-21, TP-16..18 | Valid | Loss events, categories (Burst, Leak, Overflow, Theft, Meter error, Unknown) and lost volume done. **Added** a "Why it fired" card with both legs on burst events (D-142). |
| Leak likelihood heatmap | TP-16 | Valid | Done before (WEB-M5-13, Expansion). |
| Demand forecast gated by data readiness (e.g. 40 of 90 days), 7/30 days with band and MAPE | TP-12, CA-07, M5-10 | Valid | Done before (WEB-M5-14). |
| Electrical telemetry (V, I, kW, PF, kWh) and Real vs Datasheet vs Simulation (pumps only) with overlay; "not available" when missing | EN-03, EN-05, EN-09 | Valid | Done before (three graphs + overlay, "Not available" cells). **Added** a "PF < 0.95" chip on pump cards when PF is sent (EN-05). |
| Recommendations R1–R8 with trigger data, accept/dismiss with reason, editable thresholds, no commands | W-36, PRD 8.4.1 | Valid | Only model-run advice (M4-27) existed. **Added** live rules R1–R8 with inputs, reason-required accept/dismiss (audited), enable and threshold edit for SA/DE (D-143). |
| Statistical anomalies (TP-15) vs ML (M6-11): "For review – not an alarm" unless via the burst rule | W-46 | Valid | List done. **Added** the badge and note. |

Check: `tests/scripts/checks-v18.cjs` V18-09.
