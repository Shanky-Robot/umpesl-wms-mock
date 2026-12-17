# v1.8 – Master prompt: final cross-check

Prompt received 17-12-2026. Used only as a cross-check after prompts 1–6, as agreed. Almost every item is covered by prompts 1–6 (see REVIEW.md, REVIEW-SCADA.md, REVIEW-GIS.md, REVIEW-WB.md, REVIEW-AMI.md, REVIEW-OPS.md) or was built before.

## New items applied

| Item | Result |
|---|---|
| "Highlight Phase 1 Expansion (M6)" toggle | **Added** to the status strip ("Highlight EXP"): EXP tags, EXP page headers and EXP menu items are outlined; remembered in the browser (D-151). |
| UAT walkthrough drawer AC-01..AC-35 | **Added** ("UAT guide" in the status strip): each PRD acceptance criterion with what to look for; "Open as <role>" signs in as that role and opens the screen. AC-11 (consumer login) is marked "Not in mock" (D-60) (D-152). |
| Audit entry and toast on every primary action | Already holds: every mutating mock API call writes an audit row (`mock/audit-trail.ts` wrapForAudit) and the pages toast on success. Prompt 4–6 additions follow the same rule. |
| 1366×768 and 1280×800 with no sideways scroll | 1280×800 added to `tests/scripts/responsive-v16.cjs`. |
| WCAG 2.1 AA, focus rings, colour never alone | Already checked (contrast script 30/30, responsive/a11y sweep, tests-v16 T9). New buttons have names and a focus ring. |

## Conflicts kept (flag for Shanky / UMPESL)

| Prompt says | Kept | Why |
|---|---|---|
| Mask personal data for every role except SA and UA | PA also sees personal data; other roles only with the grant | Shanky 12-12-2026 (OP-39, OP-52). PRD AR-03 says SA + UA only: listed for UMPESL to confirm. |
| R3 "pump efficiency < 75 %" | R3 = more than 10 points below rated (PRD 8.4.1) | PRD wins over the prompt. |
| Mobile frames for the Field app and Consumer app; citizen portal | Not built | D-60, confirmed by Shanky 17-12-2026. |
| Demo control bar at the top | Demo controls stay at `/__demo`; the two new demo tools sit in the status strip | Avoids a second bar over the shell (1366 px fit). |
