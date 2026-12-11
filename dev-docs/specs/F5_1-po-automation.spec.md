# Technical Specification — F5.1: PO Automation (Warehouse Replenishment)

**PRD:** [`dev-docs/prd/F5_1-po-automation.prd.md`](../prd/F5_1-po-automation.prd.md)
**FRD:** [`dev-docs/frd/F5_1-po-automation_frd.md`](../frd/F5_1-po-automation_frd.md)
**Builds on:** F4.1 (shipped), F4.2 Phases 0–2 (shipped, browser-unverified)

> **Revision 2.** Rewritten after a pre-implementation gap review found four
> blocking defects in revision 1 — two of them terms that already exist in the
> codebase meaning something else. Every resolution is recorded in §15.

---

## 0. Framework audit — what already exists

Per CLAUDE.md, mandatory before designing. **Roughly half the FRD's proposed data
model is already present**, one proposed table duplicates an existing one, and two
proposed fields collide with existing fields that mean something different.

### Already provided — do not rebuild

| Capability | Where | Notes |
| --- | --- | --- |
| Stock ledger, append-only | `stock_movement` + `StockLedgerService` | Sole writer. `MovementType.PO_RECEIPT` already defined |
| Inventory balance coupling | `pom/inventory-port.ts` | Medusa's positional `adjustInventory`, isolated in one file |
| Vendor lead time | `vendor.lead_time_days` | Fallback when the item mapping has none |
| Vendor lead-time spread | `vendor.lead_time_variance_days` | **Units ambiguous — see §3.2** |
| Vendor reliability signal | `vendor.on_time_delivery_rate`, `vendor.status` | Partial `vendor_performance` |
| Item↔vendor sourcing | `vendor_item` — price, lead time, MOQ, order multiple, preferred | MOQ and multiple already applied |
| Replenishment parameters | `reorder_rule` | Extend per PA-26 |
| Suggestion engine + screen | `reorder-engine.ts`, `/admin/reorder-suggestions` | Calculation replaced, screen kept |
| PO lifecycle + workflows | `purchase_order` and its five workflows | Manual path, retained unchanged |
| Vendor delivery record | `purchase_order_delivery` | See §0.2 |
| Location scoping | `user_location` + `store_member` derived role | PA-SC-1 already enforceable |
| Money hiding | `fieldFilterMiddleware` + `vendor_item.view_financials` | PA-SC-2 mechanism exists |
| Authorization, audit, errors, logging | Cerbos middleware, `auditMiddleware`, `sendError`, Winston | CLAUDE.md conventions |
| Workflow compensation | `workflows-sdk`; pattern in `workflows/pom/distribution.ts` | |

### 0.1 A defect this audit found — fixed before anything else

**`record-delivery` does not post to the stock ledger.** Vendor deliveries write a
`purchase_order_delivery` row and update PO line status, but never call
`StockLedgerService` and never adjust inventory. F4.1's spec §6.3 planned exactly
this and it was not built.

Today, therefore: warehouse on-hand does not reflect vendor receipts at all, and no
`po_receipt` movement has ever been written by the application — only by the demo
seed, which is why the gap stayed invisible. **The inventory position this engine
reads would be wrong for every item the warehouse buys.**

A precondition, not groundwork. First thing built in Phase 0.

### 0.2 Decision — extend `purchase_order_delivery`, do not add `purchase_receipt`

The FRD argues for a new table because overloading `grn` would be wrong. That
argument is correct and it concerns **`grn`**, not `purchase_order_delivery`, which
the FRD's data model does not mention.

`purchase_order_delivery` already holds the vendor→warehouse receipt against a PO,
with the right counterparty and direction. Missing only: rejection, batch, expiry,
unit cost — four columns.

**Two tables for one event would leave two answers to "what did this vendor
deliver?"**, and every consumer — lead-time observation, on-order position, ledger
posting — would have to read both or arbitrarily pick one.

### 0.3 Net-new scope

| New | Kind | Phase |
| --- | --- | --- |
| Ledger posting on vendor delivery | Workflow steps | 0 |
| Delivery extensions — rejection, batch, expiry, unit cost | Columns | 0 |
| `vendor.lead_time_stddev_days` (rename) + `order_calendar`, `min_order_value`, `autonomy_level`, `lead_time_observation_count` | Columns | 0 |
| `vendor_item` — `case_pack_size`, `pallet_size`, `priority_rank`, `contract_id` | Columns | 0 |
| `item_profile` | Table | 0 |
| `vendor_lead_time_observation` | Table | 0 |
| `item_daily_demand`, `demand_override` | Tables | 1 |
| `DemandService` | Service | 1 |
| `replenishment-engine.ts` | Pure module | 2 |
| `replenishment_run`, persisted `reorder_suggestion` | Tables | 2 |
| `warehouse_capacity`, `budget_period` | Tables | 2 |
| `po_approval`, exception routing | Table + workflow | 3 |
| `vendor_performance` | Table + job | 4 |

---

## 1. System Overview

A scheduled, per-warehouse engine that reads the ledger and inventory balances,
projects each item forward, and produces explainable proposals — escalating from
suggestion to draft PO to submitted PO under a per-vendor autonomy setting.

```
Demand        DemandService ──── the only source of d̄ and σ_d (F5.2 replaces this)
Calculation   replenishment-engine ── PURE. projection, ROP, SS, constraints
Orchestration replenishment workflows ── runs, PO generation, compensation
Surface       /admin/reorder-suggestions (extended), runs, exceptions
```

The calculation layer is pure, matching `reorder-engine.ts`. That is what makes
reproducibility (NFR-2) achievable: replay is re-invoking a function with stored
inputs.

---

## 2. Architecture Approach

**Extend the POM module**, per CLAUDE.md and F4.1's placement decision. A module
boundary between the engine and `vendor`/`purchase_order` would turn a join into a
cross-module hop on the hottest path.

| Component | Owns | Must not |
| --- | --- | --- |
| `DemandService` | Ledger history → demand signal | Know about vendors, constraints or POs |
| `replenishment-engine.ts` | The calculation, pure | Do I/O, read a clock, resolve a container |
| `ReplenishmentRunService` | Batch loading, orchestration, persistence | Contain calculation logic |
| Workflows | Multi-resource mutation with compensation | Contain calculation logic |
| Routes | Validation, authorization, shaping | Contain business rules |

---

## 3. Data Models

Additive except one rename (§3.2). Medusa DML; timestamps automatic.

### 3.1 `purchase_order_delivery` — extended (Phase 0)

| Field | Type | Notes |
| --- | --- | --- |
| `quantity_rejected` | number, default 0 | Received, failed QC, not sellable |
| `rejection_reason` | text, nullable | Required when `quantity_rejected > 0` |
| `batch_no` | text, nullable | |
| `expiry_date` | dateTime, nullable | Makes the shelf-life cap real rather than estimated |
| `unit_cost` | bigNumber, nullable | Confidential (SC-2) |

**Only `quantity_delivered − quantity_rejected` posts to the ledger.**

This resolves the PRD's `quarantined` ambiguity: rejected stock never enters
`on_hand`, so the `quarantined` term in the position formula is **structurally
zero** rather than merely unimplemented. There is one concept, not two — quarantine
is stock that was never admitted.

### 3.2 `vendor.lead_time_variance_days` → `lead_time_stddev_days` (Phase 0)

**A rename, and it matters.** The safety-stock formula needs σ_L — a **standard
deviation, in days**. The existing field is named *variance* (which would be days²)
and commented only as "spread".

Storing a variance and using it as a standard deviation inflates the buffer by a
square root: a vendor with σ = 3 days stores 9, and safety stock comes out three
times too large. Nothing would look broken.

Nothing writes the field today — it is marked *reserved* — so the rename is free
and removes the trap permanently. **Unit is days. Stated here because a name alone
has already proved insufficient.**

### 3.3 `item_daily_demand` (Phase 1)

Materialised projection of the ledger per PA-27 — rebuildable at any time, existing
only for run performance.

| Field | Type | Notes |
| --- | --- | --- |
| `inventory_item_id`, `location_id` | text, searchable | **`location_id` is always a STORE** — see below |
| `date` | dateTime | Day granularity |
| `units` | number | Consumption that day |
| `source` | enum `pos_sale` \| `grn_dispatch` \| `indent_requested` | Rank per FR-2 |
| `was_stockout`, `excluded` | boolean | FR-5 |
| `exclusion_reason` | text, nullable | |

Unique on `(inventory_item_id, location_id, date)`. Index `(location_id, date)`.

**Warehouse `indent_issue` movements are NOT demand.** A dispatch writes two ledger
rows for one physical event — `indent_issue` at the warehouse and `grn_receipt` at
the store. Reading both, or reading warehouse issues *and* summing store series,
counts the same demand twice.

Rule: **warehouse demand = the sum of its stores' series, plus warehouse-level
wastage and negative adjustments.** Only `indent_issue` is excluded, and only
because the store side already counts it.

Warehouse wastage must be included or the engine under-orders exactly the items
that spoil in the warehouse — F4.1's EC-13 established that binned stock still has
to be replaced, and excluding all warehouse movements would quietly reverse it.
Source rank 2 (`grn_dispatch`) reads the **store-side `grn_receipt`** row, because
that is what actually reached the store.

**An item with no store series and no warehouse consumption resolves to
`no_demand`** and is not reordered. That is intended for warehouse-only or
internal-use items, and it is reported as a status rather than an omission so it
stays distinguishable from a data gap.

This is a **behaviour change from the shipped engine**, which reads warehouse
`indent_issue` directly. The old engine's numbers and the new engine's will differ
for that reason, and the difference is a correction rather than a regression.

**Cutover.** Both engines exist during Phase 2's dry-run period. `reorder-engine.ts`
continues to back `/admin/reorder-suggestions` until the new engine takes over at
the end of Phase 2; the F4.2 screen's "Order up to" label changes to "Maximum"
**with** that cutover, not before, because the old engine still treats the field as
a target. Two engines with one field meaning two things is tolerable for a bounded
period only if the switch date is written down.

### 3.4 `demand_override` (Phase 1)

`inventory_item_id`, `location_scope` (json — null means all), `date_from`,
`date_to`, `multiplier` (nullable), `absolute_delta` (nullable), `reason`,
`created_by`. Applies to the **projection only**, never the historical window.

### 3.5 `item_profile` (Phase 0)

POM has no item table, and Medusa's `inventory_item` must not be forked (F4.1
§3.8). A POM-owned profile keyed by `inventory_item_id`, mirroring how
`location_profile` attaches distribution meaning to a `stock_location`.

`is_perishable`, `shelf_life_days`, `min_residual_shelf_life_days`,
`storage_class`, `service_level_target` (nullable), `abc_class` (nullable).

**An item with no profile resolves to class B**, the balanced default. Absent
configuration must not mean absent replenishment.

### 3.6 `reorder_rule` — extended (Phase 2), and one field left alone

Extended, not replaced (PA-26): `scope`, `target_cycle_cover_days`,
`min_sample_days`, `manual_rop`, `autonomy_level`.

Two existing fields need care:

| Field | Decision |
| --- | --- |
| `consumption_window_days` | **Reused** as the averaging window. Adding `averaging_window_days` would be a second name for one concept — the mistake F4.1's correction C-2 already fixed |
| `review_period_days` | **NOT reused.** It means "how often the rule is evaluated". F5.1's `R` is the wait to the next vendor order slot, and the FRD says explicitly *"Not the run frequency"*. `R` comes from `vendor.order_calendar` (§3.7). The rule field keeps its meaning and is not read by the engine |
| `max_quantity` | **Becomes a ceiling, not the target** — see §4.3 |

### 3.7 `vendor.order_calendar` (Phase 0)

Weekday set (e.g. `["mon","thu"]`) or null. `R` for a given run date is the number
of days until the next accepting slot.

**Where a vendor has no calendar**, `R` falls back to the run frequency and the
suggestion records `order_calendar_assumed`. Silently assuming daily ordering is
the under-buffer the FRD warns about, so the assumption is labelled, never hidden.

### 3.8 `vendor_lead_time_observation` (Phase 0)

`vendor_id`, `inventory_item_id`, `purchase_order_id`, `submitted_at`,
`first_receipt_at`, `full_receipt_at`, `lead_time_days`, `was_complete`.

Index `(vendor_id, inventory_item_id, created_at)`. Derived data, rebuildable from
POs and deliveries — so **not** trigger-protected like `stock_movement`, whose
audit argument does not apply here.

### 3.9 `replenishment_run` and persisted `reorder_suggestion` (Phase 2)

Run: `location_id`, `mode` (`live`|`dry_run`), `started_at`, `finished_at`,
`engine_version`, `counts_by_status` (json), `suppressed_reason` (nullable — the
kill switch records here).

`reorder_suggestion` becomes persisted (today suggestions are computed and
discarded), carrying `run_id`, `vendor_id`, projection dates, every intermediate,
`constraint_trail` (json), `exception_codes` (json), `decision_basis` (json),
`demand_source`, `sample_days`. **Persisting is the point (FR-39)** — inputs move
daily, and a buyer asked about last Tuesday needs last Tuesday's numbers.

---

## 4. The calculation — settled semantics

Revision 1 left four terms ambiguous enough to produce a plausible engine computing
the wrong number. They are fixed here.

### 4.1 Position

```
inventory_position = on_hand − reserved + on_order − committed
```
`on_order` counts only `submitted` and `partially_received` PO lines (PA-6).
`committed` is approved indents not yet dispatched (PA-7). `quarantined` is
structurally zero (§3.1).

### 4.2 Protection period and safety stock

```
P   = L + R + T
σ_P = sqrt( P × σ_d²  +  d̄² × σ_L² )
SS  = z(service_level) × σ_P
ROP = d̄ × P + SS
```
`σ_L` is a standard deviation in days (§3.2). Below `MIN_LEAD_TIME_OBSERVATIONS`
(default 5) it falls back to a pessimistic default and flags `lead_time_unproven`.

### 4.3 Order-up-to — `S` is computed, `max_quantity` is a cap

```
S      = d̄ × (P + C) + SS
Q_raw  = max(0, min(S, max_quantity) − inventory_position)
```

**Where `max_quantity < ROP`, the item triggers but cannot be filled.** The floor
at 0 stops a negative quantity, and the engine emits `max_below_reorder_point`.
A cap set below the trigger is a configuration error, and an engine that absorbs it
silently will under-stock an item indefinitely while reporting that it acted.

The FRD computes `S`; `reorder_rule.max_quantity` is an absolute level that F4.1's
engine uses as the target and F4.2's screen labels "Order up to". Both cannot be
the target.

**Decision: the formula computes the target; `max_quantity` caps it.** A stored
absolute level cannot respond to demand or lead time, which is the entire reason
this feature exists. **The F4.2 screen's label must change to "Maximum" —** leaving
it as "Order up to" would misdescribe what the buyer is setting.

**`C` (target cycle cover) defaults to the vendor's order-cycle length, floored at
7 days**, not 0. The floor matters: a vendor with no calendar falls back to the run
frequency (§3.7), typically one day, which would collapse `C` straight back to the
degenerate case below.
At `C = 0`, `S = ROP`, so `Q_raw ≈ 0` at the moment of trigger and MOQ silently
decides every quantity. Ordering enough to last until the next opportunity is the
intent; `C = 0` is a degenerate case, not a sensible default.

`R` in `P` and `C` are not the same thing and do not double-count: `R` sizes the
*risk* window (what might happen before you can next react), `C` sizes the *order*
(how much to buy for the cycle ahead).

### 4.4 Dates — `R` belongs in the trigger, not the deadline

The projection walks forward day by day applying: scheduled receipts on their
expected dates, demand overrides where they apply, and `d̄` on every other day.
Stated here because "project forward" with unstated inputs is where two
implementations diverge and both look correct.

```
projected_depletion_date = first day position falls below SS
latest_safe_order_date   = projected_depletion_date − (L + T)
recommended_order_date   = last calendar slot on or before latest_safe_order_date
```

**The FRD's `latest_safe = depletion − P` double-counts `R`.** `R` is already in
`ROP`, which is what decides *whether* to order. The date question is different:
how long do goods take to arrive? That is `L + T`. Snapping back to a calendar slot
then handles the "you can only order on Mondays" constraint directly, rather than
approximating it a second time.

> **Worked example.** L = 7, T = 1, R = 3 (vendor orders Mon/Thu, today is
> Tuesday). Depletion projected for the 30th.
> `latest_safe = 30 − 8 = 22nd`. If the 22nd is a Wednesday, the last accepting
> slot on or before it is Monday the 20th → `recommended_order_date = 20th`.
> Under the FRD's formula it would be the 19th — a day earlier for no reason, on a
> day the vendor does not accept orders.

Where `recommended_order_date` is past, the line is `order_overdue`, sorted top,
with the shortfall in units and days (PA-16).

### 4.5 Constraint pipeline

Applied in the documented order (PA-12), each step recording before, after and why.
Steps 4–5 may breach the caps set in 2–3; step 7 re-validates and, on conflict,
**emits an exception rather than picking a side** (PA-13).

---

## 5. Component Responsibilities

| Component | Responsibility |
| --- | --- |
| `pom/demand-service.ts` | The demand interface (FR-1). Builds and reads `item_daily_demand`, applies stockout exclusion and source ranking, sums stores → warehouse |
| `pom/replenishment-engine.ts` | **Pure.** Position, P, SS, ROP, S, constraints, projection dates, exception codes |
| `pom/replenishment-run-service.ts` | Batch loads, invokes the engine per candidate, persists run and suggestions |
| `workflows/pom/generate-replenishment-po.ts` | Creates or amends draft POs with compensation; enforces one-PO-per-vendor-slot |
| `workflows/pom/record-delivery.ts` | **Extended** — ledger posting and lead-time observation |
| `pom/vendor-performance-service.ts` | Rolling metrics (Phase 4) |

---

## 6. Service Interactions

### 6.1 Vendor delivery (Phase 0)

```
validate-delivery              →  (no compensation)
create-delivery-record         ↔  delete record
post-to-ledger (po_receipt)    ↔  reverse movement
update-line-item               ↔  restore quantities
update-po-status               ↔  restore status
capture-lead-time-observation  ↔  delete observation
emit event
```

`post-to-ledger` goes through `StockLedgerService`, which pairs movement and
balance. **It must not adjust inventory separately** — that is the double-deduction
bug F4.1 hit (correction I-1), where a 60-unit dispatch moved 120.

### 6.2 Replenishment run (Phase 2)

```
create-run-record (dry_run|live)
load-candidates      batch: rules, positions, demand, vendors — no per-item queries
evaluate             pure engine per candidate
persist-suggestions
when live and autonomy ≥ 1 and no exception:
    generate-or-amend-draft-po  ↔  delete created / restore amended
finalise-run-record
```
Dry run stops after `persist-suggestions` (FR-47).

---

## 7. Data Flow

```
POS sales / store adjustments / wastage
        │
        ▼
   stock_movement ────────────────┐
        │ (STORE rows only)       │
        ▼                         ▼
  item_daily_demand         inventory_level
        │                         │
        └──► DemandService        │
                   │  sum stores  │
                   ▼              ▼
           replenishment-engine ◄── vendor, vendor_item, item_profile,
                   │                 reorder_rule, on_order, committed
                   ▼
           reorder_suggestion (persisted with decision_basis)
                   │
                   ▼
           draft PO ──► human ──► submitted ──► delivery ──► ledger ──┐
                   ▲                                                   │
                   └──── vendor_lead_time_observation ◄────────────────┘
```

The loop at the bottom is the point: receipts feed lead-time measurement, which
feeds the next buffer.

---

## 8. Validation Rules

| Rule | Where | Ref |
| --- | --- | --- |
| `rejection_reason` required when `quantity_rejected > 0` | Service | §3.1 |
| Only `quantity_delivered − quantity_rejected` posts to the ledger | Workflow | §3.1 |
| Only `submitted`/`partially_received` count as on-order | Engine | FR-9 |
| Committed subtracted | Engine | FR-10 |
| Warehouse `indent_issue` never counted as demand | DemandService | §3.3 |
| `σ_L` interpreted as days (std dev), never variance | Engine | §3.2 |
| `R` from the vendor calendar, never from `reorder_rule.review_period_days` | Engine | §3.6 |
| `max_quantity` caps `S`, never replaces it | Engine | §4.3 |
| `latest_safe_order_date` uses `L + T`, not `P` | Engine | §4.4 |
| Constraints applied in documented order, each recorded | Engine | FR-19 |
| MOQ/rounding breaching a cap → exception, no auto-order | Engine | FR-21 |
| Demand sample below minimum → `insufficient_history` + fallback | DemandService | FR-6 |
| Overrides never applied to history | DemandService | FR-7 |
| Item with no profile → class B | Engine | §3.5 |
| One PO per (vendor, recommended_order_date, location) | **Unique DB constraint** | NFR-5 |

---

## 9. Error Handling Strategy

Per CLAUDE.md: `sendError()` with an `ApiErrorCode`; unhandled exceptions reach
`customErrorHandler` as 500.

**A failing candidate does not abort the run.** It is recorded with status `error`
and its message, and the run continues. One misconfigured item must not suppress
replenishment for 9,999 others — that failure is silent and total.

**Workflow errors arrive serialized** (F4.1 correction I-2): plain objects, not
`Error` instances. `__isMedusaError` and `type` survive, so the global handler maps
them; route code branching on `instanceof` will not work.

---

## 10. Security Considerations

| Ref | Rule | Mechanism |
| --- | --- | --- |
| SC-1 | Runs/suggestions scoped to assigned warehouses | `user_location` → `store_member`, already enforced |
| SC-2 | Money absent, not blank | `fieldFilterMiddleware` + confidential field definitions |
| SC-3 | Approve ≠ edit PO | New `approve_exception` action |
| SC-4 | Autonomy 2 requires admin | New `set_autonomy` action on `vendor` |
| SC-5 | Receive ≠ submit | `receive_delivery` already distinct |
| SC-6 | Attribution | `run_id` on generated POs, `po_approval`, global `auditMiddleware` |
| SC-7 | Spend bounded | Per-run ceiling + budget period, enforced before submit |

New resources need policy, seeder entry, matrix entry and `pnpm cerbos:seed` in the
same change — F4.2's matrix↔policy alignment test fails the build otherwise.

---

## 11. Performance Considerations

- **Batch everything.** 10,000 candidates in 5 minutes is unreachable per-item.
- **`item_daily_demand` is the performance table.** Aggregating 60 days of ledger
  rows per item per run is the expensive path; rebuild nightly, incrementally.
- **Indexes:** `stock_movement (inventory_item_id, location_id, occurred_at)`
  exists. Add `item_daily_demand (location_id, date)` and
  `vendor_lead_time_observation (vendor_id, inventory_item_id, created_at)`.
- **Not event-driven.** Movement-triggered recompute is thousands of redundant runs
  a day when the binding constraint is a calendar measured in days.

---

## 12. Logging & Observability

Winston per CLAUDE.md. Per run: run id, mode, candidate count, counts by status,
duration, exception counts by code, and separately every candidate that errored.

**The metric that matters is the delta between proposed and approved quantity**
(PA-22) — the only honest measure of whether the engine is trusted, and worthless
unless captured from the first live run.

---

## 13. Deployment Considerations

- Migrations per CLAUDE.md rule 1. Additive except the §3.2 rename.
- **The rename is safe now and only now**: nothing writes
  `lead_time_variance_days`. Deferring it means migrating data later.
- **Ordering:** the ledger-posting fix (§0.1) precedes all engine work.
- `pnpm cerbos:seed` in the same release.
- `item_daily_demand` backfill from ledger history is a one-off job; rebuildable,
  so a failure is re-runnable rather than destructive.
- **Kill switch before the first live run** (PA-23), not after.
- Phase 2 runs dry for a full cycle before Phase 3. Comparing what it would have
  ordered against what buyers actually ordered is the only credible pre-launch
  validation, and costs nothing but time.

---

## 14. Testing Strategy

**Unit — the engine.** Pure, so exhaustively testable without a database. Must
cover, at minimum, one test per settled semantic in §4: `R` sourced from the
calendar not the rule; `σ_L` as std dev; `max_quantity` capping rather than
targeting; `latest_safe` using `L + T`; warehouse issues excluded from demand.

**Golden-file — full decision bases.** Seeded scenarios asserting the *entire*
basis, not the final quantity: fast mover with a reliable vendor, the same with an
erratic one, perishable where MOQ exceeds shelf life, budget-constrained run, item
with no vendor, item with a stockout in its window. A quantity that is right for
the wrong reason must fail.

**Integration.** Delivery → ledger → position reconciliation (the NFR-1 analogue
for purchase receipts, and the test §0.1's defect would have failed); run
idempotency; dry run creates no PO.

**Live smoke** via `medusa exec`, per F4.1/F4.2. This is what caught the
double-deduction and the wrong inventory signature — mocks agreed with both
mistakes.

**Not automatable — manual verification required:**

| Requirement | Why | How verified |
| --- | --- | --- |
| NFR-3 — 10k candidates in 5 min | Needs generated data at scale | Perf harness, run before Phase 3 |
| NFR-2 — exact replay | Needs stored runs from a prior engine version | Verified after Phase 2 has run history |
| Dry-run for a full cycle before live | A process gate | Release checklist |

---

## 15. Corrections

### From the framework audit (revision 1)

| # | FRD said | Spec says |
| --- | --- | --- |
| S-1 | Add `purchase_receipt` + lines | **Struck.** `purchase_order_delivery` already models it; extend by four columns |
| S-2 | Extend an `item` table | POM has none and must not fork Medusa's. `item_profile`, mirroring `location_profile` |
| S-3 | Add `averaging_window_days` | `consumption_window_days` already is that field |
| S-5 | (unstated) | **`record-delivery` never posts to the ledger.** Pre-existing defect; the engine's position would be wrong for every purchased item |

### From the pre-implementation gap review (revision 2)

| # | Revision 1 said | Revision 2 says | Severity |
| --- | --- | --- | --- |
| G-1 | `R` from `reorder_rule.review_period_days` | That field means evaluation cadence; the FRD says `R` is *"not the run frequency"*. `R` comes from `vendor.order_calendar`. Reusing it would repeat F4.1's C-2 error exactly | Blocking |
| G-2 | `lead_time_variance_days` reused as σ_L (correction S-4) | **S-4 withdrawn.** Name says variance, formula needs std dev. Renamed to `lead_time_stddev_days`, unit stated. Would have inflated buffers by a square root with nothing looking broken | Blocking |
| G-3 | `max_quantity` as the order-up-to target | `S` is computed; `max_quantity` caps it. The F4.2 screen label must change to "Maximum" | Blocking |
| G-4 | `item_daily_demand` per store, warehouse issues also read | Warehouse `indent_issue` is fulfilment, not demand. Warehouse demand = sum of store series only. Otherwise one dispatch is counted twice. **Behaviour change from the shipped engine** | Blocking |
| G-5 | `C` default 0 | Defaults to the vendor's order-cycle length. At `C = 0`, `S = ROP` and MOQ silently decides every quantity | Medium |
| G-6 | `latest_safe = depletion − P` (from the FRD) | Uses `L + T`. `R` is already in `ROP`; including it in the date double-counts and lands on days the vendor does not accept orders. Worked example in §4.4 | Medium |
| G-7 | `quarantined` unimplemented; `quantity_rejected` added separately | One concept. Rejected stock never posts to the ledger, so `quarantined` is structurally zero | Medium |
| G-8 | No test for the §0.1 defect | Integration test: delivery → ledger → position reconciliation | Medium |
| G-9 | Service level from `abc_class`, unstated default | Item with no profile → class B | Low |
| G-10 | — | The provisional `replenishment-engine.ts` written before this spec violates G-1 and G-3. **Discarded** | Low |

### From the second review pass (revision 2 self-check)

| # | Finding | Resolution | Severity |
| --- | --- | --- | --- |
| H-1 | `max_quantity < ROP` lets an item trigger yet compute a zero or negative quantity — a hazard *introduced* by G-3 | Floor at 0, emit `max_below_reorder_point`. A cap below the trigger is a config error and must surface | High |
| H-2 | Excluding all warehouse movements from demand also excludes warehouse wastage, reversing F4.1's EC-13 — *introduced* by G-4 | Warehouse demand = store series + warehouse wastage and negative adjustments. Only `indent_issue` is excluded | High |
| H-3 | `C` defaults to order-cycle length, which for a calendar-less vendor is the run frequency — back to G-5's degenerate case | Floored at 7 days | Medium |
| H-4 | §4.4 defines depletion without stating the projection's inputs | Inputs restated where the projection is defined | Medium |
| H-5 | Two engines live during Phase 2 with opposite meanings for `max_quantity`, one screen label | Cutover written down: screen switches at end of Phase 2, label changes with it | Medium |
| H-6 | Warehouse-only items resolve to `no_demand`, indistinguishable from a data gap | Stated as intended, reported as a status | Low |

**H-1 and H-2 were introduced by the round-1 fixes.** That is normal for a
correction pass and the reason the second review was worth running rather than
assuming the first had settled things.

**The lesson worth keeping:** four of these are terms that already exist in the
codebase meaning something adjacent but different — `review_period_days`,
`lead_time_variance_days`, `max_quantity`, and warehouse-vs-store consumption. Each
would have compiled, passed a plausible test, and produced a wrong number. Reading
the models before writing the spec is what surfaced them; reading the FRD alone
would not have.
