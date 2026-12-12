# Increment check scripts (interim)

Plain Playwright scripts used to verify each increment against the dev server (`pnpm dev`, port 5199).
They expect Playwright at `/opt/node22/lib/node_modules/playwright` and Chrome at `/usr/bin/google-chrome`
(the build container); edit the first lines to run elsewhere. Step 9 turns them into the `@playwright/test` suite.

- `crawl.cjs` – signs in as SA and opens all 271 routes at 1280×800: no 403/404, no console errors, no horizontal scroll.
- `step2.cjs` – onboarding go-live gate, maker-checker (UA → PA, no self-approval), masking, role and ULB isolation.
- `step3.cjs` – P&ID builder: drag, connect, bind, undo, save, publish, role block; mock clock; Proposed flag.
- `step4.cjs` – manual reading → approval, exceptions, tariff approval → publish, bill run, payments.
- `file.cjs` – the single-file build opened from file:// (sign-in, GIS map, alarm console, NRW overview).
- `step5.cjs` – GIS map: layers, trace, isolation, modelled pressure, peak scenario.
- `decisions.cjs` – decisions of 12-12-2026: approval expiry (default, custom duration or date, expired → 409), PA publishes, Platform Admin vs Project Admin.
- `step6.cjs` – water balance, MNF, loss events, tanks, alarms (AR-06, close rule), rule maker-checker, escalation, calibration, Viewer NRW hiding, Bareilly isolation.
- `step7.cjs` – complaints (SLA clock, staff entry, resolve/close rules, FE/CR/VW rights, masking), SLA maker-checker, service requests, outage notices (CR draft, UA publish), field faults → loss event, assets with live tags, work orders (EXP on/off), Bareilly isolation.
- `step7b.cjs` – ULB, executive, billing and water-quality dashboards, reports and runs, export centre (TP-47 full export, masking), open API keys, system health (SA, SUP), energy (EXP), portal content approval, Viewer NRW hiding, Bareilly isolation.
- `step7c.cjs` – configuration home, UI text placeholders, templates (DLT ID, variables), lookups (retire not delete), feature flags (readiness, OTP lock), rule activation approval, threshold override approval feeding water balance, config export/import, CR/PA limits.
- `step8.cjs` – operator app (all 20 screens as FE, 44 px targets, AR-06, SEC-01, fault report, offline queue and sync with device_id replay, field reading and payment, work-order execution, CR acknowledge, Viewer 403), consumer app (Hindi, OTP preview, own connections only, complaint with photo rule, bill, language switch), portal (Expansion per ULB, public tracking without names, Hindi), report previews and bill PDF.
- `ba.cjs` – BA build prompt v1.0 §9 checks 1–8 (project switch, isolation of PA UMP from Purnia, ownership and grant, level labels, logos, dashboard editing, no controls and data times, all screens open); writes `src/wms/dev/checks.json` for `/__checks`.
