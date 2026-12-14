# SPEC — Project onboarding, Dashboard, Onboarding components (Figma v15)

Extracted from Figma via MCP. Px values are as drawn. Most component colours are raw hex in Figma (no variable bound); where a hex matches a Medusa UI variable the variable name is given in brackets.

Colour key (Figma variable names seen in frames):
- `foregrounds/fg-base` #18181b · `foregrounds/fg-subtle` #52525b · `foregrounds/fg-muted` #71717a · `foregrounds/fg-disabled` #a1a1aa · `foregrounds/fg-on-color` #ffffff
- `borders/border-base` #e4e4e7 · strong border #d4d4d8 (no var) · hairline #00000014
- `backgrounds/bg-field` #fafafa · `backgrounds/bg-disabled` #f4f4f5 · `backgrounds/bg-base` white
- `buttons/button-inverted` #27272a · `buttons/button-neutral` #ffffff
- `tag/success/tag-green-text` #065f46 · `-bg` #d1fae5 · `-border` #6ee7b7
- `tag/error/tag-red-text` #9f1239 · `-bg` #ffe4e6 · `-border` #fda4af
- Raw: focus/interactive blue #3b82f6 · error #e11d48 · success #10b981 · warning/attention orange (Wizard step icon, ~#ea580c)

---

## Components

### Wizard / Step (301:1504)
Description: "One step in the project set-up wizard rail. Done = completed, Current = this page, Next = not started, Attention = has a failed check."
- Row: 272 x 36, padding-x 10, gap 10, radius 8, items centred.
- Status icon 18x18 (layer "Status"), then label 14/20.
- States:
  - Done: filled black circle with white check; label Regular #18181b; no bg.
  - Current: radio-style icon (ring + filled dot, black); label SemiBold #18181b; bg white + 1px #00000014 border.
  - Next: empty light-grey ring (#d4d4d8-ish); label Regular #71717a (fg-muted).
  - Attention: filled orange circle with white "!"; label Regular #18181b; no bg.
  - Current attention: orange "!" icon; label SemiBold; white bg + 1px #00000014 border.

### Invite / Progress step (334:1918)
Description: "Progress step for the invite flow summary card. Turn Connector off on the last step."
- Row 392 wide, gap 12, items-start. Left "Indicator" column (gap 2, centred), right "Text" column.
- Dot 20x20, radius 10:
  - Done: bg #18181b with 16px white "check-mini" icon; label Regular 14/20 #52525b.
  - Current: blue ring with blue centre dot (#3b82f6, SVG "Dot"); label SemiBold #18181b.
  - Next: 1.5px #d4d4d8 ring, empty; label Regular #a1a1aa.
- Connector (prop `connector`, default true): 1px vertical line filling remaining height, pb 2; #18181b after Done, #e4e4e7 after Current/Next. A 12px spacer under the label gives the step height (20 + 12 = 32).

### Code input / Digit (349:2030)
Description: "One box of the 6-digit code input. Focus is a 2px blue border with a caret; no shadows. Use inside "Code input"."
- Box 48 x 56, radius 12, content centred. Digit text SemiBold 24/32 #18181b.
- Empty: white, 1px #e4e4e7.
- Focus: white, 2px #3b82f6, caret 2x24 #3b82f6 radius 1.
- Filled: white, 1px #d4d4d8, digit shown.
- Error: white, 1px #e11d48, digit shown.
- Success: white, 1px #10b981, digit shown.
- Disabled: bg #fafafa, 1px #e4e4e7, no digit.

### Code input (349:2123)
Description: "6-digit code input for S-24, S-25 and S-04: two groups of three Digit boxes. States follow E-AU-02 (Error) and E-AU-03 (Locked)."
- Row gap 8: 3 digits, "Separator" (px 4, line 12x2 #d4d4d8 radius 1), 3 digits.
- States (example digits 4 8 2 – 9 1 6):
  - Empty: first box Focus, rest Empty.
  - Typing: "4 8 2" Filled, 4th box Focus, last two Empty.
  - Complete: all six Filled.
  - Error: all six red border (#e11d48) with digits.
  - Accepted: all six green border (#10b981) with digits.
  - Locked: all six Disabled (bg #fafafa, empty).

### Logo source switch (383:3068)
Description: "Logos step (S-29): the source of a zone's logo. Selected side is white with a 1px border."
- Track bg #f4f4f5 (bg-disabled/bg-component), padding 2, radius 8.
- Two segments, each h 28, px 12, radius 6, text Medium 14/20.
- Selected segment: white + 1px #e4e4e7, text #18181b. Unselected: transparent, text #52525b.
- Values: "Same as Project" | "Own logo".

### Scope tree row (389:4053)
Description: "Invite user scope picker (S-09). Item rows carry a Medusa Checkbox; Group rows are levels the role cannot take. Indent with the instance left padding: 12 + 20 per level."
- Row 432 x 32, px 12, gap 8, items centred.
- "Chevron" slot 16x16: None (empty, keeps space) | Closed = "Icon / chevron_right" | Open = "Icon / expand_more" (grey #a1a1aa-ish).
- Type Item: Medusa Checkbox (20 slot, 14x14 box, radius 3, white, 1px #00000014) + name Regular 14/20 #18181b (ellipsis) + meta Regular 12/16 #a1a1aa (e.g. "ULB"), meta toggled by `showMeta`.
- Type Group: no checkbox; name Medium 14/20 #18181b; meta 12/16 #a1a1aa.
- Type Group disabled (Closed only): name Medium #a1a1aa, chevron lighter.
- Example: name "DMA-03", meta "ULB".

### Mobile input (389:4073)
Description: "Indian mobile number with a fixed +91 prefix (E-US-03). Matches the Medusa Text Input at 40 tall."
- 348 x 40, bg #fafafa (bg-field), 1px #00000014, radius 8, pr 8, gap 8.
- "Prefix" block: full height, px 8, right border 1px #00000014, text "+91" Regular 14/20 #52525b.
- Value Regular 14/20: Filled #18181b "98100 12345"; Placeholder #a1a1aa "98100 12345"; Error = Filled text with border #e11d48.

### Scope tag (396:4275)
Description: "A picked place in a tag multi-select (Invite user: ULBs, DMAs and Sub-DMAs). × removes it."
- h 24, pl 8, pr 4, gap 4, radius 6, white, 1px #e4e4e7.
- Label Medium 12/16 #18181b ("DMA-03") + 12x12 "Remove" × icon (grey).

### Settings sidebar (383:3295)
Already known (see brief) — not re-read.

---

## Wizard shell (shared by all "02-Project onboarding" frames — inferred from 273:2151)

Full-screen layout with no app Settings sidebar or top bar: 1366 x 768 frame = wizard rail 300 + main column 1066.

### Wizard rail (left, 300 wide)
- bg #f7f7f7 (raw, no var), right border 1px #e4e4e7, full height.
- Top row h 64, px 24, space-between: logo tile 32x32 bg #18181b radius 9 with 18px white water-drop icon (layer "Logo"/"Icon"); right link "Save and exit" SemiBold 14/18 #18181b underlined.
- "Rail title" pt 16 px 24 gap 2: "Set up your Project" SemiBold 18/24 tracking -0.18 #18181b; sub "Purnia Water Supply" Regular 14/20 #52525b (the project name).
- Divider: px 24 py 20, 1px line #e4e4e7.
- "Steps" px 14, gap 20 between groups; inside each group gap 2.
- Group label: pb 4 px 10, SemiBold 12/16 tracking 0.24 #71717a.
- Steps are `Wizard / Step` instances, full width (272):
  - Your Project: "Project details", "Levels and labels", "Hierarchy", "Logos"
  - Your team: "Users and roles"
  - Your data: "Files (data gate)", "Data sources", "SCADA pages"
  - Go-live: "Review and go-live"
- 9 steps total (footer says "Step N of 9"). No large numerals in the rail — status is shown by the 18px icon only.

### Main column (1066 wide)
- Header row h 64, px 32, gap 10: 20px step icon (clipboard-style for Project details) + step name SemiBold 14/20 #18181b.
- Content column 720 wide, horizontally centred (left 174), top 70, gap 32.
  - Page heading block gap 4: title SemiBold 24/32 tracking -0.24; sub Regular 14/20 #52525b.
  - "Form" gap 24; sections separated by 1px #e4e4e7 dividers.
  - Section = 2 columns, gap 32: "Section title" column 176 wide (title SemiBold 14/20 #18181b; description Regular 12/16 #52525b, gap 4) + "Fields" column flex-1 (gap 20). Field rows are 2 equal columns gap 16.
  - Field: label Medium 14/20 #18181b, gap 8, input 40 tall (Medusa input: bg-field #fafafa, 1px #00000014, radius 8, px 8), helper Regular 12/16 #52525b under input.
- Progress bar: 3px tall full width at top of footer, track #f4f4f5, fill #18181b with right corners radius 1.5; fill width = step/9 (step 1 = 117px of 1066).
- Footer row h 72: centred status text Regular 14/22 #52525b "Step 1 of 9 · Draft saved 21:14"; right-aligned buttons (right padding 32, gap 8):
  - "Save draft" — secondary, h 36, px 14, radius 8 (Medusa button, NOT pill), white, 1px #00000014, Medium 14.
  - "Save and continue" — primary, h 36, px 14, radius 8, bg #27272a (buttons/button-inverted), 1px #18181b, white text.
- Note: wizard buttons use radius 8 (Medusa default), not the app's 18px pill buttons.

---

## 273:2151 Project Creation
Rail: "Project details" = Current; all other 8 steps = Next.
Header: "Project details". Title "Tell us about the Project"; sub "Saved as a draft when you continue. You can leave and resume later."

Section "Name and logo" — desc "How the Project shows across WMS. The short code cannot change after you save."
- Logo row (gap 16, centred): "Logo tile" 48x48 bg #fafafa, 1px DASHED #d4d4d8, radius 8, centred 20px "Icon / add_photo_alternate"; text "Project logo" SemiBold 14/20 + "PNG, JPG or SVG. Zones without their own logo use it." Regular 12/16 #52525b; button "Upload logo" (secondary small: h 32, px 11, radius 6, 15px "arrow-up-tray" icon, gap 6).
- Row: "Project name" text input value "Purnia Water Supply" | "Short code" text input "PUR-WS", helper "Letters, digits and hyphen."

Section "Client and dates" — desc "Who the Project is for, and when it starts and goes live."
- Row: "Client" text input "Purnia Municipal Corporation" | "State" select "Bihar" (Medusa select, 32px trailing button with 15px "triangles-mini").
- Row: "Start date" date input "01 Dec 2026" | "Target go-live" date input "01 Apr 2027". Date input = leading 32px button with 15px "calendar" icon, 1px vertical divider #e4e4e7, value (pl 8 pr 4), trailing 32px clear button with 15px "x-mark".

Section "Optional" — desc "Both can stay empty. Copying never brings data, users or credentials."
- Row: "Project value (₹)" currency input: left "INR" (#71717a, px 8) | divider | value right-aligned "4,85,00,000" | divider | "₹" (#71717a, 16 wide); helper "Seen only by Super Admin, never exported." | "Copy set-up from" select "None", helper "Copies roles, features and alarm rules."

Footer: "Step 1 of 9 · Draft saved 21:14"; "Save draft", "Save and continue".
Prototype: Figma flagged this frame as having prototype interactions, but the interaction call hit the rate limit (likely "Save and continue" -> next step).

---

## Frames NOT read (Figma MCP Starter-plan rate limit reached)

The following frames could not be fetched. Build them using the Wizard shell above and the components section; content must be filled from Figma later:
- 273:2260 Levels and labels
- 273:2407 Hierarchy
- 273:2538 Logos (uses `Logo source switch`)
- 384:3058 Logos — own logo not uploaded
- 273:2642 Users and roles (likely uses `Scope tree row`, `Scope tag`, `Mobile input`, `Invite / Progress step`)
- 273:2739 Files (data gate)
- 375:11834 Step 3 import row errors
- 273:2846 Data sources
- 273:2947 SCADA pages
- 273:3052 Go-live blocked — variables seen on it: tag/success (green: text #065f46, bg #d1fae5, border #6ee7b7), tag/error (red: text #9f1239, bg #ffe4e6, border #fda4af), fg-disabled #a1a1aa, bg-disabled #f4f4f5 — suggests pass/fail check tags and a disabled go-live button.
- 273:3176 Confirm go-live (modal)
- 273:3310 Error Code already used
- 273:3423 Add zone
- 272:2151, 277:8844 Projects WIP (not built)
- Dashboard: 341:1967, 342:2008, 342:2373 First visit, 356:2420 Projects · First visit · redesign (variables seen: button-inverted #27272a, fg-on-color — has a primary button), 417:4244 Projects · Super Admin · nothing needs you
- Prototype interactions for all frames.
