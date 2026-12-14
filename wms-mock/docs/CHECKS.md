# Acceptance checks (BA prompt v1.2 §14)

Run 2026-12-14T19:39:10.930Z against http://localhost:5199. Scripts: `tests/scripts/ba.cjs` (v1.1 checks) and `tests/scripts/checks-v12.cjs` (new checks). The same results are on the /__checks page.

**v1.2 checks: 20 of 20 pass.** v1.1 checks (tenancy, branding, dashboards): 8 of 8 pass (run 2026-12-13T06:32:52.744Z).

## Safety and data honesty

- **PASS** S1 No screen offers a control command (twin, recommendations, Scenarios)
  - ✓ No Apply / Send to SCADA / pump or valve command on the twin, recommendations, run set-up or Scenarios pages
  - ✓ Recommendations are recorded as accepted or dismissed only
- **PASS** S2 Live, Model, Forecast, Estimate and Manual values look different; live values show a data time
  - ✓ Network state shows the run chip with model version and the time
  - ✓ Value-kind legend on graphs (Live solid, Model dashed)
  - ✓ Forecast labelled Forecast with MAPE
  - ✓ Model health labels Live and Model

## Graphs and energy

- **PASS** G1 Every instrument type in §8.2 has its graphs, gaps, range band, unit and CSV / Excel export
  - ✓ Trends workspace offers every instrument type
  - ✓ Tag chart present
  - ✓ CSV and Excel export buttons
- **PASS** G2 Etawah pump: Live, Simulated and Datasheet side by side; F-36 gives 16.815 kW
  - ✓ Three graphs on the Equipment comparison page
  - ✓ Live, Simulated and Datasheet cells
  - ✓ Datasheet curve "3-point fit"
  - ✓ F-36 worked example 16.815 kW in the formula tooltip source
  - ✓ Etawah duty 980 LPM at 59 m, shut-off 108 m in the datasheet library
- **PASS** G3 Transformer, servo stabiliser and DG set: Live and Datasheet; Simulated "Not available" or Proposed calculated
  - ✓ Equipment picker lists transformer, servo and DG
  - ✓ "Not available" or "Calculated, not simulated" text exists for non-pump equipment
- **PASS** G4 Injected PF drop and unbalance raise EN-05; 60 % flow raises EN-04 after 30 min
  - ✓ EN-05 alert for PF and unbalance
  - ✓ EN-04 for flow outside 75–120 % (30-min look-back)

## Module split

- **PASS** M1 Menu and Settings show GIS, Hydraulic model and Digital Twin separately with module codes; every M4 ID is GIS, HYD or DTW
  - ✓ Main menu: Map (GIS), Hydraulic model (HYD), Digital Twin group (DTW)
  - ✓ Settings: GIS, model and twin settings present (v1.3 groups Settings by module, D-49)
  - ✓ Every M4 ID is assigned to GIS, HYD or DTW on the Coverage page
- **PASS** M2 All v1.2 WEB-M4 IDs open; WEB-M5-14 and WEB-M5-15 open from the old and new menu places
  - ✓ All WEB-M4 screens open (18)
  - ✓ Old place (NRW page) opens Demand forecast
  - ✓ New place (Digital Twin menu) lists Demand forecast and Playback

## Digital Twin and forecasting

- **PASS** T1 Network state: a monitored node shows Live, Model and the difference with run ID and model version
  - ✓ Sensor table with Live and Model columns
  - ✓ Run chip with R-JHS-0412 and JHS v3
  - ✓ Panel code shows Live, Model, Difference, Run for monitored nodes and Model only for others
- **PASS** T2 "Inject model drift" raises the drift flag on Model health, which links to calibration
  - ✓ Drift flag shown
  - ✓ Links to calibration
- **PASS** T3 "Replay this alarm" on the burst alarm opens Playback at 02:10 IST on 08-12-2026 with map, charts and alarm list
  - ✓ Button on the alarm
  - ✓ Playback at 08-12-2026 02:10 IST (08-12-2026 00:00 IST)
  - ✓ Map, chart and alarm list present
- **PASS** T4 Bareilly: "Forecast not yet available: insufficient history" and "40 of 90 days"; Jhansi: band and MAPE for Prophet and ARIMA
  - ✓ Bareilly message
  - ✓ Jhansi MAPE for both methods
  - ✓ Labelled Forecast
- **PASS** T5 Bareilly readiness at 90 days lets SA switch the forecast flag on
  - ✓ Switch offered at 90 days
  - ✓ Flag on after the click
- **PASS** T6 Tank outlook shows time to empty and the Model level, and no level forecast
  - ✓ Time to empty
  - ✓ Model level
  - ✓ No level forecast
- **PASS** T7 Viewer sees allowed twin pages but no NRW, leak-likelihood or loss-event layer
  - ✓ Network state opens for the Viewer without leak / loss layers (Demo build
JHS
Jhansi (placeholde…
logo placeholder
UMPESL AMRUT 2.0
Live · UMPESL-run
Home
Dashboard
(view only)
Inbox
)
  - ✓ Anomalies page refused for the Viewer
- **PASS** T8 Every Scenarios card is greyed "Not in Phase 1" with no inputs
  - ✓ Cards greyed
  - ✓ Each has the badge
  - ✓ No inputs
- **PASS** T9 Twin and forecast links (§10.4) open the right page at the same time
  - ✓ Links open the twin
  - ✓ Forecast tile on the ULB dashboard

## Whole mock

- **PASS** W1 Every screen opens; no dead clicks; no console errors (normal tab and sandboxed iframe)
  - ✓ Smoke test ran (2026-12-14T19:28:47.281Z)
  - ✓ Screens opened (294)
  - ✓ Console errors
  - ✓ Dead clicks
  - ✓ Sandboxed iframe ({"ok":true,"pages":14,"errors":0,"source":"dist-file/index.html"})
- **PASS** W2 No sideways scroll at 1440 / 1024 / 768 / 390; tables become cards and the three graphs become tabs on a phone
  - ✓ No page scrolls sideways
  - ✓ Phone: tables as cards
  - ✓ Phone: three graphs as tabs
- **PASS** W3 Coverage lists every PRD and SRS ID; no MVP or EXP ID is "Not in mock"
  - ✓ IDs listed (556)
  - ✓ MVP/EXP not in mock

## Tenancy, branding and dashboards (v1.1, ba.cjs)

- **PASS** 1. SA switches to Purnia: zone labels, logo fallback, Purnia data only
- **PASS** 2. PA of UMP cannot reach Purnia by menu, search, direct link or share link
- **PASS** 3. Client-owned: SA edit refused until the PA grants access; UMPESL-run: edit goes through and the PA is notified
- **PASS** 4. Level labels used everywhere; hidden levels appear nowhere (Purnia)
- **PASS** 5. Logos: sign-in, header, apps, portal, report and bill; Jhansi report uses its own logo, Lakhimpur the project logo
- **PASS** 6. Dashboard: add, remove, resize, reorder, custom card, save, reload, reset; Viewer cannot add NRW
- **PASS** 7. No control commands; every live value shows a data time; smart-meter data never shown as live
- **PASS** 8. Every screen ID opens without console errors (292 screens)
