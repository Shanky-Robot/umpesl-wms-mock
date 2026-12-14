# Figma vs mock – what differs (BA prompt v1.5, 14-12-2026)

Internal. Compares the Figma "WMS" PDF export (current file, 103 pages) with the mock after v1.5. Side-by-side images: `docs/v15/compare/<screen-id>.png` (Figma left, mock right, 1366 × 768), made by `tests/scripts/compare-v15.cjs`.

| Screen | Figma page | Match | Differences left |
|---|---|---|---|
| WEB-M1-08 Users | p006, p010 | Close | The mock keeps the v1.2 shell: scope selector has a Sub-DMA part, "Notes" and help buttons, the UMPESL-run banner, and the breadcrumb sits under the top bar instead of in it. Extra History and Export buttons (v1.3). Demo data differs (seed people). |
| WEB-M1-09 Invite user | p008 | Close | Fields are 50/50 of a 512 px column (Figma 248 px each). Role is a native select, not a Figma dropdown menu. |
| WEB-M1-09 Bulk invite | p073–p101 | Close | Reads .csv only (D-85). "Has a WMS sign-in" tag not shown (the mock has no cross-Project accounts). The "21 invitations sent" summary is a toast plus the highlighted list, not a separate banner. |
| WEB-M1-02 Set password | p014 | Close | – |
| WEB-M1-02 Link expired / Join | p048, p049 | Close | – |
| WEB-M1-24 Two-factor set-up | p016, p042 | Close | QR is a drawn pattern (mock). |
| WEB-M1-25 Two-factor code (sign-in) | p042 (S-25) | Partial | Still the single six-digit field: the shared Playwright helper fills it in every test. The six-box Code input is ready in `src/wms/ui` for a later swap. |
| WEB-M1-06 Projects | p058–p060 | Close | "Needs you" items come from real mock data (failed checks, pending invite approvals), so text differs from the Figma examples. Live rows show "3 of 5 local bodies live" without the "went live 5 days ago" line. |
| WEB-M1-26 Wizard step 1 | p020 | Close | No logo upload field in step 1 (logos stay in step 4). |
| WEB-M1-27 Levels and labels | p21–22 | Frame only | v1.2 table with checkboxes; Figma toggles, preview and info note not built. |
| WEB-M1-28 Hierarchy | p035, p044 | Frame only | v1.2 list with Add / Import buttons; Figma zones table, "Add zone" drawer and import-from-sheet modal not built. |
| WEB-M1-29 Logos | p036 | Frame only | v1.2 left/right logo cards; Figma "Same as Project / Own logo" per level not built. |
| WEB-M1-30 Users and roles | p25 | Frame only | v1.2 table and add row; the PA-required warning is in step 9. |
| WEB-M1-31 Files, data sources, SCADA pages | p26–28 | Frame only | v1.2 tables; "View fix list" and "Open Diagrams ↗" links not added. |
| WEB-M1-32 Review and go-live | p029 | Close | Checks are a table, not the Figma 2-column grid. |
| PA project home, first visit, go-live screens | p018, p053, p057 | Not built | Out of the time box; the existing dashboard and project pages keep the Batch A look. |
| WEB-M8-01 Dashboard | – | Not built | Batch A look only. |
| Settings sidebar | frame 277:7274 | Close | v1.3 groups kept (D-83), so section labels differ. |
| Frame 5 "Projects – WIP" | – | Not built | V15-Q5. |

Dark mode: Figma has no dark design; every screen above uses the derived dark set (D-76) and passes `scripts/v15/check-contrast.mjs`.
