# Menu map change – v1.4 (Hydraulic model workspace)

BA prompt v1.4 §1.2, 14-12-2026 (DECISIONS D-66). This file records only what v1.4 changed; every other screen keeps its place in
[`docs/v13/MENU_MAP.md`](../v13/MENU_MAP.md) (243 screens: 110 menu items, 132 open from a parent page, 1 shell, 0 retired; counts unchanged).
No screen file was deleted, and every screen ID still opens at its own route as a deep link.

**Main menu › 4 · Network, GIS and assets › Hydraulic model** is now one workspace. Every page in it shows the same per-ULB header
strip (ULB, approved version, element counts, units and headloss, last run, last calibration, validation) and six tabs.

| Tab | Default screen (route) | Other screens in the tab (sub-navigation) | Was |
|---|---|---|---|
| Model map (default) | WEB-M4-21 `/hydraulic-model` | – | Home cards (v1.2) |
| Elements | WEB-M4-23 `/hydraulic-model/elements` | – | Read-only tables |
| Simulations | WEB-M4-11 `/gis/web-m4-11` Run set-up | WEB-M4-22 `/hydraulic-model/runs` Runs and results · WEB-M4-12 `/gis/web-m4-12` Results vs live (GIS map simulation drawer) | Separate pills |
| Versions | WEB-M4-08 `/gis/web-m4-08` Versions and compare | `/gis/web-m4-08?panel=upload` Upload · WEB-M4-07 `/gis/web-m4-07` Validation | Separate pills; uploads only in Settings |
| Calibration | WEB-M4-14 `/gis/web-m4-14` | – | Pill |
| Recommendations | WEB-M4-13 `/gis/web-m4-13` | – | Pill |

- `?town=<jhansi|bareilly|lakhimpur|farrukhabad|etawah>` picks the ULB on every tab; without it the scope ULB is used, else Jhansi.
- `/hydraulic-model?town&v=<version key>&run=<run id>&el=<element id>&c=<lng,lat,zoom>` opens the Model map at a version, run, element and view.
- "Show on GIS map" (Model map) and "Show in hydraulic model" (GIS map, WEB-M4-09 and `/gis`) pass `c=` so the other map opens at the same place and zoom.
- Digital Twin › Network state: "View in hydraulic model" in the run chip and the selected-element panel (v1.4 §7).
- Settings › 4 · GIS, model and assets › Model settings (ADD-06) and the Settings upload wizard (WEB-M4-05) are unchanged.
