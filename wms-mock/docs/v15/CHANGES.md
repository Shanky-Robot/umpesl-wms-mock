# v1.5 changes – Figma design (BA prompt v1.5, 14-12-2026)

Status: **done for the screens the Figma file covers** (01 Invite flow, 02 Onboarding, 03 Bulk invite, Projects, sign-up, Settings look), in light and dark. Source of truth: the PDF export of the current Figma file ("A", 103 pages), read with `scripts/v15/read-figma-pdf.py` into the git-ignored `inputs/figma/out/A/` (see PLAN.md §4.1). Nothing was removed: every screen ID, route, test ID and API stays.

## Batch A – token layer and shared look (earlier today)
| Area | Change | Files |
|---|---|---|
| Tokens | One token layer, loaded last: Figma light values (3 differ from DS v1.0), derived dark set, type, space, radius, control heights, IWA colours, print forced light. | `src/wms/theme/tokens.css`, `src/main.tsx` |
| Font | Plus Jakarta Sans 400–700, self-hosted (Latin subsets); Tailwind `font-sans` and the kit `--font-sans` point to it. Body 14/20. | `package.json`, `tailwind.config.cjs`, `src/styles.css` |
| Shell, pages, buttons, badges, breadcrumb, IWA | Figma sidebar and page metrics; pill buttons; Figma Status Badge; "Settings / Group / Page"; IWA colours as tokens. | `tokens.css`, `shr/kit.tsx`, `Shell.tsx`, `v13/Iwa.tsx` |

## Batches B–E – components and screen rebuilds
| Area | Change | Files |
|---|---|---|
| Icon | One `Icon` component over Material Symbols (Apache-2.0), 70 icons bundled as inline SVG; colour follows text. | `src/wms/ui/Icon.tsx` |
| Shared components | FocusPage (full-screen task page with ×, esc chip, 720 px column, footer), Heading, Section (176 px title column), Field, TextInput, SelectInput, MobileInput (+91), PasswordInput, TagInput with scope tree, CodeInput (6 boxes, 2 groups, paste, auto-submit), Note, Progress, FileCard, Dialog, SideDrawer, Switch, Segmented, AuthFrame, Layer (portal on `<body>`). Tokens only. | `src/wms/ui/kit.tsx`, `src/wms/ui/ui.css` |
| DataTable (all lists) | Search pill with icon, filter pills ("Role: All ⌄"), table inside a 12 px card, footer inside the card, optional row highlight. `Page` takes an optional title icon. | `src/wms/modules/shr/kit.tsx`, `tokens.css` |
| WEB-M1-08 Users | Figma S-08: title icon, "N people in …", Role / State / Circle / ULB filters, avatar + name + email, row "…" menu, 10 per page. The detail drawer (WEB-M1-10) and all its actions are unchanged. | `uam/Users.tsx` |
| WEB-M1-09 Invite user | Full-screen form (S-09): Who you're inviting / Role and access; the place fields follow the role (Field Engineer: ULB + DMA/Sub-DMA tree; CR/UA/DE/VW: ULBs; PA/MG: whole Project); "Link valid for" 24 h / 3 / 7 / 10 / 30 days; Figma error wording (E-US-01…04). Same `POST /admin/invitations`. The new person is highlighted in the list. | `uam/Invite.tsx` |
| WEB-M1-09 Bulk invite (`?mode=bulk`) | Figma 03: template download, drop area (drag-over state), "Every row is checked for", checking progress, Ready / Rejected tiles, rejected rows with reason, hint and code, will-be-invited list by role, "Invite N people", "Discard this upload?". New `POST /admin/invitations/bulk` (dry run + send) uses the same rule function as the single invite. A sample file shows the flow offline. | `uam/BulkInvite.tsx`, `mock/msw/handlers/uam.ts` |
| Invite approval | A ULB Admin's invite now shows as **Pending approval** in Users until a second person approves (then Invited) or rejects (then removed). Single and bulk. | `uam.ts`, `seed/users.ts` (type only), `governance.ts` (202 reply now carries `entity_id`) |
| WEB-M1-02 Set password | Sign-up frame (S-02): brand bar, form, password rules live, invitation card with Your access and Your progress. Variants `?state=expired` (E-US-07) and `?state=join` (already has a WMS sign-in). Was a static v1.2 screen. | `src/wms/auth/SignUp.tsx`, `modules/registry.ts` |
| WEB-M1-24 Two-factor set-up | Three numbered steps, QR (drawn, mock), setup key with copy, Code input with every Figma state: typing, complete, wrong (E-AU-02, tries left, boxes clear), accepted, locked after 5 (E-AU-03). "Who needs it" card. Demo code 123456. | `SignUp.tsx` |
| WEB-M1-06 Projects | Figma S-06: "Needs you" (failed checks on Projects in set-up, invitations waiting for your approval) or "You're all caught up"; "All Projects" with All / Live / In set-up / Drafts, Progress, Project Admin and Go-live columns; empty state with the 4 parts. Switch-to, budget (SA only) and resume kept. | `tenancy/Onboarding.tsx` |
| WEB-M1-26…32 Wizard | Full-screen wizard (S-30): left rail with the 4 groups and done / current / attention marks, "Save and exit", 64 px step header, question headings, step 1 as form sections, footer with progress bar, Back, "Step N of 9 · Draft saved HH:MM", Save draft, Save and continue. Step 9: mandatory checks table, blocked / ready note, ownership mode cards, "Put … live?" confirm. Steps 2–8 keep their v1.2 content in the new frame. | `tenancy/Onboarding.tsx` |
| Settings sidebar | "Search settings" filter, Figma group icons, chevrons, guide line under open groups. v1.3 grouping kept (D-83). | `shell/Shell.tsx`, `tokens.css` |
| Theme | Default is now **System**; the saved choice is applied by an inline script before the first paint; Light / Dark / System switch also on the sign-in page; print stays light. | `index.html`, `lib/ui-state.ts`, `auth/Login.tsx` |
| `/__ui` | Gallery of every shared component in light and dark side by side (dev page). | `src/wms/ui/Gallery.tsx`, `App.tsx`, `main.tsx` |
| Contrast | `node scripts/v15/check-contrast.mjs`: 15 text/background pairs × 2 themes against WCAG (4.5:1 text, 3:1 placeholder/muted). 30/30 pass after D-84. | `scripts/v15/check-contrast.mjs` |
| Checks | `tests/scripts/checks-v15.cjs` (V0–V13, see below); `tests/scripts/compare-v15.cjs` writes `docs/v15/compare/<screen-id>.png` (Figma left, mock right). | `tests/scripts/` |

## Tests changed (coverage kept)
- `step2.cjs`: go-live now confirms in a dialog ("Put … live?"), so the test clicks Go live in the dialog; the Projects row click is scoped to the table because the name also shows in a "Needs you" card.
- `checks-v12.cjs` S1 (Batch A): accepts the v1.4 D-74 wording.

## Two v1.4 leftovers fixed (Batch A)
- **T9:** "View in twin" link back on finished Jhansi runs (`hyd/SimPages.tsx`).
- **S1:** check wording (see above).

## Checks (14-12-2026, dev server 5199)
- typecheck: pass. build: pass, single file 28.4 MB (`dist/UMPESL_WMS_Mock_v1.2.html`, name unchanged).
- smoke: 294 screens, 0 errors, 3 designed API refusals, 0 dead clicks, 0 broken, 0 sideways scroll, sandbox ok, phone ok.
- checks-v12 20/20 · checks-v13 19/19 · checks-v14 11/11 · **checks-v15 14/14** · step2 19/19 · contrast 30/30.
- shots-v15: 31 before + 31 after (light and dark), 0 page errors. compare-v15: 11 images.
- **Not from v1.5:** `tests/scripts/decisions.cjs` stops at its first call because alarm rule `AR-JHS-P05` is no longer in the rule seed (it appears only as an alarm's `rule_id`). Untouched; needs its own fix.

## Not done / known gaps
See `FIGMA_DIFF.md`. In short: wizard steps 2–8 keep their v1.2 content inside the new frame (no zones table, Add zone drawer, import modal, logo-source table); dashboard and PA project home / first-visit welcome not rebuilt; the sign-in two-factor step (WEB-M1-25) keeps one input (the shared test helper fills it); the hard-coded map and P&ID palettes are not yet moved into `tokens.ts` (they pass the dark check V11).
