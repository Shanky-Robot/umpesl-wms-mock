# F5.2: POM — Demand Planning & Forecasting (Store)

## What

Produce a demand estimate **per item, per store, per day**, over a forward horizon —
and turn it into store reorder levels and indent quantities.

Three deliverables, in dependency order:

1. **A forecast that is a distribution, not a number.** Mean, dispersion and stored
   quantiles for each item-store-day.
2. **An ordering policy that reads that distribution**, producing reorder levels and
   suggested indent quantities that differ correctly between a samosa and a can of
   Coke.
3. **A measurement layer** that tracks forecast accuracy and, more importantly,
   forecast *bias* — because a consistently high forecast on fresh items is
   consistent waste, and today nothing surfaces it.

F5.1 defined a narrow demand interface and shipped a trailing average behind it.
**This FRD replaces what is behind that interface**, and does so without F5.1's
engine changing (§Handover to F5.1).

**This FRD does not decide what the warehouse buys.** It supplies the demand signal;
F5.1 owns the purchase decision. The boundary is deliberate and it holds in both
directions.

## Why

**The two failure modes pull opposite ways, and a single number cannot serve both.**
Fifty samosas ordered and sold out by noon is lost sales. Fifty ordered and twenty
sold is thirty in the bin. Ordering to the *average* is optimal for neither — it is
the quantity that is too low half the time and too high the other half. What decides
the right quantity is the shape of the demand distribution and the relative cost of
the two errors. That is why this FRD forecasts a distribution and derives the order
quantity from a cost ratio rather than from a mean plus a manually chosen buffer.

**A trailing average is blind to Tuesday.** Day of week is the largest single signal
in store-level food retail, and a 28-day average smears it flat — the same samosa
quantity for a Sunday and a Tuesday, guaranteeing waste on one and a stockout on the
other. Every downstream calculation inherits that error.

**Sales are not demand.** Once an item sells out, the register stops counting the
customers who wanted it. Train on raw sales and the system learns that a stocked-out
item is unpopular, orders less of it, and stocks out sooner. This censoring is the
central data problem in demand forecasting, it is invisible in every report the
business currently has, and it must be handled before any model is worth building.

**Bias is the metric that maps to money, and nobody measures it.** A forecast can be
5% inaccurate in a way that costs nothing (errors cancel) or 5% inaccurate in a way
that bins thirty samosas a day for a year (errors all point one way). Accuracy
without bias tracking is a number that improves while waste does not.

**The forecast today is a store manager's memory.** It is often good. It is also
undocumented, unmeasurable, inconsistent between stores, and it walks out of the
door when they do. Replacing it is not the goal — measuring it, matching it, and
then beating it on the long tail where nobody has attention to spare, is.

---

## Scope boundary

**In scope**

- Daily demand forecast per item, per store, over a rolling horizon, with a
  distribution — not a point estimate alone.
- Lost-sales estimation and stockout censoring correction on the history used.
- Day-of-week, trend, annual and festival seasonality; promotion, local event and
  weather adjustments.
- Item segmentation (fast / slow-intermittent / new) with a model per segment, and a
  naive baseline every model must beat.
- Service level derived per item from the cost of a lost sale versus the cost of
  waste.
- Store ordering policy: reorder levels, order-up-to levels, suggested indent
  quantities, differentiated for perishable and shelf-stable.
- Forecast accuracy and bias measurement, alerting, and backtesting.
- Human overrides — and measurement of whether they helped.
- Backing F5.1's demand interface with the forecast, including warehouse-level
  aggregation.

**Out of scope**

| Item | Why |
| --- | --- |
| The warehouse purchase decision — reorder point, vendor choice, PO generation | F5.1. This FRD stops at supplying demand |
| Price, markdown and promotion *optimisation* | This FRD reads a promotion as an input and predicts its effect. Choosing the promotion is merchandising |
| Assortment and range decisions — which items a store should carry | Different decision, different owner. Forecasting an item a store does not stock is out |
| Intra-day / hourly forecasting and production scheduling | "How many samosas to fry at 4pm" is a real question and a separate one. Daily granularity first; the day totals are its prerequisite anyway |
| Cannibalisation and halo modelling across items | Deliberate v2. It needs a working single-item forecast to measure against |
| Automatic submission of store indents without a human | Suggested indents only, at autonomy levels 0–1 (F5.1 PA-19). Level 2 for stores is a later decision |
| Multi-echelon inventory optimisation | Store forecast summed to warehouse is the model here. Joint optimisation is not |
| Store labour scheduling, space planning, planogram | Consumers of a forecast, not part of one |

---

## Concepts this FRD depends on

| Term | Meaning here |
| --- | --- |
| **Demand** | What customers would have bought given full availability |
| **Sales** | What was recorded at the register — `min(demand, availability)` |
| **Censored day** | A store-item-day where availability bound sales, so sales understate demand |
| **Horizon** | How far ahead a forecast run predicts (default 28 days, daily buckets) |
| **Store review period** | The gap between indent opportunities for that store |
| **Store lead time** | Indent submitted → goods on the store shelf (warehouse approval, dispatch, transit, putaway) |
| **Protection period** | Review period + store lead time — the window an order must cover |
| **Presentation minimum** | Stock needed to make the shelf look stocked, independent of demand |
| **Point forecast** | The expected value. Never sufficient on its own for an ordering decision |
| **Quantile forecast** | The level demand will not exceed with probability *q*. This is what orders are built from |

---

## Demand history: making sales usable

Nothing downstream is better than this section. It is Phase 0 for that reason.

**DF-1.** The system maintains `item_daily_demand` per item, per store, per day —
already introduced by F5.1 — extended with `demand_estimated`, `was_censored`, and
`censoring_method`. Raw sales are never overwritten; the estimate sits alongside.

**DF-2.** A store-item-day is flagged censored when any of the following holds:

| Signal | Detection |
| --- | --- |
| Recorded stock reached zero during trading hours | Ledger position, where store stock is tracked |
| Zero sales on a day the item normally sells | Zero against a non-zero day-of-week profile |
| Sales stopped abnormally early | Gap since last sale exceeds a multiple of the item's typical inter-sale interval |

**DF-3.** Where store stock records are not reliable enough to detect zero — likely
for fresh — the sales-pattern signals in DF-2 carry the detection alone, and the
suggestion carries lower confidence. The system must not assume stock accuracy it
does not have.

**DF-4.** Demand on a censored day is *estimated*, not left as observed sales: uplift
from comparable uncensored days (same item, same store, same weekday, nearest weeks),
bounded by a configurable cap so a single bad day cannot inflate the profile.
Estimated values are labelled everywhere they surface.

**DF-5.** Models train on `demand_estimated`. Accuracy is reported against *both*
estimated demand and raw sales, because scoring only against the estimate is scoring
against the system's own assumption.

**DF-6.** Promotions, festivals, local events and store closures are recorded against
the dates they applied, including retrospectively for history. An unrecorded past
promotion is a spike the model will learn as seasonality and repeat every year. If
historical promotion records do not exist, affected periods are marked as anomalous
and down-weighted rather than taken at face value.

---

## The forecast

### DF-7 — Segment first, model second

One model across a supermarket's range is a model tuned for none of it. Items are
segmented, and the segment determines the method:

| Segment | Definition | Method |
| --- | --- | --- |
| **Fast / regular** | Sells most days, meaningful daily volume | Level + trend + weekly seasonality + annual/festival + event, promo and weather effects |
| **Slow / intermittent** | Frequent zero days, low counts | Intermittent-demand method (Croston/SBA class) or a count model. Standard smoothing on a mostly-zero series produces confident nonsense |
| **New / no history** | Below the minimum sample | Analog-based: inherit the profile of a similar item in the same store and category, blending to its own history as that accrues |
| **New store** | Store below the minimum trading history | Chain or cluster profile for the item, scaled by the store's observed total-basket index |

**DF-8.** Segmentation is recomputed on a schedule, not fixed at setup. Items move
between segments as they mature, promote and decline.

### DF-9 — The baseline is the yardstick

A day-of-week-indexed seasonal naive forecast ships first and is retained
permanently as the benchmark. **No model may be deployed to a segment unless it beats
that baseline on backtest for that segment.** This is stated as a requirement rather
than a practice because sophisticated models routinely lose to seasonal naive on long-tail
retail items, and without a standing benchmark that loss is invisible.

### DF-10 — The output is a distribution

Each forecast row carries the mean, a dispersion estimate, and a stored quantile set
(p50, p80, p90, p95, p98, plus any quantile a policy references). Quantiles come from
the model's own predictive distribution where it has one, otherwise from the empirical
distribution of that item-segment's backtest residuals — never from an assumed normal
applied to a count series that is plainly not normal.

**DF-11.** Every forecast row records: run id, model id and version, segment, the
feature values used, the fallback level applied if any, and a confidence band. Rows
are immutable. The same reasoning as F5.1 PA-24 — the inputs move daily, and last
Tuesday's order can only be defended with last Tuesday's numbers.

### DF-12 — Adjustments

| Factor | Treatment |
| --- | --- |
| **Day of week** | Multiplicative index per item-store, estimated over a rolling window |
| **Trend** | Damped, to prevent a short growth run projecting to implausible levels |
| **Annual / festival** | Calendar features including movable festivals, school terms, and the days *around* them — the day before a holiday often moves more than the holiday |
| **Promotion** | Structured record: mechanic, discount depth, display, dates, store scope. Uplift learned from comparable past promotions on the item or its category; a planned uplift can be entered where no comparable exists |
| **Local events** | Location-scoped calendar entries with an expected impact, entered by store or area managers |
| **Weather** | Forecast temperature and rainfall as features for weather-sensitive items only. Sensitivity is *learned*, not declared — an item is weather-sensitive if its history says so |
| **Store closure / partial trading** | Excluded from training, and forecast to zero for known future closures |

**DF-13.** Weather uses the forecast for future days and the observation for past
days. Training on observations while predicting from forecasts introduces a bias the
model cannot see, so the training features must be built from the *forecast as it
stood* at the same horizon where that history is available.

**DF-14.** The fallback chain on any failure is: segment model → baseline → category
profile → manual rate on the policy row. **It never falls back to zero.** A
forecasting outage that returns zero demand silently stops all ordering, and would be
discovered as empty shelves several days later.

---

## From forecast to order quantity

This is where the requirement's perishable/shelf-stable distinction is resolved — and
it resolves into one mechanism, not two code paths.

### DF-15 — Service level is derived from cost, not chosen by hand

The right quantity to order is the one where the expected cost of one more unit
equals the expected cost of one fewer. That gives a target quantile:

```
Cu = cost of being one unit short  = lost gross margin (+ optional goodwill term)
Co = cost of being one unit long   = for perishables: full cost, less any salvage
                                     for shelf-stable: holding cost over the carry period
target_quantile = Cu / (Cu + Co)
order to the target_quantile of the demand distribution over the protection period
```

Worked, with the requirement's own two examples:

| | Samosa (perishable) | Coke can (shelf-stable) |
| --- | --- | --- |
| Cost | ₹10 | ₹20 |
| Retail | ₹25 | ₹30 |
| `Cu` (lost margin) | ₹15 | ₹10 |
| `Co` | ₹10 — unsold is a total loss | ~₹0.30 — carried, not lost; capital + space for a few days |
| **Target quantile** | **0.60** | **0.97** |
| Effect | Deliberately under-serves. Being short some days is cheaper than binning | Covers nearly all plausible demand. Being short is expensive, being long is nearly free |

**DF-16.** The same formula produces both behaviours. Perishable and shelf-stable
differ in their *cost parameters*, not in their logic — matching F5.1 PA-14. Where
`Co` or `Cu` cannot be populated for an item, the policy row's manual service level
applies and the item is flagged `service_level_unpriced`.

**DF-17.** For perishables with a shelf life longer than one day, `Co` is scaled by
the probability the unit fails to sell within its remaining life, rather than treated
as a total loss on day one. A three-day pastry is not a one-day samosa.

**DF-18.** Goodwill — the cost of a customer who leaves and shops elsewhere — is a
configurable uplift on `Cu`, set per category, defaulting to zero. It is real and it
is not measurable from till data, so it is exposed as an explicit lever rather than
buried in a fudged service level.

### DF-19 — Ordering policy

```
protection_period P = store_review_period + store_lead_time
demand over P       = the forecast series summed across those days (not d̄ × P)
reorder_level       = quantile(target, demand over P)
order_up_to     S   = quantile(target, demand over P + cycle_cover)
suggested_qty       = S − (on_hand + in_transit − committed)
```

**DF-20.** Demand over the protection period is the **sum of the daily forecast
series**, never a daily average multiplied out. Averaging discards exactly the
day-of-week structure the forecast exists to capture — a Friday-to-Monday cover is a
different number from a Tuesday-to-Friday cover for the same item.

**DF-21.** Perishable ordering ignores stock whose remaining shelf life does not
cover the period it is being counted against. Twenty samosas on hand at 8pm are not
supply for tomorrow.

**DF-22.** Shelf-stable ordering carries a non-zero `cycle_cover`, bounded by holding
cost, shelf space and pack size — the requirement's "order to cover near-term demand
only". Perishables use `cycle_cover = 0`.

**DF-23.** Constraints apply in a fixed, recorded order, as in F5.1 PA-12:
presentation minimum (raise) → shelf capacity cap (trim) → pack/case rounding
(raise) → shelf-life re-validation for perishables (trim, or flag).

**DF-24.** The presentation minimum can override the cost-optimal quantity upward.
When it does, the extra units and their expected waste are recorded and reported, so
the merchandising choice to keep a shelf looking full carries a visible price rather
than an invisible one.

**DF-25.** Suggested indents are created at autonomy level 0 or 1 (F5.1 PA-19): a
worklist the store reviews, or a draft indent it submits. Never auto-submitted in
this FRD.

---

## Accuracy and bias

The requirement is explicit that bias matters most. The measurement design follows
that.

**DF-26.** Metrics computed per item-store, rolled up by store, category and segment,
per period:

| Metric | Definition | Why this one |
| --- | --- | --- |
| **Bias %** | `Σ(forecast − actual) / Σ actual` | The headline. Signed, so errors do not cancel into a comfortable-looking number |
| **Tracking signal** | Cumulative error / mean absolute deviation | Catches drift into bias before a single period looks bad |
| **WMAPE** | `Σ|forecast − actual| / Σ actual` | Volume-weighted. **MAPE is not used** — it is undefined on zero-sales days and explodes on low counts, which is most of a store's range |
| **MAE / RMSE** | Absolute and squared error | Comparability across model changes |
| **Quantile / pinball loss** | Loss at the target quantile | The forecast is used as a quantile, so it must be scored as one. Scoring only the mean measures the wrong thing |

**DF-27.** Accuracy is measured at the horizon the decision is actually made at. A
one-day-ahead forecast being excellent is irrelevant if orders are placed four days
ahead. Metrics are stored by horizon.

**DF-28.** Bias alerting: an item-store whose bias exceeds a threshold in a consistent
direction for N consecutive periods is raised on a review worklist, highest waste or
lost-sales value first. Chronic over-forecasting on fresh items is the specific
failure this exists to catch.

**DF-29.** Business outcomes are tracked alongside error metrics — waste units and
value, estimated lost sales, days of cover, service level achieved versus targeted. A
model can improve WMAPE while waste rises; only the outcome metrics reveal it.

**DF-30.** Backtesting uses rolling-origin evaluation over held-out periods, at the
decision horizon, per segment. Every model change is backtested against the incumbent
before deployment, and the comparison is stored.

**DF-31.** Champion/challenger: a challenger runs in shadow, writing forecasts that
are scored but not acted on. Promotion requires measured improvement **within each
segment**, not on the blended average — an aggregate win that loses on fresh items is
a loss.

**DF-32.** Human overrides are recorded with author, reason and the original value,
and scored against outcome the same way a model is. Two things come out of this that
nothing else provides: which store managers' overrides genuinely add value, and which
items the model is chronically wrong about in a way the overriders have already
spotted.

---

## Handover to F5.1

**DF-33.** The interface F5.1 specified is widened, not replaced:

```
getDemandSeries(item_id, location_id, from_date, to_date)
  → [ { date, mean, std_dev, quantiles{}, source, confidence } ]

getDemand(item_id, location_id, from_date, to_date)     // F5.1's existing signature
  → derived aggregate over the series — unchanged contract
```

F5.1's engine consumes the scalar form and does not change. Callers that need
day-level structure move to the series form. This is why the interface was pinned in
F5.1 rather than left implicit.

**DF-34.** Warehouse demand becomes the **sum of the served stores' forecast series**,
plus the pipeline effect of any change in store safety-stock levels — not the trailing
average of store consumption, and never indent history.

**DF-35.** Forecasting each store independently and summing dampens the bullwhip
effect: store-level ordering lumpiness (pack rounding, indent cycles, manager
behaviour) is order noise, not demand, and aggregating orders propagates it into the
warehouse's buffer. Aggregating *forecasts* does not.

**DF-36.** The handover is gated: the forecast replaces the trailing average in F5.1
only after it beats it on backtest at the warehouse decision horizon. Until then it
runs in shadow and is reported.

**DF-37.** F5.1's demand source ranking (PA-1) gains a rank above the existing three:
`forecast`, with `pos_sale`-derived trailing average retained beneath it as the
fallback when a forecast is unavailable or has fallen back below a confidence floor.

---

## Data model

Additive over F4.1 and F5.1.

### New tables

| Table | Purpose | Key fields |
| --- | --- | --- |
| `forecast_run` | Run header | `run_id`, `location_scope`, `horizon_days`, `mode` (`live`/`shadow`/`backtest`), `started_at`, `engine_version` |
| `forecast` | The output, one row per item-store-day-run | `run_id`, `item_id`, `location_id`, `target_date`, `mean`, `std_dev`, `quantiles` (jsonb), `model_id`, `segment`, `fallback_level`, `confidence`, `features` (jsonb) |
| `forecast_model` | Model registry | `model_id`, `family`, `version`, `segment`, `trained_at`, `params`, `status` (`champion`/`challenger`/`retired`) |
| `model_assignment` | Which model serves which items | `scope` (segment/category/item-location), `model_id`, `effective_from` |
| `forecast_accuracy` | Scored results | `item_id`, `location_id`, `period`, `horizon_days`, `model_id`, `bias_pct`, `tracking_signal`, `wmape`, `mae`, `pinball_loss`, `actual_source` |
| `forecast_override` | Human adjustment | `item_id`, `location_id`, `date_range`, `original_value`, `override_value`, `reason`, `author`, `scored_outcome` |
| `promotion` | Structured promotion record | `item_scope`, `location_scope`, `date_from`, `date_to`, `mechanic`, `discount_pct`, `display_type`, `planned_uplift`, `actual_uplift` |
| `calendar_event` | Holidays, festivals, local events, closures | `location_scope`, `date_from`, `date_to`, `event_type`, `expected_impact`, `is_movable` |
| `weather_daily` | Observation and forecast per store-day | `location_id`, `date`, `is_forecast`, `forecast_issued_at`, `temp_max`, `temp_min`, `rainfall_mm`, `provider` |
| `item_demand_profile` | Segmentation and profile | `item_id`, `location_id`, `segment`, `dow_index` (jsonb), `volatility_class`, `weather_sensitivity`, `computed_at` |
| `store_replenishment_policy` | Ordering parameters per item-store | `service_level_target`, `unit_cost`, `retail_price`, `salvage_value`, `goodwill_uplift`, `review_period_days`, `store_lead_time_days`, `cycle_cover_days`, `presentation_min`, `shelf_capacity`, `pack_size` |
| `store_order_suggestion` | Suggested indent worklist | `run_id`, `item_id`, `location_id`, `reorder_level`, `order_up_to`, `suggested_qty`, `constraint_trail` (jsonb), `decision_basis` (jsonb), `status`, `indent_id` |

### Extensions to existing tables

| Table | Added | Why |
| --- | --- | --- |
| `item_daily_demand` (F5.1) | `demand_estimated`, `was_censored`, `censoring_method`, `is_anomalous`, `anomaly_reason` | DF-1 to DF-6. The table F5.1 built for trailing averages becomes the training set |
| `demand_override` (F5.1) | `promotion_id` link | F5.1's manual multiplier is retained as the escape hatch; a structured `promotion` supersedes it as the normal path. Two mechanisms, one clearly primary |
| `item` | `salvage_value`, `weather_sensitive` (derived), `demand_segment` (derived) | Cost ratio and segmentation |
| `indent` | `origin` (`manual`/`suggested`), `suggestion_id` | Mirrors F5.1's `purchase_order.origin`, and lets override rate be measured |

**DF-38.** `forecast` is the largest table in the system by a wide margin — items ×
stores × horizon × runs. It is partitioned by target date, carries a retention policy
for superseded runs (default: keep the latest run per target date, plus one archived
run per week for backtesting), and no interactive screen queries it unpartitioned.

---

## Screens

Follows F4.2's conventions throughout — forked `DataTable`, `ModuleGate` on the page,
`PermissionGate` on actions, `SecureField` on money.

| Route | What it does |
| --- | --- |
| `/forecasts` | Item-store forecast viewer: sales and estimated-demand history, forward forecast with its band, events and promotions marked on the timeline, censored days shaded. Override action |
| `/forecasts/accuracy` | The bias and accuracy worklist. Filter by store, category, segment, horizon. Sorted by value at risk, not by percentage error — a 40% error on a slow line matters less than 6% on the top seller |
| `/forecasts/runs` | Run history, model versions in effect, fallback counts, backtest comparisons, champion/challenger status |
| `/store-orders` | Suggested indent worklist per store: suggested quantity, the reorder level behind it, days of cover, and the constraint trail. Edit and submit → creates the indent |
| `/promotions` | Promotion calendar, expected uplift, and post-event planned-versus-actual |
| `/calendar-events` | Festivals, holidays, local events, closures, scoped by location |
| `/replenishment/policies` | Extends F5.1's rules screen: service level, cost inputs, review period, presentation minimum — showing the **effective** value and which scope level it came from |

**DF-39.** Any screen showing a forecast shows its uncertainty. A bare point number
presented without a band invites false precision and is the fastest way to lose a
store manager's trust the first time it is wrong.

### Access control

| Ref | Rule |
| --- | --- |
| DF-SC-1 | Forecasts, suggestions and accuracy are scoped to the stores a principal is assigned to, via the `UserLocation` mechanism F4.2 makes configurable |
| DF-SC-2 | `unit_cost`, `retail_price`, margin and waste value are absent — not blank — without the financial-view grant (extends F4.1 SC-2) |
| DF-SC-3 | Overriding a forecast is separately grantable from viewing one |
| DF-SC-4 | Editing cost parameters that drive the service level is an admin permission, distinct from routine policy editing — changing `salvage_value` silently moves every order quantity for that item |
| DF-SC-5 | Promoting a challenger model to champion is admin-only and audited |

---

## Technical approach

**Scheduling.** Nightly per store cluster, plus on-demand and shadow runs. Daily
buckets, 28-day rolling horizon by default. Not real-time: the decision cadence is the
indent cycle, measured in days.

**Reproducibility.** A run is keyed on `(scope, run_date, mode)`; forecast rows are
immutable and stamped with model version and feature snapshot. Replaying a run's
stored inputs reproduces its output exactly — the same discipline as F5.1 PA-25, and
the only way a disputed order quantity is resolvable weeks later.

**Feature building.** Calendar, promotion, event and weather features are assembled
into a feature snapshot per run and stored with the forecast, rather than re-derived
at scoring time. Re-derivation is how a model quietly gets scored against features it
never saw.

**External dependencies.** The weather provider is the only hard external dependency.
On outage, weather features degrade to climatological normals for the date and
location, the affected forecasts carry `fallback_level = weather_normals`, and the run
completes. No external feed may be able to fail the run.

**Volume.** Sizing is a first-class concern: 3,000 items × 50 stores × 28 days is
~4.2M rows per daily run. Partitioning, retention (DF-38) and batch scoring are
required from Phase 1, not retrofitted.

**Configuration.** Every threshold resolves item → category → store → global, and the
policy screen shows which level supplied the effective value.

**Testing.** Golden-file scenarios per segment, asserting the full `decision_basis`:
a strong day-of-week item, an intermittent item, an item with a censored week, a
promoted item, an item in a store closure, an item with no cost data, a new item with
no history, and a weather-sensitive item on a weather-feed outage.

---

## Risks

| Risk | Mitigation |
| --- | --- |
| **Censored demand is not detectable.** If store stock records are unreliable for fresh — likely — the zero-stock signal is unusable and the whole correction rests on sales patterns | DF-2 provides three independent signals and DF-3 requires the system to work from sales patterns alone, with lowered confidence. Open question 2 sizes the problem before Phase 0 commits |
| **Promotion history does not exist.** Without it the model learns past promotions as annual seasonality and repeats them forever | DF-6 marks unexplained historical spikes as anomalous and down-weights them rather than fitting them. Capturing promotions going forward is Phase 0 scope for exactly this reason |
| **Cost data is missing, so service level cannot be derived** | DF-16 falls back to a manual service level with the item flagged. The mechanism degrades to the status quo rather than blocking |
| **A model that beats the baseline on average and loses on fresh** | DF-31 requires per-segment improvement for promotion. Aggregate wins are not accepted |
| **Optimising error while waste rises** | DF-29 tracks business outcomes alongside error metrics; the two are reviewed together or not at all |
| **Over-modelling the long tail.** Effort spent on items where seasonal naive is unbeatable | DF-9's standing baseline makes that visible immediately rather than after a quarter |
| **Forecast volume** | DF-38: partitioned, retention-bounded, no unpartitioned interactive queries |
| **Silent zero.** A model failure returning zero demand stops ordering, and is noticed as empty shelves days later | DF-14's fallback chain never terminates at zero; fallback counts are reported per run and alert above a threshold |
| **Override churn.** Managers override everything, and the model never gets a fair measurement | DF-32 scores overrides against outcomes, making the conversation evidential rather than positional |
| **False precision.** A confident daily number for an item selling two a week | DF-39 requires the band; the intermittent segment is modelled as counts, not smoothed into decimals |
| **Scope creep into pricing and assortment** | Both explicitly out of scope. This FRD reads a promotion; it never proposes one |

---

## Sequencing

| Phase | Delivers | Rough size |
| --- | --- | --- |
| **0** | Demand history you can trust: censoring detection, lost-sales estimation, anomaly marking, promotion and event capture going forward | M |
| **1** | Baseline forecast (day-of-week seasonal naive) with a distribution, accuracy and bias measurement, backtest harness, forecast viewer | M |
| **2** | Handover to F5.1: series interface, warehouse aggregation, shadow comparison against the trailing average, cutover on evidence (DF-36) | S |
| **3** | Store ordering: cost-derived service levels, reorder levels, order-up-to, suggested indents, policy screen | L |
| **4** | Segmented statistical models, promotion / event / weather features, champion-challenger, override scoring | L |

**Stop-anywhere property.** After Phase 0 the business has, for the first time, a
defensible estimate of what customers actually wanted rather than what the till
recorded — valuable on its own, and history that cannot be reconstructed later, which
is why it is first. After Phase 1 there is a forecast and, more importantly, a
measuring stick: how good is the current process, per item, per store. After Phase 2
the warehouse is ordering against a forward view. After Phase 3 stores get suggested
indents. Phase 4 improves the number that everything else is already wired to consume.

**Phase 1's baseline is not a throwaway.** It ships to production, feeds Phase 2 and 3
if Phase 4 slips, and remains the permanent benchmark afterwards.

---

## Acceptance

1. For a store-item that sold out at 2pm, the day is flagged censored, an estimated
   demand above recorded sales is stored, raw sales are unchanged, and the estimate is
   labelled wherever it is displayed.
2. Training excludes raw sales for censored days; a test that reverts to raw sales
   causes the affected item's forecast to fall, demonstrating the loop DF-5 closes.
3. An item with a strong day-of-week pattern produces materially different forecasts
   for a Tuesday and a Sunday, and the difference is attributable to the day-of-week
   index in the stored features.
4. Every forecast row carries a quantile set, and the ordering policy reads a quantile
   — not the mean plus a fixed buffer.
5. Two items with identical demand distributions but different `Co` — one perishable
   with no salvage, one shelf-stable — produce different order quantities, and the
   difference traces to the cost ratio in `decision_basis`.
6. An item with no cost data falls back to a manual service level, is flagged
   `service_level_unpriced`, and still produces a suggestion.
7. Demand over the protection period is the sum of the daily forecast series;
   substituting a daily average fails the test for an item with day-of-week structure.
8. Bias is reported signed, per item-store, per horizon, and an item over-forecast for
   N consecutive periods appears on the review worklist ranked by value at risk.
9. WMAPE and pinball loss are computed and stored; MAPE appears nowhere.
10. Accuracy is reported at the decision horizon, not only one day ahead.
11. A challenger model that improves the blended average but degrades the perishable
    segment cannot be promoted.
12. A weather-feed outage completes the run using climatological normals, marks the
    affected forecasts, and reports the fallback count. No run fails on it.
13. A total model failure falls back through baseline and category profile to the
    manual rate, and never returns zero for an item with demand history.
14. F5.1 consumes the forecast through its existing scalar interface with no change to
    its engine; the series interface is available alongside.
15. Warehouse demand equals the sum of served stores' forecast series, and a test
    substituting indent history fails.
16. A human override is stored with author and reason, and is scored against actual
    outcome in the same period as the model it replaced.
17. A forecast is never displayed as a bare point value without its uncertainty band.
18. A suggested indent shows its reorder level, the forecast behind it, days of cover
    and the ordered constraint trail within one click.
19. A presentation-minimum override records the additional units and their expected
    waste.
20. Store scoping holds: a store user sees their own store's forecasts, suggestions
    and accuracy, and no other store's.
21. Replaying a stored run's inputs reproduces its output exactly.
22. Project quality gates pass: build, policy checks, unit and golden-file tests.

---

## Open questions

| # | Question | Needed by |
| --- | --- | --- |
| 1 | POS granularity and latency per store per item per day, and coverage at go-live. Shared with F5.1 open question 1 and blocking for both | Phase 0 |
| 2 | Is store-level stock on hand accurate enough to detect a zero, particularly for fresh? If not, censoring detection rests entirely on sales patterns and confidence drops accordingly | Phase 0 |
| 3 | Do structured promotion records exist historically, and will promotions be captured in advance going forward? If neither, promotional periods are down-weighted rather than modelled | Phase 0 |
| 4 | Is wastage recorded at item level in stores today, and at what granularity? Without it, `Co` is an assumption and the waste side of the outcome metrics cannot be measured | Phase 1 |
| 5 | Are item cost and retail price available per store, including local price variation? The cost ratio needs both | Phase 3 |
| 6 | What is the store indent cycle — fixed days, or ad hoc — and what is the observed indent-to-shelf lead time? This sets the protection period | Phase 3 |
| 7 | Which weather provider, at what location granularity, and with what forecast history available for training? | Phase 4 |
| 8 | Who owns the local event calendar — head office, area managers, or store managers — and what is the review path? | Phase 4 |
| 9 | Expected rate of new item and new store launches. High churn moves the analog-based cold start from an edge case to a main path | Phase 4 |
| 10 | What are the current waste and stockout baselines per category? Without them there is no way to state whether any of this worked | Phase 1 |
