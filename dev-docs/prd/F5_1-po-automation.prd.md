# PRD — F5.1: POM PO Automation (Warehouse Replenishment)

**Source FRD:** [`dev-docs/frd/F5_1-po-automation_frd.md`](../frd/F5_1-po-automation_frd.md)
**Depends on:** F4.1 (distribution foundation — shipped), F4.2 (distribution admin UI — Phases 0–2 shipped)
**Supplies:** F5.2 (demand forecasting) plugs into the demand interface defined here

Requirement IDs below trace to the FRD's `PA-n` clauses. Where this PRD resolves an
ambiguity the FRD left open, it is marked **[CLARIFIED]** with the reasoning.

---

## 1. Feature Overview

A continuous replenishment engine for the warehouse. It projects each item's stock
position forward day by day, predicts the date it runs out, and raises the purchase
order early enough that the vendor can deliver before that date — sized to vendor
constraints, capped by shelf life, capacity and budget, and explainable line by
line.

F4.1 shipped the data spine (stock ledger, indents, GRNs, reorder rules, item↔vendor
sourcing). F4.2 made it operable. **This is the first feature that adds real
decision logic.**

The existing reorder engine compares available stock to a static number on a rule
row. That is a threshold check, not replenishment: it has no notion of when the
vendor can deliver, of what is already on order, of when the next ordering
opportunity falls, or of an item that spoils. This feature replaces that
calculation and keeps the screen it renders on.

**Manual purchase ordering is retained unchanged.** Automation is an additional
path to a PO, never the only one. Manual POs are stamped `origin = manual`, post to
the same ledger, and produce the same lead-time observations — a manually bought
item still teaches the engine. An engine that can only be obeyed or switched off
entirely will be switched off.

**This feature does not forecast demand.** It consumes a daily demand rate through
one narrow interface. Today that interface is backed by a trailing average of
actual consumption; F5.2 will back it with a forecast. The interface is specified
here precisely so that swap is not a rewrite.

---

## 2. Problem Statement

**The order is raised after the stockout, not before it.** A PO is written when
someone notices an empty rack. Vendor lead time then runs *from* that moment, so the
outage lasts at least as long as the vendor takes. Every day of that gap is a store
that indents and receives nothing.

**The warehouse orders against store orders, not store sales.** An indent quantity
is what a store manager guessed, often anchored on what they received last time.
Ordering against it compounds each store's error into the warehouse's, and makes
suppressed demand invisible — a store that stopped indenting because it never got
the item reads as an item with no demand.

**Averages hide the risk that causes stockouts.** A vendor whose lead time is
"7 days" but ranges 5–14 will stock you out repeatedly if you buffer for 7. A buffer
sized on the mean has no defensible basis; it must be sized on variability.

**A number nobody can interrogate does not get actioned.** F4.1 established this for
suggestions (FR-28) and it applies with more force to an order the system raised
itself. A buyer who cannot see why the quantity is 480 rather than 300 will either
rubber-stamp everything or override everything. Both defeat the purpose.

**Nothing today can answer "what is late?"** The single number a buyer needs first
thing in the morning — which items should already have been ordered, and by how much
they will fall short — cannot be produced by the current process at all.

---

## 3. Business Objectives

| # | Objective | Measure |
| --- | --- | --- |
| BO-1 | Reduce stockouts at the warehouse | Stockout days per item per period, against the pre-launch baseline |
| BO-2 | Reduce waste on perishables | Units expired / written off as a share of units received |
| BO-3 | Order before depletion rather than after | Share of POs raised on or before `recommended_order_date` |
| BO-4 | Make the buying decision defensible | Every ordered quantity has a reachable, reproducible basis |
| BO-5 | Reduce buyer time spent on routine reordering | Share of lines passing without human quantity edit |
| BO-6 | Ground the buffer in evidence | Safety stock derived from measured variability, not typed values |

**BO-1, BO-2 and BO-6 cannot be evidenced without a pre-launch baseline.** Capturing
the current stockout and wastage rates is a prerequisite for claiming this worked
(FRD open question 6).

---

## 4. Functional Requirements

### 4.1 Demand interface

- **FR-1** The system shall expose a single demand interface returning, for an item
  at a location over a date range: mean daily units, standard deviation of daily
  units, source, confidence and sample size. All downstream calculation shall
  consume demand only through this interface. *(FRD §Demand interface)*
- **FR-2** The demand signal shall be *consumption*, ranked by source per
  item-store-day: actual POS sales first, warehouse dispatch quantity second,
  indent requested quantity third. *(PA-1)*
- **FR-3** Every suggestion influenced by a rank-2 or rank-3 source shall display
  that source. A degraded input must be visibly degraded. *(PA-1)*
- **FR-4** Demand shall be aggregated to the warehouse by **summing** its served
  stores, never by averaging them. An item fast in three stores and dead in seven is
  a fast item at the warehouse. *(PA-2)*
- **FR-5** Days on which a store was stocked out shall be excluded from that
  store-item's averaging window, and the exclusion recorded and visible. *(PA-3)*
- **FR-6** Where the usable sample is below a configurable minimum (default 14
  days), the system shall report `insufficient_history` and fall back in order to a
  category-level rate, then the manual rate on the rule. It shall never treat sparse
  data as reliable. *(PA-4)*
- **FR-7** Demand overrides (promotion, seasonal, local event) shall apply as a
  multiplier or absolute uplift over a date range, scoped to an item and optionally
  a location set, and shall apply to the **projection only** — never to the
  historical averaging window. *(PA-5)*

### 4.2 Inventory position

- **FR-8** Inventory position shall be computed as on-hand plus on-order, less
  committed and less quarantined. *(FRD §1)*
- **FR-9** On-order shall count only PO lines in `submitted` or
  `partially_received`. Draft POs shall be excluded. *(PA-6)*
- **FR-10** Committed stock — approved indents not yet dispatched — shall be
  subtracted from the position. *(PA-7)*

### 4.3 Protection period and buffer

- **FR-11** The protection period shall be the sum of vendor lead time, the review
  period (the gap to the *next* ordering opportunity for that vendor), and the
  warehouse receiving lag. *(FRD §2)*
- **FR-11a** The latest safe order date shall be derived from lead time and
  receiving lag only. The review period governs *whether* to order, not the
  delivery deadline; including it in both double-counts and lands the
  recommendation on days the vendor does not accept orders. *(spec G-6)*
- **FR-12** The review period shall be derived from the vendor's order calendar, not
  from how often the engine runs. *(FRD §2)*
- **FR-13** Vendor lead time shall be measured per vendor-item where enough
  observations exist, else per vendor, else the contracted value on the vendor
  master. *(FRD §2)*
- **FR-14** Safety stock shall account for variability in **both** demand and lead
  time, scaled by a service-level factor. *(PA-8)*
- **FR-15** Service level shall be settable per item and default by item class,
  because the cost of being wrong is asymmetric and item-specific. *(PA-9)*
- **FR-16** Where lead-time variability is derived from fewer than a configurable
  minimum of observations (default 5), the system shall fall back to a category
  default and flag the suggestion `lead_time_unproven`. A new vendor shall never be
  assumed punctual. *(PA-10)*
- **FR-17** Vendor reliability shall influence the buffer through exactly one
  channel. Where lead-time variability is empirical, reliability is already
  contained in it and shall not be applied a second time. *(PA-11)*

### 4.4 Order quantity and constraints

- **FR-18** The system shall compute a reorder point and an order-up-to level from
  demand over the protection period plus safety stock, trigger when the position
  falls to or below the reorder point, and size the raw quantity as the gap to the
  order-up-to level. The stored maximum on a rule shall act as a **ceiling** on the
  computed level, not as the level itself — a fixed number cannot respond to demand
  or lead time, which is the reason this feature exists. *(FRD §4; spec G-3)*
- **FR-19** Constraints shall be applied in a fixed, documented order, and each step
  shall record what it changed and why. *(PA-12)*
- **FR-20** The constraint sequence shall be: fill-rate adjustment, shelf-life cap,
  warehouse capacity cap, case/pallet rounding, MOQ and minimum order value, budget
  ceiling, then re-validation of the shelf-life and capacity caps. *(PA-12)*
- **FR-21** Where rounding or MOQ raises a quantity past the shelf-life or capacity
  cap, the system shall **not** order automatically. It shall emit an exception for
  human decision and record both the capped and the raised quantity. *(PA-13)*
- **FR-22** Perishable and shelf-stable items shall differ in parameters only, not
  in code path. *(PA-14)*

### 4.5 Timing

- **FR-23** The system shall project inventory position forward daily across the
  protection period plus cycle cover plus a buffer, applying scheduled receipts on
  their expected dates and known demand overrides. *(PA-15)*
- **FR-24** The system shall record the projected depletion date, the latest safe
  order date, and the recommended order date aligned to the vendor's order calendar.
  *(PA-15)*
- **FR-25** Where the recommended order date is already past, the line shall be
  flagged `order_overdue`, sorted to the top of the worklist, and shall show the
  projected shortfall in both units and days. *(PA-16)*

### 4.6 Vendor selection

- **FR-26** Where an item has multiple active sources, selection shall be
  deterministic in the order: preferred flag, reliability score, landed unit price,
  lead time, vendor id. *(PA-17)*
- **FR-27** Vendors on hold, past contract expiry, or without a valid price shall be
  excluded with a recorded reason. *(PA-17)*
- **FR-28** The chosen vendor **and** the rejected alternatives with their reasons
  shall both be persisted and visible. *(PA-17)*
- **FR-29** Lines for the same vendor and the same recommended order date shall be
  consolidated into one PO, so minimum order value is assessed against the whole
  basket. *(PA-18)*

### 4.7 Autonomy, exceptions and approval

- **FR-30** Autonomy shall be a per-vendor (optionally per-item-class) setting with
  three levels: suggest only, auto-draft, and auto-submit. *(PA-19)*
- **FR-31** Every new vendor and item shall default to level 0 (suggest only).
  *(PA-19)*
- **FR-32** Level 2 (auto-submit) shall require a minimum trial at level 1 with an
  acceptance rate above a configurable threshold. Autonomy shall be earned from
  evidence, never granted at configuration time. *(PA-20)*
- **FR-33** Any of the defined exception conditions shall force a line or PO to
  human approval regardless of autonomy level, with the code recorded. *(PA-21)*
- **FR-34** Approval shall be an auditable act recording who, when, and what they
  changed. *(PA-22)*
- **FR-35** Where a human edits a proposed quantity before approving, both the
  engine's proposal and the final quantity shall be retained. *(PA-22)*
- **FR-36** A kill switch shall disable auto-generation globally and per vendor,
  taking effect on the next run without a deployment. *(PA-23)*
- **FR-37** With auto-generation disabled, a buyer shall still be able to raise a
  manual PO through the existing screens with no engine involvement. *(FRD §What)*

### 4.8 Explainability and reproducibility

- **FR-38** Each generated suggestion and PO line shall persist an immutable
  decision-basis snapshot at run time: every input, every intermediate, the ordered
  constraint trail with before and after values, demand source and sample size,
  vendor alternatives considered, and the engine version. *(PA-24)*
- **FR-39** The basis shall be persisted, never recomputed for display. A buyer
  asked to explain last Tuesday's order needs last Tuesday's numbers. *(PA-24)*
- **FR-40** Replaying a stored run's inputs shall reproduce its output exactly.
  *(PA-25)*
- **FR-41** Every screen showing a computed quantity shall make its basis reachable
  within one click. *(PA-28)*

### 4.9 Purchase receipts and lead-time measurement

- **FR-42** The system shall provide a purchase receipt document recording the
  vendor → warehouse receipt against a PO, distinct from the store-facing GRN.
  *(FRD §Terminology)*
- **FR-43** A purchase receipt shall post to the stock ledger, capture per-line
  variance with a reason, and capture batch and expiry where held. *(FRD §Data model)*
- **FR-44** Each PO submit → receipt pair shall produce a lead-time observation, and
  those observations shall drive the vendor's measured lead-time mean and spread.
  *(FRD §Data model)*
- **FR-45** A manually raised PO shall produce a lead-time observation on receipt
  exactly as an automatic one does. *(FRD §What)*

### 4.10 Runs

- **FR-46** Replenishment shall run per warehouse on a schedule, with on-demand and
  dry-run triggers. *(FRD §Technical approach)*
- **FR-47** A dry run shall write suggestions and a run record and shall create no
  purchase order of any kind. *(FRD §Sequencing)*
- **FR-48** Re-running the same warehouse and run date shall replace that run's open
  suggestions and shall never create a second PO for a vendor slot that already has
  an unsubmitted automatic PO — it shall amend the existing draft. *(FRD §Technical
  approach)*
- **FR-49** Run history shall be visible, with counts by status and the mode each
  run used. *(FRD §Screens)*

### 4.11 Configuration

- **FR-50** Every threshold defined by this feature shall be a stored parameter with
  a documented default, resolvable at item → category → global. None shall be a
  constant in code. *(FRD §Technical approach)*
- **FR-51** Replenishment parameters shall be settable at a level above the
  individual item, otherwise they will not be maintained. *(PA-26)*
- **FR-52** The rules screen shall show each effective parameter value and the level
  it was inherited from. *(FRD §Risks)*

---

## 5. Non-Functional Requirements

- **NFR-1 — Correctness of position.** The engine's inventory position shall agree
  with the stock ledger and inventory balances at all times, extending F4.1's NFR-1.
- **NFR-2 — Reproducibility.** Given identical stored inputs, a replayed run shall
  produce identical output. This is what makes disputes resolvable and engine
  changes reviewable against history.
- **NFR-3 — Performance.** A run shall evaluate 10,000 item-vendor candidates within
  5 minutes, using batch loads rather than per-item queries.
- **NFR-4 — Forecast readiness.** Replacing the demand implementation behind the
  interface shall require no change to the calculation, constraint or ordering
  logic.
- **NFR-5 — Idempotency.** Duplicate POs for the same vendor slot shall be prevented
  by a database constraint, not by application logic alone. Duplicate POs are the
  failure mode that ends trust in automation on the first day.
- **NFR-6 — Numeric integrity.** Quantities shall be held in base units, money in
  minor units, with rounding explicit and recorded at each constraint step.
- **NFR-7 — Auditability.** Every automated decision and every human override shall
  be attributable to an actor and a run.

---

## 6. Security & Compliance Considerations

- **SC-1 — Location scoping.** Suggestions, runs and exceptions shall be scoped to
  the warehouses a principal is assigned to, via the existing `UserLocation`
  mechanism. *(PA-SC-1)*
- **SC-2 — Financial confidentiality.** Unit price, unit cost, budget figures and PO
  value shall be **absent, not blank**, for principals without the financial
  permission. *(PA-SC-2, extends F4.1 SC-2)*
- **SC-3 — Segregation: approve vs edit.** Approving an exception shall be a
  distinct permission from creating or editing a purchase order. The engine
  proposes; a different grant disposes. *(PA-SC-3)*
- **SC-4 — Segregation: autonomy.** Raising a vendor to auto-submit shall require an
  admin-level permission, separate from routine rule editing. *(PA-SC-4)*
- **SC-5 — Segregation: order vs receive.** Receiving against a PO shall be
  separately grantable from submitting one, mirroring F4.1's dispatch/receive
  split. *(PA-SC-5)*
- **SC-6 — Attribution.** Every generated PO shall record the run that produced it;
  every approval shall record the approver and the change made.
- **SC-7 — Spend control.** Automated ordering shall be bounded by a per-run value
  ceiling and a budget period, both enforced before any PO is submitted.

---

## 7. Edge Cases

| # | Case | Required behaviour |
| --- | --- | --- |
| EC-1 | Item stocked out at a store for several days | Those days excluded from averaging; exclusion visible on the suggestion. Otherwise the stockout teaches the system demand fell, suppressing the next order and extending the outage *(PA-3)* |
| EC-2 | Two vendors, same mean lead time, different variability | Different safety stock, with the difference attributable to the lead-time variability term *(PA-8)* |
| EC-3 | Perishable whose MOQ exceeds its shelf-life cap | No automatic order; exception raised; both the capped and MOQ quantities recorded *(PA-13)* |
| EC-4 | Approved but undispatched indent covering most of stock | Item still proposed for reorder — the stock is promised, not available *(PA-7)* |
| EC-5 | Draft PO exists for the item | Does not suppress a new suggestion. A submitted PO does *(PA-6)* |
| EC-6 | Vendor accepts orders only on set weekdays | Recommended order date falls on an accepted day, at least a protection period before depletion *(PA-15)* |
| EC-7 | Recommended order date already past | Line flagged overdue, sorted to top, shortfall shown in units and days *(PA-16)* |
| EC-8 | Re-run of the same warehouse and date | Existing draft amended, never duplicated *(NFR-5)* |
| EC-9 | New vendor with no lead-time history | Pessimistic default variability, `lead_time_unproven` flag, forced human approval *(PA-10, PA-21)* |
| EC-10 | Item with no eligible vendor | Reported as `no_vendor`, not silently omitted *(retained from F4.1 EC-4)* |
| EC-11 | Demand sample below minimum | `insufficient_history`, fallback chain applied, never treated as reliable *(PA-4)* |
| EC-12 | Past promotion inside the averaging window | Excluded from history so it does not inflate the baseline *(PA-5)* |
| EC-13 | Budget ceiling reached mid-run | Lowest-priority lines trimmed first by days-of-cover descending, flagged *(PA-12)* |
| EC-14 | POS unavailable for a store | Falls back to dispatch quantity with the source labelled on every affected suggestion *(PA-1, FRD §Risks)* |
| EC-15 | Kill switch engaged | Auto-generation suppressed on next run, run record shows it and why, manual PO path unaffected *(PA-23)* |
| EC-16 | Vendor short-ships habitually | Fill-rate adjustment raises the quantity, capped at 1.25× *(PA-12)* |

---

## 8. Acceptance Criteria

1. A PO submitted and later received produces a lead-time observation, and the
   vendor's measured lead-time mean and spread reflect it on the next metrics
   computation. *(FR-44)*
2. For an item stocked out at a store for three days, those days are excluded from
   the averaging window and the exclusion is visible on the suggestion. *(FR-5, EC-1)*
3. Two vendors with the same mean lead time but different variability produce
   different safety stock, and the difference is attributable to the lead-time
   variability term in the recorded basis. *(FR-14, EC-2)*
4. A perishable whose vendor MOQ exceeds its shelf-life cap produces no automatic
   order, raises the corresponding exception, and records both quantities.
   *(FR-21, EC-3)*
5. An item with an approved but undispatched indent covering most of its stock is
   proposed for reorder; removing the committed term causes the test to fail.
   *(FR-10, EC-4)*
6. A draft PO does not suppress a new suggestion for the same item; a submitted PO
   does. *(FR-9, EC-5)*
7. Given a vendor ordering only on Mondays and Thursdays, the recommended order date
   falls on a Monday or Thursday and is at least one protection period before the
   projected depletion date. *(FR-24, EC-6)*
8. Re-running the same run date does not create a second PO for the same vendor
   slot; it amends the existing draft. *(FR-48, NFR-5)*
9. A dry run writes suggestions and a run record and creates no purchase order of
   any kind. *(FR-47)*
10. Every generated line renders its full basis — inputs, intermediates, ordered
    constraint trail, demand source and sample size, vendors considered and rejected
    — within one click of the suggestions list. *(FR-38, FR-41)*
11. A principal without the financial permission sees no price, cost, PO value or
    budget figure anywhere in these screens; the columns are absent, not blank.
    *(SC-2)*
12. A user with the approval permission but not the PO-edit permission can approve
    and reject exceptions and cannot alter PO lines, and vice versa. *(SC-3)*
13. The kill switch stops auto-generation on the next run with no deployment, the
    run record shows it was suppressed and why, and a buyer can still raise a manual
    PO with no engine involvement. *(FR-36, FR-37, EC-15)*
14. A manually raised PO is stamped as manual in origin, counts toward on-order once
    submitted, and produces a lead-time observation on receipt exactly as an
    automatic one does. *(FR-9, FR-45)*
15. Replaying a stored run's inputs reproduces its output exactly. *(FR-40, NFR-2)*
16. Project quality gates pass: build, policy checks, unit and golden-file tests.

---

## 9. Out-of-Scope Items

Each deferred deliberately, with the reason recorded so it is not revisited by
accident.

| Item | Why |
| --- | --- |
| Statistical demand forecasting — seasonality, weather, local events | F5.2. This feature defines the interface it plugs into and ships a trailing-average implementation behind it |
| Store-level ordering and store reorder levels | F5.2's store side. This feature replenishes the warehouse only |
| Warehouse → store allocation when stock is short | Allocation is a separate decision from procurement. F4.1's reduced-approval behaviour stands |
| Vendor price negotiation, RFQ, contract management | Existing POM concern. This feature reads contract price, never sets it |
| Multi-echelon optimisation across warehouses | Single-warehouse replenishment first. Inter-warehouse transfers are not modelled |
| Redesign of existing PO, vendor or contract screens | Beyond an origin filter and approval actions. F4.2 held this line |
| Building manual PO creation | It already exists and is retained unchanged. This feature only stamps origin and counts it in the on-order position |
| Route planning, load building, delivery scheduling | Separate feature |
| Bulk import of masters | An import concern, not a screen |

---

## Open questions requiring a business decision

Carried from the FRD. Each blocks the phase noted.

| # | Question | Blocks |
| --- | --- | --- |
| 1 | Is POS sales data available per store per item per day, at what latency, and for how many stores at go-live? Determines whether the demand signal is real or a labelled fallback | Phase 1 |
| 2 | Who owns the auto-approval value ceiling and the budget period — finance or warehouse ops? An approval-hierarchy question, not a configuration one | Phase 3 |
| 3 | Are vendor order calendars contractual and known, or informal? If informal, the review period must be estimated from order history and that estimate needs review | Phase 2 |
| 4 | Does the warehouse hold batch and expiry today? The shelf-life cap needs receipt-level expiry to be more than an estimate | Phase 0 |
| 5 | One warehouse or several? If several serve overlapping stores, store→warehouse assignment must be authoritative before demand can be aggregated | Phase 1 |
| 6 | What is the current stockout and wastage baseline? Without it there is no way to state whether this worked | Phase 2 |

**[CLARIFIED] — ambiguities this PRD resolves.**

| Ambiguity in the FRD | Resolution |
| --- | --- |
| "Quarantined" appears in the inventory-position formula but nowhere else — no table, field or flow defines it | **Resolved in the spec (G-7):** rejected stock never posts to the ledger, so it never enters on-hand. Quarantine and rejection are one concept, and the term is structurally zero rather than merely unimplemented |
| The review period is specified from a vendor order calendar, but no requirement states behaviour when a vendor has no calendar | Where no calendar exists, the review period falls back to the run frequency, and the suggestion records that the calendar was assumed rather than known. Silently assuming daily ordering is the under-buffer FRD §2 warns about |
| Item class drives the default service level, but the FRD does not say where an item's class comes from | An item attribute with a documented global default. Classification itself (ABC analysis) is out of scope |
| "Landed unit price" is used for vendor selection without definition | Contract unit price for this release. Freight and duty allocation is a costing concern and out of scope |
| Cycle cover `C` defaults to 0, which makes order-up-to equal the reorder point and every order exactly one protection period | **Revised (spec G-5):** defaults to the vendor's order-cycle length. At `C = 0` the raw quantity is approximately zero at the moment of trigger, so the minimum order quantity silently decides every order — a degenerate case, not a sensible default |
