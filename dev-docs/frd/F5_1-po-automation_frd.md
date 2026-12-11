# F5.1: POM — PO Automation (Warehouse Replenishment)

## What

Replace *reliance on* manual, after-the-fact purchase ordering at the warehouse
with a continuous replenishment engine that:

- projects each item's stock position forward day by day,
- predicts the date it runs out,
- and raises the purchase order early enough that the vendor can deliver before
  that date — sized to vendor constraints, capped by shelf life, capacity and
  budget, and explainable line by line.

**Manual PO creation stays.** Automation is an additional path to a purchase
order, never the only one. A buyer must be able to raise a PO from scratch at any
time — a one-off, a new line, an opportunistic buy, a vendor conversation the
system knows nothing about, or simply because they disagree with the engine.
Manual POs are raised through POM's existing screens, unchanged, and are stamped
`origin = manual` so the two paths can be told apart in reporting without either
being privileged. They post to the same ledger and generate the same lead-time
observations, so a manually bought item still teaches the engine. An engine that
can only be obeyed or switched off entirely will be switched off.

F4.1 shipped the data spine this runs on (indents, GRNs, stock ledger, reorder
rules, reorder suggestions, locations, item↔vendor sourcing). F4.2 makes it
clickable. **This FRD is the first one that adds real decision logic.**

The existing `reorder_suggestion` engine is a threshold check: it compares
available stock to a static reorder point on a rule row. That is a useful
placeholder and it is not replenishment. It has no notion of when the vendor can
deliver, no notion of order calendars, no notion of what is already on order, and
no notion of an item that spoils. This FRD replaces the calculation behind that
screen and keeps the screen.

**This FRD does not forecast demand.** It consumes a daily demand rate through a
narrow interface (§Demand interface). Today that interface is backed by a trailing
average of actual consumption. F5.2 will back it with a forecast. That swap must
not be a rewrite, which is why the interface is specified here rather than
inferred later.

## Why

**The order is raised after the stockout, not before it.** Today a PO is written
when someone notices an empty rack. Vendor lead time then runs *from* that moment,
so the outage lasts at least as long as the vendor takes. Every day of that gap is
a store that indents and gets nothing.

**The warehouse orders against store orders, not store sales.** Indent quantity is
what a store manager asked for, which is itself a guess, often anchored on what
they got last time. Ordering against it compounds each store's error into the
warehouse's error and, worse, makes suppressed demand invisible: a store that
stopped indenting because it never got the item reads as an item with no demand.
The consumption signal has to come from sales.

**Averages hide the risk that actually causes stockouts.** A vendor whose lead time
is "7 days" but ranges 5–14 will stock you out repeatedly if you buffer for 7. The
buffer has to be sized on the *variability* of both demand and lead time, not on
their means — otherwise the safety stock is a number with no defensible basis.

**A number nobody can interrogate does not get actioned.** F4.2 established this
for suggestions (FR-28) and it applies with more force to an order the system
raised on its own. A buyer who cannot see why the quantity is 480 and not 300 will
either rubber-stamp everything or override everything, and both defeat the point.

**Scope discipline.** This is the replenishment decision and the documents it
produces. It is not a forecasting system, not a vendor-negotiation system, and not
a redesign of POM's existing PO screens. It is phased so it can be stopped after
any phase with something defensible in production.

---

## Terminology — and one collision that must be settled first

The source requirements and the F4.1 codebase use **GRN** for two different
movements. This is not a naming preference; the two documents have different
counterparties, different legal weight, and drive different downstream logic.

| Document | Direction | Meaning here | Drives |
| --- | --- | --- | --- |
| **Indent** | Store → Warehouse | Store's request for stock | Warehouse demand, allocation |
| **GRN** (F4.1 usage) | Warehouse → Store | Dispatch note + store's receipt against it | Store stock, indent fulfilment |
| **PO** | Warehouse → Vendor | Purchase commitment | On-order position, spend |
| **Purchase Receipt (new)** | Vendor → Warehouse | Warehouse's receipt against a PO | Warehouse stock, **lead-time actuals**, vendor reliability |

**Decision: introduce `purchase_receipt` as a distinct document rather than
overloading `grn` with a `source_type` flag.** Overloading looks cheaper and is
not: `grn` today has a mandatory `indent_id`, a store-scoped Cerbos policy, and a
variance-reason rule written for the store case (FR-16). A vendor receipt has a
`purchase_order_id`, a warehouse-scoped policy, and a variance that means a short
shipment rather than a picking error. Every consumer would have to branch on the
flag anyway. Two tables, one shared ledger-posting service.

The requirements note *"GRN will tell you when the item needs to be sent a PO"* —
read literally that would mean the store dispatch triggers reordering. The
mechanism is one step removed and worth stating plainly: **every document posts to
the stock ledger, and the ledger is what the engine reads.** Dispatches out to
stores draw the position down, purchase receipts build it back up, and the engine
reacts to the position, never to a document type. This matters because it means
wastage and manual adjustments trigger replenishment too, which a document-driven
trigger would miss.

---

## Scope boundary

**In scope**

- Forward stock projection and depletion-date prediction per item per warehouse.
- Reorder point, safety stock and order quantity calculation, including
  lead-time and demand variability.
- Vendor selection where an item has more than one source.
- Vendor constraint application: MOQ, minimum order value, case/pallet rounding,
  order calendar.
- Shelf-life caps, warehouse capacity caps, budget ceilings.
- Vendor lead-time and reliability measurement from receipt history.
- Promotion and seasonal uplift overrides.
- Automatic PO generation with a configurable autonomy level (suggest → draft →
  submit), and exception routing to a human approver.
- `purchase_receipt` document and its ledger posting.
- Explanation payload persisted per generated line.
- Run scheduling, dry-run mode, run history.

**Out of scope**

| Item | Why |
| --- | --- |
| Statistical demand forecasting (seasonality decomposition, weather, local events) | F5.2. This FRD defines the interface it will plug into and ships a trailing-average implementation behind it |
| Store-level ordering / store reorder levels | F5.2's store side. This FRD replenishes the warehouse only |
| Warehouse → store allocation when stock is short | Allocation is a separate decision from procurement. Today's behaviour (approve a reduced quantity, FR-13) stands |
| Vendor price negotiation, RFQ, contract management | Existing POM concern; this FRD reads contract price, never sets it |
| Multi-echelon optimisation across warehouses | Single-warehouse replenishment first. Inter-warehouse transfers are not modelled |
| Changes to existing PO / vendor / contract screens beyond an origin filter and approval actions | F4.2 held this line; this does too |
| Building manual PO creation | It already exists and is retained as-is. This FRD only stamps `origin` on it and counts it in the on-order position — it never gates, blocks or routes a manual PO through the engine |
| Route planning, load building, delivery scheduling | Separate feature |
| Bulk import of masters | Import concern, not a screen |

---

## Demand interface

The single most important boundary in this document. Everything downstream depends
on one function, and only that function changes when forecasting lands.

```
getDemand(item_id, location_id, from_date, to_date)
  → { mean_daily_units, std_dev_daily_units, source, confidence, sample_days }
```

**Phase 1 implementation — trailing consumption.** Mean and standard deviation of
daily consumption over a configurable averaging window (default 28 days), computed
per item per *store*, then summed across the stores that warehouse serves.

**PA-1.** The demand signal is *consumption*, ranked by source, per item-store-day:

| Rank | Source | When used |
| --- | --- | --- |
| 1 | `pos_sale` — actual units sold at the store | Whenever POS data is available for that store-day |
| 2 | `grn_dispatch` — units the warehouse dispatched to the store | POS gap; a fallback, and recorded as such |
| 3 | `indent_requested` — what the store asked for | Only where the store has no POS integration at all |

Rank 3 is a knowingly poor signal and must be visible as such on every suggestion
it influences. It is included because some stores will go live before their POS
feed does, and an unlabelled degraded input is worse than a labelled one.

**PA-2.** Demand is aggregated to the warehouse by summing its served stores, not
by averaging them. An item that is fast in three stores and dead in seven is a
fast item at the warehouse.

**PA-3.** Days where a store was stocked out are excluded from the averaging
window for that store-item, and the exclusion is recorded. Otherwise a stockout
teaches the system that demand fell, which suppresses the next order, which
extends the stockout. This is the single most damaging feedback loop in the
system and it must be closed in Phase 1, not deferred.

**PA-4.** Where `sample_days` is below a configurable minimum (default 14), the
engine emits `insufficient_history` and falls back, in order, to: a category-level
rate for the item's class, then the manual rate on the replenishment rule. It never
silently treats sparse data as reliable.

**PA-5.** Demand overrides (promotions, seasonal events, known local events) apply
as a multiplier or absolute uplift over a date range, scoped to item and optionally
to a location set. Overrides apply to the *projection*, never to the historical
window — a past promotion inflates history and must be either excluded from
averaging or normalised, and this FRD excludes it.

---

## The calculation

Per `(item, warehouse, vendor)` candidate, per run. Every intermediate term below
is persisted; none is recomputed for display.

### 1. Inventory position

```
inventory_position = on_hand
                   + on_order            (POs issued, not yet received)
                   − committed           (approved indents not yet dispatched)
                   − quarantined         (received, failed QC, not sellable)
```

**PA-6.** `on_order` counts only PO lines in `submitted` or `partially_received`.
Draft POs are explicitly excluded — a draft is a proposal, and counting it as
supply is how an engine talks itself out of ordering something it never ordered.

**PA-7.** `committed` is subtracted. An approved indent is stock that has already
been promised to a store; treating it as available is the most common way a
replenishment engine reports healthy cover over an empty rack.

### 2. Protection period

```
protection_period P = lead_time_L + review_period_R + receiving_lag_T
```

- **L** — vendor lead time, PO submitted → goods available for dispatch. Measured
  per `(vendor, item)` where enough observations exist, else per vendor, else the
  contracted value on the vendor master.
- **R** — review period: the gap to the *next* order opportunity for this vendor,
  derived from the vendor order calendar. Not the run frequency. A vendor accepting
  orders Monday and Thursday has R of 3 or 4 depending on today, even if the engine
  runs hourly. Omitting R is the classic under-buffer: it silently assumes you can
  reorder tomorrow.
- **T** — receiving lag: dock to sellable (QC, putaway). Per warehouse, default 0.

### 3. Safety stock

**PA-8.** Safety stock accounts for variability in *both* demand and lead time:

```
σ_P = sqrt( P × σ_d²  +  d̄² × σ_L² )
SS  = z(service_level) × σ_P
```

where `d̄`, `σ_d` come from the demand interface and `σ_L` is the standard
deviation of observed lead times for that vendor-item. The second term is the one
that matters for unreliable vendors: at `d̄` = 100/day, a lead time wobbling by
±3 days is 300 units of exposure that a demand-only buffer never sees.

**PA-9.** Service level is set per item, defaulting by class, because the cost of
being wrong is asymmetric and item-specific. A lost sale on a high-margin
shelf-stable line costs more than the holding cost of covering it; a lost sale on a
samosa costs less than binning thirty of them.

| Class | Default service level | Rationale |
| --- | --- | --- |
| A — high value / high velocity | 98% | Lost sale is expensive; holding cost justified |
| B | 95% | Balanced |
| C — long tail | 90% | Cover cost exceeds lost-sale cost |
| Perishable, short shelf life | 90–93%, capped by §5 | Buffer converts directly into waste |

**PA-10.** Where `σ_L` is derived from fewer than a configurable minimum of
observations (default 5), it falls back to a category default and the suggestion
carries `lead_time_unproven`. Never assume a new vendor is punctual.

**PA-11.** Vendor reliability adjusts the buffer through **exactly one** channel.
Where `σ_L` is empirical, reliability is *already* in it, and adding a separate
reliability multiplier double-counts and inflates stock. The reliability score is
therefore used for (a) vendor *selection*, (b) a fill-rate adjustment to order
quantity (§4), and (c) applying a buffer uplift **only** when `σ_L` fell back to a
default under PA-10.

### 4. Reorder point, order quantity, and constraints

```
reorder_point ROP = d̄ × P + SS
order_up_to   S   = d̄ × (P + C) + SS       C = target cycle cover days, default 0
trigger           when inventory_position ≤ ROP
Q_raw             = S − inventory_position
```

**PA-12.** Constraints apply in a fixed, documented order, and each step records
what it changed. Order matters because the steps conflict, and an undocumented
order produces quantities nobody can reproduce.

| # | Step | Rule | On conflict |
| --- | --- | --- | --- |
| 1 | Fill-rate adjustment | Where a vendor historically short-ships, `Q ← Q / fill_rate`, capped at 1.25× | — |
| 2 | Shelf-life cap (perishables) | `Q ≤ d̄ × (shelf_life − L − T − min_residual_life_on_receipt)` | Hard cap |
| 3 | Warehouse capacity cap | Per storage class, against projected occupancy on the delivery date | Trim, flag `capacity_capped` |
| 4 | Case / pallet rounding | Round **up** to `case_pack`, then optionally to `pallet_size` if within a tolerance % | May breach 2 or 3 → step 7 |
| 5 | MOQ (line) and minimum order value (vendor) | Raise to meet, or defer the line to the next cycle if raising is uneconomic | May breach 2 or 3 → step 7 |
| 6 | Budget ceiling | Warehouse spend cap for the period | Trim lowest-priority lines first, by days-of-cover descending; flag `budget_trimmed` |
| 7 | Re-validation | Re-check 2 and 3 after 4–5 raised the quantity | Do **not** auto-order. Emit `moq_exceeds_shelf_life` / `moq_exceeds_capacity` for human decision |

**PA-13.** Step 7 exists because the alternative is an engine that quietly orders
four days of samosas with three days of shelf life to satisfy a case pack. When MOQ
and shelf life cannot both be honoured, that is a sourcing problem, and the correct
system behaviour is to surface it rather than to pick a side.

**PA-14.** Perishable and shelf-stable items differ in *parameters*, not in code
path — `C = 0`, tight service level, and the shelf-life cap for perishables; a
non-zero `C` and holding-cost-driven cycle cover for shelf-stable. A second code
path would double the surface to test for no behavioural gain.

### 5. Timing — when the PO is raised

**PA-15.** The engine projects `inventory_position` forward daily across a horizon
of `P + C + buffer`, applying scheduled receipts on their expected dates, known
demand overrides, and `d̄` elsewhere. It records:

- `projected_depletion_date` — first day the position falls below `SS`,
- `latest_safe_order_date` = `projected_depletion_date − P`,
- `recommended_order_date` = the last vendor order-calendar slot on or before
  `latest_safe_order_date`.

**PA-16.** Where `recommended_order_date` is already in the past, the line is
**late** — flagged `order_overdue` and raised at the top of the worklist with the
projected shortfall in units and days. This is the number the current process
cannot produce at all, and it is the one a buyer needs first thing in the morning.

### 6. Vendor selection

**PA-17.** Where an item has multiple active `vendor_item` rows, selection is
deterministic and in this order: `is_preferred` → highest reliability score →
lowest landed unit price → shortest lead time → lowest vendor id. Vendors on hold,
past contract expiry, or without a valid price are excluded with a reason. The
chosen vendor and the rejected alternatives with their reasons are both persisted —
a buyer overriding the choice needs to see what was considered.

**PA-18.** Lines for the same vendor and the same `recommended_order_date` are
consolidated into one PO, so minimum order value is assessed against the whole
basket rather than line by line.

---

## Autonomy and exceptions

F4.2's FR-30 holds that nothing is submitted without a human. PO Automation's
purpose is to loosen that — carefully, per vendor, and never by default.

**PA-19.** Autonomy is a per-vendor (optionally per-item-class) setting:

| Level | Behaviour | Intended use |
| --- | --- | --- |
| 0 — `suggest` | Suggestion only. No PO created | Default for every new vendor and item |
| 1 — `auto_draft` | PO created in `draft`, awaits human submit | Steady state for most vendors |
| 2 — `auto_submit` | PO submitted automatically **if** no exception fires | Proven vendors, stable items, after a measured trial |

**PA-20.** Level 2 requires a minimum trial: the vendor must have been at level 1
for a configurable period with an acceptance rate above threshold (default 90% of
auto-drafted lines submitted without quantity edit). Autonomy is earned from
evidence, not granted at configuration time.

**PA-21.** Any of the following forces a line or PO to human approval regardless of
level, with the code recorded:

| Code | Condition (all thresholds configurable) |
| --- | --- |
| `value_threshold` | PO value above the warehouse's auto-approval ceiling |
| `quantity_anomaly` | Line quantity > N× the trailing median for that item-vendor |
| `price_deviation` | Unit price differs from contract by more than X% |
| `new_vendor_item` | First order on this vendor-item pairing |
| `vendor_on_hold` | Vendor flagged by procurement |
| `insufficient_history` | Demand sample below minimum (PA-4) |
| `lead_time_unproven` | Lead-time observations below minimum (PA-10) |
| `moq_exceeds_shelf_life` / `moq_exceeds_capacity` | Step 7 conflict (PA-13) |
| `budget_trimmed` | Line reduced to fit the ceiling |
| `no_vendor` | No eligible source (retained from F4.1) |

**PA-22.** Approval is an act on the PO with an audit row: who, when, what they
changed. A PO edited before approval keeps both the engine's proposal and the human's
final quantity, because the delta between them is the only honest measure of whether
the engine is trusted.

**PA-23.** A kill switch disables auto-generation globally and per vendor, taking
effect on the next run without a deploy. Every automated ordering system needs one
before it needs anything else.

---

## Explainability

**PA-24.** Each generated suggestion and PO line persists an immutable
`decision_basis` snapshot at run time: every input (`d̄`, `σ_d`, `L`, `σ_L`, `R`,
`T`, `z`, on hand, on order, committed), every intermediate (`P`, `SS`, `ROP`, `S`,
`Q_raw`), the ordered constraint trail with the value before and after each step,
demand source and sample size, vendor alternatives considered, and the engine
version. Recomputing on display is not acceptable: inputs move daily, and a buyer
asked to explain last Tuesday's order needs last Tuesday's numbers.

**PA-25.** Runs are reproducible. Given the same `decision_basis` inputs, replaying
a run produces byte-identical output. This makes disputes resolvable and makes
engine changes reviewable against history.

---

## Data model

Additive. Nothing in F4.1's schema is dropped or repurposed.

### New tables

| Table | Purpose | Key fields |
| --- | --- | --- |
| `purchase_receipt` | Vendor → warehouse receipt against a PO | `purchase_order_id`, `vendor_id`, `location_id`, `receipt_date`, `status`, `received_by` |
| `purchase_receipt_line` | Per-item receipt with variance | `item_id`, `qty_ordered`, `qty_received`, `qty_rejected`, `rejection_reason`, `batch_no`, `expiry_date`, `unit_cost` |
| `item_daily_demand` | Materialised daily consumption per item-store | `item_id`, `location_id`, `date`, `units`, `source`, `was_stockout`, `excluded` |
| `demand_override` | Promotion / seasonal / event uplift | `item_id`, `location_scope`, `date_from`, `date_to`, `multiplier`, `absolute_delta`, `reason`, `created_by` |
| `replenishment_run` | Run header | `run_id`, `location_id`, `mode` (`live`/`dry_run`), `started_at`, `finished_at`, `engine_version`, `counts_by_status` |
| `vendor_lead_time_observation` | One row per PO submit → receipt | `vendor_id`, `item_id`, `po_id`, `submitted_at`, `first_receipt_at`, `full_receipt_at`, `lead_time_days` |
| `vendor_performance` | Rolling computed metrics | `vendor_id`, `window`, `on_time_rate`, `fill_rate`, `lead_time_mean`, `lead_time_stddev`, `reliability_score`, `computed_at` |
| `po_approval` | Approval audit | `po_id`, `exception_codes[]`, `approver_id`, `decision`, `qty_changes`, `decided_at` |
| `warehouse_capacity` | Caps per storage class | `location_id`, `storage_class`, `capacity_units`, `unit_of_measure` |
| `budget_period` | Spend ceiling and consumption | `location_id`, `period_start`, `period_end`, `cap_amount`, `committed_amount`, `consumed_amount` |

### Extensions to existing tables

| Table | Added | Why |
| --- | --- | --- |
| `vendor` | `lead_time_stddev_days`, `order_calendar` (weekday set / cron), `min_order_value`, `reliability_score`, `autonomy_level`, `status` (`active`/`hold`), `currency` | Constraints and selection inputs |
| `vendor_item` | `moq`, `case_pack_size`, `pallet_size`, `is_preferred`, `priority_rank`, `vendor_sku`, `unit_price`, `contract_id`, `lead_time_days_override` | Item-level sourcing constraints; per-pairing lead time beats vendor average |
| `item` | `is_perishable`, `shelf_life_days`, `min_residual_shelf_life_days`, `storage_class`, `volume_per_case`, `service_level_target`, `abc_class` | Shelf-life cap, capacity cap, service level |
| `reorder_rule` → `replenishment_rule` | `scope` (global/category/item/item-location), `averaging_window_days`, `review_period_override`, `target_cycle_cover_days`, `min_sample_days`, `manual_rop`, `manual_safety_stock`, `autonomy_level` | Parameters must be settable at a level above the item or nobody will maintain them |
| `reorder_suggestion` | `run_id`, `vendor_id`, `projected_depletion_date`, `latest_safe_order_date`, `recommended_order_date`, `protection_period_days`, `demand_during_protection`, `safety_stock`, `reorder_point`, `order_up_to`, `qty_raw`, `qty_final`, `constraint_trail` (jsonb), `exception_codes[]`, `decision_basis` (jsonb), `demand_source`, `sample_days` | PA-24 |
| `purchase_order` | `origin` (`manual`/`auto`), `run_id`, `expected_delivery_date`, `approval_state`, `proposed_qty_snapshot` | Traceability and PA-22 |

**PA-26.** `reorder_rule` is *renamed and extended*, not replaced. F4.2 ships a
management screen against it; a parallel table would leave two sources of truth for
the same parameter within one release.

**PA-27.** `item_daily_demand` is a materialised projection of the ledger, rebuildable
from source at any time. It exists for run performance, and no decision may depend on
it being the only copy.

---

## Screens

Deliberately thin. F4.2 builds the surfaces; this FRD mostly deepens two of them
and follows every convention that FRD established — forked `DataTable`,
`ModuleGate` on the page, `PermissionGate` on actions, `SecureField` on money.

| Route | Change |
| --- | --- |
| `/reorder-suggestions` | Extended, not replaced. New columns: depletion date, recommended order date, vendor, exception chips. The constraint trail renders in the detail expansion as an ordered list of what each step changed. `order_overdue` sorts to the top |
| `/replenishment/runs` | **New.** Run history, per-run counts by status, dry-run vs live, re-run and dry-run actions |
| `/replenishment/exceptions` | **New.** The approval worklist: lines held by PA-21, grouped by code, with approve / edit-quantity / reject |
| `/replenishment/rules` | F4.2's `/reorder-rules`, extended for the new parameters and scoping |
| `/demand-overrides` | **New.** Promotion and seasonal uplift calendar |
| `/purchase-receipts` | **New.** Vendor receipt list and detail; receive against PO with variance and expiry capture |
| `/purchase-orders` | Existing. Adds an `origin` filter and the approval action. No redesign |
| `/vendors/[id]` | Existing. Adds a performance panel: lead time mean and spread, on-time rate, fill rate, autonomy level |

**PA-28.** Every screen showing a computed quantity shows its basis within one
click. A quantity without a reachable explanation is a defect, not a display choice.

### Access control

| Ref | Rule |
| --- | --- |
| PA-SC-1 | Suggestions and runs are scoped to the warehouses a principal is assigned to, via the `UserLocation` mechanism F4.2 makes configurable |
| PA-SC-2 | `unit_price`, `unit_cost`, budget figures and PO value are absent — not blank — for principals without `vendor_item.view_financials` (extends F4.1 SC-2) |
| PA-SC-3 | Approving an exception is a distinct permission from creating or editing a PO. The engine proposes, a different grant disposes |
| PA-SC-4 | Setting a vendor to autonomy level 2 requires an admin-level permission, separate from routine rule editing |
| PA-SC-5 | Receiving against a PO is separately grantable from submitting one — the same segregation F4.1 applied to dispatch and receive (SC-5), for the same reason |

---

## Technical approach

**Scheduling.** A per-warehouse job, default nightly, plus on-demand and dry-run
triggers. Not event-driven per ledger movement: at this volume a movement-triggered
recompute is thousands of redundant runs a day, and same-day reaction adds nothing
when the binding constraint is a vendor order calendar measured in days.

**Idempotency.** A run is keyed on `(location_id, run_date)`. Re-running replaces
that run's open suggestions and never creates a second PO for a vendor slot that
already has an unsubmitted auto-PO — it amends the existing draft. Duplicate POs are
the failure mode that ends trust in automation on day one, so this is enforced by a
unique constraint, not by application logic alone.

**Performance.** Batch-load masters, demand and positions per run; no per-item
queries. Target: 10,000 item-vendor candidates within 5 minutes.

**Configuration.** Every threshold in this document is a stored parameter with a
documented default, resolvable at item → category → global. None is a constant in
code.

**Numeric handling.** Quantities in base units as integers where the item is
integral; money in minor units. Rounding is explicit at each constraint step and
recorded.

**Testing.** Golden-file tests over seeded scenarios — fast mover with a reliable
vendor, fast mover with an erratic one, perishable where MOQ exceeds shelf life,
budget-constrained run, item with no vendor, item with a stockout in its history
window. Each asserts the full `decision_basis`, not just the final quantity.

---

## Risks

| Risk | Mitigation |
| --- | --- |
| **Consumption data is not available at go-live.** The whole model rests on sales, and POS integration is outside this FRD's control | The demand interface ranks sources explicitly (PA-1) and degrades to dispatch quantity with the source labelled on every affected suggestion. Level 0 autonomy is the default, so a weak signal produces a suggestion a human sees, not an order |
| **The stockout feedback loop.** Excluded-day handling is easy to defer and it silently suppresses reordering for exactly the items that stocked out | PA-3 is Phase 1 scope, not Phase 3. Tested by a golden-file scenario |
| **Over-ordering on first live run.** A cold start with default `σ_L` and conservative service levels can buy months of stock in one night | Phase 2 runs dry-run only for a full cycle; the first live phase is capped by a per-run value ceiling and budget period; kill switch (PA-23) exists before the first live run |
| **Double-counted safety buffers.** Empirical `σ_L` plus a reliability multiplier inflates stock and nobody notices because it only ever errs upward | PA-11 fixes reliability to one channel; the golden-file tests assert `SS` against hand-computed values |
| **Draft POs counted as supply.** An easy and near-invisible bug that stops the engine reordering | PA-6 is explicit and is asserted in tests |
| **Terminology collision on GRN.** Two documents, one word, two policies | Settled up front in §Terminology; `purchase_receipt` is a separate table with its own policy |
| **Scope creep into forecasting.** Every discussion of demand pulls toward seasonality and weather | The demand interface is a hard boundary. Anything richer than mean and standard deviation belongs to F5.2 |
| **Parameter sprawl.** Twenty configurable thresholds nobody maintains | Defaults resolve up the hierarchy; the rules screen shows the effective value and where it came from |

---

## Sequencing

| Phase | Delivers | Rough size |
| --- | --- | --- |
| **0** | `purchase_receipt` + lines, ledger posting, lead-time observation capture, vendor/item/vendor_item schema extensions | M |
| **1** | Demand interface with trailing-average implementation, `item_daily_demand` build, stockout exclusion, demand overrides | M |
| **2** | Calculation engine: projection, ROP, safety stock with dual variability, constraint pipeline, vendor selection, `decision_basis`. **Dry-run only.** Extended suggestions screen and run history | L |
| **3** | PO generation at autonomy levels 0–1, exception routing, approval worklist, kill switch | M |
| **4** | Vendor performance metrics, reliability-driven selection, autonomy level 2 with earned promotion | M |

**Stop-anywhere property.** After Phase 0 the warehouse has a real vendor receipt
document and starts accumulating the lead-time history everything else needs —
valuable even if nothing further ships, and it is history that cannot be
back-filled, which is why it is first. After Phase 1 the business can see true
consumption per item per store for the first time. After Phase 2 the engine's
recommendations are inspectable against reality without any risk of it ordering
anything. After Phase 3 POs are raised before the stockout, which is the objective.
Phase 4 is optimisation.

**Phase 2 must run dry against production data for at least one full replenishment
cycle before Phase 3 goes live.** The comparison of what it would have ordered
against what buyers actually ordered is the only credible pre-launch validation, and
it costs nothing but time.

---

## Acceptance

1. A PO submitted and later received produces a `vendor_lead_time_observation`, and
   the vendor's `lead_time_mean` and `lead_time_stddev` reflect it on the next
   metrics computation.
2. For an item stocked out at a store for three days, those days are excluded from
   the averaging window and the exclusion is visible on the suggestion.
3. Two vendors with the same mean lead time but different variability produce
   different safety stock for the same item, and the difference is attributable to
   the `σ_L` term in `decision_basis`.
4. A perishable whose vendor MOQ exceeds its shelf-life cap produces **no**
   automatic order, an `moq_exceeds_shelf_life` exception, and both the capped and
   the MOQ quantity in the trail.
5. An item with an approved but undispatched indent covering most of its stock is
   proposed for reorder; removing the `committed` term from the calculation causes
   the test to fail.
6. A draft PO for an item does not suppress a new suggestion for it; a submitted PO
   for the same item does.
7. Given a vendor ordering only on Mondays and Thursdays, `recommended_order_date`
   falls on a Monday or Thursday and is at least `P` days before
   `projected_depletion_date`.
8. Re-running the same run date does not create a second PO for the same vendor
   slot; it amends the existing draft.
9. A run in `dry_run` mode writes suggestions and a run record and creates no
   purchase order of any kind.
10. Every generated line renders its full basis — inputs, intermediates, ordered
    constraint trail, demand source and sample size, vendors considered and rejected
    — within one click of the suggestions list.
11. A principal without `vendor_item.view_financials` sees no price, cost, PO value
    or budget figure anywhere in these screens; the columns are absent, not blank.
12. A user with the approval permission but not the PO-edit permission can approve
    and reject exceptions and cannot alter PO lines, and vice versa.
13. The kill switch stops auto-generation on the next run with no deploy, the run
    record shows it was suppressed and why, and a buyer can still raise a manual PO
    through the existing screens with no engine involvement.
14. A manually raised PO is stamped `origin = manual`, counts toward `on_order`
    once submitted, and produces a `vendor_lead_time_observation` on receipt
    exactly as an automatic one does.
15. Replaying a stored run's inputs reproduces its output exactly.
16. Project quality gates pass: build, policy checks, unit and golden-file tests.

---

## Open questions

These need a business decision before the phase noted.

| # | Question | Needed by |
| --- | --- | --- |
| 1 | Is POS sales data available per store per item per day, at what latency, and for how many stores at go-live? The answer determines whether Phase 1 ships a real signal or a labelled fallback | Phase 1 |
| 2 | Who owns the auto-approval value ceiling and the budget period — finance or warehouse ops? This is an approval-hierarchy question, not a configuration one | Phase 3 |
| 3 | Are vendor order calendars contractual and known, or informal? If informal, R must be estimated from order history and that estimate needs a review | Phase 2 |
| 4 | Does the warehouse hold batch and expiry today? The shelf-life cap needs receipt-level expiry to be more than an estimate from `shelf_life_days` | Phase 0 |
| 5 | Single warehouse or several? If several serve overlapping stores, store→warehouse assignment must be authoritative before demand can be aggregated correctly | Phase 1 |
| 6 | What is the current stockout and wastage baseline? Without it, there is no way to state whether this worked | Phase 2 |
