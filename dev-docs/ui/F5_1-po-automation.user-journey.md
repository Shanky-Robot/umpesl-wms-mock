# User Journey & Screen Design — F5.1: PO Automation (Warehouse Replenishment)

**FRD:** [`dev-docs/frd/F5_1-po-automation_frd.md`](../frd/F5_1-po-automation_frd.md)
**PRD:** [`dev-docs/prd/F5_1-po-automation.prd.md`](../prd/F5_1-po-automation.prd.md)
**Spec:** [`dev-docs/specs/F5_1-po-automation.spec.md`](../specs/F5_1-po-automation.spec.md)
**Builds on:** F4.1 (shipped) · F4.2 Phases 0–2 (shipped) · **F4.2 Phase 3 (masters — not built, and this document depends on it)**

**Status:** Design handoff. No code. Every screen below is either *shipped*,
*extend*, or *new*, and each is tagged as such.

---

## 0. Read this first — the honest starting position

Three facts shape every design decision in this document.

**1. The masters have no UI.** F4.2 Phase 3 — `/locations`, `/vendor-items`,
`/stock-movements` — was specified and never built. `src/admin/routes/` today
contains `indents`, `grns`, `reorder-suggestions`, `reorder-rules` and nothing
else from distribution. The API routes exist (`/admin/locations`,
`/admin/vendor-items`, `/admin/user-locations`, `/admin/stock-levels`,
`/admin/stock-movements`, `/admin/demand-overrides`), so this is a UI gap, not a
backend one.

This matters more for F5.1 than it did for F4.2. The replenishment engine reads
`vendor_item.lead_time_days`, `item_profile.shelf_life_days`,
`vendor.order_calendar`, `warehouse_capacity`, `location_profile.parent_location_id`.
**Every one of those is configuration a human has to enter, and there is currently
no screen to enter any of it.** An engine whose inputs can only be set by SQL is an
engine nobody will trust and nobody can operate. The four master screens the brief
asks for are therefore not "nice additions" — they are the precondition for F5.1
being usable at all.

**2. There is no product catalog surface.** `sidebar-config.ts` hides Medusa's
stock `products`, `inventory`, and `categories` modules. Cortex items *are*
Medusa `product` / `product_variant` / `inventory_item` records (F4.1 §Reused),
plus a POM `item_profile` for replenishment attributes. So "register a product"
today means either un-hiding Medusa's commerce-shaped product wizard — which asks
for sales channels, price lists and variants nobody here wants — or building a
Cortex-shaped catalog screen. **This document specifies the Cortex-shaped screen.**

**3. The FRD names a `/purchase-receipts` screen; the spec settled the data model
onto `purchase_order_delivery` instead** (spec §0.2 — two tables would leave two
answers to "what did this vendor deliver?"). The *screen* keeps the FRD's route
and vocabulary ("Vendor Receipts"), the *record* is a delivery. Design follows the
spec. This is called out at S-25 so nobody re-litigates it in review.

---

## 1. Who this is for

| Persona | What they do here | The screen they live on |
| --- | --- | --- |
| **Buyer / Replenishment planner** | Works the daily worklist. Decides what to order, argues with the engine when it is wrong | `/reorder-suggestions`, `/replenishment/exceptions` |
| **Warehouse manager** | Owns one or more warehouses: capacity, which stores they serve, receiving | `/locations/[id]`, `/purchase-receipts` |
| **Procurement / category manager** | Owns the catalog and sourcing: which item, which vendor, on what terms | `/catalog/items`, `/vendor-items`, `/vendors/[id]` |
| **Goods-in clerk** | Receives against a PO. Counts, rejects, records batch and expiry | Receive drawer (S-26) |
| **Store manager** | Indents and receives. **Unchanged by this feature** — appears here only so the demand signal's origin is visible | `/indents`, `/grns` |
| **Finance controller** | Budget ceilings, spend visibility, approval thresholds | `/settings/replenishment/budgets` |
| **Replenishment admin / super-admin** | Global parameters, autonomy promotion, the kill switch | `/settings/replenishment` |

**The buyer is the primary persona.** Everyone else configures; the buyer is the
one whose morning this feature is supposed to change. Where a design trade-off
arises, resolve it in the buyer's favour.

---

## 2. The buyer's day — the journey that justifies the feature

This is the narrative every screen serves. Read it before the screen list.

```
08:40  Buyer opens Cortex. Sidebar → Distribution → Reorder Suggestions.
       Warehouse scope is already set to Nashik DC (their default UserLocation).

       Header reads:  "3 lines are already late · 11 need ordering today ·
                       6 held for your approval"

08:41  The three LATE lines sort to the top with a red `overdue` chip and a
       plain-language cost: "Runs out 12 Aug. Ordered today it arrives 15 Aug.
       Projected short: 340 units over 3 days."

       ── This number is the whole point. The current process cannot produce it. ──

08:43  Buyer clicks one. The basis drawer opens: demand 118/day from POS across
       7 stores over 28 days (3 stockout days excluded), lead time 9 days
       ±2.4 from 14 observations, protection period 13 days, safety stock 620,
       reorder point 2,154, position 1,806. Ordered constraint trail:
       raw 1,910 → fill-rate 1,990 → case-pack round-up 2,016 → MOQ n/a →
       budget untouched. Final: 2,016.

       Buyer agrees. Nothing to do — vendor is autonomy level 1, the draft PO
       already exists. They click through, check it, submit.

08:52  Exceptions tab. 6 lines. Grouped by code, not by item:
         moq_exceeds_shelf_life (1)  ← a real sourcing decision
         price_deviation (2)         ← check the contract
         new_vendor_item (3)         ← first buy, wants eyes on it

       The samosa line: MOQ is 480, the shelf-life cap is 300. The engine has
       ordered nothing and says so. Buyer calls the vendor, splits the delivery,
       records the decision. The reject reason feeds the next run's context.

09:10  Done. The exceptions took longer than the ordering, which is correct:
       the engine should absorb the routine and escalate only the arguable.
```

Everything below exists to make that twenty minutes possible, and to make the
configuration behind it enterable by a human.

---

## 3. Information architecture

### 3.1 Sidebar changes (`src/admin/sidebar-config.ts`)

Distribution today holds four flat items. F5.1 adds enough surfaces that a flat
list stops working. Two changes:

```
Procurement
  Purchase Orders                       (extend — origin filter, approval)

Distribution                            ← existing category, restructured
  ── Replenishment ──
  Reorder Suggestions                   (extend)     ← buyer's home
  Exceptions                            (new)        ← badge: open count
  Runs                                  (new)
  Replenishment Rules                   (rename+extend of Reorder Rules)
  Demand Overrides                      (new)
  Demand Health                         (new, suggested)
  ── Operations ──
  Indents                               (shipped)
  Dispatches (GRNs)                     (shipped)
  Vendor Receipts                       (new)
  Stock Ledger                          (new — F4.2 Ph3, unbuilt)
  ── Masters ──
  Product Catalog                       (new)
  Sourcing (Item ↔ Vendor)              (new — F4.2 Ph3, unbuilt)
  Locations & Network                   (new — F4.2 Ph3, unbuilt)

Vendor Management
  Vendors                               (extend — terms, performance, autonomy)
  Contracts                             (shipped)

Settings
  Replenishment                         (new: parameters, kill switch, autonomy,
                                         capacity, budgets)
  Access → Location Assignments         (new — endpoint exists, screen does not)
```

**Why sub-groups rather than a new top-level category.** Procurement buys from
vendors, distribution moves stock between our own locations — that distinction
already earned Distribution its own category and should not be diluted. But
thirteen flat items in one category is a scan problem, and the three groups map
onto three different jobs (decide / operate / configure) done by three different
people. If the fork's sidebar cannot render sub-headers, fall back to ordering
within the category and rely on `SIDEBAR_ROUTE_RESOURCES` to hide what a principal
cannot reach — most users will see five items, not thirteen.

### 3.2 The warehouse scope selector — one global control, not per-screen

**Problem.** Seven screens are warehouse-scoped. Today `/reorder-suggestions`
solves this with its own `<select>` that defaults to `warehouses[0]`. With
multiple warehouses, per-screen selectors mean a buyer sets the warehouse on
suggestions, navigates to exceptions, and silently looks at a different site's
work. That is a data-trust bug wearing a UI costume.

**Design.** One scope selector in the page header region, shared across every
warehouse-scoped screen, persisted per user for the session.

```
┌──────────────────────────────────────────────────────────────────────────────┐
│  Reorder Suggestions                                        [ ⟳ ]  [ ⚙ ]     │
│  ┌────────────────────────────────┐                                          │
│  │ 🏭 Nashik DC            ▾      │  ← global scope. Sticky across screens.  │
│  └────────────────────────────────┘                                          │
│     Nashik DC              WH-NSK   12 stores                                │
│     Pune Central DC        WH-PNQ    8 stores                                │
│     Aurangabad Satellite   WH-ABD    4 stores   • capacity 96%               │
│     ─────────────────────────────                                            │
│     All warehouses (read-only rollup)                                        │
│     + Add warehouse                          ← permission-gated              │
└──────────────────────────────────────────────────────────────────────────────┘
```

Rules:

- Options come from `user_location` — a principal sees only their assigned
  warehouses (PA-SC-1). A single-warehouse user sees the control as a static
  label, not a dropdown, so the control never implies choice that does not exist.
- The default is the `user_location.is_default` row; the model already carries the
  field for exactly this.
- **"All warehouses" is read-only.** Aggregate views are for looking; every action
  — approve, order, receive — requires a single named warehouse, because the
  document being created belongs to one site. Actions render disabled with the
  reason "Select a single warehouse to act".
- Scope is reflected in the URL (`?location_id=…`) so a buyer can paste a link to
  a colleague and land on the same view. Sticky-but-invisible scope is how two
  people end up arguing about a screen they are not both looking at.

---

## 4. Complete screen inventory

33 surfaces. **Status** is against the codebase today, not against the FRDs.

### Masters & network

| # | Route | Screen | Status | Journey |
| --- | --- | --- | --- | --- |
| S-01 | `/locations` | Warehouses & stores list | **New** (F4.2 Ph3 unbuilt) | J1 |
| S-02 | `/locations` → focus modal | Add warehouse / add store | **New** | J1 |
| S-03 | `/locations/[id]` | Location detail — 6 tabs | **New** | J1, J2 |
| S-04 | `/distribution/network` | Warehouse ↔ store coverage | **New** *(suggested)* | J2 |
| S-05 | `/catalog/items` | Product catalog list | **New** *(brief)* | J3 |
| S-06 | `/catalog/items` → focus modal | Register a product | **New** *(brief)* | J3 |
| S-07 | `/catalog/items/[id]` | Item detail — 6 tabs | **New** | J3, J4 |
| S-08 | `/vendor-items` | Sourcing matrix (item ↔ vendor) | **New** (F4.2 Ph3 unbuilt) | J4 |
| S-09 | drawer, from S-07 / S-11 | Map a vendor to an item | **New** *(brief)* | J4 |
| S-10 | `/vendors/[id]` → *Catalog* tab | What this vendor supplies | **Extend** | J4 |
| S-11 | `/vendors/[id]` → *Terms* tab | Lead time, calendar, MOQ/MOV | **Extend** *(brief)* | J5 |
| S-12 | `/vendors/[id]` → *Performance* tab | Observed L, σ_L, on-time, fill | **Extend** (Ph4) | J5, J11 |
| S-13 | drawer, from S-12 | Lead-time observation evidence | **New** | J5 |

### Replenishment

| # | Route | Screen | Status | Journey |
| --- | --- | --- | --- | --- |
| S-14 | `/reorder-suggestions` | The worklist | **Extend** (shipped) | J6 |
| S-15 | drawer, from S-14 | Decision basis + constraint trail | **Extend** (shipped) | J6 |
| S-16 | `/replenishment/runs` | Run history | **New** | J8 |
| S-17 | `/replenishment/runs/[id]` | Run detail | **New** | J8 |
| S-18 | `/replenishment/exceptions` | Approval worklist | **New** | J7 |
| S-19 | `/replenishment/rules` | Rules (rename of `/reorder-rules`) | **Extend** (shipped) | J5 |
| S-20 | drawer, from S-19 | Rule editor + effective-value trace | **Extend** | J5 |
| S-21 | `/demand-overrides` | Promotion / seasonal calendar | **New** | J9 |
| S-22 | drawer, from S-21 | Override editor | **New** | J9 |
| S-23 | `/replenishment/dry-run-comparison` | Engine vs buyer, Phase 2 gate | **New** *(suggested)* | J12 |
| S-24 | `/demand-health` | Demand signal quality per item | **New** *(suggested)* | J10 |

### Operations — receiving and orders

| # | Route | Screen | Status | Journey |
| --- | --- | --- | --- | --- |
| S-25 | `/purchase-receipts` | Vendor receipts list | **New** | J11 |
| S-26 | drawer, from S-25 / PO detail | Receive against a PO | **New** | J11 |
| S-27 | `/purchase-orders` | Origin filter + engine badge | **Extend** (shipped) | J6 |
| S-28 | `/purchase-orders/[id]` | Proposal-vs-final + approve/reject | **Extend** (shipped) | J7 |
| S-29 | `/stock-movements` | Stock ledger, read-only | **New** (F4.2 Ph3 unbuilt) | J10 |

### Settings & governance

| # | Route | Screen | Status | Journey |
| --- | --- | --- | --- | --- |
| S-30 | `/settings/replenishment` | Parameters + **kill switch** | **New** | J8, J13 |
| S-31 | `/settings/replenishment/capacity` | Capacity per storage class | **New** | J1 |
| S-32 | `/settings/replenishment/budgets` | Budget periods | **New** | J13 |
| S-33 | `/settings/replenishment/autonomy` | Vendor autonomy + promotion evidence | **New** | J12 |
| S-34 | `/settings/access/locations` | User ↔ location assignment | **New** (endpoint exists) | J1 |

*(Numbering runs to 34 because S-29 was inserted into Operations where it belongs
operationally rather than at the end of the list.)*

---

## 5. The journeys

### J1 — Stand up a warehouse *(answers: "support multiple warehouses")*

**Persona:** Replenishment admin / warehouse manager. **Frequency:** rare, high stakes.
**Screens:** S-01 → S-02 → S-03 → S-31 → S-34

```
Locations list ──► + Add warehouse ──► Warehouse created (inactive)
                                             │
                    ┌────────────────────────┼────────────────────────┐
                    ▼                        ▼                        ▼
            Assign served stores      Set capacity per          Assign users
            (S-03 Served tab)         storage class (S-31)      (S-34)
                    │                        │                        │
                    └────────────────────────┴────────────────────────┘
                                             ▼
                                  Readiness checklist complete
                                             ▼
                                   Activate for replenishment
```

**The design decision that matters: a warehouse is not usable the moment it is
created.** A new warehouse with no served stores has no demand, so the engine
computes `d̄ = 0` and orders nothing — silently, and forever, with no error
anywhere. A new warehouse with no capacity rows has no cap, so step 3 of the
constraint pipeline is a no-op and the first live run can buy more than fits.

So creation ends in a **readiness checklist**, not in a success toast:

```
┌─ Nashik DC ────────────────────────────────────── [ Inactive ] ──────────────┐
│                                                                              │
│  Replenishment readiness                                          3 of 6     │
│                                                                              │
│  ✓  Warehouse profile          WH-NSK · Ambient, Chilled, Frozen             │
│  ✓  Users assigned             4 users · 2 buyers                            │
│  ✓  Stores served              12 stores                                     │
│  ⚠  Storage capacity           Chilled and Frozen have no cap set            │
│         └ Without a cap the engine cannot trim an oversized order  [ Set → ] │
│  ⚠  Budget period              No period open for Aug 2026         [ Set → ] │
│  ○  Replenishment rules        0 of 214 catalog items have a rule  [ Go → ]  │
│         └ Items with no rule are never evaluated                             │
│                                                                              │
│  [ Activate for replenishment ]   ← enabled at 6 of 6, or with an override   │
│                                     reason recorded                          │
└──────────────────────────────────────────────────────────────────────────────┘
```

Activation is permitted below 6-of-6, with a typed reason. Blocking it outright
would strand anyone doing a phased rollout; letting it through silently is how the
cold-start risk in the FRD materialises. Record the choice and move on.

**Multi-warehouse specifics**

- **Warehouses are peers, not a hierarchy.** The FRD puts multi-echelon
  optimisation and inter-warehouse transfer out of scope. The UI must not imply
  otherwise: no parent-warehouse field, no "transfer from" affordance, no rollup
  that suggests one site can cover another.
- `location_profile.parent_location_id` links a **store to its warehouse**, and
  that is its only meaning. Label it "Supplied by" on a store and never surface it
  on a warehouse.
- Every warehouse-scoped list carries the scope selector from §3.2 and shows the
  warehouse name in the page subtitle. A screen that is scoped and does not say so
  is a screen someone will misread.
- Deactivate, never delete (FR-2). A deactivated warehouse keeps its documents
  readable, disappears from the scope selector, and its served stores surface as
  **unassigned** on S-04 — because a store whose warehouse just went away is a
  demand signal now flowing nowhere.

---

### J2 — See which stores a warehouse serves *(answers: "visibility on registered stores")*

**Persona:** Warehouse manager, buyer, planner. **Frequency:** weekly.
**Screens:** S-03 (*Served stores* tab) → S-04

Two views, deliberately, because there are two questions:

**"Which stores does *this* warehouse serve?"** → S-03 tab. Operational, scoped.

```
┌─ Nashik DC ─ Overview │ Served stores │ Stock │ Capacity │ Users │ Budget ────┐
│                                                                              │
│  12 stores · 7 with POS feed · 4 dispatch-only · 1 indent-only               │
│                                          [ + Assign store ]  [ Export ]      │
│  ┌──────────────────────────────────────────────────────────────────────────┐│
│  │ Store            Code    Demand signal   Share of demand  Last indent    ││
│  ├──────────────────────────────────────────────────────────────────────────┤│
│  │ Nashik Road      ST-NR1  ● POS           22%  ████▌       2 days ago     ││
│  │ Panchavati       ST-PV1  ● POS           18%  ███▊        1 day ago      ││
│  │ Gangapur Rd      ST-GP1  ● POS           15%  ███         today          ││
│  │ Satpur MIDC      ST-SP1  ◐ Dispatch       9%  █▉          4 days ago     ││
│  │ Ozar             ST-OZ1  ○ Indent only    4%  ▊          21 days ago  ⚠  ││
│  │ …                                                                        ││
│  └──────────────────────────────────────────────────────────────────────────┘│
│                                                                              │
│  ⚠ Ozar has not indented in 21 days. Suppressed demand reads as no demand.   │
└──────────────────────────────────────────────────────────────────────────────┘
```

The **demand signal** column is the reason this screen earns its place rather than
being a plain list of names. PA-1 ranks three sources and says rank 3 must be
"visible as such on every suggestion it influences". A per-suggestion chip tells
the buyer *this line is weak*; this column tells the manager *why*, and what to fix.
Same fact, two altitudes.

- ● POS — rank 1, trustworthy
- ◐ Dispatch — rank 2, a fallback, labelled
- ○ Indent only — rank 3, knowingly poor

**"How does the whole network hang together?"** → S-04, `/distribution/network`.
Strategic, unscoped.

```
┌─ Distribution Network ──────────────────────────────── [ Aug 2026 ▾ ] ───────┐
│                                                                              │
│  3 warehouses · 24 stores · 2 unassigned                                     │
│                                                                              │
│  🏭 Nashik DC          WH-NSK   ████████████ 12 stores   POS 7 · Disp 4 · Ind 1│
│  🏭 Pune Central DC    WH-PNQ   ████████      8 stores   POS 8                │
│  🏭 Aurangabad Sat.    WH-ABD   ████          4 stores   POS 1 · Disp 3       │
│                                                                              │
│  ⚠ Unassigned stores (2)                                                     │
│     Jalgaon Central   ST-JG1   No supplying warehouse                        │
│     Dhule Market      ST-DH1   No supplying warehouse                        │
│     └ Their consumption is in no warehouse's demand. Nothing will be         │
│       ordered for them.                    [ Assign → ]                      │
│                                                                              │
│  ⚠ Stores served by more than one warehouse (0)                              │
│     └ Overlap makes warehouse demand ambiguous (FRD open question 5)         │
└──────────────────────────────────────────────────────────────────────────────┘
```

**This screen exists to make FRD open question 5 answerable by looking rather than
by asking.** "Single warehouse or several? If several serve overlapping stores,
store→warehouse assignment must be authoritative before demand can be aggregated
correctly." The two warning blocks are that question rendered as a to-do list. If
either is non-empty, warehouse demand is wrong, and the buyer deserves to know
before they trust a number.

Not a map. Not a chart. A coverage list with two exception buckets — analytics is
D&R's remit and the FRD holds that line.

---

### J3 — Register a product in the catalog *(answers: "register products")*

**Persona:** Procurement / category manager. **Frequency:** weekly, bursty at go-live.
**Screens:** S-05 → S-06 → S-07

**The framing decision.** Cortex items are Medusa `product` + `product_variant` +
`inventory_item`, and Medusa's own product screens are hidden in
`sidebar-config.ts` because they are shaped for e-commerce: sales channels, price
lists, variant option matrices, shipping profiles. A warehouse buyer registering a
2 kg bag of atta should not meet any of that.

**Design: a Cortex-shaped catalog that writes Medusa records underneath.** Three
steps, one focus modal, nothing optional in step 1.

```
┌─ Register a product ───────────────────────────────── Step 1 of 3 ───────────┐
│                                                                              │
│  ①  Identity            ──  ②  Handling & shelf life  ──  ③  Sourcing        │
│                                                                              │
│  Product name *          ┌────────────────────────────────────────────────┐  │
│                          │ Aashirvaad Atta 5kg                            │  │
│                          └────────────────────────────────────────────────┘  │
│  SKU *                   ┌──────────────────────┐  ☑ Generate from name      │
│                          │ ATT-AASH-5K          │                            │
│                          └──────────────────────┘                            │
│  Category *              [ Staples ▾ ]      Unit of measure * [ Bag ▾ ]       │
│  Barcode / EAN           ┌──────────────────────┐                            │
│                          └──────────────────────┘                            │
│                                                                              │
│  ☑ Stock-tracked   Creates the inventory item the ledger and engine read.    │
│                    Untick only for a non-stocked service line.               │
│                                                                              │
│                                          [ Cancel ]  [ Continue → ]          │
└──────────────────────────────────────────────────────────────────────────────┘
```

```
┌─ Register a product ───────────────────────────────── Step 2 of 3 ───────────┐
│                                                                              │
│  Storage class *   ( ) Ambient  (•) Chilled  ( ) Frozen  ( ) Hazardous       │
│                    └ Decides which capacity cap applies                      │
│                                                                              │
│  ☑ Perishable                                                                │
│     Shelf life *              [  7 ] days                                    │
│     Minimum life on receipt * [  5 ] days                                    │
│     └ Caps the order: the engine will never buy more than can be sold        │
│       before it spoils, even when the vendor's MOQ is larger.                │
│                                                                              │
│  ABC class          ( ) A   (•) B   ( ) C   ( ) Set later                    │
│  Service level      [ 95 ] %      ⓘ From class B default. Override with care.│
│     └ 95% means: accept a stockout on roughly 1 replenishment cycle in 20.   │
│       Higher costs stock; on a perishable it costs waste.                    │
│                                                                              │
│  Volume per case    [ 0.042 ] m³      ⓘ Used by the capacity cap             │
│                                                                              │
│                                    [ ← Back ]  [ Continue → ]                │
└──────────────────────────────────────────────────────────────────────────────┘
```

Step 3 offers **"Map a vendor now"** (opens S-09 inline) or **"Skip — map later"**,
with the consequence stated: *an item with no vendor produces a `no_vendor`
suggestion and can never be ordered automatically.*

**Design rules for this screen**

1. **Every field carries its downstream consequence in one line.** `service_level`
   is the clearest case: it is a percentage that silently multiplies safety stock
   through a z-score. Nobody entering "99" understands they have roughly doubled
   the buffer versus "95". Say so where it is typed.
2. **`service_level_percent` is entered in whole percentage points, and the field
   says so.** The model comments record why: `model.number()` is an integer column,
   and `0.95` would truncate to 0, yielding z ≈ 0 and *no safety stock at all*. A
   field that can silently disable safety stock needs a unit suffix, a 50–99.9
   range guard, and rejection of anything below 1 with "Enter 95, not 0.95".
3. **Absence must be safe.** `item_profile` is designed so a missing row resolves
   to class B with no shelf-life cap. The UI reflects that: unclassified items
   still replenish, and the catalog list flags them as `unclassified` rather than
   the screen forcing a decision at creation. Absent configuration must not mean
   absent replenishment.
4. **No pricing on this screen.** Price belongs to `vendor_item` and is
   permission-gated (SC-2). A price field on the item master would create a second
   answer to "what does this cost".

**S-05, the list**, is a `DataTable` with saved views (`savedViewsKey`), filters
on category / storage class / perishable / ABC / sourcing status, and a
**readiness column** rather than a status column:

```
Item                    SKU          Class  Storage   Vendors  Rule   Signal
Aashirvaad Atta 5kg     ATT-AASH-5K   B     Ambient    2 ✓     ✓     ● POS
Amul Butter 500g        BTR-AMUL-500  A     Chilled    1 ✓     ✓     ● POS
Samosa (fresh)          SNK-SAM-01    A     Chilled    1 ✓     ✓     ◐ Dispatch
Haldiram Bhujia 1kg     SNK-BHJ-1K    C     Ambient    0 ⚠     ✓     ○ Indent
Tata Salt 1kg           SLT-TATA-1K   C     Ambient    3 ✓     ⚠ none  —
```

Two amber states — *no vendor* and *no rule* — are the two ways an item is invisible
to the engine. Filtering to them is the fastest path to "why is nothing being
ordered for this item?", which will be the most-asked question in week one.

---

### J4 — Map an item to vendors *(answers: "map products with a vendor")*

**Persona:** Procurement / category manager. **Frequency:** weekly.
**Screens:** S-07 (*Sourcing* tab) · S-08 · S-09 · S-10

**Three entry points to one relationship,** because the mental model differs by
task: *"who supplies this item?"* (item-first), *"what does this vendor supply?"*
(vendor-first), *"what is unsourced?"* (matrix-first). One drawer (S-09) writes
`vendor_item` in all three cases — the same record, never a third copy.

**S-07 → Sourcing tab** — the item-first view, and where selection becomes legible:

```
┌─ Aashirvaad Atta 5kg ─ Profile │ Replenishment │ Sourcing │ Stock │ Demand ──┐
│                                                          [ + Map a vendor ]  │
│ ┌──────────────────────────────────────────────────────────────────────────┐ │
│ │ ★ Sharma Distributors                          PREFERRED · rank 1        │ │
│ │   Lead time   6 days  (item override, vendor default is 9)               │ │
│ │   Spread      ±1.2 days · 18 observations           ✓ proven             │ │
│ │   MOQ 100 · Case 24 · Pallet 480 · MOV ₹25,000                           │ │
│ │   Unit price  ₹██████    ⓘ hidden — needs vendor_item.view_financials     │ │
│ │   Contract    CTR-2026-014 · expires 31 Mar 2027                         │ │
│ │   Orders on   Mon · Thu                                    [ Edit ]      │ │
│ ├──────────────────────────────────────────────────────────────────────────┤ │
│ │   Nashik Wholesale Co                                       rank 2       │ │
│ │   Lead time  11 days (vendor default) · ±4.1 · 6 obs      ⚠ erratic      │ │
│ │   MOQ 50 · Case 12 · MOV ₹10,000                                         │ │
│ │   Orders on   any day                          [ Edit ]  [ Make preferred ]│
│ └──────────────────────────────────────────────────────────────────────────┘ │
│                                                                              │
│  ⓘ Selection today: Sharma Distributors                                      │
│    Preferred flag set → chosen before reliability, price and lead time were  │
│    compared.                                              [ Why? ]           │
└──────────────────────────────────────────────────────────────────────────────┘
```

**The "Selection today" strip is the design's real contribution.** PA-17 defines a
five-step deterministic order — preferred → reliability → landed price → lead
time → vendor id. A list of vendors does not tell anyone which one wins or why.
The strip states the outcome and the *deciding step*, and **[ Why? ]** expands the
full ladder including exclusions:

```
  1. is_preferred         Sharma ✓          → DECIDED HERE
  2. reliability score    (not reached)
  3. landed unit price    (not reached)
  4. lead time            (not reached)
  5. vendor id            (not reached)

  Excluded from consideration
  · Vijay Traders — vendor on hold since 2 Aug (procurement)
  · Ganesh Agencies — contract CTR-2025-088 expired 30 Jun 2026
```

Showing exclusions is not optional: a buyer who cannot see that Vijay Traders was
considered and dropped will assume the mapping is missing and create a duplicate.

**S-09, the mapping drawer**, with the fields grouped by who owns them:

```
┌─ Map a vendor ───────────────────────────────────────────────────────────────┐
│  Item     Aashirvaad Atta 5kg  (fixed when opened from the item)             │
│  Vendor * [ Search vendors…                                          ▾ ]     │
│           └ typeahead; on-hold and blacklisted vendors are shown greyed      │
│             with the reason, never hidden — hiding invites a duplicate       │
│                                                                              │
│  ── Commercial ──────────────────────────────── needs view_financials ────   │
│  Vendor SKU   [ SHR-ATT-5K       ]   Unit price * [ ₹ 240.00 ] [ INR ▾ ]     │
│  Contract     [ CTR-2026-014  ▾ ]    ⓘ expiry excludes this vendor (PA-17)   │
│                                                                              │
│  ── Order constraints ───────────────────────────────────────────────────    │
│  MOQ          [ 100 ]   Order multiple [ 24 ]                                │
│  Case pack    [  24 ]   Pallet size    [ 480 ]                               │
│  ⓘ Rounding goes up to the case pack, then to a pallet if within tolerance.  │
│    Larger constraints raise the order — and can breach a shelf-life cap,     │
│    which the engine will flag rather than resolve.                           │
│                                                                              │
│  ── Lead time ───────────────────────────────────────────────────────────    │
│  ( ) Use vendor default — 9 days                                             │
│  (•) Override for this item  [  6 ] days                                     │
│  ⓘ One vendor rarely has one lead time across their catalogue. The item      │
│    value is the meaningful one when you know it.                             │
│                                                                              │
│  ── Priority ────────────────────────────────────────────────────────────    │
│  ☑ Preferred supplier for this item                                          │
│    ⚠ Sharma Distributors is currently preferred. Saving moves the flag.      │
│  Priority rank [ 1 ]     ⓘ tie-break only, below preferred and reliability   │
│                                                                              │
│                                            [ Cancel ]  [ Save mapping ]      │
└──────────────────────────────────────────────────────────────────────────────┘
```

- **At most one preferred vendor per item** is a service-level invariant (F4.1
  FR-7/EC-7), not a database constraint. The UI must warn *before* save and state
  which mapping is being displaced — a silent flag move is a sourcing change
  nobody reviewed.
- **Money fields honour SC-2 by absence.** With `SecureField` / `FieldGuard`, a
  principal without `vendor_item.view_financials` does not see a disabled price
  input; the Commercial group is not rendered. Blank reads as missing data;
  withheld data must read as withheld.
- Vendor typeahead reuses `src/admin/components/user-typeahead.tsx`'s pattern.

**S-08, `/vendor-items`** — the matrix, for bulk work and gap-hunting:

```
Item ↔ Vendor Sourcing            [ Unsourced only ]  [ No preferred ]  [ Expired contract ]
┌─────────────────────────────────────────────────────────────────────────────┐
│ Item                 Vendors  Preferred            Lead   MOQ   Status      │
│ Aashirvaad Atta 5kg    2      Sharma Distributors   6d    100   ✓           │
│ Amul Butter 500g       1      Amul Regional         2d     48   ✓           │
│ Haldiram Bhujia 1kg    0      —                     —      —    ⚠ unsourced │
│ Tata Salt 1kg          3      —                     —      —    ⚠ no pref.  │
└─────────────────────────────────────────────────────────────────────────────┘
```

Three saved views ship pre-seeded — **Unsourced**, **No preferred vendor**,
**Expired contract** — because each is a distinct way an item silently stops being
orderable, and none is discoverable by browsing.

---

### J5 — Capture and trust vendor lead time *(answers: "capture the vendor lead time")*

**Persona:** Procurement manager (entry), buyer (consumption). **Frequency:** at onboarding, then continuous.
**Screens:** S-11 · S-09 · S-12 · S-13

Lead time is the single input this feature is most sensitive to, and it arrives
from three places with different authority. **The UI's job is to keep the three
distinguishable at all times.**

| Source | Field | Authority | Shown as |
| --- | --- | --- | --- |
| Contracted, vendor-wide | `vendor.lead_time_days` (default 7) | What they promised | "9 days (contracted)" |
| Contracted, item-specific | `vendor_item.lead_time_days` | Beats the vendor value | "6 days (item override)" |
| **Observed** | `vendor_lead_time_observation` → `lead_time_stddev_days`, `lead_time_observation_count` | What they actually do | "8.4 days ±1.2 · 18 obs" |

**S-11, Vendor → Terms tab** — where the contracted values are entered:

```
┌─ Sharma Distributors ─ Profile │ Terms │ Catalog │ Performance │ Contracts ──┐
│                                                                              │
│  ── Delivery ────────────────────────────────────────────────────────────    │
│  Contracted lead time *   [  9 ] days                                        │
│    ⓘ PO submitted → goods available for dispatch. Not "days to respond".     │
│      Used only where an item mapping has no override and there is not yet    │
│      enough observed history.                                                │
│                                                                              │
│  Observed        8.4 days · ±1.2 · 18 observations           [ View → ]      │
│    ✓ Proven — the engine is using the observed figures.                      │
│    ⓘ You are 0.6 days more pessimistic than reality. Harmless.               │
│                                                                              │
│  Receiving lag (this warehouse)  [ 1 ] day                                   │
│    ⓘ Dock to sellable: QC and putaway. Added to the protection period.       │
│                                                                              │
│  ── Order calendar ──────────────────────────────────────────────────────    │
│  Accepts orders on:  [Mon]✓ [Tue] [Wed] [Thu]✓ [Fri] [Sat] [Sun]             │
│    ⓘ Sets the review period — the wait until the next chance to order.       │
│      Leaving this blank assumes you can reorder tomorrow, which under-       │
│      buffers every item from this vendor.                                    │
│                                                                              │
│  ( ) No known calendar — orders accepted any day                             │
│      ⚠ Suggestions will record that the calendar was assumed, not known.     │
│                                                                              │
│  ── Commercial ──────────────────────────────── needs view_financials ────   │
│  Minimum order value  [ ₹ 25,000 ]   ⓘ assessed per basket, not per line     │
│                                                                              │
│  ── Automation ──────────────────────────────────────────────────────────    │
│  Autonomy level    ● 0 — Suggest only                                        │
│                    ○ 1 — Auto-draft                                          │
│                    ○ 2 — Auto-submit    🔒 requires vendor:set_autonomy       │
│                                            and a completed trial (S-33)      │
└──────────────────────────────────────────────────────────────────────────────┘
```

**Design notes**

1. **Contracted and observed sit side by side, never merged.** The moment the UI
   shows one "lead time" number, the buyer loses the ability to tell a vendor "you
   said 9 and you deliver in 8.4, and last quarter you took 14 twice". The
   difference is negotiating material.
2. **The spread has a unit trap and the label defends against it.** The field was
   renamed `lead_time_variance_days` → `lead_time_stddev_days` because variance is
   days² and safety stock multiplies the term directly — a vendor at σ = 3 would
   buffer as if σ = 9. The UI therefore never prints "variance": always
   "**± 1.2 days (spread)**", and the tooltip says standard deviation.
3. **Observed values are read-only, always.** They are derived from receipts. An
   editable observed field is a lie the system would then reason from.
4. **Under 5 observations, the observed block renders amber**, states the count,
   and says exactly what the engine does: *"Fewer than 5 receipts. The engine is
   using a pessimistic default and flagging `lead_time_unproven`, which sends
   every order from this vendor to approval."* Cause, effect, and the route to
   fixing it — receive more goods — in three lines.
5. **Order calendar is a weekday toggle, not a cron string.** `vendor.order_calendar`
   is JSON and the spec allows a cron expression; a procurement manager will not
   write one. Weekday toggles cover the real cases; anything richer is a
   configuration problem, not a UI one.

**S-13, the observation drawer** — the evidence, because the observed number is
the one people dispute:

```
┌─ Lead-time observations — Sharma Distributors ───────────────────────────────┐
│  18 observations · mean 8.4 days · spread ±1.2 · range 6–14                  │
│                                                                              │
│  Distribution                                                                │
│    6d  ██                    ⓘ One 14-day outlier on 12 Jun is inside the    │
│    7d  ████                    figures. It is not excluded: an outlier is    │
│    8d  ███████                 exactly the risk safety stock exists to       │
│    9d  █████                   cover, and dropping it would understate the   │
│   10d  ██                      buffer.                                       │
│   14d  █                                                                     │
│                                                                              │
│  PO           Item              Submitted   First rcpt   Full rcpt   Days    │
│  PO-2026-0412 Aashirvaad Atta   02 Aug      10 Aug       10 Aug       8  ✓   │
│  PO-2026-0388 Aashirvaad Atta   26 Jul      02 Aug       04 Aug       9  ⚠   │
│                                             └ partial: 8d first, 9d complete │
│  PO-2026-0341 Amul Butter       12 Jun      26 Jun       26 Jun      14  ⚠   │
└──────────────────────────────────────────────────────────────────────────────┘
```

`was_complete` is on the model; render it. A vendor who delivers 60% on day 8 and
the rest on day 14 is a different risk from one who delivers everything on day 9,
and a single "days" column erases that.

---

### J6 — The morning worklist *(S-14, S-15 — extend what shipped)*

`/reorder-suggestions` exists and works. F5.1 changes what is behind each number,
which changes what the screen must show. **The information architecture stays: a
table of verdicts, a drawer with the whole derivation. That pattern was right.**

**Header — replace the count with a triage summary.** Today: *"11 items predicted
to run out within its lead time"*. That is one bucket. F5.1 produces three, and
they need different responses:

```
┌──────────────────────────────────────────────────────────────────────────────┐
│  Reorder Suggestions            🏭 Nashik DC ▾                    [ ⟳ ]      │
│  Last run 03:00 today · live · engine v2.1 · 214 candidates      [ Runs → ]  │
│                                                                              │
│  ┌────────────┐  ┌────────────┐  ┌────────────┐  ┌────────────┐             │
│  │ 3 LATE     │  │ 11 to order│  │ 6 held     │  │ 194 fine   │             │
│  │ order now  │  │ today      │  │ for approval│  │ no action  │             │
│  └────────────┘  └────────────┘  └────────────┘  └────────────┘             │
│      ▲ red           amber           blue            grey                    │
└──────────────────────────────────────────────────────────────────────────────┘
```

These are filters, not tiles — clicking one filters the table. They are a
segmented worklist, not a dashboard; analytics remains D&R's.

**Columns.** Existing columns stay. Added, in this order:

| Column | Why it earns width |
| --- | --- |
| **Runs out** | `projected_depletion_date`. The date is the feature. Relative for near dates ("in 4 days"), absolute beyond a week |
| **Order by** | `recommended_order_date`. Red and prefixed "was" when in the past |
| **Vendor** | Selection is now a decision the engine made; hiding it hides the decision |
| **Exceptions** | Chips per `exception_codes`. Multiple codes collapse to `+2` with a tooltip |
| **Order** *(existing)* | `qty_final`, with a ⓘ when the constraint trail changed it from `qty_raw` |

Removed: nothing. **Renamed: "Order up to" → "Maximum"** on S-19/S-20, per spec
G-3 — the formula computes the target now and `max_quantity` merely caps it.
Leaving the old label would misdescribe what the buyer is setting, and this rename
must land in the same release as the engine cutover.

**S-15, the basis drawer** — extended from the shipped eight-term grid to the full
`decision_basis`, in four blocks:

```
┌─ Aashirvaad Atta 5kg ────────────────────────── [ overdue ] [ POS · 28d ] ───┐
│                                                                              │
│  ① DEMAND                                                                    │
│     118.4 units/day  ± 22.1        7 stores · POS · 28-day window            │
│     3 stockout days excluded — 12, 13, 14 Jul at Panchavati        [ Why? ]  │
│     ⓘ Excluded because a stockout teaches the system demand fell, which      │
│       suppresses the next order, which extends the stockout.                 │
│                                                                              │
│  ② TIMING                                                                    │
│     Lead time     L =  6 days  (item override) ± 1.2 · 18 obs · proven       │
│     Review period R =  4 days  (vendor orders Mon/Thu; today is Thursday)    │
│     Receiving lag T =  1 day                                                 │
│     ───────────────────────────────                                          │
│     Protection    P = 11 days                                                │
│                                                                              │
│  ③ POSITION AND TRIGGER                                                      │
│     On hand 2,400  + on order 0  − committed 594  = position 1,806           │
│       ⓘ 594 committed = approved indents not yet dispatched. Already         │
│         promised to a store, so not available to cover new demand.           │
│       ⓘ 1 draft PO for 900 units is NOT counted. A draft is a proposal.      │
│     Safety stock  620   (z=1.65 at 95% · σ_P=376)                            │
│     Reorder point 1,922  →  position 1,806 is BELOW  →  triggered            │
│     Order-up-to S 3,716  (capped by Maximum 4,000 — not binding)             │
│     Q raw       1,910                                                        │
│                                                                              │
│  ④ CONSTRAINT TRAIL                     each step, before → after            │
│     1  Fill-rate adjust    1,910 → 1,990   vendor fills 96% historically     │
│     2  Shelf-life cap      1,990 → 1,990   not perishable                    │
│     3  Capacity cap        1,990 → 1,990   ambient at 71%                    │
│     4  Case-pack round     1,990 → 2,016   up to cases of 24                 │
│     5  MOQ / MOV           2,016 → 2,016   MOQ 100, basket clears ₹25,000    │
│     6  Budget ceiling      2,016 → 2,016   ₹4.2L of ₹18L used                │
│     7  Re-validation       ✓ no conflict                                     │
│     ───────────────────────────────────────                                  │
│     FINAL                          2,016                                     │
│                                                                              │
│  ⑤ TIMING VERDICT                                                            │
│     Runs out       12 Aug 2026                                               │
│     Latest safe    01 Aug 2026  (12 Aug − 11 days)                           │
│     Order by       31 Jul 2026  — last Mon/Thu slot on or before that        │
│     ⚠ 10 days overdue. Ordering today lands 21 Aug: short ~1,065 units       │
│       across 9 days.                                                         │
│                                                                              │
│  ⑥ VENDOR                                                                    │
│     Sharma Distributors — chosen at step 1 (preferred)          [ Ladder ]   │
│                                                                              │
│  ⑦ PROVENANCE                                                                │
│     Run RUN-2026-0810-NSK · engine v2.1 · 03:00 · live                       │
│     ⓘ These are the numbers as at run time and do not change. [ Replay ]     │
│                                                                              │
│                       [ Close ]  [ Adjust & create PO ]  [ Create draft PO ] │
└──────────────────────────────────────────────────────────────────────────────┘
```

**Why the trail is a table of before→after and not a summary.** PA-12 fixes the
constraint order precisely because the steps conflict and an undocumented order
produces quantities nobody can reproduce. Rendering the order *is* rendering the
reproducibility. Steps that changed nothing stay visible — a step that did nothing
is evidence it was considered, and hiding no-ops makes the trail look shorter than
the logic it describes.

**Provenance is not decoration.** PA-24 forbids recomputing on display; the drawer
must state that the numbers are as-at-run-time, or a buyer comparing them to live
stock will report a bug that is not one.

---

### J7 — Work the exception queue *(S-18, S-28)*

**Persona:** Buyer, and for some codes a senior approver. **Frequency:** daily.

**Grouped by exception code, not by item.** Ten lines with `price_deviation` are
one investigation — is the contract stale? Ten lines with mixed codes are ten
investigations. Grouping by cause matches how the work is actually done.

```
┌─ Exceptions ─────────────────── 🏭 Nashik DC ▾ ──────────── 6 open ──────────┐
│                                                                              │
│  ▾ moq_exceeds_shelf_life                             1 line   ⛔ blocked     │
│    ⓘ The vendor's minimum order is larger than what can be sold before it    │
│      spoils. The engine ordered nothing. Both quantities are below — this    │
│      is a sourcing decision, and the system should not pick a side.          │
│    ┌────────────────────────────────────────────────────────────────────────┐│
│    │ Samosa (fresh)   Shelf-life cap 300 · vendor MOQ 480 · shelf life 3d   ││
│    │ Vendor: Nashik Fresh Foods                                             ││
│    │ [ Order 300 anyway ]  [ Order MOQ 480 ]  [ Reject ]  [ Basis ]         ││
│    │   └ overrides the cap,     └ accepts ~180 units of                     ││
│    │     needs a reason           expected waste, needs a reason            ││
│    └────────────────────────────────────────────────────────────────────────┘│
│                                                                              │
│  ▾ price_deviation                                    2 lines  ⚠ review      │
│    ⓘ Unit price differs from the contract by more than 10%.                  │
│    [ ☑ ] Amul Butter 500g   contract ₹██  ·  quoted ₹██  · +14%   [ Basis ]  │
│    [ ☑ ] Amul Cheese 200g   contract ₹██  ·  quoted ₹██  · +12%   [ Basis ]  │
│                                                                              │
│  ▸ new_vendor_item                                    3 lines  ⓘ first buy   │
│                                                                              │
│  ─────────────────────────────────────────────────────────────────────────   │
│  2 selected      [ Approve as proposed ]  [ Edit quantity ]  [ Reject… ]     │
└──────────────────────────────────────────────────────────────────────────────┘
```

**Rules**

- **Bulk approval is allowed only within a single code**, and only for codes that
  are informational (`new_vendor_item`, `insufficient_history`, `lead_time_unproven`).
  Blocking codes — `moq_exceeds_shelf_life`, `moq_exceeds_capacity`,
  `max_below_reorder_point` — are line-by-line with a typed reason. A "select all"
  that clears a shelf-life conflict is the exact behaviour PA-13 exists to prevent.
- **Rejecting requires a reason.** The delta between proposal and outcome is the
  only honest measure of whether the engine is trusted (PA-22), and a rejection
  with no reason contributes nothing to that measure.
- **Approve is a distinct permission from edit** (SC-3). A principal with
  `approve_exception` and not `purchase_order:update` sees *Approve* and *Reject*
  and no *Edit quantity* — not a disabled one. The engine proposes; a different
  grant disposes, and the UI should teach that rather than tease it.
- Each blocking code's group header states **what the engine did** ("ordered
  nothing"), not just what went wrong. An exception queue that describes problems
  without stating the system's response leaves the buyer guessing whether stock is
  on its way.

**S-28, PO detail** gains a proposal-vs-final block when `origin = auto`:

```
┌─ Engine proposal ────────────────────────────────────────────────────────────┐
│  Run RUN-2026-0810-NSK · 03:00 · v2.1                          [ Basis → ]   │
│  Line                     Proposed   Final    Δ                              │
│  Aashirvaad Atta 5kg        2,016    1,800   −216   edited by A. Kulkarni    │
│  Amul Butter 500g             480      480      —   approved as proposed     │
└──────────────────────────────────────────────────────────────────────────────┘
```

---

### J8 — Runs, dry runs, and the kill switch *(S-16, S-17, S-30)*

**Persona:** Replenishment admin, buyer (read). **Frequency:** daily glance, urgent under incident.

```
┌─ Replenishment Runs ─────────── 🏭 Nashik DC ▾ ───────────────────────────────┐
│  Automation: ● Running     Next run 03:00 tomorrow                            │
│                                        [ Run dry ]  [ Run live ]  [ ⛔ Stop ]  │
│                                                                               │
│  Run              Started  Mode      Cands  Order  Excep  POs  Duration       │
│  RUN-…-0810-NSK   03:00    live       214     11      6    9    3m 41s        │
│  RUN-…-0809-NSK   03:00    live       214      8      4    7    3m 12s        │
│  RUN-…-0808-NSK   14:22    dry run    214     12      5    0    3m 30s        │
│  RUN-…-0808-NSK   03:00    live       214      —      —    0    0m 04s  ⛔    │
│    └ Suppressed: automation stopped by M. Deshmukh at 02:51 — "vendor price   │
│      file loading, hold overnight"                                            │
└───────────────────────────────────────────────────────────────────────────────┘
```

**The kill switch is on this screen, above the fold, always.** PA-23: every
automated ordering system needs one before it needs anything else. Burying it in
settings means that during the incident where it matters, someone is clicking
through a settings tree while POs go out.

Stopping requires a typed reason and takes effect on the next run. The suppressed
run still writes a record showing it was suppressed and why — a gap in run history
looks like a system failure; a suppressed run looks like a decision.

**S-17, run detail** shows counts by status, the parameter set used, engine
version, duration, per-candidate outcomes, and **[ Replay ]** — re-invoking the
pure engine with stored inputs (NFR-2). Replay renders a diff against the stored
output: identical is the expected result and must be shown as a positive
confirmation, not as an empty screen.

**Dry run must be visually unmistakable.** Dry-run rows carry a striped background
and every suggestion originating from one carries a `dry run` chip. A buyer acting
on a dry-run suggestion believing a PO exists is the failure mode.

---

### J9 — Promotions and seasonal uplift *(S-21, S-22)*

**Persona:** Category manager. **Frequency:** weekly to monthly.

Calendar-first, because overlap is the failure mode and a list hides it:

```
┌─ Demand Overrides ─────────────────── August 2026 ──────── [ Calendar │ List ]┐
│   Mon    Tue    Wed    Thu    Fri    Sat    Sun                              │
│    4      5      6      7      8      9     10                               │
│  ┌──────────────────────────────────────┐                                    │
│  │ Independence Day — Snacks ×1.8       │  11 items · all stores             │
│  └──────────────────────────────────────┘                                    │
│   11     12     13     14     15     16     17                               │
│  ┌───────────────────────────────────────────────┐                           │
│  │ Rakhi — Sweets ×2.5                           │  6 items · 4 stores       │
│  └───────────────────────────────────────────────┘                           │
│         ┌────────────────────────────┐                                       │
│         │ ⚠ Store promo — Sweets ×1.4│  overlaps Rakhi on 3 items            │
│         └────────────────────────────┘                                       │
│                                                                              │
│  ⚠ 3 items have two overlapping overrides on 12–14 Aug. Multipliers          │
│    compound: ×2.5 × ×1.4 = ×3.5.                       [ Review → ]          │
└──────────────────────────────────────────────────────────────────────────────┘
```

**Overlap detection is the feature.** Two well-meaning overrides on the same item
silently multiply, and 3.5× a fast mover is a warehouse full of sweets after Rakhi.
Detect at save time and at view time; never block — overlap is sometimes intended —
but always state the compounded result in the language of the outcome.

**The editor states the boundary the FRD draws** (PA-5): overrides apply to the
projection, never to the historical window. Wording on the screen: *"This changes
what we expect, not what we recorded. Past promotions still sit in the averaging
window — exclude those days on the item's Demand tab if they are distorting the
rate."* Without that sentence someone will create a backdated override to "fix"
history and quietly corrupt the demand signal.

Preview before save: *"Aashirvaad Atta: 118/day → 295/day for 12–14 Aug. Expected
extra demand 531 units. Two suggestions would change."*

---

### J10 — Demand health *(S-24 — suggested addition)*

**Persona:** Planner, category manager. **Frequency:** weekly.

Not in the FRD. Proposed because **the FRD's own biggest risk has no surface**:
*"Consumption data is not available at go-live. The whole model rests on sales, and
POS integration is outside this FRD's control."* PA-1 requires the degraded source
to be visible on every suggestion it influences — that is a per-line chip. Nobody
can answer *"how much of my catalog is running on a weak signal?"* by reading
chips one at a time.

```
┌─ Demand Health ────────────────── 🏭 Nashik DC ▾ ────────────────────────────┐
│                                                                              │
│  Signal quality across 214 items                                             │
│    ● POS            138 items  ████████████▌       64%                       │
│    ◐ Dispatch        52 items  ████▊               24%                       │
│    ○ Indent only     19 items  █▊                   9%                       │
│    ✕ No history       5 items  ▌                    2%                       │
│                                                                              │
│  ⓘ 36% of the catalog is replenished from a fallback signal. Those lines     │
│    are flagged on every suggestion; this is where POS onboarding pays off.   │
│                                                                              │
│  Item              Signal   Sample   Excluded  Rate/day  σ_d   Trend         │
│  Aashirvaad Atta   ● POS     28d       3d       118.4   22.1   ▁▂▃▅▆▅▄       │
│  Samosa (fresh)    ◐ Disp    28d       0d        84.0   31.6   ▂▅▃▆▂▇▃       │
│  Haldiram Bhujia   ○ Indent  21d       0d        12.1    8.4   ▃▃▂▄▃▂▃  ⚠    │
│  Tata Salt 1kg     ✕ none     4d       0d          —      —    —        ⚠    │
│    └ Below the 14-day minimum. Falling back to the category rate and         │
│      flagging insufficient_history on every suggestion.                      │
└──────────────────────────────────────────────────────────────────────────────┘
```

This screen also **answers FRD open question 1 by measurement rather than by
asking** — how many stores have POS, at what coverage. It is a worklist for the
integration team, not an analytics view.

---

### J11 — Receive goods against a PO *(S-25, S-26)*

**Persona:** Goods-in clerk. **Frequency:** several times daily. **Phase:** 0 — first thing built.

**Two things make this the most important screen in Phase 0.** First, a defect the
spec audit found: `record-delivery` never posted to the stock ledger, so warehouse
on-hand has never reflected a vendor receipt. Second, receipt timestamps are the
*only* source of lead-time observations, and that history **cannot be back-filled**.
Every day without this screen is a day of vendor-reliability data permanently lost.

```
┌─ Receive against PO-2026-0412 ───────────────────────────────────────────────┐
│  Sharma Distributors · submitted 02 Aug · expected 10 Aug · Nashik DC        │
│  Delivery note [ DN-88213     ]   Received on [ 10 Aug 2026 ] [ 14:20 ]      │
│  ⓘ The date goods physically arrived — not today's date. This timestamp      │
│    becomes a lead-time observation.                                          │
│                                                                              │
│  ┌──────────────────────────────────────────────────────────────────────────┐│
│  │ Aashirvaad Atta 5kg                                Ordered 2,016         ││
│  │   Received  [ 2,016 ]   Rejected [    0 ]   → to stock 2,016             ││
│  │   Batch     [ B-2608-A ]   Expiry [ 08 Feb 2027 ]                        ││
│  │   ✓ 182 days remaining · minimum on receipt is 30 · accepted             ││
│  ├──────────────────────────────────────────────────────────────────────────┤│
│  │ Samosa (fresh)                                     Ordered   300         ││
│  │   Received  [   300 ]   Rejected [   40 ]   → to stock   260             ││
│  │   Rejection reason * [ Crushed in transit          ▾ ]                   ││
│  │   Batch     [ S-1008   ]   Expiry [ 13 Aug 2026 ]                        ││
│  │   ⚠ 3 days remaining · minimum on receipt is 5                           ││
│  │      [ Accept short-dated ]  [ Reject whole line ]   reason required      ││
│  ├──────────────────────────────────────────────────────────────────────────┤│
│  │ Amul Butter 500g                                   Ordered   480         ││
│  │   Received  [   360 ]   Rejected [    0 ]   → to stock   360             ││
│  │   ⚠ Short by 120. Variance reason * [ Vendor short-shipped   ▾ ]         ││
│  │   ( ) Close the line short   (•) Keep open for the balance               ││
│  └──────────────────────────────────────────────────────────────────────────┘│
│                                                                              │
│  ⓘ Only received minus rejected reaches stock: 2,636 of 2,796 counted.       │
│    Rejected stock never enters on-hand — there is no quarantine to clear.    │
│                                                                              │
│                                        [ Cancel ]  [ Record receipt ]        │
└──────────────────────────────────────────────────────────────────────────────┘
```

**Design rules**

1. **Received date defaults to now but is editable, and says why it matters.**
   Backdated capture is normal in this domain; a receipt entered three days late
   with today's date inflates that vendor's measured lead time by three days,
   permanently, in a table nobody re-reads.
2. **`received − rejected → to stock` computes live per line.** The spec's key
   semantic — only the net posts to the ledger — should be visible arithmetic, not
   a footnote. This is also what makes `quarantined` structurally zero.
3. **Rejection reason is mandatory when `quantity_rejected > 0`**, enforced in the
   UI before the request (the same discipline F4.2 acceptance #4 applied to GRN
   variance).
4. **Expiry is checked against `min_residual_shelf_life_days` at entry.** Accepting
   short-dated stock is a decision with a cost; the screen surfaces it at the dock,
   where it can still be refused, rather than in a wastage report next week.
5. **Partial receipt asks one question — close short or keep open** — because that
   choice determines `on_order`, which determines whether the engine reorders. Left
   implicit, it becomes a phantom on-order position that suppresses replenishment.
6. On save, a quiet confirmation of what it produced: *"Stock updated · ledger
   posted · lead-time observation recorded: 8 days."* The clerk should see that
   their counting fed the engine. That is how the data-quality loop gets closed
   socially as well as technically.

---

### J12 — Earning autonomy *(S-23, S-33)*

**Persona:** Replenishment admin. **Frequency:** once per vendor, then rarely.
**Phase:** 2 gate → 4.

**S-23, dry-run comparison.** The FRD is unambiguous: *"Phase 2 must run dry
against production data for at least one full replenishment cycle before Phase 3
goes live. The comparison of what it would have ordered against what buyers
actually ordered is the only credible pre-launch validation."* That comparison has
no screen. Without one it happens in a spreadsheet, or not at all.

```
┌─ Dry-run comparison ─────── 01 Jul – 31 Jul 2026 · Nashik DC ────────────────┐
│  What the engine would have ordered vs what buyers actually ordered          │
│                                                                              │
│  Coverage    Engine proposed 284 lines · buyers raised 261 · overlap 218     │
│                                                                              │
│  ┌───────────────────────────┬─────────────────────────────────────────────┐ │
│  │ Agreed within 10%     142 │ The engine is reproducing buyer judgement   │ │
│  │ Engine ordered more    58 │ mostly perishables — check shelf-life caps  │ │
│  │ Engine ordered less    18 │ check MOQ handling                          │ │
│  │ Engine only            66 │ ← would have prevented 9 actual stockouts   │ │
│  │ Buyer only             43 │ ← opportunistic buys the engine cannot see  │ │
│  └───────────────────────────┴─────────────────────────────────────────────┘ │
│                                                                              │
│  ⓘ "Engine only" is the value case. "Buyer only" is the reason manual POs    │
│    stay — an engine that can only be obeyed or switched off will be          │
│    switched off.                                                             │
│                                        [ Export ]  [ Open a line's basis ]   │
└──────────────────────────────────────────────────────────────────────────────┘
```

**S-33, autonomy governance.** PA-20: level 2 is earned from a measured trial, not
granted at configuration time. The UI must make the evidence a precondition, not
a suggestion:

```
┌─ Autonomy ───────────────────────────────────────────────────────────────────┐
│  Vendor                 Level        Trial evidence                          │
│  Sharma Distributors    1 auto-draft 94% accepted unedited · 62 days         │
│                                      ✓ eligible for level 2   [ Promote ]    │
│  Nashik Wholesale Co    1 auto-draft 71% accepted unedited · 40 days         │
│                                      ✕ needs ≥90% over ≥60 days              │
│  Nashik Fresh Foods     0 suggest    no trial started         [ Start ]      │
│                                                                              │
│  ⓘ Promotion requires vendor:set_autonomy — separate from routine rule       │
│    editing, because level 2 spends money without a human in the loop.        │
└──────────────────────────────────────────────────────────────────────────────┘
```

Promotion opens a confirmation stating in plain terms what changes: *"POs to
Sharma Distributors will be submitted automatically when no exception fires.
Value ceiling ₹2,00,000 per PO still applies. Reversible at any time."*

---

### J13 — Guardrails: budget and capacity *(S-31, S-32)*

**Persona:** Finance controller, warehouse manager. **Frequency:** monthly.

Both feed the constraint pipeline (steps 3 and 6) and both are invisible until
they bite. Design both to state their effect as they are set:

```
┌─ Budget period — Nashik DC — August 2026 ────────────────────────────────────┐
│  Ceiling  [ ₹ 18,00,000 ]                                                    │
│  Committed  ₹4,20,000   Consumed  ₹2,80,000   Remaining  ₹11,00,000          │
│  ████████▌░░░░░░░░░░░░░░░░░░░░  39%                                          │
│                                                                              │
│  ⓘ When a run would breach the ceiling, lines are trimmed lowest-priority    │
│    first — by days of cover descending — and flagged `budget_trimmed` for    │
│    approval. Nothing is silently dropped.                                    │
└──────────────────────────────────────────────────────────────────────────────┘

┌─ Storage capacity — Nashik DC ───────────────────────────────────────────────┐
│  Class      Capacity   Projected on delivery date   Headroom                 │
│  Ambient    1,200 m³   ████████████▌ 71%             348 m³                  │
│  Chilled      180 m³   ██████████████████▌ 96%         7 m³  ⚠               │
│  Frozen        90 m³   — no cap set —                        ⚠ uncapped      │
│    └ Without a cap the engine cannot trim an oversized order  [ Set ]        │
└──────────────────────────────────────────────────────────────────────────────┘
```

Capacity is checked against **projected occupancy on the delivery date**, not
today's. Label it that way; "current utilisation" would be a different and less
useful number.

---

## 6. Cross-cutting UX rules

These are binding on every screen above.

### 6.1 Explainability — one click, always (PA-28)

Every computed quantity, date or verdict has a reachable basis within one
interaction. A quantity without a reachable explanation is a **defect**, not a
display choice. In practice: the number is clickable, or the row opens a drawer,
or a ⓘ sits beside it. Never a bare number.

### 6.2 Money is absent, not blank (SC-2)

Use `SecureField` / `FieldGuard` throughout. A principal without
`vendor_item.view_financials` sees no price column, no cost row, no PO value, no
budget figure — the element is not rendered. **A blank cell reads as missing data;
an absent column reads as withheld data**, and the difference determines whether
someone files a bug.

Where a whole section would be empty (the Commercial group in S-09, the budget
tile in J13) the section is omitted, not shown empty.

### 6.3 Permission gating

- `ModuleGate resource="…"` wraps every page's default export, named `XPageGated`.
- `PermissionGate` on every action button. F5.1 adds three distinct grants that
  must not be conflated in the UI:

| Grant | Shows | Never shows |
| --- | --- | --- |
| `reorder_rule:read` | Suggestions, runs, rules, basis drawers | Any action |
| `purchase_order:create` | Create draft PO, Adjust & create | Approve |
| `approve_exception` | Approve, Reject on S-18 | Edit quantity |
| `purchase_order:update` | Edit quantity | Approve |
| `vendor:set_autonomy` | Level 2 promotion | — |
| `receive_delivery` | Receive drawer | Submit PO |

**Missing permission hides the control; it never disables it.** A disabled button
with a tooltip teaches users to ask for access they may not need. The exception is
the "All warehouses" scope case (§3.2), where the control is disabled *with a
stated reason* because the block is contextual, not permanent.

### 6.4 Exception chip taxonomy

One vocabulary everywhere — worklist, drawer, exception queue, PO detail. Tone
distinguishes *blocked* (engine did nothing, human must decide) from *review*
(engine acted, human should look) from *informational*.

| Code | Chip | Colour | Tone | One-line meaning |
| --- | --- | --- | --- | --- |
| `order_overdue` | `overdue` | red | urgent | Should already have been ordered |
| `moq_exceeds_shelf_life` | `MOQ vs shelf life` | red | blocked | Ordered nothing — sourcing decision needed |
| `moq_exceeds_capacity` | `MOQ vs capacity` | red | blocked | Ordered nothing — will not fit |
| `max_below_reorder_point` | `cap below trigger` | red | blocked | Configuration error — cannot ever fill |
| `no_vendor` | `no vendor` | red | blocked | Nothing to source from |
| `value_threshold` | `over ceiling` | blue | approval | Above the auto-approval value |
| `price_deviation` | `price off contract` | amber | review | Check the contract |
| `quantity_anomaly` | `unusual quantity` | amber | review | Far above the trailing median |
| `budget_trimmed` | `trimmed` | amber | review | Reduced to fit the ceiling |
| `vendor_on_hold` | `vendor on hold` | amber | review | Procurement flagged the vendor |
| `capacity_capped` | `capped` | amber | review | Trimmed to fit storage |
| `new_vendor_item` | `first buy` | blue | info | First order on this pairing |
| `insufficient_history` | `thin history` | orange | info | Sample below minimum |
| `lead_time_unproven` | `lead time unproven` | orange | info | Under 5 observations |

Colour is never the only carrier — every chip has a label, and every chip has a
tooltip giving cause and the engine's response. Reuse the `statusMeta` pattern
already in `reorder-suggestions/page.tsx`, extended.

### 6.5 Numbers and dates

- Quantities: `tabular-nums`, thousands separators, integers where the item is
  integral. Rates to one decimal (`118.4/day`). Never a bare float.
- Money: minor units internally, locale-formatted with symbol on display, and
  behind `SecureField`.
- **Spread is always `± n days` with "spread" in the label — never "variance".**
  See J5 note 2.
- Dates: relative inside 7 days ("in 4 days", "10 days overdue"), absolute beyond,
  with the absolute date in the tooltip always. `occurred_at` is business time and
  must be labelled as the business event ("Received on"), never "Created".

### 6.6 Empty, degraded and error states

Every list needs four states, and for this feature the degraded ones carry the
most weight.

| State | Rule |
| --- | --- |
| **Loading** | Skeleton rows, never a spinner over a blank page — the table shape is information |
| **Empty (nothing configured)** | Explain the consequence and offer the action. "No replenishment rules for Nashik DC. Items without a rule are never evaluated. **[ Create a rule ]**" |
| **Empty (nothing to do)** | Positive and specific: "Nothing needs ordering. Last run 03:00, 214 items evaluated." Not a shrug illustration |
| **Degraded** | The screen renders with a banner naming what is missing and what it changes. A suggestions screen with no demand data must say so, not show zeroes |
| **Error** | Message + Retry, matching the shipped pattern in `reorder-suggestions/page.tsx` |
| **No permission** | `ModuleGate` handles the page; sub-sections omit rather than empty |

**The degraded state is the one that gets skipped and the one that matters most
here.** An engine reading a stale or partial `item_daily_demand` produces confident
wrong numbers. If the last successful demand build is older than the averaging
window, every screen consuming it shows a banner.

### 6.7 Tables

Follow F4.2's conventions exactly — the forked `DataTable` + `useDataTable` +
`createDataTableColumnHelper`, `DataTable.Toolbar` with `filterDefinitions` and
`searchField`, `applyTableFilters` for client-side work, `savedViewsKey` on every
list. Do **not** use `src/admin/components/table/`.

Server-side paging for unbounded lists only: `/stock-movements`, `/purchase-receipts`,
`/replenishment/runs`. Everything else pages client-side over a fetched page.

### 6.8 Notifications (Novu) — the touchpoints

The notification module is live and event-driven; these events are worth wiring,
each with an entry in `src/lib/notification-permission-map.ts` so recipient
filtering stays Cerbos-first:

| Event | Who | Why it cannot wait for someone to open a screen |
| --- | --- | --- |
| `replenishment.order_overdue` | Buyers on that warehouse | The line is already late; a day matters |
| `replenishment.exception_raised` | Buyers, approvers | Blocked lines order nothing until someone decides |
| `replenishment.run_failed` | Replenishment admin | A silent failed run reads as "nothing to order" |
| `replenishment.automation_suppressed` | Admin, buyers | The kill switch is on and everyone should know |
| `replenishment.budget_exhausted` | Finance, warehouse manager | Further lines are being trimmed |
| `vendor.autonomy_promoted` | Procurement, admin | Money now moves without a human |

Deep links land on the scoped screen with the row pre-opened.

### 6.9 Responsiveness and accessibility

- Desktop-first; the buyer works on a laptop. Tables degrade to card lists below
  1024px so a manager can triage on a tablet. **The receive drawer (S-26) must work
  on a tablet** — it is used at a loading dock.
- Every chip has a text label; colour never carries meaning alone.
- Every numeric input has a visible unit suffix. The `service_level_percent` field
  and the lead-time spread field are the two where a wrong unit silently produces a
  plausible, wrong buffer.
- Drawers trap focus and return it; tables are keyboard-navigable; live regions
  announce run status changes.

---

## 7. Delivery phasing — UI mapped to F5.1's phases

The engine phases are fixed by the FRD. This maps screens onto them so no phase
ships a capability nobody can reach.

| Phase | Engine delivers | Screens that must ship with it | Size |
| --- | --- | --- | --- |
| **0** | Ledger posting on delivery, delivery extensions, lead-time observations, `item_profile`, vendor/vendor_item columns | **S-25, S-26** (receive — the history cannot be back-filled) · **S-05, S-06, S-07** (catalog, to enter `item_profile`) · **S-11** (vendor terms + calendar) · **S-08, S-09** (sourcing + lead-time override) · **S-01, S-02, S-03** (locations) · **S-34** (user↔location) | **L** |
| **1** | Demand interface, `item_daily_demand`, stockout exclusion, overrides | **S-21, S-22** (overrides) · **S-24** (demand health) · **S-03** *Served stores* tab · **S-04** (network) | M |
| **2** | Engine, projection, constraint pipeline, `decision_basis`. **Dry run only** | **S-14, S-15** extended · **S-16, S-17** (runs) · **S-19, S-20** (rules, incl. the "Maximum" rename) · **S-23** (dry-run comparison) · **S-31** (capacity) | L |
| **3** | PO generation at autonomy 0–1, exception routing, kill switch | **S-18** (exceptions) · **S-27, S-28** (PO origin + approval) · **S-30** (parameters + kill switch) · **S-32** (budgets) | M |
| **4** | Vendor performance, reliability-driven selection, autonomy 2 | **S-12** (performance) · **S-13** (observations) · **S-33** (autonomy governance) | M |

**Phase 0 is the largest UI phase and that is correct.** It is almost entirely
masters — the screens F4.2 Phase 3 never built — and without them the engine's
inputs cannot be entered by a human at all. Attempting Phase 2 before Phase 0's
screens exist means demoing an engine configured by SQL.

**Stop-anywhere property holds for the UI too.** After Phase 0 the warehouse can be
configured and receipts recorded through the dashboard — valuable even if nothing
further ships, and it is the phase that starts accumulating history that cannot be
recovered later. After Phase 1 demand quality is visible. After Phase 2 the engine
is inspectable without risk. After Phase 3 the buyer's morning changes.

---

## 8. What this document deliberately does not design

| Not designed | Why |
| --- | --- |
| Store-facing or mobile app | Admin dashboard only. The store clerk's phone is a separate product question (F4.2 held this) |
| KPI dashboards, charts, trend analytics | D&R's remit. Suggestions are a worklist; the sparkline on S-24 is a data-quality signal, not a chart |
| Redesign of existing PO, vendor, contract screens | Extensions only: origin filter, approval action, three vendor tabs |
| Manual PO creation flow | Exists, retained unchanged, stamped `origin = manual`. The engine never gates it |
| Route planning, load building, delivery scheduling | Separate feature |
| Multi-echelon / inter-warehouse transfer UI | Explicitly out of scope; the UI must not imply it exists |
| Bulk import of masters | Import concern. **But see open question 3** |
| Forecast visualisation | F5.2 |

---

## 9. Open design questions

| # | Question | Why it blocks design | Needed by |
| --- | --- | --- | --- |
| 1 | Does the fork's sidebar render sub-headers within a category? | Decides whether §3.1's three groups ship as designed or as a flat ordered list | Phase 0 |
| 2 | Do we un-hide Medusa's product screens for advanced item editing, or is the Cortex catalog (S-05…S-07) the only surface? | If both exist, two answers to "where do I edit an item". Recommendation: **Cortex catalog only**, with a "View in Medusa" escape hatch behind super-admin | Phase 0 |
| 3 | Go-live catalog size — 200 items or 5,000? | Under ~300, S-06 one at a time is fine. Above that, the absence of import makes Phase 0 unshippable and a paste-a-CSV drawer becomes mandatory scope | Phase 0 |
| 4 | Is the buyer ever responsible for more than one warehouse at once? | Decides whether "All warehouses" is a genuine working mode needing cross-site sort/group, or a rollup glance as designed | Phase 1 |
| 5 | Who owns the auto-approval value ceiling — finance or warehouse ops? (FRD open question 2) | Decides whether S-32 lives under Settings or under the location detail, and who is gated out of it | Phase 3 |
| 6 | Are vendor order calendars contractual or informal? (FRD open question 3) | If informal, S-11 needs an "estimated from order history — confirm?" state rather than a plain weekday toggle | Phase 2 |
| 7 | Should overriding a shelf-life cap (S-18) be a permission, or a reason-and-proceed? | Currently designed as reason-and-proceed. A permission is defensible; it also stalls the queue when the one holder is away | Phase 3 |

---

## 10. Acceptance — how to tell this design was implemented

Design-level acceptance, complementing the FRD's functional list.

1. A user with two assigned warehouses sets the scope once and it holds across
   suggestions, exceptions, runs, rules and receipts; the URL reflects it.
2. A warehouse can be created, given served stores, capacity and users, and
   activated, entirely through the dashboard, with no SQL and no API client.
3. A product can be registered — identity, storage class, shelf life, service
   level — and mapped to two vendors with **different lead times**, one preferred,
   through the dashboard. (This is F4.1 acceptance #2, which has never been
   completable in a browser.)
4. From a warehouse, a user can see every store it serves and each store's demand
   signal rank; from the network screen, every store served by no warehouse.
5. Entering `0.95` in the service-level field is rejected with a message naming the
   correct form; the field shows `%` at all times.
6. A vendor's contracted and observed lead times are shown side by side and are
   never merged into one figure; the observed figure is read-only and links to its
   observations; under 5 observations it renders amber with the consequence stated.
7. Every generated line renders inputs, intermediates, the **ordered** constraint
   trail with before→after per step, demand source and sample size, and the vendors
   considered and rejected — within one click of the list.
8. Steps in the constraint trail that changed nothing are still shown.
9. A principal without `vendor_item.view_financials` sees no price, cost, PO value
   or budget figure anywhere; the columns and sections are **absent**, not blank.
10. A principal with `approve_exception` and without `purchase_order:update` sees
    Approve and Reject and no Edit control at all — not a disabled one.
11. A blocking exception (`moq_exceeds_shelf_life`) cannot be cleared by bulk
    selection and requires a typed reason.
12. The kill switch is reachable in one click from the runs screen, requires a
    reason, and a suppressed run appears in history with that reason.
13. Dry-run output is visually distinguishable from live output on every surface
    that shows it.
14. Receiving records date, batch, expiry, rejection and variance; the screen shows
    `received − rejected → to stock` live; and confirms the lead-time observation it
    produced.
15. A short-dated receipt below `min_residual_shelf_life_days` warns at the dock and
    requires an explicit accept.
16. Two overlapping demand overrides on one item surface the compounded multiplier
    before save.
17. Every screen has a designed empty state that names the consequence of the
    emptiness and offers the action that resolves it.
