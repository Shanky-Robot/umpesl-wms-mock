# Tiered vendor pricing — design note

**Status:** proposed · **Raised by:** YK, via review feedback on F5.1
**Scope:** a change request against F5.1, not a new feature

## The problem

A vendor prices by quantity band. Buy 10 bottles of Coke at ₹38 each; buy 1,000
and it is ₹36. Larger bands may also carry a **longer lead time**, because the
volume is not held in local stock.

Today `vendor_item.unit_price` is a single figure, so the engine cannot see a
band and never considers buying more to pay less.

## Why this is not a lookup

Adding a price table is easy. The hard part is that a tier which changes lead
time creates a cycle:

```
quantity → tier → lead time → protection period → reorder point → quantity
```

Order 1,000 to reach ₹36, the lead time stretches, so the protection period
grows, so safety stock grows, so the quantity changes — possibly into a
different band. There is no single pass that settles this.

A second problem hides behind the first. Buying 1,000 Cokes at ₹36 to save
₹2,000 is only a saving if they sell before they expire and before the money
tied up costs more than the discount. **The engine has never made a
buy-more-than-we-need decision.** Every quantity to date is demand-driven, and
this is the first thing that would push against that.

## Decisions

### D1 — Tiers are candidates, evaluated independently

Each tier is planned in full, using that tier's lead time, producing its own
quantity. No iteration, no convergence loop: one pass per tier, then choose.

*Why:* an iterative solver would be opaque — a buyer asking "why 1,000?" would
get "it converged". Evaluating each band separately means every candidate can be
shown with its own numbers, which is the same reason the constraint pipeline
records each step.

### D2 — A tier only counts if its own quantity reaches it

Planning at tier B's lead time may produce a quantity that falls short of tier
B's minimum. That result is **self-inconsistent** and is discarded, not rounded
up into the band.

*Why:* rounding up to qualify is precisely the "buy more than we need" decision,
and D3 governs when that is allowed. Letting it happen here would make it
invisible.

### D3 — Upgrading is allowed only when the extra stock is consumed inside a bounded horizon

To move up a band, ALL of:

1. The extra quantity is consumed within `MAX_UPGRADE_COVER_DAYS` (default 60)
2. It does not breach the shelf-life cap
3. It does not breach the capacity cap
4. The saving is real after the longer lead time is accounted for

*Why not a holding-cost model:* a proper one needs a cost-of-capital rate,
storage cost per unit and a wastage probability — three numbers nobody has
agreed, each of which would be guessed. A bounded cover horizon is a cruder rule
that is **explainable to the person approving it**: "we bought 60 days' worth
because it was cheaper" is a sentence a buyer can accept or reject. It can be
replaced by a cost model later without changing the surrounding structure.

### D4 — The chosen tier is recorded on the suggestion, with the runners-up

`decision_basis` carries every tier considered, its quantity, its landed cost and
why it was rejected. Same principle as the vendor ladder: a decision nobody can
interrogate gets rubber-stamped or overridden.

### D5 — No tiers configured behaves exactly as today

An item with no tier rows uses `vendor_item.unit_price` and the existing path.
This must stay true — the feature has to be adoptable per vendor, not all at
once.

## Data model

`vendor_item_price_tier`:

| Field | Notes |
| --- | --- |
| `vendor_item_id` | the mapping this band belongs to |
| `min_quantity` | inclusive lower bound; bands are contiguous and open-ended at the top |
| `unit_price` | `bigNumber`, exact — see `money.ts` |
| `lead_time_days` | nullable; null inherits the mapping's, then the vendor's |

Bands are validated as non-overlapping with exactly one starting at the mapping's
`min_order_quantity`, so there is no quantity with two prices or none.

## Open questions

1. **Is the longer lead time on a bigger band contractual, or observed?** If
   observed, it belongs in vendor performance (Phase 4) rather than typed into a
   tier.
2. **Who may approve an upgrade?** Buying 60 days of cover to save 5% is a
   working-capital decision, and it may deserve a different approval limit than
   an ordinary replenishment order.
3. **Does the minimum order VALUE interact?** A cheaper tier lowers basket value
   and could drop an order below the vendor's minimum — which would be an
   absurd outcome to reach by trying to save money.

## Sequencing

The pure tier-selection logic is self-contained and testable without any of the
above being settled — it takes candidates and returns a choice. That is worth
building first; the model, the UI and the approval question can follow once the
open questions have answers.
