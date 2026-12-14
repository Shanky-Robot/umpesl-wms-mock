# v1.5 plan – apply the Figma design (light and dark) · DRAFT, blocked

BA prompt v1.5, 14-12-2026. Status: **Batch A done** (token layer, font, shared look; see CHANGES.md). Screen rebuilds blocked on Figma reads (see §4).

## 1. Figma file read so far (14-12-2026)

File "WMS" (file key kept out of the repository), read with the official Figma MCP server. Pages: `110:2` ✅ WIP · `0:1` Context · `23:2` Mood board · `38:2` Brand guidelines · `2:14` Components · `13:3699` POA · `277:2505` Sandbox (plus two `----` dividers).

The prompt's list in §0.1 matches the WIP page, with one difference: the components sit in a section called **"Onboarding components"** (not to the right of Dashboard), and it also has **Wizard / Step**, **Code input / Digit** and **Scope tag**. The WIP page also contains a second " Projects- WIP" frame (`277:8844`) beside the onboarding sequence.

### 1.1 Frames on the WIP page (1366 × 768 screens and the component panel)

| Section | Node | Frame | Size | S-ID in name |
|---|---|---|---|---|
| 02-Project onboarding · in sequence | `272:2151` | Projects- WIP | 1366×768 | – |
| 02-Project onboarding · in sequence | `273:2151` | Project Creation | 1366×768 | – |
| 02-Project onboarding · in sequence | `273:2260` | Levels and labels | 1366×860 | – |
| 02-Project onboarding · in sequence | `273:2407` | Hierarchy | 1366×768 | – |
| 02-Project onboarding · in sequence | `273:2538` | Logos | 1366×768 | – |
| 02-Project onboarding · in sequence | `273:2642` | Users and roles | 1366×768 | – |
| 02-Project onboarding · in sequence | `273:2739` | Files (data gate) | 1366×768 | – |
| 02-Project onboarding · in sequence | `273:2846` | Data sources | 1366×768 | – |
| 02-Project onboarding · in sequence | `273:2947` | SCADA pages | 1366×768 | – |
| 02-Project onboarding · in sequence | `273:3052` | Go-live blocked | 1366×768 | – |
| 02-Project onboarding · in sequence | `273:3176` | Confirm go-live | 1366×768 | – |
| 02-Project onboarding · in sequence | `273:3310` | Error state Code already used | 1366×768 | – |
| 02-Project onboarding · in sequence | `273:3423` | Add zone | 1366×768 | – |
| 02-Project onboarding · in sequence | `375:11834` | Step 3 · Import row errors · rework | 1366×768 | – |
| 02-Project onboarding · in sequence | `384:3058` | Logos · own logo not uploaded | 1366×768 | – |
| 02-Project onboarding · in sequence | `277:8844` | Projects- WIP | 1366×768 | – |
| 01-Invite Flow | `277:6571` | 7 · S-05 Console · first sign-in | 1366×768 | S-05 |
| 01-Invite Flow | `277:6791` | 5 · S-02 Set password · new person | 1366×768 | S-02 |
| 01-Invite Flow | `353:10731` | 6 · S-24 Set up two-factor sign-in · rework | 1366×768 | S-24 |
| 01-Invite Flow | `277:7170` | 4 · Invitation email · proposed wording | 1366×768 | – |
| 01-Invite Flow | `277:7204` | Branch · S-02 Link no longer valid · E-US-07 | 1366×768 | S-02 |
| 01-Invite Flow | `277:7223` | Branch · S-02 Join a new Project · already has a WMS sign-in | 1366×768 | S-02 |
| 01-Invite Flow | `277:7274` | 1 · S-08 Users · admin opens the list | 1366×768 | S-08 |
| 01-Invite Flow | `277:7435` | 3 · S-08 Users · Amit shows as Invited | 1366×768 | S-08 |
| 01-Invite Flow | `277:7597` | Branch · S-08 Pending second approval | 1366×768 | S-08 |
| 01-Invite Flow | `277:7759` | 2 · S-09 Invite user · admin fills the form | 1366×768 | S-09 |
| 01-Invite Flow | `277:7818` | Branch · S-09 Invite user · checks fail | 1366×768 | S-09 |
| 01-Invite Flow | `277:7878` | Branch · S-09 Bulk invite · row results | 1366×768 | S-09 |
| 01-Invite Flow | `352:2320` | Code input · states | 1366×768 | – |
| 01-Invite Flow | `351:2127` | 6 · S-24 Set up two-factor sign-in · rework | 1366×768 | S-24 |
| 01-Invite Flow | `351:2509` | Branch · S-24 Wrong code · E-AU-02 · rework | 1366×768 | S-24 |
| 01-Invite Flow | `351:2894` | Branch · S-24 Code accepted · rework | 1366×768 | S-24 |
| 01-Invite Flow | `391:4198` | Branch · S-09 Invite user · Control Room Operator, two ULBs | 1366×768 | S-09 |
| 01-Invite Flow | `391:4394` | Branch · S-09 Invite user · before a role is chosen | 1366×768 | S-09 |
| 01-Invite Flow | `397:4245` | State · S-09 Invite user · picking DMAs and Sub-DMAs | 1366×768 | S-09 |
| Onboarding components | `301:1504` | Wizard / Step | 320×276 | – |
| Onboarding components | `334:1918` | Invite / Progress step | 424×160 | – |
| Onboarding components | `349:2030` | Code input / Digit | 456×104 | – |
| Onboarding components | `349:2123` | Code input | 404×504 | – |
| Onboarding components | `383:3068` | Logo source switch | 260×112 | – |
| Onboarding components | `383:3295` | Settings sidebar | 560×848 | – |
| Onboarding components | `389:4053` | Scope tree row | 464×264 | – |
| Onboarding components | `389:4073` | Mobile input | 380×184 | – |
| Onboarding components | `396:4275` | Scope tag | 80×24 | – |
| Onboarding components | `321:10190` | Frame 5 | 1522×101 | – |
| 03-Bulk Invite Flow | `361:2427` | 2 · S-09 Bulk invite · upload | 1366×768 | S-09 |
| 03-Bulk Invite Flow | `361:2563` | 3 · S-09 Bulk invite · checking rows | 1366×768 | S-09 |
| 03-Bulk Invite Flow | `361:2651` | 4 · S-09 Bulk invite · rejected rows | 1366×768 | S-09 |
| 03-Bulk Invite Flow | `361:2817` | 5 · S-09 Bulk invite · ready to invite | 1366×768 | S-09 |
| 03-Bulk Invite Flow | `361:2966` | 7 · S-09 Bulk invite · invitations sent | 1366×768 | S-09 |
| 03-Bulk Invite Flow | `361:3061` | Branch · S-09 Bulk invite · file does not match the template | 1366×768 | S-09 |
| 03-Bulk Invite Flow | `369:2547` | 1 · S-08 Users · admin opens Bulk invite | 1366×768 | S-08 |
| 03-Bulk Invite Flow | `369:2923` | 8 · S-08 Users · 21 people show as Invited | 1366×768 | S-08 |
| 03-Bulk Invite Flow | `370:2937` | 6 · S-09 Bulk invite · sending invitations | 1366×768 | S-09 |
| 03-Bulk Invite Flow | `370:3066` | Branch · S-09 Bulk invite · no row can be invited | 1366×768 | S-09 |
| 03-Bulk Invite Flow | `370:3194` | Branch · S-09 Bulk invite · every row is ready | 1366×768 | S-09 |
| 03-Bulk Invite Flow | `370:3305` | Branch · S-09 Bulk invite · sent for second approval | 1366×768 | S-09 |
| 03-Bulk Invite Flow | `370:4729` | Branch · S-09 Bulk invite · discard the checked file? | 1366×768 | S-09 |
| 03-Bulk Invite Flow | `371:3068` | Drop area · states | 1366×768 | – |
| 03-Bulk Invite Flow | `371:3230` | File checks · states | 1366×768 | – |
| 03-Bulk Invite Flow | `372:3091` | Template · bulk_invite_template.xlsx | 1366×768 | – |
| 03-Bulk Invite Flow | `372:3270` | Rejected rows · staff_jhansi_rejected.xlsx | 1366×768 | – |
| Dashboard | `341:1967` | Frame 19102909192 | 1366×768 | – |
| Dashboard | `342:2008` | Frame 1890281029-9 | 1366×768 | – |
| Dashboard | `342:2373` | \First visit | 1366×768 | – |
| Dashboard | `356:2420` | Projects · First visit · redesign | 1366×768 | – |
| Dashboard | `417:4244` | Projects · Super Admin · nothing needs you | 1366×768 | – |
Also on the page: "User flow · M1 Invite to active" (`113:3`, overview with a state table, the invite-form rules and "Open questions for the BA") and "Frame 5" (`321:10190`, the Projects WIP note – not built, V15-Q5).

## 2. Variables read (from frame `277:7274`, "1 · S-08 Users · admin opens the list")

These are the **Medusa UI** token names and light values, the same design system as the mock's `@medusajs/ui`. The colour base already matches; the restyle is mostly layout, components and type.

| Figma variable | Light value |
|---|---|
| backgrounds/bg-base | #ffffff |
| backgrounds/bg-subtle | #fafafa |
| backgrounds/bg-field | #fafafa |
| backgrounds/bg-component-hover | #f4f4f5 |
| foregrounds/fg-base | #18181b |
| foregrounds/fg-subtle | #52525b |
| foregrounds/fg-muted | #71717a |
| foregrounds/fg-on-color | #ffffff |
| borders/border-base | #e4e4e7 |
| buttons/button-inverted | #27272a |
| buttons/button-neutral | #ffffff |
| buttons/button-transparent | #ffffff00 |
| alphas/alpha-24 | #18181b3d |
| tag/success/tag-green-icon | #10b981 |
| tag/error/tag-red-icon | #f43f5e |
| tag/neutral/tag-neutral-bg / text / border / icon | #f4f4f5 / #52525b / #d4d4d8 / #71717a |
| radius-6 · radius-full | 6 · 999 |
| spacing-6 · spacing-8 | 6 · 8 |
| font/weight/400 · 500 | 400 · 500 |

Not yet read: the font family and type scale (V15-Q1), the icon set (layer names such as `Icon / table_view` and `Icon / check_circle` suggest Material Symbols names – to confirm), the remaining tag colours, radii and shadows, and whether a dark mode exists (V15-Q2).

## 3. Steps after access is restored

As in the prompt: inventory and before screenshots → token layer and contrast check → fonts, icons, shared components and `/__ui` → rebuild the Figma screens (M1, onboarding, dashboard) → restyle every module and the theme switch → checks-v15, comparisons, docs.

## 4. Blocker

The Figma MCP server stopped after 4 calls: *"You've reached the Figma MCP tool call limit for your View seat on the Professional plan."* The signed-in account has a **View** seat (team plan, "starter" tier). Figma gives View and Collab seats only a few MCP calls a month; a Dev or Full seat has a per-minute limit instead. The prompt needs roughly 100–200 calls (design context and a screenshot for each of the 67 frames, plus variables and components).

### 4.1 Update (14-12-2026, later)
A copy of the file ("WMS (Copy)") was readable for 13 more calls, then hit the same Starter-plan limit. Read so far:
- variables (full colour set for light), frame `277:7274` S-08 Users with the Settings sidebar and top bar (font: **Plus Jakarta Sans**);
- Invite user `277:7759`, `391:4198`, `397:4245`, `391:4394` (metadata only) → `figma/SPEC_INVITE.md`;
- all 8 onboarding components and wizard step 1 `273:2151` → `figma/SPEC_ONBOARDING.md`.
Still to read: 30 invite / bulk-invite frames, 15 onboarding frames, 5 dashboard frames, and the prototype interactions.
