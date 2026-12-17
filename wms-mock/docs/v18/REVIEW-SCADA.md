# v1.8 – SCADA and telemetry prompt (M2-01..21): review against PRD v2.4.1

Prompt received 17-12-2026. Checked against PRD M2-01..M2-21, W-11..W-15, W-42, W-52..W-54, the M2 SCADA hand-off v1.1 and earlier decisions. Most of the module was already built from the M2 hand-off (screens M2-034..M2-105).

| Item | PRD | Verdict | Result |
|---|---|---|---|
| Jhansi WTP plant overview with 6 process-area cards, KPIs and alarm counts | M2-09, M2-20, W-53 | Valid | Done before (`/scada/plants/WTP?tab.area=Overview`). |
| Area tabs and pages (filter beds A-B-C, D-E, filtration summary) with a tag-count indicator, at most 150 live values a page | M2-20, W-54, NFR-07 | Valid | Done before ("142 / 150 live values"). |
| Alarm banner on every plant page that jumps to the element and highlights it | M2-20 | Valid | Banner was done before but did not link. **Added**: each banner alarm is a link; Filter bed C opens its page with the card highlighted (D-132). |
| Element drawer: live value, unit, data age (IST), quality, 24 h trend, linked alarms | M2-20 | Valid | Done before (instrument card). |
| "bad quality" instead of a number; grey "No data" tile with alarm icon; DO/AO listed read-only with no start/stop/open/close/reset | M2-15, M2-20, SEC-01 | Valid | Done before (site view data modes; tags show DO "Registered · never written"; no command buttons, checked by checks-v13 C12). |
| ULB SCADA Viewer: source/WTP → CWR → OHT → DMA → CPP/AZP, pan/zoom, alarm colours, offline PLC greyed, drill-down | M2-19, W-13 | Valid | Done before (`/scada?tab.live=ULB+SCADA+Viewer`). |
| P&ID builder: palette, tag and GIS binding, template save/copy, read-only live preview | M2-18 | Valid | Done before (React Flow builder, templates, copy with re-binding, versions). |
| P&ID builder "DE/SA only" | M2-18 | **Kept as decided** | Project Admin also builds and publishes P&IDs (Shanky 12-12-2026, OP-17, OP-57, OP-71). |
| PLC offline ("PLC not sending" after 5 min, children greyed) vs single-instrument fault | M2-16, W-42 | Valid | Done before (PLC health page; site view `data=plcoff` vs `data=mixed`). |
| PLC logins: Direct PLC / Town SCADA, rate limit 3/s, password of 12+ characters shown once | M2-21, W-50 | Valid | Done before (Data sources: create login, password shown once). |
| Test push: token issue, accepted/rejected, source stamp, "source mismatch" flag | M2-01, M2-21 | Valid | Done before except the mismatch. **Added** the source-mismatch row (D-133). |
| Tag sheet upload: template auto-fill, duplicate and missing-range quarantine, Retire (never delete) | M2-02, W-52 | Valid | Upload, duplicates and Retire were done before. **Added** the template auto-fill and correction-queue view (D-134). |
