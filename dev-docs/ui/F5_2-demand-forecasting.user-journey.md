# User Journey & Screen Design — F5.2: Demand Planning & Forecasting (Store)

**FRD:** [`dev-docs/frd/F5_2-demand-forecasting_frd.md`](../frd/F5_2-demand-forecasting_frd.md)
**Companion:** [`dev-docs/ui/F5_1-po-automation.user-journey.md`](./F5_1-po-automation.user-journey.md)
**Builds on:** F4.1 (shipped) · F4.2 Phases 0–2 (shipped) · **F4.2 Phase 3 masters (not built)** · **F5.1 UI Phase 0–1 (not built)**

**Status:** Design handoff. No code. Every screen is tagged *shipped*, *extend*, *new*
or *new (demo)*, and each carries the DF requirement it serves.

---

## 0. Read this first — four facts that shape every screen

**1. This feature's product is a number nobody can check by looking.** F5.1's buyer
can walk into a warehouse and count the stock. Nobody can walk anywhere and count
*what customers would have bought on Tuesday if the shelf had been full*. Every
number this feature produces is an inference, and the only thing standing between an
inference and a rejected feature is the screen that shows how it was derived. **The
explanation surfaces here are not documentation of the feature — they are the
feature.** A store manager who cannot see why the system says 84 samosas will keep
ordering 50 from memory, and be right often enough to never come back.

**2. The store manager is a new persona for Cortex, and they are the hard user.**
F5.1's personas were buyers, procurement managers, admins — people who sit at a
desk with a laptop and whose job is the system. A store manager is on the shop
floor, has ninety seconds, and currently forecasts from twenty years of memory. The
FRD says it outright: *"Replacing it is not the goal — measuring it, matching it,
and then beating it on the long tail where nobody has attention to spare, is."* The
UI has to earn its way into that ninety seconds. Screens designed for a planner will
not survive contact with a store.

**3. Three things must be visually distinguishable at all times, everywhere.**
This is the single most repeated rule in the document, so it is stated once here:

| | What it is | How it renders |
| --- | --- | --- |
| **Recorded** | Raw till sales. Fact | Solid, unmarked |
| **Estimated** | Censoring-corrected demand (DF-4) | Hatched / dotted, always labelled "est." |
| **Forecast** | Model output (DF-10) | Forward of today, **always with a band** (DF-39) |

Merging any two of these is how a manager loses trust the first time a number they
recognise as wrong is presented as fact. DF-4 requires estimated values labelled
"everywhere they surface" and DF-39 forbids a bare point value. Those two rules
between them determine most of the visual language below.

**4. The dependency chain is real and it is long.** F5.2's store-order screens read
`store_replenishment_policy` (cost, review period, presentation minimum) — which no
screen creates. They order against items whose catalog screen is F5.1 Phase 0, and
which lives on `item_profile`, which F4.2 Phase 3 never built. **Nothing in §"Store
ordering" below is reachable until F5.1's S-05/S-06/S-07 (catalog) and S-01/S-03
(locations) exist.** This is stated at the top so it is a sequencing decision rather
than a discovery in sprint three.

---

## 1. Who this is for

| Persona | What they do here | Where they live |
| --- | --- | --- |
| **Store manager** | Reviews the suggested indent, overrides a forecast they know is wrong, records a local event | `/store-orders`, `/forecasts` (their store) |
| **Area / cluster manager** | Several stores. Owns the local event calendar, reviews override quality across their managers | `/calendar-events`, `/forecasts/overrides` |
| **Demand planner** | The primary desk persona. Works the bias worklist, investigates a bad item, decides what the model is chronically wrong about | `/forecasts/accuracy`, `/forecasts` |
| **Category / merchandising manager** | Plans promotions, sets presentation minimums, owns the segment's cost assumptions | `/promotions`, `/replenishment/policies` |
| **Finance / commercial** | Cost, retail, salvage, goodwill — the inputs that set the service level | `/settings/forecasting/costs` |
| **Warehouse buyer (F5.1)** | Consumes the aggregated forecast. Appears here only at the handover gate | `/forecasts/warehouse`, `/settings/forecasting/handover` |
| **Forecast admin / data owner** | Runs, models, champion/challenger, fallbacks, feed health | `/forecasts/runs`, `/forecasts/models` |

**Two primary personas, not one, and they want opposite things.** The planner wants
depth: residuals, horizons, pinball loss, per-segment backtests. The store manager
wants one sentence and a number. Designing one screen for both produces a screen
that serves neither. The resolution used throughout: **the store manager's surfaces
are worklists with one line of plain language and a drawer; the planner's surfaces
are the analysis screens.** Same data, two altitudes, and the drawer is the seam.

---

## 2. Two days that justify the feature

### 2.1 The store manager's morning — six minutes

```
07:20  Priya opens Cortex on the back-office desktop. Store scope is fixed to
       Nashik Road (her only assignment) — no selector, just the name.

       Sidebar → Store Ordering.  Header reads:

         "Indent due today by 11:00 · 41 lines suggested · 6 need your eyes"

07:21  She goes straight to the 6. First line:

         Samosa (fresh)      suggest 90    you usually order 60
         └ Sunday + Ganesh Chaturthi week. Forecast 84 ±19.
           Ordering 90 covers 6 days in 10.  [ Why 90? ]

       ── That "you usually order 60" line is the whole design. It is the
          system speaking to her memory instead of over it. ──

07:23  She taps [ Why 90? ]. Four rows: base 62/day · Sunday index ×1.31 ·
       festival week +12% · last Sunday sold out at 2pm so that day's history
       was corrected upward from 58 to 71 (est.). Target quantile 0.60 —
       "deliberately a little short, because a binned samosa costs more than
       a missed one."

       She agrees. Leaves it.

07:24  Line 4: Amul Butter 500g, suggest 24. She knows the school across the
       road is shut all week. She overrides to 12, picks reason
       "local knowledge — school holiday", saves. The system records it and
       will score it in a fortnight.

07:26  Submits. The indent is created, stamped origin = suggested, with 39 of
       41 lines untouched.
```

### 2.2 The planner's Tuesday — the other half

```
09:00  Bias worklist, sorted by value at risk. Not by percentage.

         Fresh · Nashik cluster    +18% bias, 6 periods running    ₹41,200/mo
         └ over-forecast. Estimated waste 780 units last month.

09:05  Drills in. Every over-forecast item is a chilled line in three stores
       that all switched to a new delivery slot in July. The model is still
       predicting the old day-of-week shape.

09:20  Opens the segment profile. Confirms the day-of-week index was fitted on
       pre-July data. Forces a profile recompute for those three stores,
       records why.

09:40  Checks the challenger. It improves blended WMAPE by 4% and degrades the
       perishable segment by 2%. Promotion button is disabled with the reason
       printed next to it. He does not get to promote it, and that is the
       feature working.
```

Everything below exists to make those two mornings possible.

---

## 3. Information architecture

### 3.1 Sidebar

F5.1 restructured Distribution into *Replenishment / Operations / Masters*. F5.2
adds a forecasting surface large enough to warrant its own category — a planner and
a store manager are not "distribution" users, and burying eleven forecast screens
under Distribution would make both categories unusable.

```
Distribution                            (F5.1 — unchanged)
  ── Replenishment ──
  Reorder Suggestions · Exceptions · Runs · Replenishment Rules
  Demand Overrides · Demand Health
  ── Operations ── … ── Masters ── …

Demand Planning                         ← NEW top-level category
  ── Forecast ──
  Forecasts                             (new)   ← planner + store home
  Accuracy & Bias                       (new)   ← badge: open bias alerts
  Outcomes                              (new)
  Overrides                             (new)
  ── Store ordering ──
  Suggested Indents                     (new)   ← store manager home
  Replenishment Policies                (new/extend of F5.1 rules)
  ── Inputs ──
  Promotions                            (new)
  Calendar & Events                     (new)
  ── Engine ──
  Forecast Runs                         (new)
  Models & Backtests                    (new)   ← admin only
  Data Health                           (new)

Settings
  Forecasting                           (new: horizon, quantiles, thresholds,
                                         cost defaults, handover gate)
```

**Most users see three items, not thirteen.** `SIDEBAR_ROUTE_RESOURCES` hides what a
principal cannot reach: a store manager sees *Suggested Indents*, *Forecasts*,
*Calendar & Events*. A planner sees everything except Settings. The category looks
enormous in this document and small in production, which is the correct outcome.

### 3.2 The scope selector — store, not warehouse

F5.1 §3.2 defined a global warehouse scope selector. F5.2 needs the same control at
a different grain, and **it must be the same component**, because a buyer moving
between `/reorder-suggestions` (warehouse) and `/forecasts` (store) with two
independent scope memories is exactly the data-trust bug F5.1 §3.2 was written to
prevent.

```
┌──────────────────────────────────────────────────────────────────────────────┐
│  Forecasts                                                  [ ⟳ ]  [ ⚙ ]     │
│  ┌────────────────────────────────┐  ┌──────────────────────────────┐        │
│  │ 🏬 Nashik Road          ▾      │  │ 🔍 Item, SKU or category     │        │
│  └────────────────────────────────┘  └──────────────────────────────┘        │
│     ── My stores ──                                                          │
│     Nashik Road            ST-NR1   POS ● · 214 items                        │
│     Panchavati             ST-PV1   POS ● · 198 items                        │
│     ── Clusters ──                                                           │
│     Nashik cluster (5 stores)                    ← planner only, read-only    │
│     ── Warehouse view ──                                                     │
│     Nashik DC (aggregated)                       ← DF-34, read-only          │
└──────────────────────────────────────────────────────────────────────────────┘
```

Rules, extending F5.1 §3.2:

- Options come from `user_location` (DF-SC-1). A single-store manager sees a static
  label, never a dropdown.
- **Cluster and warehouse scopes are read-only.** Overrides, indents and policy
  edits require a single named store, because the record being written belongs to
  one. Actions render disabled with "Select a single store to act".
- The warehouse option shows the DF-34 aggregate — *sum of served stores' series* —
  and says so in the subtitle, because a warehouse number that is not the sum of the
  stores on screen will otherwise read as a bug.
- Scope in the URL (`?location_id=…`) so a link lands someone on the same view.

### 3.3 The three-state visual language

Defined once, binding everywhere (see §0 fact 3).

```
   units
   140 ┤                                          ╱‾‾‾╲          ← p90
       │                                    ╱‾‾‾‾‾     ╲
   100 ┤        ●        ●                 ●━━━━━●━━━━━●         ← mean forecast
       │     ●     ●  ▓     ●        ●    ╲       ╱              ← p10
    60 ┤  ●           ▓        ●   ●       ╲___╱
       │              ▓                                          ▓ = est. (censored)
    20 ┤                                                         ● = recorded sale
       └──┬────┬────┬────┬────┬────┬────┬────┬────┬────┬──
         Mon  Tue  Wed  Thu  Fri  Sat  Sun │ Mon  Tue  Wed
                                        today
       ╎ Ganesh Chaturthi ╎        ╎ Promo: Snacks 15% off ╎
```

- **Past:** dots for recorded sales; a hatched marker where `was_censored = true`
  with the estimated value and a tooltip naming `censoring_method`.
- **Future:** a line for the mean and a shaded band. **The band is not optional and
  has no "hide" toggle** (DF-39). If a screen cannot fit a band, it shows
  `84 ± 19` in text, never `84`.
- **Events and promotions** as ribbons under the axis, not as vertical lines on the
  plot — a spike the manager can explain is not an anomaly, and the ribbon is what
  turns one into the other.
- Store-closure days render as a greyed column with "Closed" — forecast zero here is
  correct and must look deliberate, not broken (DF-12).
- Follow [`dataviz`](../../../.claude/skills) conventions for palette and axes; the
  band uses the same hue as the mean line at reduced opacity, never a second hue.

---

## 4. Complete screen inventory

**46 surfaces.** Status is against the codebase today. `(demo)` marks a surface whose
primary justification is the demo path in §7 — each is also defensible in production,
and none is a throwaway.

### Forecast — viewing and explaining

| # | Route / surface | Screen | Status | DF | Journey |
| --- | --- | --- | --- | --- | --- |
| S-01 | `/forecasts` | Forecast explorer — item × store list | **New** | DF-10, DF-39 | J2 |
| S-02 | `/forecasts/[item]/[location]` | Item-store forecast detail — the chart | **New** | DF-10, DF-12 | J2 |
| S-03 | drawer, from S-02 | **"Why this number"** — feature contributions | **New** | DF-11, DF-12 | J2 |
| S-04 | drawer, from S-02 | History & censoring inspector | **New** | DF-1…DF-5 | J1, J2 |
| S-05 | drawer, from S-01/S-02 | Create / edit override | **New** | DF-32 | J3 |
| S-06 | `/forecasts/overrides` | Override register + scored outcomes | **New** | DF-32 | J3 |
| S-07 | `/forecasts/warehouse` | Aggregated warehouse series (DF-34) | **New** | DF-34, DF-35 | J12 |
| S-08 | drawer, from S-07 | Store contribution breakdown | **New** | DF-34 | J12 |
| S-09 | `/forecasts/compare` | Two items / two stores side by side | **New (demo)** | DF-12 | J7, demo |

### Accuracy, bias and outcomes

| # | Route / surface | Screen | Status | DF | Journey |
| --- | --- | --- | --- | --- | --- |
| S-10 | `/forecasts/accuracy` | Bias & accuracy worklist, ranked by value | **New** | DF-26, DF-28 | J4 |
| S-11 | drawer, from S-10 | Metric detail by horizon | **New** | DF-26, DF-27 | J4 |
| S-12 | drawer, from S-11 | Error decomposition / residual view | **New** | DF-26, DF-30 | J4 |
| S-13 | `/forecasts/outcomes` | Waste, lost sales, cover, achieved vs target SL | **New** | DF-29 | J5 |
| S-14 | drawer, from S-13 | Waste attribution — forecast vs policy vs presentation min | **New** | DF-24, DF-29 | J5 |
| S-15 | `/forecasts/accuracy/alerts` | Bias alert queue + acknowledge/assign | **New** | DF-28 | J4 |

### Store ordering

| # | Route / surface | Screen | Status | DF | Journey |
| --- | --- | --- | --- | --- | --- |
| S-16 | `/store-orders` | Suggested indent worklist — store manager home | **New** | DF-19, DF-25 | J6 |
| S-17 | drawer, from S-16 | Decision basis + ordered constraint trail | **New** | DF-19…DF-24 | J6 |
| S-18 | drawer, from S-16 | Edit quantity + reason | **New** | DF-25, DF-32 | J6 |
| S-19 | modal, from S-16 | Submit → create indent (review & confirm) | **New** | DF-25 | J6 |
| S-20 | `/store-orders/history` | Suggested vs submitted, override rate per store | **New** | DF-32 | J6, J11 |
| S-21 | `/replenishment/policies` | Policy list with **effective value + source scope** | **Extend** (F5.1 rules) | DF-16, Config | J7 |
| S-22 | drawer, from S-21 | Policy editor + **service-level derivation preview** | **New** | DF-15…DF-18 | J7 |
| S-23 | `/replenishment/policies/unpriced` | `service_level_unpriced` worklist | **New** | DF-16 | J7 |
| S-24 | `/replenishment/policies/presentation` | Presentation-minimum cost report | **New** | DF-24 | J5, J7 |

### Inputs — promotions, calendar, weather

| # | Route / surface | Screen | Status | DF | Journey |
| --- | --- | --- | --- | --- | --- |
| S-25 | `/promotions` | Promotion calendar (month) + list toggle | **New** | DF-12, DF-6 | J8 |
| S-26 | drawer, from S-25 | Promotion editor — mechanic, depth, scope, uplift | **New** | DF-12 | J8 |
| S-27 | drawer, from S-25 | **Planned vs actual uplift**, post-event | **New** | DF-12, DF-6 | J8 |
| S-28 | `/promotions/backfill` | Retrospective promotion capture for history | **New** | DF-6 | J1, J8 |
| S-29 | `/calendar-events` | Festivals, holidays, local events, closures | **New** | DF-12 | J9 |
| S-30 | drawer, from S-29 | Event editor — scope, movable date, expected impact | **New** | DF-12 | J9 |
| S-31 | quick action, S-16/S-29 | Record a store closure | **New** | DF-12 | J9 |
| S-32 | `/forecasts/weather` | Weather feed health per store + fallback state | **New** | DF-13, ext. deps | J10 |

### Engine — runs, models, data health

| # | Route / surface | Screen | Status | DF | Journey |
| --- | --- | --- | --- | --- | --- |
| S-33 | `/forecasts/runs` | Run history — live / shadow / backtest | **New** | DF-11, DF-14 | J10 |
| S-34 | `/forecasts/runs/[id]` | Run detail — coverage, fallback counts, replay | **New** | DF-14, Repro | J10 |
| S-35 | drawer, from S-34 | Fallback breakdown by level | **New** | DF-14 | J10 |
| S-36 | `/forecasts/models` | Model registry — champion / challenger / retired | **New** | DF-31 | J11 |
| S-37 | `/forecasts/models/[id]` | Model detail — params, assignment scope, history | **New** | DF-31 | J11 |
| S-38 | `/forecasts/backtests` | Backtest results, rolling-origin, **vs the baseline** | **New** | DF-9, DF-30 | J11 |
| S-39 | modal, from S-36/S-38 | **Promote challenger** — per-segment gate | **New** | DF-31, DF-SC-5 | J11 |
| S-40 | `/forecasts/segments` | Segmentation explorer (`item_demand_profile`) | **New** | DF-7, DF-8 | J13 |
| S-41 | drawer, from S-40 | Item profile — DoW index, volatility, weather sens. | **New** | DF-7, DF-12 | J13 |
| S-42 | `/forecasts/data-health` | Censoring coverage, anomalies, history sufficiency | **New** | DF-1…DF-6 | J1 |
| S-43 | drawer, from S-42 | Censored-day audit — signal, method, confidence | **New** | DF-2, DF-3 | J1 |

### Settings & governance

| # | Route / surface | Screen | Status | DF | Journey |
| --- | --- | --- | --- | --- | --- |
| S-44 | `/settings/forecasting` | Horizon, quantile set, schedule, bias thresholds | **New** | DF-10, DF-28 | J10 |
| S-45 | `/settings/forecasting/costs` | Goodwill per category, salvage defaults — **admin** | **New** | DF-18, DF-SC-4 | J7 |
| S-46 | `/settings/forecasting/handover` | **F5.1 cutover gate** — shadow vs trailing average | **New** | DF-36, DF-37 | J12 |

**Reused unchanged from F5.1:** the store↔warehouse network screen (S-04), user↔location
assignment (S-34), and the catalog (S-05…S-07). F5.2 adds fields to the catalog item
detail (`salvage_value`, derived `weather_sensitive`, derived `demand_segment`) rather
than a second item screen.

---

## 5. The journeys

### J1 — Make the history trustworthy *(Phase 0 — S-42, S-43, S-04, S-28)*

**Persona:** Demand planner, data owner. **Frequency:** daily during Phase 0, then weekly.

The FRD is blunt: *"Nothing downstream is better than this section."* Phase 0 ships
before any forecast exists, which means **its screens have to be valuable with no
forecast on them** — otherwise Phase 0 ships as an invisible data job and nobody can
tell whether it worked.

```
┌─ Data Health ─────────── 🏬 Nashik cluster ▾ ────────── 90 days ▾ ───────────┐
│                                                                              │
│  Demand history quality across 5 stores · 214 items · 96,300 store-item-days │
│                                                                              │
│  Censoring          ██████░░░░░░░░░░░░░░░░  4,120 days flagged   4.3%        │
│    by ledger zero        1,880   ✓ high confidence                           │
│    by zero-vs-profile    1,640   ◐ medium                                    │
│    by early-stop pattern   600   ◐ medium                                    │
│    ⚠ 3 stores have no reliable store stock. Detection there rests on sales   │
│      patterns alone and every estimate carries lower confidence.  (DF-3)     │
│                                                                              │
│  Uplift applied     mean +19% on censored days · capped at +60% on 214 days  │
│    ⓘ The cap fired on 214 days. Those estimates are conservative by design.  │
│                                                                              │
│  Anomalies          812 days marked, 0 explained                     ⚠       │
│    └ Unexplained spikes are down-weighted, not fitted. Attach a promotion    │
│      and they become signal instead of noise.          [ Backfill → S-28 ]   │
│                                                                              │
│  History sufficiency                                                         │
│    ✓ 168 items  ≥ 12 months        ◐ 31 items  3–12 months                   │
│    ⚠  15 items  < 3 months — analog cold start will apply (DF-7)             │
│                                                                              │
│  ⓘ Raw sales are never modified. Everything above sits alongside them.       │
└──────────────────────────────────────────────────────────────────────────────┘
```

**Why this screen ships in Phase 0 and not later.** The FRD's stop-anywhere property
says after Phase 0 *"the business has, for the first time, a defensible estimate of
what customers actually wanted"*. Defensible means someone can look at it. Without
this screen, Phase 0's deliverable is a column in a table.

**S-43, the censored-day audit** — the evidence, because this is the number that
will be disputed first and hardest:

```
┌─ Censored days — Samosa (fresh) · Nashik Road · Jul 2026 ────────────────────┐
│  9 of 31 days flagged · uplift applied to 9 · mean uplift +22%               │
│                                                                              │
│  Date       Recorded  Est.demand  Signal                    Conf.  Method    │
│  Sun 07 Jul     58        71 ▓    ledger hit zero 14:10      high  uplift    │
│  Sun 14 Jul     61        74 ▓    ledger hit zero 13:40      high  uplift    │
│  Tue 16 Jul     12        12      —                            —   —         │
│  Sat 20 Jul     55        66 ▓    last sale 15:02, typical    med  uplift    │
│                                   inter-sale gap 8 min                       │
│  Sun 21 Jul     49        49 ⚠    zero vs DoW profile         low  none      │
│    └ Flagged, not corrected: fewer than 3 comparable uncensored Sundays in   │
│      the window. Recorded value stands and the day is excluded from training.│
│                                                                              │
│  ⓘ Comparable days used for 07 Jul: 23 Jun (68), 30 Jun (74), 04 Aug (70).   │
│    Uplift = median ratio of those days to their own censored-day profile.    │
│                                                            [ Recompute ]     │
└──────────────────────────────────────────────────────────────────────────────┘
```

**Design rules for J1**

1. **Confidence is a column, not a footnote.** DF-3 requires the system to work
   without reliable stock records and carry lower confidence when it does. A
   confidence value that exists in the data and not on the screen is a caveat nobody
   receives.
2. **"Flagged but not corrected" is a first-class state.** A day can be censored and
   still have no defensible estimate. Showing the recorded value with a warning is
   honest; silently uplifting it from two thin comparables is not.
3. **Recorded is never overwritten and the screen says so on every view.** DF-1. One
   sentence, permanently, because the first question every finance user asks is
   "are you changing my sales figures?"
4. **S-28, promotion backfill, is a Phase 0 screen even though promotions feel like a
   Phase 4 feature.** DF-6: an unrecorded past promotion becomes learned seasonality
   and repeats forever. The screen is deliberately low-ceremony — a date range, an
   item scope, a "this was a promotion" flag — because the goal is coverage, not
   fidelity. Structured detail can be added later; the marking cannot be
   reconstructed later.

---

### J2 — Read a forecast *(S-01, S-02, S-03, S-04)*

**Persona:** Store manager (shallow), planner (deep). **Frequency:** daily to weekly.

**S-01, the explorer**, is a `DataTable` — one row per item for the scoped store,
with saved views. It is a *finding* screen, not a reading screen; the reading
happens at S-02.

```
Forecasts · Nashik Road          [ Fresh ] [ Bias > 10% ] [ Overridden ] [ Fallback ]
┌──────────────────────────────────────────────────────────────────────────────┐
│ Item                Segment    Next 7d   Tomorrow      Bias    Model    Flags │
│ Samosa (fresh)      ● fast      588      84 ± 19       +4%     wk-dow   —     │
│ Amul Butter 500g    ● fast      168      24 ± 6        −2%     wk-dow   —     │
│ Haldiram Bhujia 1kg ◐ intermit.  14       2 ± 2        +31%    croston  ⚠ bias│
│ Diwali gift box     ○ new         —      — ± —          —      analog   ⓘ new │
│   └ no history · inheriting Assorted Sweets Box profile, blending as it accrues│
│ Tata Salt 1kg       ● fast      210      30 ± 4        +1%     baseline ⓘ base│
└──────────────────────────────────────────────────────────────────────────────┘
```

- **`Tomorrow` is never a bare number** (DF-39). At table density the band renders as
  `± n`; the full quantile set is in the drawer. An item with no forecast shows
  `— ± —` and a reason, never `0`.
- **Segment is a chip with a shape as well as a colour** (● fast / ◐ intermittent /
  ○ new / ◑ new store), because segment changes what the number means: a `2 ± 2` on
  an intermittent line is a healthy forecast, and on a fast line it is a broken one.
- **`baseline` in the Model column is not a failure state** and must not render as
  one. DF-9 keeps the seasonal-naive baseline permanently, and for a long-tail item
  it winning is the correct outcome. Grey chip, tooltip: *"Seasonal naive. It beats
  every candidate model on this item's backtest."*

**S-02, item-store detail** — the chart from §3.3, plus:

```
┌─ Samosa (fresh) · Nashik Road ────────── ● fast · wk-dow v4 · run 03:10 ─────┐
│  [ chart per §3.3 — 60 days back, 28 days forward ]                          │
│                                                                              │
│  Tomorrow, Sun 17 Aug                                                        │
│    p50  78      p80  92      p90  101     p95  108     p98  118              │
│    mean 84 · spread ±19 · confidence ✓ high · fallback none                  │
│    ⓘ Your policy orders at p60 = 87. [ Why p60? → S-22 ]                     │
│                                                                              │
│  [ Why this number ] [ History & censoring ] [ Override ] [ Run provenance ] │
└──────────────────────────────────────────────────────────────────────────────┘
```

**The quantile row is the screen's spine.** DF-10 stores a quantile set and DF-19
orders from it; a screen showing only the mean would present the number the system
does *not* use. Showing the target quantile and where it came from, inline, closes
the loop between the forecast and the order in one glance.

**S-03, "Why this number"** — the contribution ladder, which is the single most
important explanatory surface in the feature:

```
┌─ Why 84 for Sun 17 Aug? ─────────────────────────────────────────────────────┐
│                                                                              │
│  Base level                    62.0     28-day level, damped trend +0.4/day  │
│  × Day of week — Sunday        ×1.31    80.1   Sundays run 31% above average │
│  × Festival — Ganesh week      ×1.12    89.7   +12% learned from 2024, 2025  │
│  × Promotion                   ×1.00    89.7   none active                   │
│  × Weather — 34°C, no rain     ×0.94    84.3   this item sells less in heat  │
│                                         ─────                                │
│  Forecast mean                           84                                  │
│  Spread ±19 from 142 backtest residuals for this item-segment                │
│                                                                              │
│  ── Inputs as at run time ──────────────────────────────────────────────     │
│  History window   28 days · 9 censored days corrected  [ View → S-04 ]       │
│  Weather source   forecast issued 16 Aug 02:00 · IMD                         │
│  Model            wk-dow v4 · champion for segment `fast` since 02 Jul       │
│  Fallback level   none                                                       │
│  Run              FR-2026-0816-NR1 · 03:10 · live         [ Replay ]         │
│                                                                              │
│  ⓘ These are the values as at run time and do not change. Re-running today   │
│    with today's weather would produce a different, equally valid number.     │
└──────────────────────────────────────────────────────────────────────────────┘
```

**Design rules for J2**

1. **The ladder is multiplicative and shows the running total after every step.** A
   list of factor values without the running product asks the reader to do
   arithmetic; almost nobody will, and the ones who do will find rounding
   discrepancies and file bugs.
2. **Every factor names its evidence.** "×1.31 Sundays run 31% above average" is
   checkable against a manager's intuition. "×1.31 (dow_index)" is not.
3. **Weather sensitivity is learned, and the line must not read as a declaration**
   (DF-12). Wording: *"this item sells less in heat"* — an observation. Never *"this
   item is heat-sensitive"*, which reads as configuration someone can go and change.
4. **Fallback level is always shown, including when it is `none`.** DF-14's chain
   ends at a manual rate, never zero, and a run that fell back is a run whose number
   deserves less weight. An absent field reads as "no fallback"; a present field
   reading `none` reads as "checked, and no fallback".
5. **Provenance is immutable and says so** (DF-11). Same discipline as F5.1 §J6.

---

### J3 — Override, and be scored on it *(S-05, S-06)*

**Persona:** Store manager, planner. **Frequency:** weekly.

DF-32 is unusual: it records overrides *and scores them*, which makes this the one
screen in Cortex where the system evaluates its users. That has to be designed with
some care, because a screen that reads as surveillance produces zero overrides and
therefore zero information.

```
┌─ Override forecast — Amul Butter 500g · Nashik Road ─────────────────────────┐
│  Dates *      [ 18 Aug 2026 ] → [ 24 Aug 2026 ]                              │
│                                                                              │
│  Current forecast   24/day (mean) · p60 26 · order qty would be 26           │
│  Your value *       ( ) Multiply by [    ]×    (•) Set to [ 12 ] /day        │
│                                                                              │
│  Effect             Order quantity 26 → 14 for that week                     │
│                     Expected: −84 units ordered, ~₹2,940 less stock          │
│                                                                              │
│  Reason *           [ Local knowledge — school holiday             ▾ ]       │
│                     └ Local knowledge · Known event not in calendar ·        │
│                       Promotion not recorded · Model obviously wrong · Other │
│  Note               [ St. Xavier's shut 18–24, they're most of the morning ] │
│                                                                              │
│  ⓘ This changes the forecast, not the history. It applies to these dates     │
│    only and expires automatically.                                           │
│  ⓘ Overrides are scored against what actually sells, the same way the model  │
│    is. That is how we find out which items the model is wrong about.         │
│                                                                              │
│  💡 A recurring closure is better recorded as a calendar event — it will      │
│     apply every year. [ Create an event instead → S-30 ]                     │
│                                                                              │
│                                          [ Cancel ]  [ Save override ]       │
└──────────────────────────────────────────────────────────────────────────────┘
```

**Design rules**

1. **State the effect in order quantity, not in forecast units.** The manager is not
   overriding a forecast; they are trying to change what arrives. Showing 24 → 12
   without showing 26 → 14 hides the thing they actually care about.
2. **The scoring notice is framed as system-improvement, not performance
   management** — *"that is how we find out which items the model is wrong about"*.
   DF-32 explicitly lists both outputs; the UI leads with the one that serves the
   overrider.
3. **Offer the calendar event as the better tool where the reason implies
   recurrence.** A manager overriding every Ganesh Chaturthi for five years is a
   calendar gap wearing an override costume.
4. **Overrides expire.** A permanent override is a fork of the forecast that nobody
   will ever revisit. Date range mandatory, no open-ended option.

**S-06, the override register**, is where DF-32's second output lands:

```
┌─ Overrides ────────── 🏬 Nashik cluster ▾ ───── Last 90 days ─── [ Scored ▾ ]┐
│  312 overrides · 188 scored · 61% improved the outcome                       │
│                                                                              │
│  ── Where overrides help ────────────────────────────────────────────────    │
│  Samosa (fresh) · Nashik Road      14 overrides   ✓ improved 12   avg −18%   │
│    └ The model is chronically high on this line. Worth a profile review.     │
│  Fresh bread · Panchavati           9 overrides   ✓ improved  8   avg −22%   │
│                                                                              │
│  ── Where overrides hurt ────────────────────────────────────────────────    │
│  Amul Butter · Gangapur Rd         11 overrides   ✕ worsened  8   avg +31%   │
│    └ Consistently ordered above forecast and consistently binned.            │
│                                                                              │
│  ── Not yet scored ── 124 · outcome lands after the period closes            │
└──────────────────────────────────────────────────────────────────────────────┘
```

**Grouped by item-store, never by person, on the default view.** DF-32 does yield
"which store managers' overrides genuinely add value", and that view exists behind a
permission — but making it the landing view would tell every manager that the
feature's purpose is to grade them, and the overrides would stop.

---

### J4 — Hunt the bias *(S-10, S-11, S-12, S-15)*

**Persona:** Demand planner. **Frequency:** daily. **This is the planner's home screen.**

DF-28 and the FRD's *"Bias is the metric that maps to money, and nobody measures
it"* make this screen the feature's centre of gravity for the desk persona.

```
┌─ Accuracy & Bias ──── 🏬 Nashik cluster ▾ ── horizon [ 4 days ▾ ] ── [ Aug ▾ ]┐
│                                                                              │
│  Ranked by value at risk — not by percentage error                           │
│                                                                              │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐                        │
│  │ 14 over  │ │ 6 under  │ │ 31 drift │ │ 163 ok   │                        │
│  │ ₹128k/mo │ │  ₹41k/mo │ │ watching │ │          │                        │
│  └──────────┘ └──────────┘ └──────────┘ └──────────┘                        │
│    ▲ waste       ▲ lost sales   ▲ tracking signal                            │
│                                                                              │
│  Item / store              Bias   Periods  WMAPE  Pinball  Value at risk     │
│  Samosa · Nashik Rd       +18% ▲    6      24%     31.2    ₹41,200  waste    │
│    └ Over-forecast 6 periods running. Est. 780 units binned last month.      │
│  Fresh bread · Panchavati +14% ▲    5      19%     22.8    ₹28,900  waste    │
│  Amul Butter · Gangapur   −11% ▼    4      12%     14.1    ₹19,400  lost     │
│  Diwali box · Satpur      +62% ▲    2      71%     88.0    ₹ 2,100  waste    │
│    └ New item, analog cold start. Expected. Re-check after 6 weeks.          │
│                                                                              │
│  ⓘ Sorted by money, not by error. The 62% miss on the gift box costs less    │
│    than the 18% on samosas, and the samosas are the one to fix.              │
└──────────────────────────────────────────────────────────────────────────────┘
```

**Design rules**

1. **Sort by value at risk by default and say so on the screen** (DF-28, FRD
   §Screens). Every accuracy tool ever built sorts by percentage error, and every
   one of them sends the analyst to the long tail first. The sentence at the bottom
   exists to stop someone "fixing" the sort in review.
2. **Bias is signed, with an arrow, and the arrow is translated.** `+18% ▲` alone is
   ambiguous — is high forecast good? The row's second line says "binned", the
   under-forecast row says "lost". Sign → consequence, every time.
3. **MAPE appears nowhere** (DF-26, acceptance 9). Not as a column, not as an option,
   not in a saved view. If someone asks for it in review, the answer is in the FRD.
4. **The horizon selector is a first-class control, not a filter buried in a
   toolbar** (DF-27). Accuracy at h=1 and at h=4 are different numbers about
   different decisions, and a screen that does not name its horizon is quoting an
   unlabelled statistic. Default it to the store's actual decision horizon
   (`review_period + lead_time`), not to 1.
5. **Expected badness is labelled as expected.** The new-item row's 62% would
   otherwise dominate a naive alert queue forever.

**S-11/S-12, the drawers**, give the planner the decomposition — metric by horizon,
residuals over time, contribution by day-of-week — plus the one question the
worklist cannot answer: *is this the model, or is this the data?* Both are shown
side by side:

```
  Scored against estimated demand    bias +18%   WMAPE 24%
  Scored against raw sales           bias +26%   WMAPE 29%
  ⓘ DF-5: both are reported, because scoring only against our own estimate is
    scoring against our own assumption. A large gap between the two rows means
    censoring correction is doing heavy lifting on this item — check S-43.
```

**S-15, the alert queue**, exists because DF-28 raises alerts and an alert with no
queue is an email. Acknowledge, assign, snooze-with-reason, and a resolution note
that lands on the item's timeline.

---

### J5 — Outcomes, where the money actually is *(S-13, S-14, S-24)*

**Persona:** Planner, category manager, finance. **Frequency:** monthly.

DF-29's warning — *"A model can improve WMAPE while waste rises"* — means accuracy
and outcomes must be **reviewable on one screen or the two will never be reviewed
together**.

```
┌─ Outcomes ──────── 🏬 Nashik cluster ▾ ──────────── Jul 2026 vs Jun ─────────┐
│                                                                              │
│                        Jul      Jun     Δ                                    │
│  Waste units         6,140    7,020   −13%  ✓                                │
│  Waste value        ₹1.12L   ₹1.31L   −14%  ✓        [ needs financial view ]│
│  Est. lost sales     1,880    1,410   +33%  ⚠                                │
│  Est. lost margin    ₹0.41L   ₹0.30L   +37%  ⚠                               │
│  Days of cover         3.1      3.6                                          │
│  Service achieved      91%      94%    vs target 95%     ⚠                   │
│                                                                              │
│  Forecast WMAPE        21%      24%    −3pt  ✓                               │
│                                                                              │
│  ⚠ Accuracy improved and service fell. The forecast got better; the ordering │
│    got tighter. Check whether a cost parameter changed. [ Policy changes → ] │
│                                                                              │
│  ── Waste attribution ─────────────────────────────────────────────────      │
│  Forecast too high              3,410 units   56%                            │
│  Presentation minimum           1,940 units   32%   ← a merchandising choice │
│  Ordered above suggestion         610 units   10%   ← override cost          │
│  Delivery / handling              180 units    3%                            │
│                                              [ Detail → S-14 ]               │
└──────────────────────────────────────────────────────────────────────────────┘
```

**The attribution block is the design's contribution here.** DF-24 requires
presentation-minimum overrides to record their extra units and expected waste *"so
the merchandising choice to keep a shelf looking full carries a visible price rather
than an invisible one"*. Attribution puts that number next to the forecast's own
contribution, which is the only context in which either is interpretable. Without
it, the forecast owns 100% of waste in every conversation.

**S-24** is the same fact at the item grain — a standing report of which items are
being ordered above their cost-optimal quantity for shelf appearance, and what that
costs per month. It is a merchandising screen that happens to live here.

---

### J6 — The store manager's morning *(S-16, S-17, S-18, S-19, S-20)*

**Persona:** Store manager. **Frequency:** every indent cycle. **The ninety seconds.**

```
┌─ Suggested Indents ─────── 🏬 Nashik Road ──────────────────────────────────┐
│  Indent window closes 11:00 today · next opportunity Thu                     │
│  Run FR-2026-0816-NR1 · 03:10 · covering Sun 17 – Wed 20 Aug (4 days)        │
│                                                                              │
│  ┌────────────┐  ┌────────────┐  ┌────────────┐  ┌────────────┐             │
│  │ 6 need you │  │ 35 routine │  │ 3 blocked  │  │ 2 no order │             │
│  │ changed a  │  │ as usual   │  │ can't fill │  │ enough     │             │
│  │ lot        │  │            │  │            │  │ stock      │             │
│  └────────────┘  └────────────┘  └────────────┘  └────────────┘             │
│                                                                              │
│  Item                Suggest   You usually   Cover   Why                     │
│  Samosa (fresh)         90         60        6/10   Sunday + festival week   │
│  Fresh bread            48         45        4/4    —                        │
│  Amul Butter 500g       24         24        4/4    —                        │
│  Haldiram Bhujia 1kg     0         12        —      12 on hand, sells 2/day  │
│  Diwali gift box        30         —         —      new · analog estimate ⓘ  │
│  Curd 400g               —          —        —      ⛔ shelf capacity below  │
│                                                     presentation minimum      │
│                                                                              │
│                    [ Adjust selected ]  [ Review & submit indent → 41 lines ]│
└──────────────────────────────────────────────────────────────────────────────┘
```

**Design rules — these are the ones that decide whether the feature is adopted**

1. **"You usually" is a required column.** It is the manager's own trailing behaviour
   (median submitted quantity for that item-store-weekday). It costs one query and it
   converts every row from an instruction into a comparison. A system that says 90
   with no reference point is arguing; a system that says "90, you usually do 60,
   here's why" is explaining.
2. **The header buckets are ranked by attention, not by status.** "Needs you" is
   defined as *the suggestion differs materially from what you usually order* — not
   by exception code. The store manager's scarce resource is attention, and the only
   lines that deserve it are the surprising ones.
3. **`Cover` reads `6/10`, not "days of cover 6".** Covering 6 of the next 10 days
   is what a p60 target quantile *means* for a perishable, and stating it this way
   pre-empts the "why is it under-ordering?" conversation. Shelf-stable lines read
   `4/4`.
4. **A zero suggestion must state its cause on the row.** DF-14's chain never returns
   zero from failure, so a zero is always a real "you have enough" — but it is
   indistinguishable from a broken forecast unless the row says so.
5. **Blocked lines show what the engine did**, per F5.1 §J7's rule. `⛔` means no
   quantity was proposed and a human must decide.
6. **Submit is one action for the whole indent, not per line.** Forty-one
   confirmations is how a feature gets abandoned in week two. The review modal (S-19)
   summarises: *"41 lines · 39 as suggested · 2 you changed · total ₹18,400"*.

**S-17, the basis drawer** — the store-facing sibling of F5.1's S-15, deliberately
shorter and in plainer language:

```
┌─ Samosa (fresh) — why 90? ───────────────────────────────────────────────────┐
│                                                                              │
│  ① WHAT WE EXPECT TO SELL                                                    │
│     Sun 17 Aug  84 ± 19     Mon 18  62 ± 14                                  │
│     Tue 19      58 ± 13     Wed 20  61 ± 14                                  │
│     ───────────────────────────────                                          │
│     Over the 4 days you're covering:  265 units                              │
│     ⓘ Added day by day, not averaged — Sunday is not a Tuesday.  (DF-20)     │
│                                                                              │
│  ② HOW MUCH COVER TO BUY                                                     │
│     A samosa costs ₹10 and sells for ₹25.                                    │
│     Being one short costs ₹15 of margin. Being one over costs ₹10 — it is    │
│     binned. So we deliberately aim to cover 6 days in 10, not 10 in 10.      │
│     Target quantile 0.60  →  demand over 4 days at p60 = 281  [ Why? S-22 ]  │
│                                                                              │
│  ③ WHAT YOU ALREADY HAVE                                                     │
│     On hand 195 · in transit 0 · committed 0                                 │
│     ⚠ 105 of the 195 expire tonight and do not count towards tomorrow. (DF-21)│
│     Usable supply 90                                                         │
│                                                                              │
│  ④ THE ORDER                                                                 │
│     Order up to 281 − usable 90 = 191                                        │
│     1  Presentation minimum   191 → 191   (min 24, not binding)              │
│     2  Shelf capacity cap     191 → 180   trimmed to fit the chiller         │
│     3  Pack rounding          180 → 180   packs of 30                        │
│     4  Shelf-life re-check    180 →  90   ⚠ trimmed                          │
│        └ 180 cannot be sold within 1 day of shelf life. Capped at one day's  │
│          p60 demand.                                                         │
│     ─────────────────────────────────                                        │
│     SUGGESTED                    90                                          │
│                                                                              │
│  Run FR-2026-0816-NR1 · 03:10 · these numbers are as at 03:10 and don't move │
└──────────────────────────────────────────────────────────────────────────────┘
```

**Why the cost sentence is in plain rupees and not a formula.** DF-15 derives the
target quantile from `Cu/(Cu+Co)`. A store manager will never read that expression,
and if the screen shows it they will conclude the system is not for them. Two
sentences of arithmetic in their own vocabulary carry the same information and
survive the ninety seconds. The formula lives one click away at S-22 for the planner.

**Constraint steps that changed nothing stay visible** — same rule and same reason as
F5.1 §J6. DF-23 fixes the order; rendering the order is rendering the
reproducibility.

**S-20, suggested vs submitted**, is the store-level mirror of F5.1's proposal-vs-final
and the input to DF-32's override rate. It is also the honest answer to "is anyone
actually using this?", which is the question that will decide the feature's future.

---

### J7 — Set the costs that set the service level *(S-21, S-22, S-23, S-45, S-09)*

**Persona:** Category manager (routine), finance/admin (cost parameters). **Frequency:** monthly.

This is where DF-15's core idea becomes touchable — and where the FRD's samosa vs
Coke example becomes a screen. **It is also the highest-risk screen in the feature**:
DF-SC-4 exists because changing `salvage_value` silently moves every order quantity
for that item.

```
┌─ Policy — Samosa (fresh) · Nashik Road ──────────────────────────────────────┐
│                                                                              │
│  ── Cost inputs ──────────────────────────── needs forecast:edit_cost_params ┐│
│  Unit cost *      [ ₹ 10.00 ]   from  item · Samosa (fresh)                  ││
│  Retail price *   [ ₹ 25.00 ]   from  store override · Nashik Road           ││
│  Salvage value    [ ₹  0.00 ]   from  category default · Fresh Snacks        ││
│    ⚠ Changing salvage moves every order quantity for this item.  (DF-SC-4)   ││
│  Goodwill uplift  [    0 % ]    from  global default                         ││
│    ⓘ The cost of a customer who leaves and shops elsewhere. Not measurable   ││
│      from till data, so it is an explicit lever rather than a fudge. (DF-18) ││
│  Shelf life       3 days        from  item profile                           ││
│                                                                              ││
│  ── Derived service level ─────────────────────────────────────────────      ││
│  Cu  lost margin        ₹25.00 − ₹10.00              = ₹15.00                ││
│  Co  cost of one over   ₹10.00 − ₹0.00 salvage                               ││
│                         × 0.83 P(unsold within 3d life)  = ₹8.30   (DF-17)   ││
│  ─────────────────────────────────────────────────────                       ││
│  Target quantile   15.00 / (15.00 + 8.30)  =  0.64                           ││
│                                                                              ││
│      p50 ──────── p64 ──── p80 ──── p90 ── p95 ─ p98                         ││
│               ▲ you are here                                                 ││
│      "Cover roughly 6 days in 10. Being short some days is cheaper than      ││
│       binning."                                                              ││
│                                                                              ││
│  ○ Override with a manual service level  [ __ ]%                             ││
│    ⚠ Manual values stop responding to cost changes. Use only where the cost  ││
│      inputs are wrong or unavailable.                                        ││
│                                                                              ││
│  ── Ordering ──────────────────────────────────────────────────────────      ││
│  Review period       4 days   from store · Nashik Road (indents Mon/Thu)     ││
│  Store lead time     1 day    from store                                     ││
│  Protection period   5 days   derived                                        ││
│  Cycle cover         0 days   perishable — DF-22                             ││
│  Presentation min   24 units  from category · Fresh Snacks                   ││
│    ⓘ Last month this forced 180 units above the cost-optimal quantity,       ││
│      ~62 of which were binned. ₹620.            [ Report → S-24 ]            ││
│  Shelf capacity    180 units  · Pack size 30                                 ││
│                                                                              ││
│  ── Effect of your changes ────────────────────────────────────────────      ││
│  Target quantile 0.60 → 0.64 · tomorrow's suggestion 90 → 96 (+6)            ││
│  Across 5 stores: +214 units/week, ~₹2,140 more stock, est. +31 units waste  ││
│                                                                              ││
│                                      [ Cancel ]  [ Save policy ]             ││
└──────────────────────────────────────────────────────────────────────────────┘
```

**Design rules**

1. **The derivation is shown, always, and it is not collapsible.** DF-15's whole
   claim is that the service level is *derived* rather than chosen. A screen with a
   "target quantile" field and a tooltip would silently re-introduce the hand-chosen
   number the FRD is replacing.
2. **Every value shows the scope it resolved from** — item → category → store →
   global (FRD §Configuration, and F5.1's S-20 established the pattern). "0.00" with
   no provenance is indistinguishable from "nobody has set this".
3. **The quantile ruler is the translation layer.** `0.64` is meaningless to almost
   everyone; a position on a scale plus one sentence is not. This is the same
   information the store manager sees as "6 days in 10".
4. **Change preview before save, in units and money, at store and cluster scope.** A
   cost parameter is a lever on every future order; DF-SC-4 gates *who* may pull it,
   and this preview is what makes the pull informed.
5. **Money fields are absent, not blank, without the financial grant** (DF-SC-2,
   extending F4.1 SC-2). Without it the entire Cost inputs group and the derivation
   block are unrendered, and the screen shows only the ordering parameters with a
   line: *"Service level is derived from cost data you do not have access to."*
   Withheld must read as withheld.

**S-23, the unpriced worklist**, is DF-16's failure mode made actionable: items with
no `Cu`/`Co` running on a manual service level, flagged `service_level_unpriced`,
ranked by volume. The mechanism degrades rather than blocks — and the queue is what
stops "degraded" becoming "permanent".

**S-09, the comparator** (demo-motivated, production-useful), puts two items side by
side with the same demand distribution and different costs. It is the FRD's own
worked table rendered as a screen, and it is the fastest way to make DF-16's *"one
mechanism, not two code paths"* legible to anyone:

```
┌─ Compare ────────────────────────────────────────────────────────────────────┐
│                          Samosa (fresh)          Coke can 300ml              │
│  Demand tomorrow         84 ± 19                 84 ± 19    ← identical      │
│  Cost                    ₹10                     ₹20                         │
│  Retail                  ₹25                     ₹30                         │
│  Cu  short by one        ₹15.00                  ₹10.00                      │
│  Co  long by one         ₹8.30  binned           ₹0.30  carried a few days   │
│  Target quantile         0.64                    0.97                        │
│  Orders to               p64 = 92                p97 = 124                   │
│  Cycle cover             0 days                  7 days                      │
│                                                                              │
│  ⓘ Same distribution, same formula, different costs — and a 35% difference   │
│    in what gets ordered. There is no perishable code path.  (DF-16)          │
└──────────────────────────────────────────────────────────────────────────────┘
```

---

### J8 — Plan a promotion, then be measured on it *(S-25, S-26, S-27, S-28)*

**Persona:** Category manager. **Frequency:** weekly.

Structurally this is F5.1's J9 (demand overrides) with a stronger record and a
post-event loop. **Calendar-first for the same reason: overlap is the failure mode.**

```
┌─ Promotions ──────────────────── August 2026 ─────────── [ Calendar │ List ] ┐
│   Mon    Tue    Wed    Thu    Fri    Sat    Sun                              │
│   11     12     13     14     15     16     17                               │
│  ┌────────────────────────────────────────────────────┐                      │
│  │ Snacks 15% off · shelf display · 11 items · all    │  expected ×1.35      │
│  └────────────────────────────────────────────────────┘                      │
│              ┌─────────────────────────────────┐                             │
│              │ ⚠ Ganesh Chaturthi (festival)   │  learned ×1.12              │
│              └─────────────────────────────────┘                             │
│   ⚠ 6 items carry both a promotion and a festival uplift on 13–15 Aug.       │
│     Compounded ×1.51. That is intended if you meant it. [ Review → ]         │
│                                                                              │
│   18     19     20     21     22     23     24                               │
│  ┌──────────────────────────┐                                                │
│  │ BOGO Sweets · 4 stores   │  no comparable history · planned ×2.0 entered  │
│  └──────────────────────────┘  ⓘ uplift is your estimate, not learned        │
└──────────────────────────────────────────────────────────────────────────────┘
```

**S-26, the editor**, captures DF-12's structured record — mechanic, discount depth,
display type, dates, item scope, store scope — and shows **where the uplift number
came from**:

```
  Expected uplift    ×1.35
    (•) Learned from 6 comparable promotions on this category   ✓ recommended
        └ 15–20% off · shelf display · 2024-08, 2025-01, 2025-08 …  range 1.21–1.52
    ( ) Learned from this item's own history — only 1 comparable, low confidence
    ( ) Enter a planned uplift  [ ____ ]×   ⓘ used when no comparable exists
```

**S-27, planned vs actual**, closes the loop after the promotion ends — and it is the
screen that makes promotion capture self-sustaining:

```
┌─ Snacks 15% off · 11–17 Aug · closed ────────────────────────────────────────┐
│  Planned ×1.35   Actual ×1.28   −5%                                          │
│  Baseline (what would have sold) 4,180 · actual 5,350 · uplift 1,170 units   │
│                                                                              │
│  Item                Planned  Actual   Δ                                     │
│  Haldiram Bhujia 1kg   ×1.35   ×1.61  +19%   ← under-ordered, 2 stockout days│
│  Samosa (fresh)        ×1.35   ×1.02  −24%   ← no lift; 140 units binned     │
│  …                                                                           │
│                                                                              │
│  ⓘ This becomes a comparable for the next promotion of this shape.           │
│    Uncaptured promotions are learned as annual seasonality and repeated       │
│    forever — which is why this record matters more than it looks.  (DF-6)    │
└──────────────────────────────────────────────────────────────────────────────┘
```

**S-28, backfill**, is the same record entered retrospectively for history, and is a
**Phase 0 screen** (see J1 rule 4).

---

### J9 — The calendar: festivals, events, closures *(S-29, S-30, S-31)*

**Persona:** Area manager (local events), head office (festivals), store manager (closures).
**Frequency:** seasonal, plus ad hoc.

FRD open question 8 asks who owns the local event calendar. **The screen is designed
so that the answer can be either**, via scope + a review state, rather than the
design pre-empting a decision that has not been made:

```
┌─ Calendar & Events ──────────────── Aug – Oct 2026 ──────────────────────────┐
│  [ + Add event ]                          [ Festivals ] [ Local ] [ Closures ]│
│                                                                              │
│  Date            Event                  Scope            Impact   Status     │
│  27 Aug          Ganesh Chaturthi       All stores       learned  ✓ national │
│    └ movable · resolved from the lunar calendar each year  (DF-12)           │
│  05 Sep          Teachers' Day          All stores       ×1.05    ✓ national │
│  12–14 Sep       Nashik marathon        Nashik cluster   ×1.4     ⏳ proposed │
│    └ raised by A. Kulkarni (area manager) · needs review                     │
│  21 Sep          Local bandh            ST-NR1, ST-PV1   ×0.3     ✓ approved │
│  02 Oct          Gandhi Jayanti         All stores       closed   ✓ national │
│  15 Oct          Store refit            ST-SP1           closed   ✓ approved │
│    └ excluded from training · forecast zero for these dates  (DF-12)         │
│                                                                              │
│  ⓘ The day *before* a holiday often moves more than the holiday itself. The  │
│    model learns the shoulder days; you only need to record the event.        │
└──────────────────────────────────────────────────────────────────────────────┘
```

**Design rules**

1. **Movable festivals are a data property, not a yearly chore.** `is_movable` with a
   resolver, shown as "resolved from the lunar calendar each year" — otherwise
   someone re-enters Diwali every October and misses a year.
2. **Closures are a different kind of record and must look different.** A closure is
   not an impact multiplier; it excludes the day from training *and* forecasts zero
   (DF-12). Same table, distinct rendering, and never editable as a multiplier.
3. **The shoulder-day note appears on the create form**, because the most common
   mistake will be entering the holiday and expecting the model to handle the run-up
   — which it does, and which nobody will believe unless told.
4. **`⏳ proposed` exists whether or not review is required.** If head office owns the
   calendar, area-manager entries land as proposals; if area managers own it, the
   state is unused and the column is hidden by configuration. One design, both
   answers to open question 8.

---

### J10 — Runs, fallbacks and the weather outage *(S-33, S-34, S-35, S-32, S-44)*

**Persona:** Forecast admin. **Frequency:** daily glance, urgent under incident.

```
┌─ Forecast Runs ────────── Nashik cluster ▾ ──────────────────────────────────┐
│  Nightly 03:00 · next in 14h              [ Run shadow ]  [ Run now ]  [ ⛔ ] │
│                                                                              │
│  Run              Started  Mode    Items×Store  Fallbacks  Cover  Duration   │
│  FR-…-0816-NSK    03:10    live       1,070          12     100%   6m 20s    │
│  FR-…-0815-NSK    03:10    live       1,070         318 ⚠   100%   6m 44s    │
│    └ weather provider timeout · degraded to climatological normals (DF-12)   │
│  FR-…-0815-CHL    02:40    shadow     1,070          14     100%   6m 02s    │
│    └ challenger `wk-dow-v5` · scored, not acted on                (DF-31)    │
│  FR-…-0814-NSK    03:10    live       1,070           9     100%   6m 11s    │
│                                                                              │
│  ⚠ Fallback rate exceeded 5% on 15 Aug. Alert sent to forecast admins.       │
└──────────────────────────────────────────────────────────────────────────────┘
```

**S-35, the fallback breakdown**, is the screen DF-14 implies and the FRD's "silent
zero" risk demands:

```
┌─ Fallbacks — FR-2026-0815-NSK ───────────────────────────────────────────────┐
│  318 of 1,070 rows fell back                                          29.7% ⚠│
│                                                                              │
│  weather_normals        304   weather provider timed out at 03:12            │
│    └ forecasts completed using climatological normals for the date and       │
│      location. The run did not fail, by design.                              │
│  baseline                 11   segment model errored — `croston` div-by-zero │
│  category_profile          3   fewer than 14 days of history                 │
│  manual_rate               0                                                 │
│  ── zero ──                0   ✓ never. DF-14 has no zero terminal.          │
│                                                                              │
│  ⓘ 304 affected forecasts carry `fallback_level = weather_normals` and are   │
│    flagged on every screen that shows them.        [ View affected → ]       │
└──────────────────────────────────────────────────────────────────────────────┘
```

**Rendering `── zero ── 0 ✓ never` is deliberate.** It is a permanent, visible
assertion of the invariant the FRD's biggest operational risk depends on. A count
that is always zero is exactly the kind of thing that gets removed as clutter and
then silently stops being true.

**S-32, weather feed health**, gives the outage a home before it is an incident:
provider, last successful pull per store, forecast-vs-observed drift, and which
stores are currently on normals. DF-13's discipline — train on the forecast as it
stood, not the observation — is stated on this screen because it is the only place
anyone will look for it.

**The stop control** follows F5.1 §J8 exactly: above the fold, typed reason, and a
suppressed run still writes a record. **Stopping forecasting is more dangerous than
stopping ordering**, because F5.1 keeps consuming the demand interface — so the
confirmation states the consequence: *"F5.1 will fall back to the trailing average
(DF-37) for as long as this is stopped. Warehouse ordering continues on the older
signal."*

---

### J11 — Champion, challenger, and the baseline that never retires *(S-36…S-39, S-38, S-40)*

**Persona:** Forecast admin. **Frequency:** monthly. **Permission:** admin only (DF-SC-5).

```
┌─ Models & Backtests ─────────────────────────────────────────────────────────┐
│  Segment      Champion            Since    Challenger        Shadow days     │
│  fast         wk-dow v4           02 Jul   wk-dow v5              14         │
│  intermittent croston-sba v2      15 May   —                       —         │
│  new          analog v1           15 May   —                       —         │
│  new-store    cluster-profile v1  15 May   —                       —         │
│  ── benchmark ──                                                             │
│  ALL          seasonal-naive-dow  permanent · never retired          (DF-9)  │
│                                                                              │
│  ── Challenger: wk-dow v5 vs champion wk-dow v4 ──────────────────────────   │
│  Segment        WMAPE Δ    Bias Δ     Pinball Δ    Verdict                   │
│  fast           −4.1% ✓    −1.2% ✓    −3.8%  ✓     improves                  │
│  perishable     +2.3% ✕    +3.1% ✕    +1.9%  ✕     degrades                  │
│  intermittent    n/a       n/a        n/a          not assigned              │
│  ─────────────────────────────────────────────────────────                   │
│  Blended        −2.8% ✓                                                      │
│                                                                              │
│  [ Promote to champion ]  ← disabled                                         │
│    ✕ Cannot promote: degrades the perishable segment. Promotion requires     │
│      improvement within every segment it serves, not on the blend. (DF-31)   │
│                                                                              │
│  vs the permanent baseline                                                   │
│    seasonal-naive-dow   WMAPE 27%  ·  wk-dow v4 21%  ·  wk-dow v5 22%        │
│    ✓ both beat the baseline on `fast`. On `intermittent` the baseline still  │
│      wins and no model is deployed there.                             (DF-9) │
└──────────────────────────────────────────────────────────────────────────────┘
```

**Three design decisions**

1. **The promote button is disabled with the reason printed beside it, not hidden.**
   This is the one deliberate exception to §6.3's hide-don't-disable rule, and it
   matches F5.1's "All warehouses" precedent: the block is *contextual and
   resolvable*, not a permission the user lacks. Hiding it would leave an admin
   wondering whether promotion exists.
2. **The blended row is shown and is explicitly not the verdict.** DF-31: *"an
   aggregate win that loses on fresh items is a loss."* Hiding the blend would be
   dishonest; letting it sit above the per-segment rows would be worse. It goes
   below, in grey, after the decision.
3. **The baseline row is permanent, labelled "never retired", and shows where it
   still wins.** DF-9's requirement is that the benchmark is retained *permanently*;
   a registry that quietly drops it once real models ship loses exactly the signal
   the requirement exists to preserve.

**S-40, the segmentation explorer**, is where DF-7 and DF-8 surface: which segment
each item is in, when it last moved, and what moved it. Items migrating between
segments is normal and invisible otherwise — and a fast item that has quietly become
intermittent is being modelled by the wrong method until someone notices.

---

### J12 — The handover gate *(S-46, S-07, S-08)*

**Persona:** Forecast admin + warehouse buyer, together. **Frequency:** once, then never.

DF-36 gates the cutover on evidence. **A gate with no screen is a meeting**, and this
one decides whether F5.1's ordering runs on a forecast or a trailing average.

```
┌─ Handover to F5.1 ──────── Nashik DC ─────── shadow since 01 Jul (46 days) ──┐
│                                                                              │
│  At the warehouse decision horizon of 9 days                                 │
│                                                                              │
│                        Forecast (shadow)   Trailing avg (live)   Verdict     │
│  WMAPE                        18.2%              26.4%             ✓         │
│  Bias                         +1.4%             +11.8%             ✓         │
│  Pinball @ p95                 31.0               48.7             ✓         │
│  Days with >20% error            9                 31              ✓         │
│                                                                              │
│  By segment                                                                  │
│    fast          ✓ −9.1pt      intermittent  ✓ −4.0pt                        │
│    perishable    ✓ −6.2pt      new           ◐ +1.1pt  (12 items, thin)      │
│                                                                              │
│  ⓘ Warehouse demand here is the sum of 12 stores' forecast series, plus the  │
│    pipeline effect of store safety-stock changes. Not indent history, and    │
│    not the trailing average of store consumption.               (DF-34/35)   │
│                                                                              │
│  ⚠ Cutting over changes F5.1's demand source ranking: `forecast` becomes     │
│    rank 1 with the trailing average retained beneath it as fallback when a   │
│    forecast is unavailable or below the confidence floor.          (DF-37)   │
│                                                                              │
│  Confidence floor  [ 0.60 ]  ⓘ below this, F5.1 falls back automatically     │
│                                                                              │
│                       [ Stay in shadow ]  [ Cut over to forecast ]  🔒 admin │
└──────────────────────────────────────────────────────────────────────────────┘
```

**Design rules**

1. **Cutover is reversible and the screen says so** — the trailing average is
   retained beneath, not deleted (DF-37). An irreversible-looking gate does not get
   pulled.
2. **The shadow period is stated in days on the header**, because "we ran it for a
   while" is how a two-week shadow becomes a claim of a quarter.
3. **A segment that has not improved is shown, not suppressed.** `new ◐ +1.1pt (12
   items, thin)` is a legitimate reason to cut over anyway — and an illegitimate one
   to hide.
4. **S-07/S-08 make the aggregation inspectable.** DF-35's bullwhip argument is
   invisible in a single number; the store-contribution drawer shows the twelve
   series that were summed, which is the only way to answer "why is warehouse demand
   higher than last month's indents?" — the question that will be asked in week one.

---

### J13 — Cold start: a new item, a new store *(S-40, S-41, S-01)*

**Persona:** Category manager, planner. **Frequency:** depends entirely on FRD open question 9.

DF-7's `new` and `new store` segments are the paths most likely to be dismissed as
edge cases in design and then encountered on day one at go-live.

```
┌─ Item profile — Diwali gift box · Nashik Road ───────────────────────────────┐
│  Segment  ○ new  ·  since 02 Aug  ·  6 days of history  ·  recomputed nightly│
│                                                                              │
│  Cold start                                                                  │
│    Analog     Assorted Sweets Box 500g · same store, same category           │
│               matched on: category, price band, storage class     [ Change ] │
│    Blend      analog 82% ─── own history 18%  ████░░░░░░░░░░░░░░░░           │
│               └ shifts to own history as it accrues; fully own at ~28 days   │
│                                                                              │
│  Day-of-week index    inherited from the analog — not yet its own            │
│    Mon 0.8 · Tue 0.7 · Wed 0.8 · Thu 0.9 · Fri 1.2 · Sat 1.5 · Sun 1.4       │
│                                                                              │
│  ⚠ Forecasts for this item carry `confidence = low` and a wider band until   │
│    it has its own history. Expect the accuracy screen to look bad — that is  │
│    correct, not a defect.                                                    │
└──────────────────────────────────────────────────────────────────────────────┘
```

**The analog must be visible and changeable by a human.** An automatically chosen
analog that a category manager can see is a suggestion they can correct in ten
seconds; one they cannot see is a source of wrong numbers with no explanation. The
blend bar is there because "why did the forecast jump on day 14?" has no other
answer.

**New store** is the same screen at store scope, with the chain/cluster profile as
the analog and the store's observed total-basket index as the scaling factor.

---

## 6. Cross-cutting UX rules

Binding on every screen above. Rules 6.1–6.4 are F5.1's rules restated where they
still apply; the rest are specific to forecasting.

### 6.1 Explainability — one click, always

Inherited from F5.1 §6.1 and raised: **every forecast number, order quantity, metric
and verdict has a reachable derivation within one interaction.** A number without a
reachable explanation is a defect. This feature has no other defence.

### 6.2 The band is not optional (DF-39)

- Chart: shaded band, always.
- Table: `84 ± 19`, never `84`.
- Drawer: the full stored quantile set.
- Tile/summary: mean with the p-range in the subtitle.
- **There is no "hide uncertainty" toggle and no compact mode that drops it.** DF-39
  is a requirement, not a preference, and the FRD states the reason: false precision
  is the fastest way to lose a store manager the first time it is wrong.

### 6.3 Estimated is labelled, everywhere (DF-4)

Any surfaced value derived from censoring correction carries the `est.` marker and a
tooltip naming the method and confidence. This includes exports and printed indent
sheets. **Raw sales are never modified**, and any screen showing both says so once.

### 6.4 Permission gating

`ModuleGate` on every page export; `PermissionGate` on every action. F5.2's grants
must not be conflated:

| Grant | Shows | Never shows |
| --- | --- | --- |
| `forecast:read` | Forecasts, basis drawers, accuracy, outcomes | Any write |
| `forecast:override` (DF-SC-3) | Override action on S-02/S-05 | Policy editing |
| `store_order:submit` | Adjust + submit indent on S-16 | Policy editing |
| `policy:edit` | Review period, presentation min, capacity on S-21 | Cost inputs |
| `forecast:edit_cost_params` (DF-SC-4) | Cost, salvage, goodwill on S-22, S-45 | Model promotion |
| `forecast:promote_model` (DF-SC-5) | Promote on S-39, audited | — |
| financial view (DF-SC-2) | Money anywhere — waste value, margin, cost | — |

**Missing permission hides the control; it never disables it.** Two deliberate
exceptions, both contextual rather than permanent, both with a stated reason: the
read-only cluster/warehouse scope (§3.2) and the blocked challenger promotion (J11).

**Store scoping (DF-SC-1)** runs through `UserLocation` on every forecast,
suggestion, accuracy row, override and outcome. A store user's cluster and warehouse
scope options simply do not exist.

### 6.5 Chip taxonomy

One vocabulary across worklist, drawer, chart and export.

| Chip | Colour | Tone | Meaning |
| --- | --- | --- | --- |
| `est.` | slate | info | Censoring-corrected demand, not recorded sales (DF-4) |
| `censored` | slate | info | This day's sales were bounded by availability |
| `anomalous` | slate | info | Unexplained spike, down-weighted not fitted (DF-6) |
| `● fast` `◐ intermittent` `○ new` `◑ new store` | neutral | info | Segment (DF-7) |
| `baseline` | grey | info | Seasonal naive is the deployed model here — correct, not a failure (DF-9) |
| `fallback: weather_normals` | amber | review | Weather feed degraded (DF-12) |
| `fallback: baseline` / `category_profile` / `manual_rate` | amber | review | Model chain fell back (DF-14) |
| `low confidence` | amber | review | Below the confidence floor; F5.1 may fall back (DF-37) |
| `bias ▲` / `bias ▼` | amber/red | review | Signed, sustained bias (DF-28) |
| `overridden` | blue | info | A human value is in effect (DF-32) |
| `service_level_unpriced` | orange | review | No cost data; manual service level (DF-16) |
| `presentation_min_applied` | orange | review | Ordered above cost-optimal for shelf appearance (DF-24) |
| `shelf_life_capped` | orange | review | Trimmed — cannot be sold within remaining life (DF-21/23) |
| `capacity_capped` | orange | review | Trimmed to fit the shelf |
| `closed` | grey | info | Store closed; forecast zero deliberately (DF-12) |
| `shadow` / `backtest` | striped | info | Not acted on. **Visually unmistakable** |

Colour never carries meaning alone. Every chip has a label and a tooltip stating
cause and the system's response. Reuse and extend F5.1's `statusMeta` pattern.

### 6.6 Numbers, dates and the units that bite

- Quantities `tabular-nums` with separators. **Intermittent items render integers,
  never `1.7/day`** — DF-39's false-precision risk, and the FRD names this case
  specifically.
- Bias is **always signed with an explicit direction word** nearby ("over", "waste" /
  "under", "lost"). A bare `+18%` is ambiguous to most readers.
- Quantiles as `p60`, never `0.6` and never `60%` — `60%` collides visually with a
  service level percentage and with bias percentages on the same screen.
- **Spread is `± n` labelled "spread"; never "variance"** — inherited from F5.1 §J5
  note 2, and the same trap exists here.
- Horizons in days, always named ("at the 4-day horizon"), never implicit (DF-27).
- Dates relative inside 7 days, absolute beyond, absolute always in the tooltip.
  **A forecast date is a business date, not a timestamp** — never render it in local
  time with an hour.

### 6.7 Empty, degraded and error states

Four states minimum per list; the degraded state carries the most weight here.

| State | Rule |
| --- | --- |
| **Loading** | Skeleton rows and a skeleton chart shape — never a spinner over blank |
| **Empty (no forecast yet)** | Name the reason and the fix: "No forecast for this item. It has 6 days of history; 14 are needed. Analog cold start applies from the next run." |
| **Empty (nothing to do)** | "Nothing needs your attention. 41 lines suggested, all within your usual range. Run 03:10." |
| **Degraded — stale run** | Banner on every consuming screen: "Last successful run 2 days ago. These numbers are stale." |
| **Degraded — high fallback** | Banner: "29% of this run fell back to weather normals. Bands are wider than usual." |
| **Degraded — shadow mode** | Striped background across the whole screen, not just a chip |
| **Error** | Message + Retry, matching the shipped pattern |
| **No permission** | Page: `ModuleGate`. Sections: omitted, never empty |

**A forecasting screen must never render zero where it means "unknown".** This is the
UI half of DF-14, and it is the single most likely implementation shortcut: a nullish
coalesce to `0` in a table cell recreates the silent-zero failure at the display
layer even when the engine avoided it.

### 6.8 Tables and volume

Follow F4.2/F5.1 conventions: forked `DataTable` + `useDataTable` +
`createDataTableColumnHelper`, `DataTable.Toolbar` with `filterDefinitions`,
`savedViewsKey` on every list. Do **not** use `src/admin/components/table/`.

**DF-38 is a UI constraint, not just a DBA one.** `forecast` is items × stores ×
horizon × runs and *"no interactive screen queries it unpartitioned"*:

- Every forecast query is bounded by `(location, target_date range, latest run)`.
  The store and date-range controls are required inputs, not optional filters — a
  screen that loads before a scope is chosen is a screen that will one day scan the
  partition set.
- Server-side paging and server-side sort on S-01, S-10, S-13, S-33, and the accuracy
  and outcome rollups. No client-side sort over a fetched page on these.
- Rollups (store, category, segment) are read from `forecast_accuracy`, never
  computed in the browser from `forecast`.
- Cluster and warehouse scopes read pre-aggregated rows. If an aggregate is not yet
  materialised, the screen says "computing" rather than fanning out.

### 6.9 Notifications (Novu)

Each needs an entry in `src/lib/notification-permission-map.ts` so recipient
filtering stays Cerbos-first.

| Event | Who | Why it cannot wait for someone to open a screen |
| --- | --- | --- |
| `forecast.run_failed` | Forecast admin | A silent failed run reads as "no change" |
| `forecast.fallback_rate_high` | Forecast admin | Every number that day is weaker and nobody can tell by looking |
| `forecast.bias_alert_raised` | Planner, category manager | DF-28's whole point is catching chronic bias early |
| `store_order.indent_window_closing` | Store manager | The suggestion is worthless after the window shuts |
| `store_order.suggestion_blocked` | Store manager, area manager | Blocked lines order nothing until a human decides |
| `promotion.ended_awaiting_review` | Category manager | Planned-vs-actual is only captured if someone is asked |
| `forecast.override_scored` | The overriding user | Closes DF-32's loop with the person who made the call |
| `forecast.model_promoted` | Admin, planners | Every number changed and people should know why |

Deep links land on the scoped screen with the row pre-opened.

### 6.10 Responsiveness and accessibility

- Desktop-first for the planner. **S-16 and S-17 must work on a tablet** — the store
  manager's device is not guaranteed to be a desktop, and the FRD's adoption argument
  fails if the indent worklist needs one.
- Charts need a **table alternative**: every chart has a "view as table" toggle, and
  screen-reader users get the table. A band rendered only as a shaded region is
  invisible to them, and the band is mandatory information.
- Colour never the only carrier; every segment chip has a shape as well as a hue.
- Every numeric input carries a visible unit suffix. Salvage value, goodwill percent
  and manual service level are the three where a wrong unit silently moves every
  order quantity.
- Drawers trap focus and return it; live regions announce run completion.

---

## 7. The demo

A demo of this feature is unusually hard: the value is a counterfactual. "We would
have binned thirty fewer samosas" cannot be shown by clicking around a live system,
and a forecast chart alone demos as a wiggly line. **The demo therefore has to be
designed, not improvised**, and three of the screens above exist partly to make it
possible.

### 7.1 What the demo has to prove, in order

| # | Claim | The screen that proves it |
| --- | --- | --- |
| 1 | Sales are not demand, and we can tell the difference | S-42 → S-43 (censored day, uplift, evidence) |
| 2 | A trailing average is blind to Tuesday | S-02 (chart: Sunday vs Tuesday) + S-03 (×1.31) |
| 3 | The forecast is a distribution, not a number | S-02 quantile row + the band |
| 4 | Samosa and Coke get different answers from one formula | **S-09 comparator** — the single best demo screen |
| 5 | Ordering follows from that, visibly | S-16 → S-17 constraint trail |
| 6 | We measure bias, in money | S-10 ranked by value at risk |
| 7 | Overrides are welcome and measured | S-05 → S-06 |
| 8 | It fails safe | S-35 (`── zero ── 0 ✓ never`) |
| 9 | A model can't be promoted on a blended win | S-39 disabled with reason |

### 7.2 The twelve-minute script

```
0:00  S-42  Data Health. "4.3% of store-item-days were censored. Here's one."
0:01  S-43  Sun 7 Jul: sold 58, hit zero at 14:10, estimated 71. Show the three
            comparable Sundays. "Raw sales unchanged. This sits alongside."
            ── Claim 1 landed in ninety seconds. ──

0:03  S-02  Samosa chart. Point at the recorded dots, the hatched estimates, the
            forward band. Sunday 84, Tuesday 58.
0:04  S-03  "Why 84." Walk the ladder. Stop on ×1.31.
            "A 28-day average would say 71 for both days. That's waste on Sunday
             and a stockout on Tuesday, every week, forever."
            ── Claims 2 and 3. ──

0:06  S-09  Comparator. Same distribution. Samosa p64 = 92, Coke p97 = 124.
            "One formula. The difference is that a binned samosa is a total loss
             and a carried Coke costs thirty paise."
            ── Claim 4. This is the moment the feature is understood. ──

0:08  S-16  Store manager's worklist. "Suggest 90, you usually order 60."
0:09  S-17  Basis. Land on step 4 — 180 trimmed to 90 on shelf life.
            "It won't sell you stock you can't sell."
            ── Claim 5. ──

0:10  S-10  Bias worklist. "Sorted by money, not by percentage."
            The 62% miss on the gift box sits below the 18% on samosas.
            ── Claim 6. ──

0:11  S-05  Override the butter line. Reason. "And in a fortnight we'll tell you
            whether you were right — not to grade you, to find the items we're
            wrong about."
            ── Claim 7. ──

0:12  S-35  Fallback breakdown. Point at `── zero ── 0 ✓ never`.
            "A forecasting outage that quietly returns zero stops all ordering
             and you find out from empty shelves. That line can't be non-zero."
            ── Claim 8. Optional: S-39 for claim 9 with a technical audience. ──
```

### 7.3 What the demo environment needs

**Seed data, not a snapshot.** A production snapshot demos badly: real data has no
clean examples and no legible censoring. The seed must be authored to contain, per
the FRD's own golden-file list (§Testing):

| Fixture | Why the demo needs it |
| --- | --- |
| A strong day-of-week fresh item (samosa) with 18 months of history | Claims 2, 3, 5 — the spine of the demo |
| A shelf-stable item with identical demand and different costs (Coke) | Claim 4 — must be *identical* distribution or the comparator argues nothing |
| A censored week with a clean 2pm sell-out and three good comparables | Claim 1 |
| An intermittent item selling ~2/week | Shows counts, not decimals; DF-39 |
| A new item with 6 days of history and a sensible analog | S-41, the cold-start story |
| A promoted item with a closed promotion and planned-vs-actual | S-27 |
| A store closure inside the horizon | Deliberate zero, rendered as deliberate |
| A weather-sensitive item plus **one archived run with a feed outage** | S-35, claim 8 |
| A challenger that wins blended and loses on perishable | S-39, claim 9 — the disabled button |
| An item with no cost data | S-23, `service_level_unpriced` |
| An over-forecast item with six periods of bias and real rupee waste | S-10, claim 6 |
| Three stores under one warehouse with 46 days of shadow | S-46, the handover gate |

**Demo-mode affordances** (all production-safe, none demo-only code paths):

1. **A pinned "as at" date.** The demo lives on a fixed date so the seeded fixtures
   always land in the right relationship to today. Implement as the run-selection
   control that S-33 needs anyway — *view this screen as at run FR-…-0816* — not as a
   global clock hack. Same control, two purposes.
2. **A synthetic-data banner** on every screen when the environment is a demo tenant.
   Non-negotiable: a screenshot of forecast numbers with no banner will eventually be
   quoted in a meeting as real.
3. **Replay** (S-34) as the credibility close for technical audiences: re-run the
   stored inputs, show the identical output. "The number you saw on Tuesday is
   reproducible on Friday" is what makes a disputed order quantity resolvable, and
   it demos in ten seconds.
4. **Reset-to-seed** on the demo tenant, so an override made in one demo does not
   appear in the next.
5. **No mocked screens.** Every surface in the script above is on the real API. A
   demo built from static mockups cannot survive the first "can you click that?" and
   this audience will ask.

### 7.4 What not to demo

- **Do not open the accuracy screen on live early data.** In Phase 1 the numbers are
  honest and unflattering, and the claim is "we can now see this", not "it is
  already good". Frame it as the measuring stick the FRD says it is.
- **Do not show a forecast without its band**, even in a slide. The habit leaks.
- **Do not demo warehouse aggregation before the handover gate exists.** Without
  S-46 the obvious question — "so is this what F5.1 is using?" — has an
  uncomfortable answer.

---

## 8. Delivery phasing — UI mapped to F5.2's phases

| Phase | Engine delivers | Screens that must ship with it | Size |
| --- | --- | --- | --- |
| **0** | Censoring detection, lost-sales estimation, anomaly marking, promotion & event capture | **S-42, S-43** (data health + audit — Phase 0's only visible output) · **S-25, S-26, S-28** (promotion capture + backfill) · **S-29, S-30, S-31** (calendar, events, closures) | **M** |
| **1** | Baseline forecast with a distribution, accuracy & bias, backtest harness, viewer | **S-01, S-02, S-03, S-04** (the viewer — DF-39 lands here) · **S-10, S-11, S-12, S-15** (bias worklist + alerts) · **S-33, S-34, S-35** (runs + fallbacks) · **S-38** (backtests vs baseline) · **S-05, S-06** (overrides) | **L** |
| **2** | Series interface, warehouse aggregation, shadow comparison, cutover | **S-46** (the gate) · **S-07, S-08** (warehouse series + contributions) | **S** |
| **3** | Cost-derived service levels, reorder levels, suggested indents | **S-16…S-20** (store ordering — the store manager's whole surface) · **S-21, S-22, S-23, S-24** (policies, derivation, unpriced, presentation cost) · **S-45** (cost defaults) · **S-09** (comparator) · **S-13, S-14** (outcomes) | **L** |
| **4** | Segmented models, promo/event/weather features, champion-challenger, override scoring | **S-36, S-37, S-39** (registry + promotion gate) · **S-40, S-41** (segments, profiles, cold start) · **S-32** (weather health) · **S-27** (planned vs actual) · S-06 scoring columns | **M** |
| — | cross-phase | **S-44** settings grows each phase; ship the slice each phase needs, never the whole screen up front | S |

**Phase 1 is the largest UI phase, and unlike F5.1 that is unavoidable.** F5.1's
Phase 0 was heavy because masters had no screens; here Phase 1 is heavy because the
forecast viewer, the bias worklist and the run surfaces are all prerequisites for
anyone believing a single number. Shipping the engine without them produces a
feature nobody can evaluate — which is precisely the state the FRD says the business
is in today with the store manager's memory.

**Stop-anywhere holds for the UI.** After Phase 0 the business can see what customers
actually wanted. After Phase 1 it can see how good its current process is, per item,
per store — the measuring stick. After Phase 2 the warehouse orders against a forward
view. After Phase 3 stores get suggested indents. Phase 4 improves a number every
screen is already wired to show.

**The dependency that will bite:** Phase 3's store-ordering screens need
`store_replenishment_policy` populated, and the catalog screen that carries item cost
and shelf life is **F5.1 UI Phase 0 (S-05…S-07), which is not built**. Either F5.1's
catalog ships first, or F5.2 Phase 3 slips, or someone enters policy rows by SQL —
which is the outcome F5.1 §0 was written to prevent.

---

## 9. What this document deliberately does not design

| Not designed | Why |
| --- | --- |
| Price, markdown or promotion **optimisation** | Out of FRD scope. This UI reads a promotion; it never proposes one |
| Assortment / range screens | Different decision, different owner |
| Intra-day or hourly views ("how many to fry at 4pm") | Out of scope. Daily buckets only — and an hourly-looking chart would imply a capability that does not exist |
| Cannibalisation / halo visualisation | Deliberate v2 |
| Auto-submitted indents | DF-25: autonomy 0–1 only. **No UI affordance may suggest level 2 exists for stores** |
| Multi-echelon / inter-warehouse transfer | Out of scope, and the UI must not imply it |
| Store-facing mobile app | Admin dashboard, tablet-capable. A store app is a separate product question |
| KPI dashboards and trend analytics | D&R's remit. S-13's outcomes are a review surface, not a dashboard |
| Model authoring / notebook surfaces | Models are registered and promoted here, not built here |
| Labour scheduling, space planning, planogram | Consumers of a forecast, not part of one |
| Bulk import of policies and cost data | Import concern — **but see open question 4** |

---

## 10. Open design questions

| # | Question | Why it blocks design | Needed by |
| --- | --- | --- | --- |
| 1 | Is the store manager on a desktop, a shared back-office PC, or a tablet? | Decides whether S-16/S-17 are tablet-capable or tablet-first. The FRD's adoption argument rests entirely on this screen fitting into ninety seconds | Phase 3 |
| 2 | Does a store manager see other stores' forecasts at all — even read-only for a cluster? | DF-SC-1 says scoped to assigned stores. If area managers are also "store users", the scope selector needs a cluster mode for them and not for managers | Phase 1 |
| 3 | Who resolves a bias alert — planner or store manager? | Decides whether S-15 is an assignment queue with ownership or a planner-only worklist | Phase 1 |
| 4 | Go-live item×store count, and does policy/cost data arrive by file? | Below ~2,000 pairs S-22 one at a time is survivable. Above that, the absence of import makes Phase 3 unshippable and a paste-a-CSV surface becomes mandatory scope | Phase 3 |
| 5 | Is `presentation_min` owned by merchandising centrally or by the store? | Decides whether S-24 is a head-office report or a store-editable field with a visible cost. Currently designed as central with the cost surfaced | Phase 3 |
| 6 | Does the store indent window have a hard cut-off the UI must count down to? (FRD open question 6) | S-16's header currently states a deadline. If indents are ad hoc, that header is a lie and the framing changes | Phase 3 |
| 7 | Who owns the local event calendar? (FRD open question 8) | S-29's `⏳ proposed` state exists to make either answer work, but the default and the permission set differ | Phase 4 |
| 8 | Is wastage recorded at item level in stores today? (FRD open question 4) | If not, S-13's waste column and the whole outcome half of DF-29 are estimates, and every figure on that screen needs an "estimated" marker | Phase 1 |
| 9 | Should `forecast:override` be grantable per item or per store only? | DF-SC-3 makes it separately grantable from viewing; the grain is unstated. Per-store is designed | Phase 1 |
| 10 | Do we surface the per-manager override quality view at all, and to whom? | DF-32 produces it. §J3 deliberately hides it behind a permission and off the default view; that is a design judgement someone may want to revisit | Phase 4 |

---

## 11. Acceptance — how to tell this design was implemented

Design-level acceptance, complementing the FRD's functional list.

1. No screen, table, chart, tooltip or export displays a forecast point value without
   its uncertainty — band, `± n`, or quantile range. There is no toggle that removes it.
2. Recorded sales, estimated demand and forecast are visually distinct on every
   surface that shows more than one of them, and the estimate carries its label.
3. A censored day can be inspected down to the comparable days used, the uplift
   applied, the cap if it fired, and the confidence — within two clicks of the item.
4. A day flagged censored but not corrected renders as such, with the reason, and is
   never silently uplifted.
5. "Why this number" shows a multiplicative ladder with a running total after each
   factor, each factor naming its evidence in plain language.
6. The stored quantile set is visible on the item detail, and the target quantile the
   policy uses is shown alongside it with a link to its derivation.
7. The policy editor shows the full `Cu`/`Co` → target-quantile derivation, never a
   bare service-level field, and every input shows which scope level supplied it.
8. Two items with identical demand and different costs can be shown side by side, and
   the different order quantities trace to the cost ratio on screen.
9. The suggested-indent worklist shows, per line, the suggested quantity, the
   manager's usual quantity, days of cover, and a one-line reason — before any drawer
   is opened.
10. The basis drawer shows demand summed day by day across the protection period, and
    states that it is summed rather than averaged.
11. Every constraint step is shown in DF-23's fixed order, before → after, including
    steps that changed nothing.
12. A presentation-minimum override shows its additional units and expected waste at
    the point it applies and in a standing report.
13. Bias is signed, shown per horizon with the horizon named, and the accuracy list
    sorts by value at risk by default.
14. Accuracy is reported against both estimated demand and raw sales, side by side.
15. MAPE appears nowhere in the UI — no column, no option, no saved view.
16. The fallback breakdown shows a permanent zero-terminal assertion, and a run with
    a degraded weather feed completes, is marked, and its affected forecasts are
    chip-flagged on every screen.
17. No screen renders `0` where the underlying value is unknown or unavailable.
18. A challenger that improves the blend and degrades one segment cannot be promoted;
    the control is disabled with the per-segment reason printed beside it.
19. The seasonal-naive baseline is permanently visible in the model registry, labelled
    as never retired, with the segments where it still wins.
20. An override records author, reason and original value, states its effect in order
    quantity before save, expires on a date, and appears with a scored outcome after
    the period closes.
21. Shadow and backtest output is visually unmistakable from live output on every
    surface that shows it.
22. A store user sees only their assigned stores' forecasts, suggestions, accuracy and
    outcomes; cluster and warehouse scopes are absent, not disabled.
23. A principal without the financial grant sees no cost, margin, waste value or
    price anywhere — sections are absent, not blank — and the policy screen states
    that the service level is derived from data they cannot see.
24. Editing a cost parameter requires the admin grant, previews the effect in units
    and money before save, and is audited.
25. Every chart has a table alternative that carries the band.
26. The demo script in §7.2 can be run end to end on the seeded demo tenant, on real
    API surfaces, with the synthetic-data banner visible throughout.
```
