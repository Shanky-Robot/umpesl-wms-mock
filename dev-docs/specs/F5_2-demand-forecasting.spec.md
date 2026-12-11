# Technical Specification — F5.2: Demand Planning & Forecasting (Store)

**PRD:** [`dev-docs/prd/F5_2-demand-forecasting.prd.md`](../prd/F5_2-demand-forecasting.prd.md)
**FRD:** [`dev-docs/frd/F5_2-demand-forecasting_frd.md`](../frd/F5_2-demand-forecasting_frd.md)
**UI:** [`dev-docs/ui/F5_2-demand-forecasting.user-journey.md`](../ui/F5_2-demand-forecasting.user-journey.md)
**Builds on:** F4.1 (shipped) · F4.2 Phases 0–2 (shipped) · **F5.1 (substantially built — see §0)**

Requirement IDs trace to the PRD's `FR-n` / `NFR-n` / `SC-n`, which trace to the FRD's
`DF-n`. Decisions that resolve an ambiguity or a collision are marked **[DECISION]**.

---

## 0. Framework audit — what already exists

Per CLAUDE.md, mandatory before designing. **The audit changed this design
materially.** F5.1 is not a plan — it is code in `src/modules/pom/`, and it has
already built the demand interface, the daily-demand table, the item profile, the
persisted-suggestion pattern, the run record and the pure/impure split this feature
was going to propose. Roughly a third of the FRD's data model already exists under
different names, and **two of its proposed fields collide with existing fields that
mean something different**.

### 0.1 Already provided — do not rebuild

| Capability | Where | Use as-is / extend |
| --- | --- | --- |
| **The demand interface** — `DemandProvider`, `DemandSignal`, `DemandQuery`, `demandKey`, `MIN_SAMPLE_DAYS` | `pom/demand-interface.ts` | **Implement it.** This is the swap point F5.1 built for exactly this feature |
| Trailing-average implementation | `pom/demand-service.ts` + pure `demand-aggregation.ts` | Retained as the fallback beneath `forecast` (FR-70) |
| Daily demand per item per **store** | `item_daily_demand` model | Extend — §3.1, and see the collision in §0.2 |
| Item replenishment attributes | `item_profile` (`is_perishable`, `shelf_life_days`, `min_residual_shelf_life_days`, `storage_class`, `service_level_percent`, `abc_class`) | Extend — §3.3 |
| Ordering parameters per item-location | `reorder_rule` (`scope`, `review_period_days`, `consumption_window_days`, `target_cycle_cover_days`, `min_sample_days`, `manual_rop`, `max_quantity`, `autonomy_level`) | Extend — §3.4. **No new policy table** |
| Manual demand uplift | `demand_override` (`multiplier_bps`, `absolute_delta`, `location_scope`, date range) | Extend with `promotion_id` — §3.5 |
| Persisted decision with full basis | `reorder_suggestion` (`constraint_trail`, `decision_basis`, `exception_codes`, every intermediate as a column) | **Pattern to copy, not a table to reuse** — §0.4 |
| Run record incl. suppression | `replenishment_run` (`mode`, `status`, `engine_version`, `counts_by_status`, `suppressed_reason`) | Pattern to copy — §3.9 |
| Pure calculation modules | `replenishment-planner.ts`, `-calculation.ts`, `-constraints.ts`, `-projection.ts`, `vendor-selection.ts` | Same split, new modules — §6 |
| Impure orchestration | `replenishment-run-service.ts` | Same shape — §6 |
| Stock ledger, sole writer | `stock-movement` + `StockLedgerService` | Read-only here |
| Inventory coupling | `pom/inventory-port.ts` | Read-only here |
| Indent lifecycle + workflows | `indent`, `indent_line`, `dispatchIndentWorkflow` | Extend indent with `origin` — §3.8 |
| Location typing + scoping | `location_profile`, `user_location`, `store_member` derived role | **DF-SC-1 is already enforceable** |
| Financial-field hiding | `fieldFilterMiddleware` + `field:*` policies | **DF-SC-2 mechanism exists** |
| Authorization / audit / errors / logging | Cerbos middleware, `auditMiddleware`, `sendError`, Winston, `requestIdMiddleware` | CLAUDE.md conventions |
| Scheduled jobs | `src/jobs/*.ts` with exported `config.schedule` | Pattern for runs — §14 |
| Saved views / forked DataTable | `saved-views` module, F4.2 conventions | UI only |
| Events → notifications | `event-store` + outbox worker, `notification-permission-map.ts` | §13 |

### 0.2 The collision this audit found — settle it before anything else

**F5.1 *excludes* stockout days. F5.2 *estimates* them. Both write to the same row.**

`item_daily_demand` already carries `was_stockout` and `excluded` with
`exclusion_reason`, and `demand-aggregation.ts` drops `excluded` rows from the
average. That is F5.1 FR-5 working as designed.

F5.2's DF-4 says the opposite for the same day: do not drop it, *correct it upward
and train on it*. If both mechanisms run unmodified, a censored day is corrected and
then discarded, and the correction is invisible work.

**[DECISION] The two are separated by meaning, not by precedence:**

| Field | Meaning after F5.2 | Who reads it |
| --- | --- | --- |
| `was_stockout` | **One detection signal** — the ledger-zero signal of DF-2. Unchanged semantics, unchanged writer | F5.1 aggregation; F5.2 censoring detector |
| `was_censored` (new) | The union verdict across all three DF-2 signals | F5.2 only |
| `demand_estimated` (new) | Best estimate of true demand. **Equals `units` on uncensored days** — never null | F5.2 models only |
| `excluded` | "This day has no usable value at all" — closure, no defensible estimate (FR-6a), corrupt data. Narrower than today but not redefined | Both |

**`DemandService` (F5.1's trailing average) is not modified.** It keeps reading
`units` and keeps excluding what it excludes today. Silently pointing it at
`demand_estimated` would move every warehouse order quantity the day Phase 0 ships —
before the handover gate (FR-69) that exists to authorise exactly that change. The
estimates are written from Phase 0 and read by nothing until Phase 1.

### 0.3 The integer-column trap, third occurrence

`model.number()` maps to an **integer** column. This has already bitten twice and
both fixes are visible in the code: `item_profile.service_level_percent` is
documented as whole percentage points because `0.95` would have truncated to `0` and
produced no safety stock; `reorder_suggestion.mean_daily_demand_milli` and
`demand_override.multiplier_bps` exist for the same reason.

**F5.2 is almost entirely fractional** — quantile levels (`0.64`), dispersion, bias
percentages, per-day means below 1.0. A naive `model.number()` on `target_quantile`
stores `0`, `Cu/(Cu+Co)` collapses, and every order quantity becomes the p0 of the
distribution. Nothing looks broken.

**[DECISION] One scaling convention, applied without exception:**

| Kind | Storage | Example |
| --- | --- | --- |
| Demand rates, means, quantile **values**, dispersion | `_milli` integer (thousandths of a unit) | `84.3/day` → `84_300` |
| Probabilities, quantile **levels**, bias, ratios | `_bps` integer (basis points) | `p0.64` → `6_400` |
| Money | `bigNumber`, minor units | as F4.1 |
| Quantile maps in `jsonb` | **milli integers, same as the sibling columns** | `{"p50": 78000, "p90": 101000}` |

The `jsonb` rule is deliberate even though JSON could hold floats. One conversion
helper, one unit, one place to be wrong. A table where the column is milli and the
adjacent JSON is a float is a bug waiting for whoever writes the second consumer.

### 0.4 [DECISION] `store_order_suggestion` is a new table; `reorder_suggestion` is not reused

This is the opposite call to F5.1 §0.2, which merged `purchase_receipt` into
`purchase_order_delivery`. The asymmetry is deliberate and the reason is the
document produced:

- `reorder_suggestion` is vendor-shaped — `vendor_id`, `vendor_deciding_step`,
  `unit_price`, MOQ/MOV constraints — and produces a **purchase order**.
- A store suggestion has no vendor. It produces an **indent** against a warehouse,
  and its constraint set is presentation minimum, shelf capacity, pack, shelf life.

Reusing it would leave a third of its columns permanently null, point its `run_id`
at the wrong run table, and make "what did the engine suggest?" ambiguous between
two different decisions. F5.1's merge argument — *two tables would leave two answers
to one question* — here argues for separation, because these are two questions.

### 0.5 [DECISION] No `store_replenishment_policy` table

The FRD proposes one. `reorder_rule` already holds item×location ordering
parameters including `scope`, `review_period_days`, `target_cycle_cover_days` and
`max_quantity`, and the PRD's clarification records that the policy screen *extends*
F5.1's rules screen. A parallel table gives two answers to "what service level
applies to this item at this store", which is the single question the screen exists
to answer.

`reorder_rule` is extended with the cost and store-ordering fields (§3.4).
`item_profile.service_level_percent` is retained unchanged as the **DF-16 manual
fallback**, not superseded.

**The derived target quantile is never stored on the policy.** It is a function of
cost inputs that change; a stored copy goes stale silently. It is computed per run
and persisted on the *suggestion*, where it is a historical fact rather than a
configuration value.

### 0.6 Net-new scope

| New | Kind | Phase |
| --- | --- | --- |
| `item_daily_demand` — censoring + anomaly columns | Columns | 0 |
| `censoring.ts` (detection + uplift, pure) | Pure module | 0 |
| `DemandHistoryService` + nightly history job | Service + job | 0 |
| `promotion`, `calendar_event` | Tables | 0 |
| `demand_override.promotion_id` | Column | 0 |
| `item_demand_profile` | Table | 1 |
| `segmentation.ts`, `forecast-models/*`, `quantiles.ts` | Pure modules | 1 |
| `forecast_run`, `forecast` (**partitioned**) | Tables | 1 |
| `ForecastRunService` + nightly forecast job | Service + job | 1 |
| `forecast_accuracy`, `accuracy.ts`, scoring job | Table + pure + job | 1 |
| `forecast_override` | Table | 1 |
| `ForecastDemandProvider` (implements `DemandProvider`) | Service | 2 |
| `DemandSeriesProvider` interface + `getDemandSeries` | Interface | 2 |
| Handover gate config + shadow comparison | Config + report | 2 |
| `reorder_rule` — cost + store-ordering columns | Columns | 3 |
| `service-level.ts`, `store-ordering.ts` | Pure modules | 3 |
| `store_order_suggestion` | Table | 3 |
| `indent.origin`, `indent.suggestion_id` | Columns | 3 |
| `weather_daily` + provider adapter | Table + adapter | 4 |
| `forecast_model`, `model_assignment` | Tables | 4 |
| Backtest harness + champion/challenger promotion | Service + workflow | 4 |
| Cerbos policies for 7 new resource kinds | Policy | per phase |

---

## 1. System Overview

A nightly, per-store-cluster pipeline that turns recorded sales into a demand
distribution, and a policy layer that turns that distribution into suggested store
indents.

```
History     DemandHistoryService ─ censoring detection, uplift, anomaly marking
                                   writes item_daily_demand.demand_estimated

Features    FeatureBuilder ─────── calendar + promotion + event + weather
                                   → ONE snapshot per run, stored with the forecast

Forecast    forecast-models/* ──── PURE. per segment. mean + dispersion
            quantiles.ts ───────── PURE. predictive or empirical-residual quantiles
            ForecastRunService ─── batch load, invoke, persist, fallback chain

Ordering    service-level.ts ───── PURE. Cu/Co → target quantile
            store-ordering.ts ──── PURE. protection sum, ROP, S, constraint pipeline
            StoreOrderService ──── suggestions → indent worklist

Measurement accuracy.ts ────────── PURE. bias, tracking signal, WMAPE, pinball
            AccuracyService ────── scores closed periods by horizon

Handover    ForecastDemandProvider implements F5.1's DemandProvider
```

**Every decision-shaped module is pure**, matching `replenishment-planner.ts`. That
is what makes NFR-1 reproducibility achievable: replay is re-invoking a function
with stored inputs, not re-running a pipeline against a database that has moved.

---

## 2. Architecture Approach

**Extend the POM module.** Per CLAUDE.md and F4.1/F5.1's placement decision. A
module boundary between forecasting and `item_daily_demand` / `reorder_rule` /
`indent` would turn every hot-path join into a cross-module hop, and F5.2's hot path
is 4.2M rows per run.

| Component | Owns | Must not |
| --- | --- | --- |
| `DemandHistoryService` | Ledger + POS → censored, estimated daily history | Know about models, quantiles or orders |
| `censoring.ts` | Detection verdict and uplift, pure | Do I/O or read a clock |
| `FeatureBuilder` | One feature snapshot per run | Be re-invoked at scoring time (NFR-2) |
| `forecast-models/*` | `(history, features) → {mean, dispersion}`, pure | Know about storage, runs or policies |
| `quantiles.ts` | Distribution → stored quantile set, pure | Assume normality on a count series |
| `ForecastRunService` | Batch load, invoke, fallback chain, persist | Contain forecasting maths |
| `service-level.ts` | `Cu`/`Co` → target quantile, pure | Read a policy row or a container |
| `store-ordering.ts` | Protection sum, ROP, S, constraint pipeline, pure | Do I/O |
| `StoreOrderService` | Suggestions, worklist, indent hand-off | Contain the ordering maths |
| `AccuracyService` | Scoring closed periods, alert raising | Contain metric formulae |
| `accuracy.ts` | The metric formulae, pure | Query anything |
| `ForecastDemandProvider` | Implementing F5.1's contract | Change F5.1's contract |
| Workflows | Multi-resource mutation with compensation | Contain calculation logic |
| Routes | Zod validation, authorization, shaping | Contain business rules |

**Model implementations are code, not data.** `forecast_model` rows hold family,
version, params and status; the executable lives in `forecast-models/` keyed by
`(family, version)`. A registry that loads code from a database row is a deployment
and security problem this feature does not need.

---

## 3. Data Models

Medusa DML. Timestamps automatic. Additive except where noted.

### 3.1 `item_daily_demand` — extended (Phase 0)

| Field | Type | Notes |
| --- | --- | --- |
| `demand_estimated_milli` | number, default 0 | Best estimate ×1000. **Equals `units × 1000` on uncensored days; never null** — a nullable field here means every consumer writes its own coalesce, and one of them will coalesce to zero |
| `was_censored` | boolean, default false | Union verdict of the DF-2 signals (§0.2) |
| `censoring_method` | enum, nullable | `ledger_zero` \| `zero_vs_profile` \| `early_stop` \| `multiple` |
| `censoring_confidence` | enum, nullable | `high` \| `medium` \| `low` (FR-4) |
| `uplift_bps` | number, nullable | Applied uplift. `12_000` = ×1.2 |
| `uplift_capped` | boolean, default false | The FR-5 cap fired; the estimate is conservative |
| `comparable_days` | number, default 0 | Count behind the uplift. `< MIN_COMPARABLE_DAYS` → no estimate (FR-6a) |
| `is_anomalous` | boolean, default false | FR-10 |
| `anomaly_reason` | text, nullable | |
| `promotion_id` | text, nullable | Set by backfill or capture; clears `is_anomalous` |

`units` is untouched (FR-2, SC-8). Existing indexes suffice; add
`(location_id, was_censored)` partial index for the data-health screen.

### 3.2 `promotion` and `calendar_event` (Phase 0)

`promotion`: `item_scope` (jsonb — item ids or category), `location_scope` (jsonb,
null = all), `date_from`, `date_to`, `mechanic` (enum), `discount_bps`,
`display_type`, `planned_uplift_bps` (nullable), `actual_uplift_bps` (nullable),
`status` (`planned`|`active`|`closed`), `created_by`.

`calendar_event`: `location_scope` (jsonb), `date_from`, `date_to`, `event_type`
(`festival`|`holiday`|`local`|`closure`), `expected_impact_bps` (nullable —
**null for `closure`**, which is not a multiplier), `is_movable`,
`movable_rule` (text, nullable), `review_status` (`proposed`|`approved`),
`created_by`.

`closure` is a distinct `event_type` rather than an impact of zero, because it
changes two behaviours — excluded from training *and* forecast to zero (FR-30) — and
an impact multiplier cannot express the first.

### 3.3 `item_profile` — extended (Phase 3/4)

| Field | Type | Notes |
| --- | --- | --- |
| `salvage_value` | bigNumber, nullable | Feeds `Co` (FR-36) |
| `weather_sensitivity_bps` | number, nullable | **Derived, never user-set** (FR-29). Written by the profile job only |
| `demand_segment` | enum, nullable | Derived mirror of `item_demand_profile.segment`, denormalised for list filtering |

`service_level_percent` keeps its current meaning as the manual fallback (§0.5).

### 3.4 `reorder_rule` — extended (Phase 3)

| Field | Type | Notes |
| --- | --- | --- |
| `unit_cost` | bigNumber, nullable | Confidential (SC-2) |
| `retail_price` | bigNumber, nullable | Confidential |
| `goodwill_uplift_bps` | number, default 0 | FR-40 |
| `store_lead_time_days` | number, nullable | Indent → shelf. Distinct from vendor lead time |
| `presentation_min` | number, nullable | FR-48 |
| `shelf_capacity` | number, nullable | |
| `store_pack_size` | number, nullable | Warehouse→store pack. **Not** `vendor_item.order_multiple` |
| `manual_daily_rate_milli` | number, nullable | The terminal rung of FR-32's chain |

`review_period_days` is **reused** for the store's indent cycle. Its existing meaning
— "how often this rule is evaluated" — is not what F5.1's engine reads (F5.1 spec
§3.6 deliberately left it alone and takes `R` from the vendor calendar), so the field
is free and the store meaning is the one the name implies.

`target_cycle_cover_days` is reused for `cycle_cover`, and **must resolve to 0 for
perishables** (FR-46) rather than to its nullable default.

### 3.5 `demand_override` — extended (Phase 0)

`promotion_id` (text, nullable). F5.1's manual multiplier is retained as the escape
hatch; a structured `promotion` supersedes it as the normal path.

### 3.6 `item_demand_profile` (Phase 1)

`inventory_item_id`, `location_id`, `segment` (enum `fast`|`intermittent`|`new`|
`new_store`), `dow_index` (jsonb — seven `_bps` values), `volatility_class`,
`weather_sensitivity_bps` (nullable), `analog_item_id` (nullable),
`analog_blend_bps` (0–10000), `history_days`, `computed_at`, `previous_segment`
(nullable), `segment_changed_at` (nullable).

`previous_segment` + `segment_changed_at` exist because FR-16 recomputes on a
schedule; a silent reclassification changes which model runs, and "why did this
item's forecast shape change on Tuesday?" needs an answer.

Unique on `(inventory_item_id, location_id)`.

### 3.7 `forecast_run` and `forecast` (Phase 1)

**`forecast_run`** mirrors `replenishment_run`: `id`, `location_scope` (jsonb —
cluster or single store), `horizon_days`, `mode` (`live`|`shadow`|`backtest`),
`status` (`running`|`completed`|`failed`|`suppressed`), `started_at`, `finished_at`,
`engine_version`, `model_set` (jsonb — segment → model_id at run time),
`counts_by_status` (jsonb), `fallback_counts` (jsonb), `suppressed_reason`,
`error_message`, `triggered_by`.

**`forecast`** — one row per item-store-day-run.

| Field | Type | Notes |
| --- | --- | --- |
| `run_id`, `inventory_item_id`, `location_id` | text | |
| `target_date` | dateTime | **Partition key** |
| `mean_milli`, `std_dev_milli` | number | §0.3 |
| `quantiles` | jsonb | `{"p50": 78000, …}` in milli-units |
| `model_id`, `segment` | text | |
| `fallback_level` | enum | `none`\|`baseline`\|`category_profile`\|`manual_rate`\|`weather_normals`. **No `zero` member exists** — FR-33 is enforced by the type, not by a check |
| `confidence_bps` | number | Feeds FR-70a's floor |
| `features` | jsonb | The snapshot actually used (NFR-2) |

Rows are immutable (FR-23): the service exposes no update path and the route layer
has no PUT/PATCH.

**[DECISION] Partitioning is applied by a hand-edited migration.** DML cannot express
`PARTITION BY RANGE`. Per CLAUDE.md, migrations are reviewed before running; here one
is also *edited* after `db:generate` to add:

- `PARTITION BY RANGE (target_date)`, monthly partitions;
- the unique constraint on `(run_id, inventory_item_id, location_id, target_date)`
  including the partition key, as Postgres requires;
- an index per partition on `(location_id, target_date, inventory_item_id)`.

A `forecast-partition-maintenance` job creates the next three months' partitions and
detaches partitions past retention (NFR-4). **A missing future partition fails every
insert in the run**, so the job runs monthly *and* the run start-up asserts the
partition for its horizon exists, failing loudly with a specific error rather than
mid-write.

### 3.8 `store_order_suggestion` and `indent` (Phase 3)

`store_order_suggestion` copies `reorder_suggestion`'s discipline — every
intermediate a column, plus `constraint_trail` / `decision_basis` jsonb:

`run_id` (→ `forecast_run`), `inventory_item_id`, `location_id`, `status`
(`ok`|`blocked`|`not_required`|`unpriced`|`no_forecast`), `outcome`
(`pending`|`submitted`|`dismissed`|`superseded`), `protection_period_days`,
`demand_over_protection_milli`, `target_quantile_bps`, `cu_minor`, `co_minor`,
`reorder_level`, `order_up_to`, `on_hand`, `in_transit`, `committed`,
`usable_supply`, `expiring_excluded`, `raw_quantity`, `final_quantity` (nullable),
`presentation_min_extra` (nullable), `expected_waste_units` (nullable),
`constraint_trail`, `decision_basis`, `exception_codes`, `indent_id` (nullable).

`presentation_min_extra` and `expected_waste_units` are columns rather than
trail entries because FR-48 requires them **reported**, and a standing report over a
jsonb path is a query nobody will write.

`indent` gains `origin` (`manual`|`suggested`, default `manual`) and `suggestion_id`
(nullable), mirroring `purchase_order.origin`.

### 3.9 `forecast_accuracy`, `forecast_override`, `weather_daily`, model registry

**`forecast_accuracy`** (Phase 1): `inventory_item_id`, `location_id`, `period_start`,
`period_end`, `horizon_days`, `model_id`, `actual_source` (`estimated`|`raw` — **two
rows per period per horizon**, FR-8), `bias_bps`, `tracking_signal_bps`, `wmape_bps`,
`mae_milli`, `rmse_milli`, `pinball_loss_milli`, `value_at_risk_minor`,
`consecutive_bias_periods`. Unique on
`(item, location, period_start, horizon_days, model_id, actual_source)`.

`value_at_risk_minor` is stored, not computed on read: FR-55 sorts a worklist by it
and NFR-5 forbids computing a sort key across an unpartitioned scan.

**`forecast_override`** (Phase 1): `inventory_item_id`, `location_id`, `date_from`,
`date_to`, `original_value_milli`, `override_value_milli` (nullable),
`override_multiplier_bps` (nullable), `reason_code`, `note`, `author_id`,
`expires_at` (**not null**, FR-64a), `scored_outcome` (jsonb, nullable),
`scored_at` (nullable).

Distinct from `demand_override`: that one is a planning uplift applied to the
projection for anyone; this one is a named human's disagreement with a specific
forecast, and it is scored. Merging them would make FR-63 score promotions.

**`weather_daily`** (Phase 4): `location_id`, `date`, `is_forecast`,
`forecast_issued_at` (nullable), `horizon_days` (nullable), `temp_max_deci`,
`temp_min_deci`, `rainfall_mm_deci`, `provider`, `is_normal` (climatological
fallback marker). Unique on `(location_id, date, is_forecast, horizon_days)` — DF-13
requires the forecast *as it stood at each horizon*, so one row per issue horizon,
not one row per day.

**`forecast_model`** (Phase 4): `family`, `version`, `segment`, `trained_at`,
`params` (jsonb), `status` (`champion`|`challenger`|`retired`), `backtest_summary`
(jsonb). **`model_assignment`**: `scope` (jsonb), `model_id`, `effective_from`,
`effective_to` (nullable).

The seasonal-naive baseline is a row like any other with `status = champion` and a
`is_baseline` flag, never retired (FR-17).

---

## 4. The calculation — settled semantics

The terms below are the ones a plausible implementation gets wrong.

### 4.1 Censoring and uplift (FR-3…FR-6a)

```
signals(day) = {ledger_zero?, zero_vs_dow_profile?, early_stop?}
was_censored = any(signals)
confidence   = high   if ledger_zero and store stock is reliable
               medium if a single pattern signal
               low    if conflicting or the store has no reliable stock

comparables  = uncensored days, same item, same store, same weekday,
               within ±COMPARABLE_WEEKS, ordered by |week distance|
if |comparables| < MIN_COMPARABLE_DAYS (default 3):
    demand_estimated = units;  excluded = true;  uplift = none      ← FR-6a
else:
    ratio = median(comparable.units / dow_profile(comparable))
    uplift = clamp(ratio / dow_profile(day), 1.0, MAX_UPLIFT)       ← FR-5 cap
    demand_estimated = units × uplift
```

**Uplift is floored at 1.0.** A "correction" that lowers a censored day's demand
below what actually sold is arithmetic nonsense — the day is censored, so recorded
sales are a *lower bound*.

### 4.2 Quantiles (FR-21)

```
if model exposes a predictive distribution:  quantiles from it
else:                                        empirical quantiles of that
                                             item-SEGMENT's backtest residuals,
                                             applied multiplicatively to the mean
never:                                       mean ± z·σ on a count series
```

Residuals are pooled **per segment, per horizon** — not per item. A single item has
too few residuals for a p98, and pooling across segments would apply a fast item's
residual shape to an intermittent one.

Stored quantile set: p50, p80, p90, p95, p98, **plus every distinct
`target_quantile_bps` any active policy resolves to**, computed at run start. A
policy targeting p64 that finds only p50 and p80 stored would interpolate, and
interpolating a count distribution between two stored points is exactly the assumed
smoothness FR-21 forbids.

### 4.3 Service level from cost (FR-35…FR-40)

```
Cu = (retail_price − unit_cost) × (1 + goodwill_uplift_bps/10000)
Co = perishable    : (unit_cost − salvage_value) × P(unsold within remaining life)
     shelf_stable  : unit_cost × holding_rate × cycle_cover_days / 365

target_quantile_bps = round( 10000 × Cu / (Cu + Co) )

if unit_cost is null or retail_price is null or Cu <= 0:
    target = item_profile.service_level_percent × 100      ← FR-38 fallback
    flag `service_level_unpriced`
```

`P(unsold within remaining life)` (FR-39) is read from the forecast itself: the
probability that cumulative demand over the remaining shelf life falls short of the
unit's position in the stock queue. It is **not** a configured constant — a
three-day pastry in a fast store and the same pastry in a slow one have different
values, and a constant would erase the distinction FR-39 exists to draw.

**`Cu <= 0` is a fallback trigger, not an error.** An item sold below cost is a
merchandising decision, not a data fault; the formula would return a target quantile
of zero and order nothing.

### 4.4 Protection period and the sum (FR-42, FR-43)

```
P = review_period_days + store_lead_time_days

demand_over_P     = Σ  forecast[d].mean      for d in the P days from the cover start
quantile_over_P   = quantile(target, distribution of that SUM)
```

**Not `mean × P`, and not the sum of the per-day quantiles.** Both are wrong in
different directions:

- `mean × P` discards day-of-week structure — the thing the forecast exists to
  capture (FR-43). A Friday-to-Monday cover is a different number from
  Tuesday-to-Friday for the same item.
- **Σ p_q(d) over-buffers.** The sum's quantile is not the sum of the quantiles;
  adding four p90 days assumes all four are simultaneously bad. The dispersion of
  the sum is combined across days (independent-day assumption for the baseline,
  the model's own covariance where it has one) and the quantile is taken **of the
  sum**.

This distinction is worth a golden file on its own; it is the most likely place for
a correct-looking implementation to be quietly conservative.

### 4.5 Constraint pipeline (FR-47)

Fixed order, every step recorded before → after with a reason, **including steps
that changed nothing**:

```
1  presentation minimum        raise   → records extra units + expected waste (FR-48)
2  shelf capacity cap          trim
3  pack / case rounding        raise   (store_pack_size)
4  shelf-life re-validation    trim or flag (perishables only)
```

Step 4 runs *after* rounding deliberately: rounding up is the step most likely to
push a perishable past what can be sold within its life, and validating before it
would miss exactly that case. Where step 4 would trim below step 1's minimum, the
suggestion is **blocked** with both quantities recorded, never silently split — the
same call F5.1 made for `moq_exceeds_shelf_life`.

Available supply excludes stock expiring inside the period it would cover (FR-45),
and the excluded quantity is a column, not a footnote.

### 4.6 Fallback chain (FR-32, FR-33)

```
segment model → baseline → category profile → manual_daily_rate_milli
```

Terminal-zero is unrepresentable: `fallback_level` has no `zero` member (§3.7), and
an item that exhausts the chain with no `manual_daily_rate_milli` produces **no
forecast row** and a `no_policy` status on the suggestion — not a row of zeros. The
PRD's clarification is enforced structurally rather than by a validation nobody
reads.

---

## 5. API contracts

All under `/admin`, all Zod-validated, all wrapped by `authorizationMiddleware` +
`fieldFilterMiddleware` (GET) / `fieldValidateMiddleware` (writes), per CLAUDE.md.

| Route | Method | Resource | Notes |
| --- | --- | --- | --- |
| `/admin/forecasts` | GET | `forecast` | **`location_id` and a date range are required parameters, not filters** (NFR-5). Missing either → 400, never a full scan |
| `/admin/forecasts/:item/:location` | GET | `forecast` | Series + history + events, one payload for the chart |
| `/admin/forecasts/:item/:location/basis` | GET | `forecast` | The contribution ladder from stored `features` |
| `/admin/forecast-overrides` | GET, POST | `forecast_override` | POST requires `forecast:override` (SC-3) |
| `/admin/forecast-overrides/:id` | DELETE | `forecast_override` | Expiry is automatic; delete is early revocation |
| `/admin/forecast-accuracy` | GET | `forecast_accuracy` | Required `horizon_days`; default from the store's policy, never 1 |
| `/admin/forecast-accuracy/alerts` | GET, PATCH | `forecast_accuracy` | Acknowledge / assign / snooze-with-reason |
| `/admin/forecast-outcomes` | GET | `forecast_accuracy` | Waste, lost sales, cover, achieved SL |
| `/admin/forecast-runs` | GET, POST | `forecast_run` | POST body `{mode, location_scope}`; `mode=live` needs admin |
| `/admin/forecast-runs/:id` | GET | `forecast_run` | Includes `fallback_counts` |
| `/admin/forecast-runs/:id/replay` | POST | `forecast_run` | Re-invokes pure engine on stored inputs; returns a diff (NFR-1) |
| `/admin/forecast-models` | GET | `forecast_model` | Admin only |
| `/admin/forecast-models/:id/promote` | POST | `forecast_model` | **Per-segment gate enforced server-side** (SC-5, FR-61) |
| `/admin/forecast-backtests` | GET, POST | `forecast_model` | |
| `/admin/item-demand-profiles` | GET, PATCH | `item_demand_profile` | PATCH limited to `analog_item_id` |
| `/admin/demand-health` | GET | `item_daily_demand` | Censoring/anomaly rollups |
| `/admin/demand-health/censored` | GET | `item_daily_demand` | Per-day audit incl. comparables used |
| `/admin/store-orders` | GET | `store_order_suggestion` | Store-scoped worklist |
| `/admin/store-orders/:id` | PATCH | `store_order_suggestion` | Quantity edit + reason |
| `/admin/store-orders/submit` | POST | `store_order_suggestion` | Creates one indent from N lines |
| `/admin/promotions` | GET, POST, PATCH | `promotion` | |
| `/admin/promotions/:id/actual` | GET | `promotion` | Planned vs actual |
| `/admin/calendar-events` | GET, POST, PATCH | `calendar_event` | |
| `/admin/replenishment-policies` | GET, PATCH | `reorder_rule` | Returns **effective value + source scope** per field (FR-77) |
| `/admin/replenishment-policies/preview` | POST | `reorder_rule` | Change effect before commit (SC-4) |
| `/admin/settings/forecasting/handover` | GET, POST | `forecast_run` | Shadow comparison + cutover (FR-69) |

**Extension to F5.1's interface (FR-65, NFR-10):**

```ts
// pom/demand-interface.ts — ADDITIVE. DemandProvider is not touched.
export interface DemandSeriesPoint {
  date: Date
  mean_daily_units: number
  std_dev_daily_units: number
  quantiles: Record<string, number>   // "p50" → units
  source: DemandSourceValue | "forecast" | "none"
  confidence: number                  // 0–1
}

export interface DemandSeriesProvider {
  getDemandSeries(query: DemandQuery): Promise<DemandSeriesPoint[]>
  getDemandSeriesBatch(queries: DemandQuery[]): Promise<Map<string, DemandSeriesPoint[]>>
}

export class ForecastDemandProvider implements DemandProvider, DemandSeriesProvider {}
```

`DemandProvider` gains **nothing**. `DemandService` therefore needs no change and
cannot break — F5.1's engine compiles against the same contract before and after.

**One asymmetry to record:** `DemandQuery.location_id` is documented in F5.1 as *"a
warehouse: the provider sums its stores"*. `ForecastDemandProvider` accepts either,
resolving via `location_profile.type` — store → that store's series; warehouse → the
sum of its served stores' series (FR-67). The scalar form keeps summing to a mean and
dispersion exactly as `DemandService` does, so F5.1's arithmetic is unchanged.

---

## 6. Component responsibilities

| Module | Pure? | Responsibility |
| --- | --- | --- |
| `pom/censoring.ts` | ✔ | Detection verdict, confidence, uplift, comparable selection |
| `pom/segmentation.ts` | ✔ | History → segment, dow index, volatility, weather sensitivity |
| `pom/forecast-models/seasonal-naive.ts` | ✔ | The permanent baseline (FR-17) |
| `pom/forecast-models/weekly-dow.ts` | ✔ | Level + damped trend + dow + calendar + promo + weather |
| `pom/forecast-models/croston.ts` | ✔ | Intermittent / count |
| `pom/forecast-models/analog.ts` | ✔ | Cold start + blend (FR-14, FR-15) |
| `pom/forecast-models/index.ts` | ✔ | `(family, version) → model fn` registry |
| `pom/quantiles.ts` | ✔ | Predictive or empirical-residual quantile sets; **sum-of-days dispersion (§4.4)** |
| `pom/feature-builder.ts` | ✔ | Calendar/promo/event/weather rows → one feature snapshot |
| `pom/service-level.ts` | ✔ | `Cu`/`Co` → target quantile, with the FR-38 fallback |
| `pom/store-ordering.ts` | ✔ | Protection sum, ROP, S, constraint pipeline, trail |
| `pom/accuracy.ts` | ✔ | Bias, tracking signal, WMAPE, MAE, RMSE, pinball, value at risk |
| `pom/demand-history-service.ts` | ✖ | Build/refresh `item_daily_demand` incl. estimates |
| `pom/forecast-run-service.ts` | ✖ | Batch load, invoke models, fallback chain, persist |
| `pom/store-order-service.ts` | ✖ | Suggestions, worklist, indent hand-off |
| `pom/accuracy-service.ts` | ✖ | Score closed periods, raise alerts |
| `pom/forecast-demand-provider.ts` | ✖ | Implements F5.1's contract |
| `pom/weather-adapter.ts` | ✖ | Provider fetch, normals fallback |

Each pure module is unit-tested without a container, matching
`demand-aggregation.ts` and `replenishment-*.ts`.

---

## 7. Service interactions

### 7.1 Nightly history refresh (Phase 0)

```
job: demand-history-refresh (cron, per cluster)
  └ DemandHistoryService.refresh(location_ids, from, to)
      ├ load stock_movement + POS rows for the window       (existing ledger)
      ├ load calendar_event closures, promotion, demand_override
      ├ censoring.detect(day, ledgerPosition, dowProfile)   PURE
      ├ censoring.uplift(day, comparables)                  PURE
      └ upsert item_daily_demand  ── units untouched (SC-8)
```

### 7.2 Nightly forecast run (Phase 1)

```
job: forecast-run (cron, per cluster)
  └ ForecastRunService.execute({scope, mode, horizon})
      ├ assert forecast partitions exist for the horizon    ← fail fast (§3.7)
      ├ create forecast_run (status=running)
      ├ FeatureBuilder.build(...)      ── ONE snapshot, stored (NFR-2)
      ├ per item×store batch:
      │    resolve segment → model_assignment → model fn
      │    invoke PURE model → {mean, dispersion}
      │    quantiles.build(...) incl. every active target quantile
      │    on throw → next rung of §4.6, increment fallback_counts
      ├ bulk insert forecast rows (immutable)
      └ finish run; emit forecast.run_completed / .fallback_rate_high
```

Weather is fetched **before** the run by `weather-adapter`; a provider failure writes
`is_normal` rows and the run proceeds (NFR-6). The run never calls the provider
inline — an external timeout inside a 4.2M-row loop is how a nightly job becomes a
morning incident.

### 7.3 Store order suggestion (Phase 3)

```
StoreOrderService.suggest(location_id, cover_start)
  ├ read latest live forecast rows for the protection window
  ├ resolve policy: reorder_rule → item_profile → category → global (FR-77)
  ├ service-level.derive(...)                              PURE
  ├ position: inventory-port on-hand, in-transit indents, committed
  ├ store-ordering.plan(...)                               PURE
  └ persist store_order_suggestion + trail
```

### 7.4 Submit → indent (Phase 3)

`submitStoreIndentWorkflow` — creates the `indent` with `origin = suggested`, links
`suggestion_id`, marks suggestions `submitted`. Compensation deletes the indent and
reverts outcome, per CLAUDE.md's workflow rule. **No auto-submission path exists in
code** (FR-49): the workflow's only trigger is an authenticated route.

### 7.5 Accuracy scoring (Phase 1)

```
job: forecast-accuracy-scoring (cron, after period close)
  └ for each (item, location, horizon, model, actual_source ∈ {estimated, raw}):
       accuracy.compute(forecasts, actuals)                PURE
       upsert forecast_accuracy; update consecutive_bias_periods
       if threshold breached → emit forecast.bias_alert_raised
```

### 7.6 Handover (Phase 2)

`ForecastDemandProvider` is registered in the container **alongside** `DemandService`.
A config value (`DEMAND_PROVIDER = trailing | forecast`) selects which one F5.1
resolves, with per-location override. Cutover is a configuration change gated by the
handover screen (FR-69); rollback is the same change reversed (FR-70).

---

## 8. Data flow

```
POS + stock_movement ─┐
calendar_event ───────┤
promotion ────────────┼─► DemandHistoryService ─► item_daily_demand
demand_override ──────┘                            (units | demand_estimated)
                                                        │
weather_daily ─► FeatureBuilder ─► feature snapshot ────┤
item_demand_profile ────────────────────────────────────┤
                                                        ▼
                                              forecast-models (pure)
                                                        │
                                                 quantiles (pure)
                                                        ▼
                                          forecast  +  forecast_run
                                          ╱             ╲
                       reorder_rule ─► store-ordering    ForecastDemandProvider
                       item_profile      (pure)                  │
                            ▼              ▼                     ▼
                     store_order_suggestion            F5.1 DemandProvider
                            │                          (scalar, unchanged)
                            ▼                                    ▼
                          indent                        reorder_suggestion → PO
                            │
                            ▼
                    actuals → forecast_accuracy → alerts
```

Two consumers, one forecast. The left branch is this feature's own ordering; the
right branch is F5.1's, through a contract that does not know a forecast exists.

---

## 9. Validation rules

Zod at the route boundary; invariants in the service; the hard ones in the database.

| # | Rule | Where |
| --- | --- | --- |
| V-1 | `/admin/forecasts` requires `location_id` and a bounded date range ≤ 90 days | Route (NFR-5) |
| V-2 | `forecast` rows are insert-only; no update route exists | Route + service (FR-23) |
| V-3 | Override requires `date_from ≤ date_to`, a non-null `expires_at`, and a reason code | Route (FR-64a) |
| V-4 | Override value must differ from the original | Route |
| V-5 | `target_quantile_bps` ∈ [1, 9999]; 0 and 10000 are rejected | `service-level.ts` |
| V-6 | `unit_cost`, `retail_price`, `salvage_value` ≥ 0; `salvage_value ≤ unit_cost` | Route + service |
| V-7 | Cost-parameter writes require `forecast:edit_cost_params` **and** a preview token from `/preview` | Route (SC-4) |
| V-8 | `presentation_min ≤ shelf_capacity` where both are set | Route |
| V-9 | `target_cycle_cover_days` must be 0 when `item_profile.is_perishable` | Service (FR-46) |
| V-10 | `calendar_event` of type `closure` must have null `expected_impact_bps` | Route |
| V-11 | Promotion `date_from ≤ date_to`; overlapping promotions permitted but the compounded multiplier is returned for confirmation | Route (EC-22) |
| V-12 | Model promotion rejected unless every served segment shows improvement | Service (FR-61, SC-5) |
| V-13 | `forecast_run` uniqueness on `(location_scope_hash, run_date, mode)` | DB constraint (NFR-1) |
| V-14 | `item_daily_demand` uniqueness on `(item, location, date)` | DB constraint (existing) |
| V-15 | Indent submission requires every line to belong to the submitting store | Service (SC-1) |
| V-16 | A suggestion may be submitted once; re-submission is rejected, not duplicated | DB partial unique on `suggestion_id` |

---

## 10. Error handling strategy

Per CLAUDE.md: `sendError()` with an `ApiErrorCode`, never raw strings; unhandled
exceptions reach `customErrorHandler` as 500.

| Failure | Behaviour |
| --- | --- |
| Weather provider timeout/error | Adapter writes `is_normal` rows; run continues; `fallback_level = weather_normals`; count reported and alerted above threshold (NFR-6) |
| Single model throws for one item | Caught **per item**, next rung of §4.6, counted. One bad item never fails a run |
| Fallback chain exhausted | No forecast row; suggestion status `no_policy`. **Never a zero row** (FR-33) |
| Missing forecast partition | Run fails at start-up with a specific code, before any write |
| Bulk insert partial failure | Run marked `failed`, partial rows retained with the run id, `error_message` set. A failed run's rows are never read as live — reads filter on `status = completed` |
| Scoring job finds no actuals | Period skipped, not scored as zero error |
| Cost data missing | Not an error: FR-38 fallback + `service_level_unpriced` flag |
| Override on an item with no forecast | 409 with the reason; overriding nothing is a user mistake worth naming |
| Cutover attempted without a stored comparison | 409 from the handover route (FR-69) |

**No error path may produce a zero forecast, a zero demand signal, or an empty
suggestion list that is indistinguishable from "nothing needed".** This is the
single most important error-handling rule in the feature and it is asserted in
tests, not just documented.

---

## 11. Security considerations

| Ref | Implementation |
| --- | --- |
| SC-1 | Existing `store_member` derived role + `P.attr.location_ids` from `UserLocation`. Every new resource policy carries the same location condition. Cluster/warehouse scopes are additional grants, not defaults |
| SC-2 | `field:` policies on `reorder_rule`, `store_order_suggestion`, `forecast_accuracy` mark `unit_cost`, `retail_price`, `salvage_value`, `value_at_risk_minor`, `expected_waste_units`, `cu_minor`, `co_minor` confidential. `fieldFilterMiddleware` removes them — **absent, not blank** |
| SC-3 | `forecast:override` as a distinct action on the `forecast` policy |
| SC-4 | `forecast:edit_cost_params` on `reorder_rule`, distinct from `update`. Writes audited by the global `auditMiddleware`; an `EntityResolver` in `ROUTE_ENTITY_MAP` gives before/after diffs |
| SC-5 | `forecast_model:promote` admin-only; promotion writes an audit row with the per-segment evidence in the body |
| SC-6 | `store_order_suggestion:submit` distinct from `read` |
| SC-7 | `run_id` on every forecast; `author_id` + `reason_code` on every override; approver + evidence on every promotion |
| SC-8 | No code path writes `item_daily_demand.units` outside the ledger projection. Enforced by a repository-level guard and a test |
| SC-9 | Per-author override quality lives behind `forecast_override:read_by_author`, and is not the default query |

**Seven new resource kinds** — `forecast`, `forecast_override`,
`store_order_suggestion`, `promotion`, `calendar_event`, `forecast_model`,
`item_demand_profile` — each with a `policy/` declaration, non-empty
`fieldDefinitions`, a seeder entry, a `ROUTE_RESOURCE_MAP` entry, a middleware
matcher, a `MODULE_DEFINITIONS` entry and an audit-filter entry. `pnpm check:policies`
gates the build. Declared in `pom/policy/forecasting.ts` to keep the existing policy
files readable.

---

## 12. Performance considerations

**The dominant number is 4.2M rows per run** (NFR-3), and it drives four decisions:

1. **Batch, never per-item.** One query per (cluster, window) for history, features
   and policies; models are invoked over in-memory arrays. The same discipline
   `replenishment-run-service.ts` already applies.
2. **Bulk insert in chunks** (target 5k rows), inside one transaction per store so a
   failure localises.
3. **Partitioned writes and reads** (§3.7). Every interactive query carries
   `location_id` + `target_date` range so the planner prunes to one or two
   partitions. **Enforced at the route layer (V-1), not left to discipline.**
4. **Rollups are stored, not computed.** `forecast_accuracy` and its
   `value_at_risk_minor` are written by the scoring job; no screen aggregates across
   `forecast`.

Retention (NFR-4): latest run per target date, plus one archived run per ISO week for
backtesting. Enforced by partition detach, not by `DELETE` — deleting 4M rows nightly
is a vacuum problem the partition scheme exists to avoid.

Targets: a 50-store × 3,000-item × 28-day run completes within 30 minutes;
`/admin/forecasts` p95 under 500 ms; `/admin/store-orders` p95 under 800 ms.

---

## 13. Logging & observability

Winston (`src/lib/logger.ts`), JSON in production, `requestId` on every entry.

Per run: `run_id`, scope, mode, item×store count, duration, **fallback counts by
level**, model set, partition asserted. Per phase timing so a slow run is
attributable to feature building, model invocation or persistence.

Metrics worth alerting on:

| Signal | Threshold | Why |
| --- | --- | --- |
| Fallback rate | > 5% of rows | Every number that night is weaker and nothing else says so |
| `fallback_level = manual_rate` count | > 0 | The chain nearly exhausted |
| Run duration | > 2× trailing median | The volume assumption is drifting |
| Runs with no `completed` status in 36h | any | A silent scheduler failure reads as "no change" |
| Bias alerts raised | trend | FR-55's queue growing means the model is drifting, not that the queue is busy |

Domain events through the existing event-store/outbox: `forecast.run_completed`,
`forecast.run_failed`, `forecast.fallback_rate_high`, `forecast.bias_alert_raised`,
`forecast.override_scored`, `forecast.model_promoted`,
`store_order.suggestion_blocked`, `store_order.indent_window_closing`,
`promotion.ended_awaiting_review`. Each needs an entry in
`src/lib/notification-permission-map.ts` — a missing entry rejects every recipient,
which is safe but silent, so the entry ships in the same PR as the event.

---

## 14. Deployment considerations

- **Migrations reviewed before running** (CLAUDE.md rule 1). The `forecast`
  migration is additionally *edited* to add partitioning (§3.7); that edit is called
  out in the PR description because it is the one place generated SQL is not shipped
  as generated.
- **Partition maintenance job must run before the first forecast run.** Ordering:
  migrate → create partitions → seed policies → enable the run job.
- `pnpm cerbos:seed` after every policy change; `pnpm check:policies` in CI.
- **New env vars** validated in `src/lib/env.ts` (CLAUDE.md rule 4):
  `FORECAST_RUN_CRON`, `FORECAST_HORIZON_DAYS`, `FORECAST_RETENTION_WEEKS`,
  `DEMAND_PROVIDER`, `DEMAND_CONFIDENCE_FLOOR_BPS`, `WEATHER_PROVIDER`,
  `WEATHER_API_KEY`, `FORECAST_FALLBACK_ALERT_BPS`.
- **Phase gates map to the PRD's phases.** Phase 0 ships with no forecast surface;
  Phase 2's cutover is a config flip, per-location, reversible.
- **Rollback for the cutover is `DEMAND_PROVIDER = trailing`** — no migration, no
  deploy. That is the property FR-70 requires and the reason the provider is
  selected by config rather than by replacing the registration.
- Backfill: `demand_estimated` is computed for history by a one-off script over the
  ledger window, chunked by month, safe to re-run (idempotent upsert).

---

## 15. Testing strategy

Unit tests are the gate (`pnpm build` + unit + `check:policies`, per the project's
existing CI posture).

**Pure-module unit tests** — the bulk. Each module in §6 marked ✔ is tested without a
container, matching `demand-aggregation.ts`'s existing suite.

**Golden-file scenarios (NFR-12)** — one per FRD-named case, asserting the full
`decision_basis` / `constraint_trail`, not just the final number:

| Golden file | Asserts |
| --- | --- |
| `strong-dow-item` | Tuesday ≠ Sunday, difference attributable to `dow_index` (AC-4) |
| `intermittent-item` | Count model, integer output, no smoothed decimals (EC-7) |
| `censored-week` | Estimate > recorded, raw unchanged, labelled (AC-1) |
| `censored-no-comparables` | Flagged, uncorrected, excluded (AC-3) |
| `promoted-item` | Uplift from comparables, not learned as seasonality |
| `store-closure` | Excluded from training, forecast zero, marked as closure (EC-16) |
| `no-cost-data` | Manual service level, `service_level_unpriced`, suggestion still produced (AC-7) |
| `new-item-no-history` | Analog blend, low confidence (EC-8) |
| `weather-outage` | Normals, marked, run completes, fallback counted (AC-15) |
| `samosa-vs-coke` | Identical distributions, different `Co`, different quantity, traceable (AC-6) |
| `protection-sum` | Sum-of-series ≠ mean×P **and** ≠ Σ per-day quantiles (§4.4, AC-8) |
| `total-model-failure` | Chain to manual rate, never zero (AC-16) |

**Negative tests that must fail loudly** — these encode the invariants:

- substituting `mean × P` for the series sum changes the golden output;
- substituting indent history for the store-series sum changes warehouse demand
  (AC-19);
- reverting training to raw sales lowers the affected item's forecast (AC-2);
- a challenger improving the blend and degrading perishables is rejected (AC-13);
- any `MAPE` identifier anywhere fails a repo-wide grep test (AC-10);
- a `fallback_level` of `zero` fails to type-check.

**Integration tests**: run → persist → replay → identical output (AC-29); store
scoping denies a foreign store (AC-26); financial fields absent without the grant
(AC-27); submit creates exactly one indent and is not repeatable (V-16).

**Not covered by unit tests** and stated so it is not assumed: `integration:http`
cannot run clean locally in this repo today. These paths are verified by unit and
service-level tests plus manual verification against the dev container.

---

## 16. Assumptions and decisions requiring confirmation

Documented rather than silently assumed.

| # | Assumption | If wrong |
| --- | --- | --- |
| A-1 | POS sales reach `stock_movement` (or a POS feed) per item per store per day. PRD open question 1 | Phase 0 has no input. Blocking |
| A-2 | Store on-hand is derivable from the ledger well enough for the `ledger_zero` signal in at least some stores. PRD open question 2 | Detection falls to sales patterns alone; confidence drops to `medium`/`low` throughout. Designed for (FR-4) but the data-health screen will look poor |
| A-3 | `reorder_rule` exists (or is created) per item-store for stores, not only per item-warehouse | Phase 3 needs a policy-provisioning path; the effective-value resolution (FR-77) makes sparse rows workable, but the *store* grain must exist |
| A-4 | Indent lead time (indent → shelf) is measurable or enterable. PRD open question 6 | `store_lead_time_days` is a typed constant, and the protection period is an assumption rather than an observation |
| A-5 | Item cost and retail price are available per store. PRD open question 5 | Most items fall to FR-38's manual service level and `service_level_unpriced` becomes the normal path rather than the exception |
| A-6 | Wastage is recorded at item level. PRD open question 4 | `expected_waste_units` is a model output that can never be scored, and half of FR-56's outcome metrics are unverifiable |
| A-7 | Monthly partitions are the right grain for `forecast` | Weekly if a single month's partition exceeds comfortable maintenance size; the maintenance job's grain is one constant |
| A-8 | The dashboard fork's `DataTable` handles server-side paging and sort as F4.2 uses it | Otherwise the volume rules in §12 need a different list component, not a different data design |

**Two decisions worth a review conversation before Phase 3:**

1. **`reorder_rule` extension vs a store-specific policy table** (§0.5). The
   extension keeps one answer to "what service level applies" and reuses the
   effective-value resolution. The cost is a table serving two grains — warehouse
   vendor ordering and store indenting — with some columns meaningful to only one.
   If that proves confusing in practice, the split is a later refactor, not a
   different design.
2. **Where the demand-provider switch lives** (§7.6). Config-selected registration is
   reversible without a deploy, which is what FR-70 needs. A per-location override
   table would be more granular and less operable. Config first.
