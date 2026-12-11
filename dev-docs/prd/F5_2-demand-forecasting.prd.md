# PRD — F5.2: POM Demand Planning & Forecasting (Store)

**Source FRD:** [`dev-docs/frd/F5_2-demand-forecasting_frd.md`](../frd/F5_2-demand-forecasting_frd.md)
**User journey & screen design:** [`dev-docs/ui/F5_2-demand-forecasting.user-journey.md`](../ui/F5_2-demand-forecasting.user-journey.md)
**Depends on:** F4.1 (distribution foundation — shipped) · F4.2 Phases 0–2 (shipped), **Phase 3 masters not built** · **F5.1 (PO automation — defines the demand interface this feature backs)**
**Supplies:** F5.1's demand interface, once the handover gate (FR-59) is passed

Requirement IDs trace to the FRD's `DF-n` clauses. Where this PRD resolves an
ambiguity the FRD left open, it is marked **[CLARIFIED]** with the reasoning.

---

## 1. Feature Overview

A demand estimate per **item, per store, per day**, over a forward horizon — and the
ordering policy that turns it into store reorder levels and suggested indent
quantities.

Three deliverables in dependency order:

1. **A forecast that is a distribution, not a number.** Mean, dispersion and a stored
   quantile set for every item-store-day.
2. **An ordering policy that reads that distribution**, producing reorder levels and
   suggested indent quantities that differ correctly between a samosa and a can of
   Coke — from one formula, driven by cost parameters, not from two code paths.
3. **A measurement layer** that tracks forecast accuracy and, more importantly,
   forecast *bias*, because a consistently high forecast on fresh items is consistent
   waste and nothing surfaces it today.

F5.1 defined a narrow demand interface and shipped a trailing average behind it.
**This feature replaces what sits behind that interface** without F5.1's engine
changing (§4.11).

**This feature does not decide what the warehouse buys.** It supplies the demand
signal; F5.1 owns the purchase decision. The boundary holds in both directions.

**Scope of the ordering side is stores, and suggestion only.** Store indents are
proposed for human review or submission (autonomy levels 0–1 in F5.1's scale). No
indent is auto-submitted by this feature.

---

## 2. Problem Statement

**A single number cannot serve two opposite failure modes.** Fifty samosas ordered
and sold out by noon is lost sales; fifty ordered and twenty sold is thirty in the
bin. Ordering to the average is optimal for neither — it is the quantity that is too
low half the time and too high the other half. The right quantity depends on the
*shape* of the demand distribution and the relative cost of the two errors.

**A trailing average is blind to Tuesday.** Day of week is the largest single signal
in store-level food retail, and a 28-day average smears it flat — the same samosa
quantity for a Sunday and a Tuesday, guaranteeing waste on one and a stockout on the
other. Every downstream calculation inherits that error.

**Sales are not demand.** Once an item sells out, the register stops counting the
customers who wanted it. Train on raw sales and the system learns that a stocked-out
item is unpopular, orders less of it, and stocks out sooner. This censoring is the
central data problem, it is invisible in every report the business has today, and it
must be handled before any model is worth building.

**Bias is the metric that maps to money, and nobody measures it.** A forecast can be
5% inaccurate in a way that costs nothing because errors cancel, or 5% inaccurate in
a way that bins thirty samosas a day for a year because they all point one way.
Accuracy without bias tracking is a number that improves while waste does not.

**The forecast today is a store manager's memory.** Often good — and undocumented,
unmeasurable, inconsistent between stores, and it leaves when they do. Replacing it
is not the goal; measuring it, matching it, and then beating it on the long tail
where nobody has attention to spare, is.

---

## 3. Business Objectives

| # | Objective | Measure |
| --- | --- | --- |
| BO-1 | Reduce waste on perishables | Waste units and value as a share of units received, per category, against the pre-launch baseline |
| BO-2 | Reduce lost sales at store level | Estimated lost sales units and margin, per category, against baseline |
| BO-3 | Make demand history defensible | Share of store-item-days with censoring assessed; share of unexplained anomalies attributed |
| BO-4 | Make forecast quality visible and directional | Signed bias per item-store per horizon, and the share of item-stores inside the bias threshold |
| BO-5 | Beat the store manager's memory on the long tail | Forecast WMAPE and bias versus the manager's own submitted quantities, per segment |
| BO-6 | Ground order quantities in cost, not in typed buffers | Share of item-stores whose service level is cost-derived rather than manually set |
| BO-7 | Improve the warehouse demand signal F5.1 consumes | Warehouse-horizon WMAPE and bias, forecast versus trailing average |
| BO-8 | Reduce store manager time spent deciding routine indent lines | Share of suggested lines submitted without a quantity edit |

**BO-1, BO-2 and BO-5 cannot be evidenced without a pre-launch baseline.** Current
waste and stockout rates per category, and current manager-ordered quantities, must
be captured before Phase 1 completes (FRD open question 10). Without them the
feature can be delivered but not claimed.

---

## 4. Functional Requirements

### 4.1 Demand history — making sales usable

- **FR-1** The system shall maintain a demand record per item, per store, per day,
  extending F5.1's existing daily demand record with an estimated demand value, a
  censoring flag, and the method by which censoring was detected. *(DF-1)*
- **FR-2** Raw recorded sales shall never be overwritten or adjusted. Estimated
  demand shall be stored alongside it. *(DF-1)*
- **FR-3** A store-item-day shall be flagged censored where any of the following
  holds: recorded stock reached zero during trading hours; zero sales occurred on a
  day the item normally sells; or sales stopped abnormally early relative to the
  item's typical inter-sale interval. *(DF-2)*
- **FR-4** Where store stock records are not reliable enough to detect a zero, the
  sales-pattern signals alone shall carry detection, and the resulting estimate shall
  carry lower confidence. The system shall not assume stock accuracy it does not
  have. *(DF-3)*
- **FR-5** Demand on a censored day shall be *estimated* rather than left at observed
  sales, by uplift from comparable uncensored days for the same item, store and
  weekday in nearby weeks, bounded by a configurable cap. *(DF-4)*
- **FR-6** Estimated values shall be labelled as estimated wherever they surface,
  including screens, exports and printed output. *(DF-4)*
- **FR-6a [CLARIFIED]** Where fewer than a configurable minimum of comparable
  uncensored days exist (default 3), the day shall be flagged censored, **no estimate
  shall be applied**, and the day shall be excluded from training. The FRD requires
  estimation but does not state behaviour when comparables are insufficient;
  uplifting from one or two thin comparables would fabricate the signal the feature
  exists to protect.
- **FR-7** Models shall train on estimated demand. *(DF-5)*
- **FR-8** Accuracy shall be reported against **both** estimated demand and raw
  sales. Scoring only against the estimate is scoring against the system's own
  assumption. *(DF-5)*
- **FR-9** Promotions, festivals, local events and store closures shall be recorded
  against the dates they applied, including retrospectively for historical periods.
  *(DF-6)*
- **FR-10** Where historical promotion records do not exist, affected periods shall
  be marked anomalous and down-weighted in training rather than taken at face value.
  An unrecorded past promotion learned as seasonality repeats every year. *(DF-6)*

### 4.2 Segmentation

- **FR-11** Items shall be segmented, and the segment shall determine the forecasting
  method: fast/regular, slow/intermittent, new/no-history, and new-store. *(DF-7)*
- **FR-12** Fast/regular items shall be forecast with level, trend, weekly
  seasonality, annual and festival effects, and promotion, event and weather effects.
  *(DF-7)*
- **FR-13** Slow/intermittent items shall be forecast with an intermittent-demand or
  count method. Standard smoothing shall not be applied to a mostly-zero series.
  *(DF-7)*
- **FR-14** Items below the minimum history sample shall inherit the profile of a
  comparable item in the same store and category, blending toward their own history
  as it accrues. The analog used shall be visible and human-correctable. *(DF-7)*
- **FR-15** Stores below the minimum trading history shall use a chain or cluster
  profile for the item, scaled by the store's observed total-basket index. *(DF-7)*
- **FR-16** Segmentation shall be recomputed on a schedule, not fixed at setup, and
  segment changes shall be recorded with their date. *(DF-8)*

### 4.3 The baseline

- **FR-17** A day-of-week-indexed seasonal naive forecast shall ship first and be
  retained **permanently** as the benchmark. *(DF-9)*
- **FR-18** No model shall be deployed to a segment unless it beats that baseline on
  backtest **for that segment**. *(DF-9)*
- **FR-19** Where the baseline remains the best available method for a segment or
  item, it shall be deployed and presented as a legitimate outcome, not as a failure
  or fallback state. *(DF-9)*

### 4.4 Forecast output

- **FR-20** Each forecast row shall carry a mean, a dispersion estimate, and a stored
  quantile set including at minimum p50, p80, p90, p95 and p98, plus any quantile a
  policy references. *(DF-10)*
- **FR-21** Quantiles shall derive from the model's own predictive distribution where
  it has one, otherwise from the empirical distribution of that item-segment's
  backtest residuals. An assumed normal distribution shall not be applied to a count
  series. *(DF-10)*
- **FR-22** Every forecast row shall record the run identifier, model identifier and
  version, segment, the feature values used, the fallback level applied if any, and a
  confidence value. *(DF-11)*
- **FR-23** Forecast rows shall be immutable. Corrections take the form of a new run,
  never an edit. *(DF-11)*

### 4.5 Adjustments and features

- **FR-24** Day of week shall be applied as a multiplicative index per item-store,
  estimated over a rolling window. *(DF-12)*
- **FR-25** Trend shall be damped, to prevent a short growth run projecting to
  implausible levels. *(DF-12)*
- **FR-26** Calendar features shall include annual and movable festivals, school
  terms, and the days *around* them — the day before a holiday often moves more than
  the holiday. *(DF-12)*
- **FR-27** Promotions shall be held as a structured record — mechanic, discount
  depth, display type, dates, item scope, store scope — with uplift learned from
  comparable past promotions on the item or its category, and a planned uplift
  enterable where no comparable exists. *(DF-12)*
- **FR-28** Local events shall be location-scoped calendar entries with an expected
  impact, enterable by store or area managers. *(DF-12)*
- **FR-29** Weather shall contribute forecast temperature and rainfall as features
  for weather-sensitive items only, and **sensitivity shall be learned from history,
  not declared** by a user. *(DF-12)*
- **FR-30** Store closures and partial-trading days shall be excluded from training,
  and forecast to zero for known future closures. A zero forecast arising from a
  closure shall be distinguishable from a zero arising from any other cause. *(DF-12)*
- **FR-31** Weather features shall use the forecast for future days and the
  observation for past days, and training features shall be built from the **forecast
  as it stood at the same horizon** where that history is available. *(DF-13)*

### 4.6 Fallbacks

- **FR-32** On any failure the fallback chain shall be: segment model → baseline →
  category profile → the manual rate on the policy row. *(DF-14)*
- **FR-33** The chain shall **never terminate at zero** for an item with demand
  history. *(DF-14)*
- **FR-34** The fallback level applied shall be recorded on the forecast row,
  reported per run, and alert above a configurable threshold. *(DF-14, §Risks)*

### 4.7 Service level derived from cost

- **FR-35** The target quantile shall be derived as `Cu / (Cu + Co)`, where `Cu` is
  the cost of being one unit short (lost gross margin, plus an optional goodwill
  term) and `Co` is the cost of being one unit long. *(DF-15)*
- **FR-36** `Co` for perishables shall be the full unit cost less any salvage value;
  for shelf-stable items it shall be the holding cost over the carry period. *(DF-15)*
- **FR-37** Perishable and shelf-stable behaviour shall differ only in cost
  parameters, not in logic. One mechanism, not two code paths. *(DF-16)*
- **FR-38** Where `Cu` or `Co` cannot be populated for an item, the policy row's
  manual service level shall apply and the item shall be flagged
  `service_level_unpriced`. The mechanism shall degrade rather than block. *(DF-16)*
- **FR-39** For perishables with a shelf life longer than one day, `Co` shall be
  scaled by the probability that the unit fails to sell within its remaining life,
  rather than treated as a total loss on day one. *(DF-17)*
- **FR-40** Goodwill shall be a configurable uplift on `Cu`, set per category,
  defaulting to zero, and exposed as an explicit lever rather than buried inside a
  service level. *(DF-18)*
- **FR-41** The derivation from cost inputs to target quantile shall be visible to a
  permitted user at the point the policy is set, and traceable from any order
  quantity it produced. *(DF-15, DF-16)*

### 4.8 Ordering policy

- **FR-42** The protection period shall be the store review period plus the store
  lead time. *(DF-19)*
- **FR-43** Demand over the protection period shall be the **sum of the daily
  forecast series** across those days, never a daily average multiplied out.
  Averaging discards exactly the day-of-week structure the forecast exists to
  capture. *(DF-19, DF-20)*
- **FR-44** The reorder level shall be the target quantile of demand over the
  protection period; the order-up-to level shall be the target quantile of demand
  over the protection period plus cycle cover; and the suggested quantity shall be
  order-up-to less available position (on hand plus in transit less committed).
  *(DF-19)*
- **FR-45** Perishable ordering shall exclude stock whose remaining shelf life does
  not cover the period it is being counted against. *(DF-21)*
- **FR-46** Shelf-stable ordering shall carry a non-zero cycle cover bounded by
  holding cost, shelf space and pack size; perishables shall use zero cycle cover.
  *(DF-22)*
- **FR-47** Constraints shall apply in a fixed, recorded order: presentation minimum
  (raise) → shelf capacity cap (trim) → pack or case rounding (raise) → shelf-life
  re-validation for perishables (trim or flag). *(DF-23)*
- **FR-48** Where the presentation minimum raises the quantity above the cost-optimal
  level, the additional units and their expected waste shall be recorded and reported.
  *(DF-24)*
- **FR-49** Suggested indents shall be created as a review worklist or a draft indent
  the store submits, and shall **never be auto-submitted** by this feature. *(DF-25)*
- **FR-50** Each suggestion shall record its ordered constraint trail and its decision
  basis, retrievable after the fact. *(DF-19, DF-23; mirrors F5.1 PA-24)*

### 4.9 Accuracy, bias and outcomes

- **FR-51** The following shall be computed per item-store and rolled up by store,
  category and segment, per period: signed bias percentage, tracking signal, WMAPE,
  MAE, RMSE, and quantile (pinball) loss at the target quantile. *(DF-26)*
- **FR-52** **MAPE shall not be used or displayed anywhere.** It is undefined on
  zero-sales days and explodes on low counts, which is most of a store's range.
  *(DF-26)*
- **FR-53** Bias shall be reported signed, so that errors do not cancel into a
  comfortable-looking number. *(DF-26)*
- **FR-54** Metrics shall be stored and reported **by horizon**, and the horizon at
  which the ordering decision is actually made shall be the default view. *(DF-27)*
- **FR-55** An item-store whose bias exceeds a threshold in a consistent direction
  for N consecutive periods shall be raised on a review worklist, ranked by waste or
  lost-sales value at risk, not by percentage error. *(DF-28)*
- **FR-56** Business outcomes shall be tracked alongside error metrics: waste units
  and value, estimated lost sales, days of cover, and service level achieved versus
  targeted. *(DF-29)*
- **FR-57** Outcome metrics and error metrics shall be reviewable together on one
  surface, because a model can improve WMAPE while waste rises. *(DF-29)*

### 4.10 Backtesting and model governance

- **FR-58** Backtesting shall use rolling-origin evaluation over held-out periods, at
  the decision horizon, per segment. *(DF-30)*
- **FR-59** Every model change shall be backtested against the incumbent before
  deployment, and the comparison stored. *(DF-30)*
- **FR-60** A challenger shall be able to run in shadow, writing forecasts that are
  scored but not acted on, and shadow output shall be unmistakably distinguishable
  from live output wherever it appears. *(DF-31)*
- **FR-61** Promotion of a challenger to champion shall require measured improvement
  **within each segment it serves**, not on the blended average. An aggregate win
  that loses on fresh items shall not be promotable. *(DF-31)*

### 4.11 Human overrides

- **FR-62** A human override of a forecast shall record the author, the reason, the
  original value, the override value and the date range it applies to. *(DF-32)*
- **FR-63** Overrides shall be scored against actual outcome in the same way a model
  is, and the scored outcome retained. *(DF-32)*
- **FR-64** Override scoring shall surface both: which item-stores the model is
  chronically wrong about, and — separately and under its own permission — which
  authors' overrides add value. *(DF-32)*
- **FR-64a [CLARIFIED]** Overrides shall apply to a bounded date range and expire
  automatically. The FRD specifies a date range on the record but not expiry
  behaviour; an open-ended override is a permanent fork of the forecast that no
  measurement loop will ever revisit.

### 4.12 Handover to F5.1

- **FR-65** F5.1's demand interface shall be **widened, not replaced**: a day-level
  series form returning date, mean, dispersion, quantiles, source and confidence
  shall be added alongside F5.1's existing scalar form, whose contract is unchanged.
  *(DF-33)*
- **FR-66** F5.1's engine shall consume the scalar form with no change to its
  calculation, constraint or ordering logic. *(DF-33)*
- **FR-67** Warehouse demand shall be the **sum of the served stores' forecast
  series**, plus the pipeline effect of any change in store safety-stock levels —
  never the trailing average of store consumption, and never indent history. *(DF-34)*
- **FR-68** Stores shall be forecast independently and summed, so that store-level
  ordering lumpiness is not propagated into the warehouse buffer. *(DF-35)*
- **FR-69** The replacement of F5.1's trailing average by the forecast shall be
  **gated on measured improvement at the warehouse decision horizon**. Until then the
  forecast runs in shadow and is reported. *(DF-36)*
- **FR-70** F5.1's demand source ranking shall gain `forecast` as a rank above the
  existing three, with the trailing average retained beneath it as the fallback when
  a forecast is unavailable or falls below a confidence floor. *(DF-37)*
- **FR-70a [CLARIFIED]** The confidence floor below which F5.1 falls back shall be an
  explicit, configurable value surfaced at the handover gate. The FRD requires the
  fallback but leaves the threshold unstated; an implicit floor cannot be reasoned
  about when a buyer asks why the warehouse reverted to the old signal.

### 4.13 Presentation requirements

These are requirements on what must be *conveyed*, not on how. Screen-level design is
in the user journey document.

- **FR-71** Any surface showing a forecast shall show its uncertainty. **A bare point
  value shall never be displayed** — in a table, chart, tile, tooltip or export — and
  no control shall exist to remove it. *(DF-39)*
- **FR-72** Recorded sales, estimated demand and forecast values shall be visually
  distinguishable wherever more than one appears. *(DF-1, DF-4, DF-39)*
- **FR-73** Every forecast quantity, order quantity, metric and verdict shall have a
  reachable derivation within one interaction. *(DF-11, DF-23, DF-39; extends F5.1
  PA-28)*
- **FR-74** A suggested indent shall show, within one click, its reorder level, the
  forecast behind it, days of cover and the ordered constraint trail. *(FRD
  acceptance 18)*
- **FR-75** No surface shall render zero where the underlying value is unknown or
  unavailable. This is the presentation half of FR-33. *(DF-14)*
- **FR-76** The system shall provide operational surfaces for: forecast viewing,
  accuracy and bias review, run and fallback inspection, suggested indents, policy
  and cost configuration, promotions, calendar events, and model governance. *(FRD
  §Screens)*

### 4.14 Configuration

- **FR-77** Every threshold shall resolve item → category → store → global, and the
  effective value together with the scope level that supplied it shall be visible
  wherever it is set. *(FRD §Configuration)*
- **FR-78** The forecast horizon shall default to 28 days in daily buckets and be
  configurable. *(FRD §Technical approach)*
- **FR-79** Runs shall be schedulable per store cluster, and shall additionally
  support on-demand, shadow and backtest modes. *(FRD §Technical approach)*

---

## 5. Non-Functional Requirements

- **NFR-1 — Reproducibility.** A run shall be keyed on scope, run date and mode;
  replaying its stored inputs shall reproduce its output exactly. This is the only
  way a disputed order quantity is resolvable weeks later. *(FRD §Technical approach;
  same discipline as F5.1 NFR-2)*
- **NFR-2 — Feature snapshot integrity.** Calendar, promotion, event and weather
  features shall be assembled once per run and stored with the forecast, never
  re-derived at scoring time. Re-derivation is how a model is quietly scored against
  features it never saw.
- **NFR-3 — Volume.** Sizing is a first-class concern: 3,000 items × 50 stores × 28
  days is roughly 4.2M rows per daily run. Partitioning, retention and batch scoring
  shall be in place from Phase 1, not retrofitted. *(DF-38)*
- **NFR-4 — Retention.** Superseded forecast runs shall be retained under an explicit
  policy — by default the latest run per target date plus one archived run per week
  for backtesting. *(DF-38)*
- **NFR-5 — Query discipline.** No interactive surface shall query the forecast store
  unpartitioned. Every interactive read shall be bounded by location, target-date
  range and run. Rollups shall be read from stored accuracy records, not computed
  on read. *(DF-38)*
- **NFR-6 — No external feed may fail a run.** On weather-provider outage, weather
  features shall degrade to climatological normals for the date and location,
  affected forecasts shall be marked, and the run shall complete. *(FRD §External
  dependencies)*
- **NFR-7 — Degradation is visible, never silent.** Every degraded state — fallback
  applied, stale run, shadow mode, low confidence, unpriced service level — shall be
  surfaced on the affected records and screens.
- **NFR-8 — Numeric integrity.** Quantities shall be held in base units and money in
  minor units; quantiles shall be stored and displayed unambiguously; rounding at
  each constraint step shall be explicit and recorded. Dispersion shall be handled
  and labelled as a standard deviation, never as a variance. *(mirrors F5.1 NFR-6 and
  its unit trap)*
- **NFR-9 — Auditability.** Every forecast, suggestion, override, cost-parameter
  change and model promotion shall be attributable to a run or an actor.
- **NFR-10 — Interface stability.** F5.1's scalar demand contract shall not change.
  Widening it shall not require any change to F5.1's engine. *(DF-33, FR-66)*
- **NFR-11 — Cadence, not latency.** The decision cadence is the indent cycle,
  measured in days. The system is not real-time, and no requirement shall be designed
  around sub-daily refresh. *(FRD §Technical approach)*
- **NFR-12 — Testability.** Golden-file scenarios shall exist per segment asserting
  the full decision basis: a strong day-of-week item, an intermittent item, an item
  with a censored week, a promoted item, an item in a store closure, an item with no
  cost data, a new item with no history, and a weather-sensitive item during a
  weather-feed outage. *(FRD §Testing)*

---

## 6. Security & Compliance Considerations

- **SC-1 — Store scoping.** Forecasts, suggestions, overrides, accuracy and outcome
  data shall be scoped to the stores a principal is assigned to, via the existing
  `UserLocation` mechanism. *(DF-SC-1)*
- **SC-2 — Financial confidentiality.** Unit cost, retail price, salvage, margin and
  waste value shall be **absent, not blank**, for principals without the financial
  view grant. Where a whole section would be empty it shall be omitted with a
  statement that the value is derived from data the principal cannot see. *(DF-SC-2,
  extends F4.1 SC-2)*
- **SC-3 — Segregation: override vs view.** Overriding a forecast shall be separately
  grantable from viewing one. *(DF-SC-3)*
- **SC-4 — Segregation: cost parameters vs routine policy.** Editing the cost
  parameters that drive the service level shall be an admin-level permission,
  distinct from routine policy editing, because changing a salvage value silently
  moves every order quantity for that item. Such changes shall be audited and shall
  preview their effect before commit. *(DF-SC-4)*
- **SC-5 — Segregation: model promotion.** Promoting a challenger to champion shall
  be admin-only and audited. *(DF-SC-5)*
- **SC-6 — Segregation: submit.** Submitting a store indent shall be separately
  grantable from viewing suggestions, mirroring F5.1's approve/edit split.
- **SC-7 — Attribution.** Every forecast row shall record its run; every suggestion
  its run and basis; every override its author and reason; every model promotion its
  approver and the evidence at the time.
- **SC-8 — Data integrity of the sales record.** Recorded sales shall be immutable to
  this feature. No path shall exist by which a censoring estimate modifies the
  underlying sales record. *(FR-2)*
- **SC-9 — Override visibility.** Per-author override quality shall be gated behind
  its own permission and shall not be the default presentation of override data.
  *(FR-64)*

---

## 7. Edge Cases

| # | Case | Required behaviour |
| --- | --- | --- |
| EC-1 | Item sells out at 2pm | Day flagged censored, estimated demand above recorded sales stored, raw sales unchanged, estimate labelled wherever displayed *(FR-1, FR-5, FR-6)* |
| EC-2 | Store stock records unreliable for fresh, so zero cannot be detected | Detection rests on sales-pattern signals alone; estimate carries lower confidence and says so *(FR-4)* |
| EC-3 | Censored day with fewer than the minimum comparable uncensored days | Flagged censored, no estimate applied, day excluded from training *(FR-6a)* |
| EC-4 | Single anomalous spike inside the comparable window | Uplift bounded by the configurable cap; the cap firing is recorded and reported *(FR-5)* |
| EC-5 | Historical promotion with no record | Period marked anomalous and down-weighted, not fitted as seasonality *(FR-10)* |
| EC-6 | Item with a strong day-of-week pattern | Materially different forecasts for Tuesday and Sunday, attributable to the day-of-week index in the stored features *(FR-24)* |
| EC-7 | Intermittent item selling roughly twice a week | Modelled as counts, not smoothed into decimals; forecast presented without false precision *(FR-13, FR-71)* |
| EC-8 | New item with no history | Analog-based cold start from a comparable item, blending to own history; analog visible and correctable; confidence low *(FR-14)* |
| EC-9 | New store below minimum trading history | Chain or cluster profile scaled by the store's observed basket index *(FR-15)* |
| EC-10 | Item with no cost data | Falls back to the manual service level, flagged `service_level_unpriced`, and still produces a suggestion *(FR-38)* |
| EC-11 | Two items, identical demand distribution, different `Co` | Different order quantities, traceable to the cost ratio in the recorded decision basis *(FR-35, FR-37)* |
| EC-12 | Three-day pastry versus one-day samosa | `Co` scaled by the probability of not selling within remaining life, producing different quantiles from the same mechanism *(FR-39)* |
| EC-13 | Perishable stock on hand that expires before the period it would cover | Excluded from available supply; the exclusion is stated on the suggestion *(FR-45)* |
| EC-14 | Presentation minimum exceeds the cost-optimal quantity | Quantity raised, additional units and expected waste recorded and reported *(FR-48)* |
| EC-15 | Protection period spans Friday to Monday | Demand summed day by day; substituting a daily average produces a different, wrong number and must fail its test *(FR-43)* |
| EC-16 | Known future store closure inside the horizon | Excluded from training, forecast zero, and rendered as a deliberate closure rather than an absent forecast *(FR-30, FR-75)* |
| EC-17 | Weather provider outage during a run | Run completes on climatological normals, affected forecasts marked, fallback count reported *(NFR-6, FR-34)* |
| EC-18 | Total model failure for an item | Falls back through baseline and category profile to the manual rate; never returns zero for an item with demand history *(FR-32, FR-33)* |
| EC-19 | Challenger improves the blended average and degrades perishables | Cannot be promoted; the per-segment result is the verdict *(FR-61)* |
| EC-20 | Model still loses to the seasonal naive baseline on a segment | Baseline stays deployed for that segment and is presented as a legitimate outcome *(FR-18, FR-19)* |
| EC-21 | Store manager overrides a forecast that was correct | Override recorded and scored against outcome; the result informs both the model review and override-quality reporting *(FR-62, FR-63)* |
| EC-22 | Two overlapping promotions on the same item and dates | Compounded effect computed and surfaced before commit; overlap is permitted but never silent *(FR-27)* |
| EC-23 | Forecast unavailable or below the confidence floor at F5.1's read | F5.1 falls back to the trailing average, and the fallback is visible on the affected suggestions *(FR-70, FR-70a)* |
| EC-24 | Run re-executed for the same scope, date and mode | Superseded rows are retained under the retention policy; forecast rows are never edited in place *(FR-23, NFR-1, NFR-4)* |
| EC-25 | Store user opens a cluster or warehouse view | Not available. Cross-store scopes are absent for principals without the assignment *(SC-1)* |

---

## 8. Acceptance Criteria

Traceable to the FRD's own acceptance list, extended where this PRD resolved an
ambiguity or the journey document added a design-level check.

1. For a store-item that sold out at 2pm, the day is flagged censored, an estimated
   demand above recorded sales is stored, raw sales are unchanged, and the estimate is
   labelled wherever displayed. *(FR-1, FR-5, FR-6; FRD 1)*
2. Training excludes raw sales for censored days; reverting to raw sales causes the
   affected item's forecast to fall, demonstrating the loop this closes. *(FR-7; FRD 2)*
3. A censored day with fewer than the minimum comparables is flagged, left
   uncorrected, and excluded from training. *(FR-6a, EC-3)*
4. An item with a strong day-of-week pattern produces materially different forecasts
   for a Tuesday and a Sunday, and the difference is attributable to the day-of-week
   index in the stored features. *(FR-24; FRD 3)*
5. Every forecast row carries a quantile set, and the ordering policy reads a quantile
   — not the mean plus a fixed buffer. *(FR-20, FR-44; FRD 4)*
6. Two items with identical demand distributions but different `Co` — one perishable
   with no salvage, one shelf-stable — produce different order quantities, and the
   difference traces to the cost ratio in the recorded decision basis. *(FR-35,
   FR-37; FRD 5)*
7. An item with no cost data falls back to a manual service level, is flagged
   `service_level_unpriced`, and still produces a suggestion. *(FR-38; FRD 6)*
8. Demand over the protection period is the sum of the daily forecast series;
   substituting a daily average fails the test for an item with day-of-week structure.
   *(FR-43; FRD 7)*
9. Bias is reported signed, per item-store, per horizon, and an item over-forecast for
   N consecutive periods appears on the review worklist ranked by value at risk.
   *(FR-53, FR-54, FR-55; FRD 8)*
10. WMAPE and pinball loss are computed and stored, and **MAPE appears nowhere** — no
    stored metric, no column, no export. *(FR-51, FR-52; FRD 9)*
11. Accuracy is reported at the decision horizon, not only one day ahead, and the
    horizon is named wherever a metric is shown. *(FR-54; FRD 10)*
12. Accuracy is reported against both estimated demand and raw sales, side by side.
    *(FR-8)*
13. A challenger model that improves the blended average but degrades the perishable
    segment cannot be promoted. *(FR-61; FRD 11)*
14. The seasonal naive baseline remains present and comparable after other models
    deploy, and a segment where it still wins keeps it deployed. *(FR-17, FR-19; FRD 9)*
15. A weather-feed outage completes the run using climatological normals, marks the
    affected forecasts, and reports the fallback count. No run fails on it. *(NFR-6,
    FR-34; FRD 12)*
16. A total model failure falls back through baseline and category profile to the
    manual rate, and never returns zero for an item with demand history. *(FR-32,
    FR-33; FRD 13)*
17. No surface renders zero where the value is unknown; a zero forecast is always
    attributable to a stated cause. *(FR-75, EC-16)*
18. F5.1 consumes the forecast through its existing scalar interface with no change to
    its engine; the series interface is available alongside. *(FR-65, FR-66, NFR-10;
    FRD 14)*
19. Warehouse demand equals the sum of served stores' forecast series, and a test
    substituting indent history fails. *(FR-67; FRD 15)*
20. The cutover from trailing average to forecast cannot occur without a stored
    comparison at the warehouse decision horizon showing improvement, and the
    trailing average remains available as fallback afterwards. *(FR-69, FR-70)*
21. A human override is stored with author and reason, expires on its date range, and
    is scored against actual outcome in the same period as the model it replaced.
    *(FR-62, FR-63, FR-64a; FRD 16)*
22. A forecast is never displayed as a bare point value without its uncertainty band,
    and no control exists to suppress it. *(FR-71; FRD 17)*
23. A suggested indent shows its reorder level, the forecast behind it, days of cover
    and the ordered constraint trail within one click, including steps that changed
    nothing. *(FR-47, FR-50, FR-74; FRD 18)*
24. A presentation-minimum override records the additional units and their expected
    waste, at the point it applies and in a standing report. *(FR-48; FRD 19)*
25. Waste, estimated lost sales, days of cover and achieved-versus-target service level
    are reported alongside error metrics on one surface. *(FR-56, FR-57)*
26. Store scoping holds: a store user sees their own store's forecasts, suggestions
    and accuracy, and no other store's; cross-store scopes are absent, not disabled.
    *(SC-1, EC-25; FRD 20)*
27. A principal without the financial view grant sees no cost, price, margin or waste
    value anywhere; the sections are absent, not blank. *(SC-2)*
28. Editing a cost parameter requires the admin grant, previews its effect before
    commit, and is audited. *(SC-4)*
29. Replaying a stored run's inputs reproduces its output exactly. *(NFR-1; FRD 21)*
30. Shadow and backtest output is unmistakably distinguishable from live output on
    every surface that shows it. *(FR-60)*
31. Project quality gates pass: build, policy checks, unit and golden-file tests,
    including one golden file per scenario listed in NFR-12. *(FRD 22)*

---

## 9. Out-of-Scope Items

Each deferred deliberately, with the reason recorded so it is not revisited by
accident.

| Item | Why |
| --- | --- |
| The warehouse purchase decision — reorder point, vendor choice, PO generation | F5.1. This feature stops at supplying demand |
| Price, markdown and promotion **optimisation** | This feature reads a promotion as an input and predicts its effect. Choosing the promotion is merchandising |
| Assortment and range decisions — which items a store should carry | Different decision, different owner. Forecasting an item a store does not stock is out |
| Intra-day and hourly forecasting, production scheduling | "How many samosas to fry at 4pm" is a real and separate question. Daily granularity first; day totals are its prerequisite |
| Cannibalisation and halo modelling across items | Deliberate v2. It needs a working single-item forecast to measure against |
| Automatic submission of store indents without a human | Suggested indents only, at autonomy levels 0–1. Level 2 for stores is a later decision |
| Multi-echelon inventory optimisation | Store forecast summed to warehouse is the model here. Joint optimisation is not |
| Store labour scheduling, space planning, planogram | Consumers of a forecast, not part of one |
| Model authoring or experimentation tooling | Models are registered, backtested and promoted here; they are not built here |
| KPI dashboards and trend analytics | D&R's remit. The accuracy and outcome surfaces here are review worklists |
| Store-facing mobile application | The admin dashboard is the delivery surface. A store app is a separate product question |
| Bulk import of policies and cost data | An import concern — **but see open question 4**, which may make it mandatory scope |

---

## Open questions requiring a business decision

Carried from the FRD, with the phase each blocks.

| # | Question | Blocks |
| --- | --- | --- |
| 1 | POS granularity and latency per store per item per day, and coverage at go-live. Shared with F5.1 open question 1 and blocking for both | Phase 0 |
| 2 | Is store-level stock on hand accurate enough to detect a zero, particularly for fresh? If not, censoring detection rests entirely on sales patterns and confidence drops accordingly | Phase 0 |
| 3 | Do structured promotion records exist historically, and will promotions be captured in advance going forward? If neither, promotional periods are down-weighted rather than modelled | Phase 0 |
| 4 | Is wastage recorded at item level in stores today, and at what granularity? Without it, `Co` is an assumption and the waste side of the outcome metrics cannot be measured | Phase 1 |
| 5 | Are item cost and retail price available per store, including local price variation? The cost ratio needs both | Phase 3 |
| 6 | What is the store indent cycle — fixed days or ad hoc — and what is the observed indent-to-shelf lead time? This sets the protection period | Phase 3 |
| 7 | Which weather provider, at what location granularity, and with what forecast history available for training? | Phase 4 |
| 8 | Who owns the local event calendar — head office, area managers or store managers — and what is the review path? | Phase 4 |
| 9 | Expected rate of new item and new store launches. High churn moves the analog-based cold start from an edge case to a main path | Phase 4 |
| 10 | What are the current waste and stockout baselines per category, and the current manager-ordered quantities? Without them there is no way to state whether any of this worked | Phase 1 |

**[CLARIFIED] — ambiguities this PRD resolves.**

| Ambiguity in the FRD | Resolution |
| --- | --- |
| DF-4 requires estimation on censored days but does not state behaviour when too few comparable uncensored days exist | **FR-6a:** flag, do not estimate, exclude from training. Uplifting from one or two thin comparables fabricates the signal the feature exists to protect, and does so invisibly |
| DF-32 records a date range on an override but does not state whether an override expires | **FR-64a:** overrides are bounded and expire automatically. An open-ended override is a permanent fork of the forecast that the scoring loop will never revisit |
| DF-37 requires F5.1 to fall back below "a confidence floor" but never defines or locates it | **FR-70a:** an explicit, configurable floor surfaced at the handover gate. An implicit threshold cannot be reasoned about when a buyer asks why the warehouse reverted to the old signal |
| DF-14's chain ends at "the manual rate on the policy row", but the policy row may itself be unpopulated for an unpriced item | The manual rate is a required field on the policy row wherever a policy exists; an item with no policy row is out of scope for ordering and is reported as such rather than forecast to zero. This keeps FR-33's never-zero invariant total rather than conditional |
| DF-26 defines metrics per item-store and rolled up, but does not say which is authoritative when they disagree (they will, since WMAPE does not average) | Rollups are computed from stored per-item-store results by the defined weighting, never by averaging percentages. The per-item-store row is authoritative; the rollup is derived |
| The FRD's screens table names `/store-orders` and `/replenishment/policies` but does not state whether the latter extends F5.1's rules screen or replaces it | It extends. F5.1's rules screen and F5.2's policy screen show the same effective-value resolution over one configuration set; two screens would give two answers to "what service level applies" |
