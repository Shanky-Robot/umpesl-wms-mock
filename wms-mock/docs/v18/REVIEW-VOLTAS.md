# Review: GIS and hydraulic file features from Voltas-main (18-12-2026)

Shanky's ask: review the Voltas-main repo and add the missing features, such as deleting GIS and hydraulic files and locking them from deletion, attribute editing, a report of GIS files with blocking errors and minor issues, and any other missing UI features; update the HTML.

Source read: `Voltas-main/backend/routes/gisImport.js`, `backend/services/gisimport/*` (standard.js rule catalogue, versions.js, attributes.js), `frontend/src/pages/GisImport.js`.

| Voltas-main feature | Mock before | Now | Decision |
|---|---|---|---|
| Delete one version; the live one gives way to the version before it | none | GIS packages and models, to the recycle bin, restorable | D-154 |
| Lock a version against deletion | models only (switch) | GIS and models, baseline confirmation, unlock with reason, locked never deleted | D-154 (PRD M4-02) |
| Remove a ULB's whole network (type the code) | none | SA/PA, refused while locked | D-155 |
| Report: Blockers / Defects / Queries / Advisories / Auto-fixed, findings by rule, CSV | gates G1–G7 only | report panel per GIS version, class tiles as filter, CSV | D-156 |
| Layers tab: files, read as, CRS, field check | none | in the report | D-156 |
| Correction choices at import (apply or keep as delivered) | none | in the report, before approval | D-156 |
| Force import past Blockers | none | not built (PRD 11 blocks) | D-157 |
| Put an earlier version on the map | none | covered by delete (previous goes back) and restore; a direct switch needs approval and is not built | – |
| Compare two versions feature by feature | model compare (WEB-M4-08) | unchanged | – |
| Documentation panel | none | "How uploads, reports, locks and deletes work" on WEB-M4-05 | – |
| Attribute editing | bulk status only | single-record edit, never geometry | D-153 (PRD M4-07 conflict, asked) |

Checks: `tests/scripts/checks-v18.cjs` V18-13 (lock, delete, restore, network removal) and V18-14 (report, wizard block, attribute edit).
