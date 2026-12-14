# SPEC — Invite Flow (01) and Bulk Invite Flow (03)

> Extraction status: **PARTIAL.** The Figma MCP Starter-plan call limit was hit after 4 frames were read
> (277:7759, 391:4394 [metadata only], 391:4198, 397:4245). Every other frame listed under "Missing frames"
> still needs a read. Basics already in the app (sidebar, top bar, pill buttons, tables, badges, page title) are not repeated here.

## Shared patterns (from the frames read so far)

| Pattern | Spec | Figma variable / component |
| --- | --- | --- |
| Full-screen "focus" page | White frame, radius 12; top bar h60 px24 gap12 border-b #e4e4e7; body py40 with a centred 720px column; footer h76 px40 border-t, space-between | `backgrounds/bg-base`, `borders/border-base` |
| Close cluster (top bar) | Transparent IconButton p8 radius6 with `x-mark` 15px · "esc" Kbd chip (w30 h20, radius full, 0.5px #d4d4d8, bg #fafafa, 12/16 medium #52525b) · 20px heading icon + 14/20 medium title | `Kbd`, `borders/border-strong`, `backgrounds/bg-field`, `foregrounds/fg-subtle` |
| Two-column form section | Left title column w176 (14/20 semibold + 12/16 #52525b description, gap4) · gap32 · fields column flex-1 (512px), gap20 between rows, gap16 between 2-up fields (each w248). Sections gap24, divided by a 1px #e4e4e7 line | — |
| Field | Label 14/18 medium #18181b → gap8 → control → gap8 → hint 12/16 #52525b | `Label`, `Hint` |
| Text input / select | h40, bg #fafafa, 1px #00000014, radius 6, px8, 14/20 #18181b. Select adds a 32px button with `triangles-mini` 15px | `Text Input`, `Single / Multi Select` |
| Mobile input | Text input with fixed "+91" prefix cell (px8, border-r 1px #00000014, 14/20 #52525b), radius 8 | `Mobile input` (389:4073) |
| Tag input (multi-select) | h40, bg #fafafa, 1px #00000014, radius 6, px8 gap4; Scope tags, then grey placeholder (#a1a1aa) and `Icon / unfold_more` 16px at right. Focus: border #2563eb + caret | `Tag input` |
| Scope tag | h24, white, 1px #e4e4e7, radius 6, pl8 pr4 gap4, 12/16 medium, 12px × "Remove" | `Scope tag` (396:4275) |
| Scope tree dropdown | w512 white popover, 1px #e4e4e7, radius 8, p4; group label + 32px rows with chevron, checkbox, label, meta | `Scope tree row` (389:4053) |
| Checkbox | 14px box radius 3; unchecked white + 1px #00000014; checked/indeterminate #2563eb with `check-mini` / `minus-mini` | `foregrounds/fg-interactive` #2563eb |
| Form buttons in this flow | **Rectangular, radius 6** (not pills): primary h40 px16 bg #27272a border #18181b white text; tertiary "Cancel" transparent h36 px12 | `buttons/button-inverted`, `buttons/button-transparent`, `foregrounds/fg-on-color` |
| Extra colours | #2563eb (focus/checked), #f4f4f5 (row hover), #a1a1aa (placeholder / meta text), #d4d4d8 (strong border) | see left |

---

## 277:7759 — S-09 Invite user · admin fills the form
- Full-page takeover (1366x768 frame, bg white `backgrounds/bg-base`, radius 12). Not inside settings shell.
- Top bar: h60, px24, gap12, border-b 1px `borders/border-base` #e4e4e7. Items: IconButton (transparent, p8, radius6, icon `x-mark` 15px) · Kbd chip "esc" (w30 h20, bg `backgrounds/bg-field` #fafafa, 0.5px border `borders/border-strong` #d4d4d8, radius full, 12/16 medium #52525b) · Title row gap8: `Heading icon / person_add` 20px + "Invite user" 14/20 medium #18181b.
- Body: py40, centered column w720, gap32.
  - Heading (gap4): "Invite a user" 24/32 semibold -0.24px; sub "We’ll email a single-use link. A password is never sent." 14/20 #52525b.
  - Form gap24: two-column sections (gap32): left Section title w176 (title 14/20 semibold #18181b; description 12/16 #52525b, gap4), right Fields flex-1 (512px) gap20; rows gap16; fields w248.
  - Section 1 "Who you’re inviting" / "We’ll send the invitation to this email. They’ll sign in with it."
    - Name (Text Input) "Amit Verma"; Email "amit.v@umpesl.in" (row 2-up).
    - Mobile number: **Mobile input** component — h40, bg #fafafa, 1px #00000014, radius 8, Prefix "+91" (px8, border-r 1px #00000014, 14/20 #52525b), value "98100 12345". Hint "10 digits. Must not belong to another user." 12/16 #52525b.
  - Divider 1px #e4e4e7 full width.
  - Section 2 "Role and access" / "The role sets what they can do. The places you pick set whose data they see."
    - Role select "Field Engineer" + ULB select "Jhansi" (2-up, w248).
    - "DMAs and Sub-DMAs" full-width **Tag input**: h40, bg #fafafa, 1px #00000014, radius6, px8, gap4; Scope tags "DMA-03", "DMA-04", "Sub-DMA 05-B"; then "Add more" placeholder 14/20 #a1a1aa (pl4); spacer; `Icon / unfold_more` 16px right. Hint "Field Engineers get DMAs or Sub-DMAs in one ULB. A DMA includes its Sub-DMAs."
- Field anatomy: Label 14/18 medium #18181b, gap8 to control, hint 12/16 #52525b. Text Input h40, bg `backgrounds/bg-field`, 1px #00000014, radius 6, px8, 14/20. Select = same box + 32px "Select Input Button" with `triangles-mini` 15px icon.
- **Scope tag** (component 396:4275): h24, bg white, 1px #e4e4e7, radius6, pl8 pr4, gap4, label 12/16 medium #18181b, 12px "Remove" × icon. Description: "A picked place in a tag multi-select (Invite user: ULBs, DMAs and Sub-DMAs). × removes it."
- **Mobile input** description: "Indian mobile number with a fixed +91 prefix (E-US-03). Matches the Medusa Text Input at 40 tall."
- Footer: h76, px40, border-t #e4e4e7, space-between. Left: transparent button "Cancel" (h36 px12 radius6, 14/20 medium). Right (gap16): "Link valid for" 14/20 #52525b + Validity select w128 h32 "7 days"; primary "Send invitation" (h40, px16, radius **6**, bg `buttons/button-inverted` #27272a, 1px #18181b border, text `foregrounds/fg-on-color` white). NOTE: this flow uses 6px-radius rectangular buttons, not pills.

## 391:4394 — Branch · before a role is chosen
- Same shell. Role section has only Role select (w248) + Hint below it; no ULB / DMA field yet (section height 90).

## 391:4198 — Branch · Control Room Operator, two ULBs
- Values: "Priya Mehta", "priya.m@umpesl.in", "98100 45678".
- Role "Control Room Operator" (alone in row). Below: full-width "ULBs" Tag input with tags "Jhansi", "Bareilly", placeholder "Add ULB". Hint "Control Room Operators get whole ULBs. As Super Admin you can pick more than one."

## 397:4245 — State · picking DMAs and Sub-DMAs
- Same form as 277:7759, Tag input in **focus** state: border 1px #2563eb (`foregrounds/fg-interactive`); "Add more" placeholder replaced by text caret (2x16, #18181b) after the last tag.
- **Dropdown** (scope tree popover) opens ABOVE the tag input, aligned to the Fields column: w512, bg white, 1px #e4e4e7, radius 8, p4, overflow clip (in frame it sits at y229, bottom edge ~4px above the input).
  - Group label: pt8 pb4 px8, "Jhansi · 6 DMAs" 12/16 medium #52525b.
  - **Scope tree row** (component 389:4053): h32, px8, gap8, radius 6. Slots: Chevron 16px (empty / `Icon / chevron_right` collapsed / `Icon / expand_more` expanded) · Checkbox 20px frame with 14px box radius 3 · label 14/20 #18181b flex-1 ellipsis · optional meta 12/16 #a1a1aa right-aligned.
  - Checkbox states: unchecked = bg white, 1px #00000014; checked = bg + border #2563eb (`foregrounds/fg-interactive`) with `check-mini` 15px white; indeterminate = same blue with `minus-mini`.
  - Hover/active row bg #f4f4f5.
  - Child rows indent: pl28 (vs px8 for top level).
  - Rows shown: "DMA-01" (no children, unchecked); "DMA-02" (chevron_right, unchecked, meta "2 Sub-DMAs"); "DMA-03" (checked, hovered bg #f4f4f5); "DMA-04" (chevron_right, checked, meta "Includes 3 Sub-DMAs"); "DMA-05" (expand_more, indeterminate, meta "1 of 2 Sub-DMAs"); child "Sub-DMA 05-A" (unchecked); child "Sub-DMA 05-B" (checked); "DMA-06" (unchecked).
  - Component description: "Invite user scope picker (S-09). Item rows carry a Medusa Checkbox; Group rows are levels the role cannot take. Indent with the instance left padding: 12 + 20 per level."
- Tag input content mirrors selection: checking a whole DMA shows one tag (DMA-04 implies its Sub-DMAs); partially-checked DMA shows the individual Sub-DMA tag ("Sub-DMA 05-B").

---

## Missing frames (not read: Figma rate limit)

Re-run extraction for these once the MCP quota resets. Nothing below has been checked; do not guess layouts from it.

**01-Invite**
- 277:7818: checks fail (expected: error states on the invite form)
- 277:7435: Users list, Amit shows as Invited
- 277:7597: Pending second approval
- 277:6791: S-02 Set password
- 277:7204: link no longer valid
- 277:7223: join a new project
- 351:2127, 351:2509, 351:2894, 353:10731: S-24 two-factor set-up, wrong code, accepted
- 352:2320: Code input states (digit size/radius/gap/states unknown)
- 277:7170: invitation email
- 277:6571: S-05 first sign-in console
- 391:4394: only metadata read. Structure is known (above), but not the Role placeholder text or the hint text under Role.

**03-Bulk**
- 369:2547, 361:2427, 371:3068 (drop area states)
- 361:2563, 371:3230 (file checks states)
- 361:2651, 361:2817, 370:2937, 361:2966, 369:2923, 361:3061, 370:3066, 370:3194, 370:3305, 370:4729, 372:3091, 372:3270

**Prototype interactions:** Figma reports interactions on the invite frames (get_interaction_context), but they were not fetched.
