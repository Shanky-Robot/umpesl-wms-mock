# Prompt for Claude Code: WMS mock v1.5 – apply the Figma design to the whole mock (light and dark)

Prepared 14-12-2026 by Cidroy (BA, Sankarshan B). Paste everything below the line into Claude Code, opened at the repository root `umpesl-wms-mock-main/`. The mock is in `wms-mock/`.

---

You are restyling the UMPESL AMRUT 2.0 Water Management System (WMS) clickable mock (`wms-mock/`, Vite + React 18 + TypeScript, `@medusajs/ui` + Tailwind + the v1.2 kit CSS, http://localhost:5199/).

The goal is that **every screen looks and behaves like the Figma designs**:

- same fonts, colours, spacing, corners, icons and components;
- a proper **light and dark mode** built from one set of design tokens.

Screens that Figma draws are rebuilt to match it. Every other screen gets the same look through the shared tokens and components.

## 0. Sources and access

### 0.1 Figma file (internal – do not put this link in client-facing material)

- File "WMS" (Figma; link and file key kept out of the repository, ask the design owner) (page root node `110-2`).
- **How to read it, in this order:**
  1. **Figma MCP server** (official, read-only). If it is not set up in Claude Code, ask the user to run `claude mcp add --transport http figma https://mcp.figma.com/mcp` and sign in, then use:
     - `get_metadata`: list the frames;
     - `get_design_context`: layout, styles and component structure of a frame;
     - `get_variable_defs`: the file's colour, type, spacing and radius variables;
     - `get_screenshot`: a picture of a frame to compare against.
  2. **Figma REST API**, only if the user gives a personal access token in an environment variable (`FIGMA_TOKEN`). Never write the token into a file, log or commit.
  3. **Exports from the user.** If neither works, stop and ask the user to export from Figma: frame PNGs at 2×, plus the local variables and styles (Dev Mode → "Export variables", or a JSON/CSS export plugin). Put them in `wms-mock/inputs/figma/`.
- **What is in the file** (seen on 14-12-2026, light mode only):

  | Figma section | What it holds | Mock screens it affects |
  |---|---|---|
  | User flow · M1 Invite to active | Overview of the M1 invite journey | Flow tour `/__flows` |
  | 01-Invite Flow | Single invite: users list, invite form, sent, accept, set password, active; error branches | WEB-M1 users / invite screens (S-08, S-10 …), sign-in screens |
  | 02-Project onboarding · in sequence | Project wizard steps 1–9, first-visit "No projects yet" page, go-live | WEB-M1-17 onboarding wizard (S-26 … S-32), Projects list |
  | 03-Bulk Invite Flow | Bulk invite from a sheet: upload, checking rows, rejected rows, ready, sending, sent, users list; branches; template, rejected-rows file, drop-area and file-check states | S-09 Bulk invite (new screens if missing) |
  | Dashboard | Projects · Super Admin (with "Needs you" and "nothing needs you" states), Projects · first visit (redesign), Project home | Projects / dashboard screens |
  | Component panel (right of Dashboard) | Invite / progress steps, Code input (6 digits, all states), Logo source, **Settings sidebar** (two states), **Scope tree row**, **Mobile input** (states) | Shared components |
  | Frame 5 "Projects – WIP" | Work in progress | Do not build yet; note it |

  Re-check this list with `get_metadata`; the file may have changed.

### 0.2 Other sources

- `wms-mock/docs/AI_REVIEW_BRIEF.md`, `docs/v13/CHANGES.md`, `docs/v14/*` (if present), `docs/DECISIONS.md`: the current state and rules.
- PRD v2.4.1 and SRS v1.3 (`inputs/`): content, rules and phases.
- Precedence:
  - **Figma wins** for look, layout and wording of the screens it draws.
  - PRD / SRS win for requirements and phases.
  - Where Figma and the PRD disagree on content (a field, a rule, a phase), follow the PRD, and list it in `docs/v15/FIGMA_VS_PRD.md`.

### 0.3 What the design looks like (first reading from a screenshot; replace with the real Figma values)

These values were read from a screenshot (JPEG, anti-aliased), so they are approximate. Use them only to check that you read the right frame. The real values come from `get_variable_defs` / `get_design_context`.

**Layout:**

- White page, light-grey left sidebar (≈ #F7F7F7) with grouped items and chevrons; the selected item sits in a white pill with a hairline border.
- Breadcrumb top bar with Search and a bell.
- Page title with an icon, plus a one-line grey subtitle.
- A dark pill primary button (≈ #212123, white text, "+ Create project").

**Cards and tables:**

- White cards with a 1 px light border (≈ #EBEBEB) and about 8–12 px radius.
- A "Needs you N" card list with coloured status icons (red, orange).
- Tables with a light-grey header row (≈ #F9F9F9), roomy rows, a chevron at the end of each row, and a 2-line cell pattern (bold main line, small grey second line).

**Chips:**

- Segmented filter chips with counts ("All 3 · Live 1 · In set-up 1 · Drafts 1"); the selected chip is dark filled.
- Status badges: pill with a coloured square dot and a tinted background.
  - Live = green (dot ≈ #2BA87E, background ≈ #E2FDF4);
  - In set-up = blue dot (≈ #4877E1);
  - Draft = grey;
  - errors in red text ("1 of 7 checks failed").

**Typography and icons:**

- **Font:** a geometric sans-serif with a single-storey "g". It does **not** look like Inter (the current mock font). Read the exact family, weights and sizes from Figma; if the family is not free to use on the web, say so and propose the closest free font (SIL OFL), as a BA decision.
- **Icons:** thin outline icons. Find out which set (Figma component names) and use the same set, or the closest free set if it is not free.
- **Empty states:** large light numerals ("02. 03. 04.") on step cards; an illustrated "Your Project" card.

## 1. Rules

- Keep every mock rule from `AI_REVIEW_BRIEF.md` §4:
  - read-only (SEC-01);
  - data times in IST;
  - the Viewer never sees NRW;
  - masking;
  - maker-checker;
  - phase badges (EXP, Phase 2, Proposed);
  - same IDs everywhere.
- **No screen, route, feature or test may be lost.** Restyle, don't remove.
- **Open source only.**
  - Fonts and icons must be free for web use (OFL / MIT / Apache). Self-host the font files in the mock (no Google Fonts call at run time; the mock works offline) and list them in `docs/LICENSES.md`.
  - No new UI framework: keep `@medusajs/ui` + Tailwind and theme them.
- **Git:** follow root `CLAUDE.md`. Stage only, never commit; at the end propose commit messages (`feat:`, `cr:`, `fix:`, `misc:`).
- **Decisions:** record every deviation in `docs/DECISIONS.md` ("BA prompt v1.5, 14-12-2026").
- **Generated code:** never hand-edit generated files (`src/wms/spec/generated/*`). The ported Module 2 engine and the v1.2 kit CSS are restyled through tokens and overrides, or through `scripts/port-m2-engine.mjs` / `scripts/extract-v12.mjs`.

## 2. Steps

### Step 1 – Inventory (write `wms-mock/docs/v15/PLAN.md`)

- List every Figma frame (name, node ID, size, which mock screen ID it matches or "new").
- List every Figma component and variant, with the mock component that will implement it.
- Record the tokens read from Figma, in a table: name, light value, usage.
- Note how the mock styles things today:
  - Design System v1.0 tokens in `src/wms/*.css` and the generated kit CSS;
  - Tailwind config;
  - `@medusajs/ui` preset;
  - the theme switch and how dark mode is set today.
- Take screenshots of 10 key mock pages in light and dark (before).

### Step 2 – One token layer (`src/wms/theme/tokens.css` + `tokens.ts`)

1. Create semantic tokens as CSS variables, one set for `:root` (light) and one for `.dark` (dark):

   | Group | Tokens |
   |---|---|
   | Background | `--bg-page`, `--bg-surface`, `--bg-subtle`, `--bg-sidebar`, `--bg-hover`, `--bg-selected` |
   | Foreground | `--fg-base`, `--fg-muted`, `--fg-subtle`, `--fg-on-primary` |
   | Border | `--border-base`, `--border-strong` |
   | Primary button | `--button-primary-bg`, `--button-primary-fg` |
   | Focus | `--focus-ring` |
   | Status (bg / fg / dot each) | `ok`, `info`, `warn`, `error`, `neutral` |
   | Phase and value-kind badges | EXP, Phase 2, Proposed; Live, Model, Forecast, Estimate, Manual |
   | Charts | `--chart-1 …`, `--chart-grid`, `--chart-band`, `--chart-target` |
   | Maps | `--map-water`, `--map-road` … |
   | Type | `--font-sans`, `--font-mono`; sizes; line heights; weights |
   | Space, radius, shadow | spacing steps; `--radius-sm/md/lg/pill`; `--shadow-card`, `--shadow-popover` |

2. **Light values come from Figma.** Dark values: from Figma if the file has a dark mode; otherwise derive them:
   - near-black surfaces in 3 steps (page, surface, raised);
   - borders a little lighter than surfaces;
   - text at about 92 % / 64 % / 48 % white;
   - status colours lightened so text and dots stay readable;
   - the same hues as light.

   Mark derived dark values "derived – no dark design in Figma" in `PLAN.md` and DECISIONS.
3. **Contrast:** every text / background pair passes WCAG 2.1 AA (4.5:1 body, 3:1 large text and UI parts) in both modes. Write `scripts/v15/check-contrast.mjs`, run it over the token pairs, and fix any failure in the token, not per page.
4. **Map everything onto these tokens:**
   - the existing Design System v1.0 variables;
   - the `@medusajs/ui` theme variables (its CSS variables / preset);
   - Tailwind (`theme.extend` reads the CSS variables);
   - the v1.2 kit CSS (`.v12` scope);
   - the Module 2 engine pages;
   - ECharts (one light and one dark theme object built from the tokens; charts re-render on theme change);
   - MapLibre styles (street map, GIS layers, twin layers; light and dark versions);
   - the P&ID / SCADA symbols (they must read on dark backgrounds);
   - print and PDF views (always light).
5. **No hard-coded colours or fonts are left in components.** Grep for hex, rgb and named colours and for `font-family` in `src/` and `mock/`; replace them with tokens. Allowed exceptions: brand logos and the IWA colour convention, which is also tokenised (`--iwa-revenue`, `--iwa-unbilled`, `--iwa-loss`).

### Step 3 – Fonts and icons

- Self-host the Figma font (or the agreed free alternative) as `woff2` in the weights used. Set `--font-sans`. Keep a monospace font for IDs and code (as Figma shows, or the existing one).
- Use the type scale from Figma everywhere: page title, section title, card title, body, small, caption, table, badge.
- Use the Figma icon set (or the closest free set) through one `Icon` component; replace mixed icon sets.

### Step 4 – Shared components (match the Figma component panel)

Build or restyle these once, in `src/wms/ui/`, and use them everywhere:

- **App shell:**
  - left sidebar (main and Settings), as the Figma **Settings sidebar** component, with both of its states: group headings ("Platform", "Water network", "Citizens and data"), item with icon and chevron, nested items, selected pill, search box at the top, user card at the bottom;
  - top bar with breadcrumb, Search (⌘K) and bell;
  - scope picker.
- **Page header:** icon + title, grey subtitle, primary action on the right; then the History button, data-time chip and phase badge where the page has them.
- **Buttons:** primary dark pill, secondary outlined, ghost, destructive; sizes; disabled and loading states.
- **Inputs:** text, search, select, date, the Figma **Mobile input** (all states) and **Code input** (6 digits: empty, typing, filled, error, success); a file drop area (Bulk invite states).
- **Cards:** the "Needs you" task card (icon, title, sub-line, right-hand status, action) and the empty "nothing needs you" state.
- **Tables:** header row, 2-line cells, row chevron, hover, selected, sticky header, the wrap and edge-shadow rules from v1.2, empty / loading / error states.
- **Chips and badges:** segmented filter chips with counts; status badge (dot + label + tint); phase badges; value-kind badges; module code chip.
- **Stepper / progress** (Invite and Project-onboarding steps), and the step cards with large numerals.
- **Scope tree row** (Figma component), used by Network overview and the scope picker.
- **Overlays:** drawer, modal / focus modal, popover, toast, confirm dialog (same radius, shadow and spacing).

Add a **component gallery** page `/__ui` (dev only). It shows every component, in every state, in light and dark side by side, so the BA and designer can check them against Figma.

### Step 5 – Rebuild the screens Figma draws

For every Figma frame in step 1, make the matching mock screen match it:

- layout, spacing, wording, empty and error states, branches;
- the data shown uses the mock seed (real names and IDs), not Figma's placeholder text where they differ.

Priority:

1. **M1 user and access:** sign-in and code input; single invite flow (01); bulk invite (03), including the template download, drop area, row checks, rejected rows, ready list, sending, sent, users list, the "second approval" branch, and the rejected-rows file; users list.
2. **Project onboarding (02):** the 9-step wizard, Projects list (Super Admin, with "Needs you" and "nothing needs you" states), Projects first visit (empty state), Project home / go-live.
3. **Dashboard frames.**
4. **Settings sidebar layout and grouping** as in Figma.
   - If it differs from the v1.3 menu decision (D-49: Settings by Platform plus the 8 modules), show both in `docs/v15/FIGMA_VS_PRD.md` and ask the BA. Until then keep the v1.3 grouping, with the Figma look.
5. "Projects – WIP" (Frame 5): leave as it is and list it as pending.

Put a screenshot of each Figma frame beside the mock screen in `docs/v15/compare/<screen-id>.png` (Figma left, mock right) for review.

### Step 6 – Apply the new look to every other screen

All other screens (SCADA, meters, billing, GIS, hydraulic model, water balance, Digital Twin, alarms, assets, work orders, reports, energy, settings, governance) take the new look through the tokens and shared components. Then do one pass per module to fix anything that still looks old:

- leftover kit styles;
- odd spacing;
- old badges;
- tables not using the shared table;
- charts or maps not following the theme.

The P&ID builder, SCADA viewer, GIS map, hydraulic model map and IWA water balance must be checked in dark mode especially: canvas, symbols, labels, legends, selection colours.

### Step 7 – Light / dark mode behaviour

- **Theme switch** in the user menu: Light, Dark, System (follows the OS). Remembered per browser; applied before first paint (no flash of the wrong theme); the same for the sign-in page.
- **Default:** System.
- Everything switches live without a reload, including charts, maps, the M2 engine pages and the P&ID canvas.
- Print, PDF and exports always use light colours.
- Brand: the UMPESL logo stays legible in dark mode (light version, or a light chip behind it), as in the v1.2 rule.

### Step 8 – Checks

1. `pnpm typecheck`, `pnpm build`, `pnpm smoke` (all screens, 0 console / page errors, 0 dead clicks, 0 broken links, 0 sideways scroll at 1280 / 1440 / 1920), and the existing `checks-v12/v13` (and v14 if present).
2. **New `tests/scripts/checks-v15.cjs`:**
   - every page renders in light and dark with no hard-coded colour (computed styles use the token values);
   - contrast check passes (step 2.3);
   - the theme switch works on 10 sample pages without a reload;
   - charts and maps change theme;
   - the font loads offline (no external font request);
   - `/__ui` shows every component.
3. **Visual comparison:** for each Figma frame, the mock screenshot at the same size next to the Figma export. List remaining differences in `docs/v15/FIGMA_DIFF.md` (what, where, why if intended).
4. **Screenshots:** before and after, light and dark, of 15 key pages, in `docs/v15/screenshots/`:
   - sign-in;
   - dashboard;
   - Projects;
   - onboarding step;
   - users;
   - bulk invite;
   - SCADA viewer;
   - site P&ID;
   - GIS map;
   - hydraulic model;
   - IWA water balance;
   - alarms;
   - meters;
   - reports;
   - settings.

## 3. Hand-over

Write `wms-mock/docs/v15/CHANGES.md` with:

- the token table (light and dark), font and icon choices and their licences;
- the component list with screenshots;
- the screens rebuilt from Figma;
- the Figma vs PRD differences;
- the remaining visual differences;
- the checks run;
- what you could not do and why;
- the files touched;
- the proposed commit messages (staged, not committed).

Update `AI_REVIEW_BRIEF.md` (stack and theme section), `DECISIONS.md` and `docs/LICENSES.md`.

## 4. Open questions (use the default, flag it, do not guess)

| # | Question | Default for the mock |
|---|---|---|
| V15-Q1 | Which font family is used in Figma, and is it licensed for web use? | Use it if free (OFL / MIT); otherwise the closest free font, flagged |
| V15-Q2 | Is there a dark-mode design in Figma? | Derive dark from the light tokens; mark as derived |
| V15-Q3 | Settings menu grouping: Figma (Platform / Water network / Citizens and data) or v1.3 (Platform + 8 modules)? | Keep v1.3 grouping with the Figma look until the BA decides |
| V15-Q4 | Figma wording that differs from the PRD / earlier BA renames (e.g. "Monitoring & logging") | Follow the BA renames (sentence case, "and"), list the differences |
| V15-Q5 | Frame 5 "Projects – WIP" | Not built; listed as pending |
