# PR: Packaging tiers, item consolidation, and the HitoMile demo

> Body for `gh pr create --base develop --body-file dev-docs/demo/PR-packaging-and-items.md`

## What

Five commits covering three pieces of work and the demo that shows them.

1. **Packaging tiers and tier pricing (F6.1)** — a per-item packaging ladder and
   a rate per tier, so a case of 24 is something the system can price and order
   rather than a number a person converts in their head.
2. **Item-centric consolidation (F7.0)** — Products, Product Catalog and
   Packaging & Pricing collapse into one **Items** screen with tabs. Every
   quantity in POM now reads in packs.
3. **Purchase orders that know pack sizes** — PO lines pick from the catalogue,
   fill their price from vendor terms, and offer whole-case alternatives when a
   quantity does not divide evenly.
4. **Demo tooling** — `pnpm demo:reset` rebuilds the dataset in one command and
   verifies it; four personas with real permissions; a script to remove the
   naval build's residue.
5. **Documentation** — FRD, two assessments, two manual test sequences, the
   client demo script, and the EC2 runbook.

## Why

**Goods move as cases and cartons, not as abstract counts.** The pricing model
could not express *"per case, ₹456"*, and `indent_line.uom` was free text with
no master and no conversion factor — so a line whose unit differed from the item
master was *rejected* rather than converted. That rejection was correct given no
conversion table existed, and it is the constraint this removes.

**Half of it already existed, facing the wrong way.** POM shipped
`case_pack_size`, `pallet_size` and `order_multiple` as loose numbers joined to
nothing. The main risk managed here is ending up with two packaging
vocabularies that drift.

**Products and Catalog were two windows onto the same thing** — one read Medusa
products, the other read inventory items. That was a modelling symptom, not a UI
accident, which is why the fix is a re-key rather than a screen merge.

## How

**One key.** Everything Cortex owns keys on `inventory_item_id`. Packaging
originally keyed to `product`, which left it unjoinable to stock, sourcing and
the movement ledger; the re-key was done while the tables were days old and
nearly empty.

**Derive by default, override explicitly.** A tier with no rate of its own is
priced at `tier 1 rate × conversion_factor`. The catalogue can never have a
hole, and a real pack discount becomes a visible act of data entry rather than
something indistinguishable from arithmetic. Derived rates are never stored —
storing them would stop a change to tier 1 propagating.

**Invariants in the service, not the database.** I1–I4 constrain a *set* of
rows; no per-row constraint can express "tiers contiguous from 1" or "each tier
larger than the last". I3 is the one that earns its keep: a carton entered as 12
when the case is 24 looks entirely ordinary and would price every carton wrong.

**The engine is pure.** `packaging.ts`, `packaging-pricing.ts` and
`packaging-advice.ts` have no framework imports, so they are tested without a
container and stay safe for the admin bundle. They also survived the re-key
untouched — they never knew what the id referred to.

**Field-level authorization split deliberately.** Ladders are `internal` —
a picker needs to know a case holds 24. Rates are `confidential` behind
`view_financials`, matching `vendor_item.unit_price`.

## Testing

| | |
|---|---|
| Unit tests | **877 passing**, 44 suites. 102 of them cover this work |
| `pnpm build` | Clean, backend and frontend |
| `pnpm check:policies` | Passes — all three new resources have non-empty `fieldDefinitions` |
| `pnpm cerbos:seed` | 3 resource + 3 field policies, 31 field definitions |
| Migrations | Reviewed before running; applied and verified against the live schema |
| `pnpm demo:check` | All six checks green |

**Not covered by automated tests:** every React component. The pure functions
beneath them are well covered — the pack advisor has 16 cases including the
worked 30-bottle scenario — but the components themselves are verified only by
type-check and build. Two manual test sequences exist for that reason:
`dev-docs/ui/F6.1-manual-test-sequence.md` and `F7.0-manual-test-sequence.md`.

**Known unexercised in a browser:** the PO catalogue picker, price autofill and
advice panel; the four-persona relay in Act V of the demo script.

## Examples

A ladder and its rates, as the Items → Packaging & Pricing tab shows them:

```
TIER 1   Packet   × 1                ₹20.00   per packet ₹20.00   ✎ set manually
TIER 2   Case     × 24 packets       ₹456.00  per packet ₹19.00   ✎ 4.8% below derived
TIER 3   Carton   × 144 · 6 cases    ₹2,592   per packet ₹18.00   ✎ 10% below derived
```

A purchase-order line for 100 packets of an item shipped in cases of 24:

```
ⓘ Ships as 4 × cases + 4 × packets
  4 loose packets at the packet rate.
  Dropping 4 saves ₹80.00 at ₹19.00 per packet.

  [ Order 96 — save ₹80.00 ]   [ Order 120 — add ₹376.00 ]
```

Rebuilding the demo data:

```bash
pnpm demo:reset
# → ✓ Ready. The numbers in the script will match the screen.
```

## Checklist

- [x] Models use DML; migrations generated, reviewed, applied
- [x] `policy/index.ts` present with non-empty `fieldDefinitions` for all three resources
- [x] Seeder entry added; `pnpm cerbos:seed` run
- [x] `pnpm check:policies` passes
- [x] Middleware `resource` strings match `policy.resourceKind`
- [x] `fieldFilterMiddleware` on GETs, including the `PUT` price preview
- [x] Added to `MODULE_DEFINITIONS` and the sidebar permission filter
- [x] Money handled through `money.ts`; no floats in any price path
- [x] Commit prefixes follow `docs/README.md`
- [ ] **Module docs under `docs/modules/` — not written.** See below
- [ ] `EntityResolver` entries in `ROUTE_ENTITY_MAP` for before/after audit diffs
- [ ] Manual test sequences run end to end

## Additional context

**Two follow-ups are deliberately not in this PR:**

*Module documentation* under `docs/modules/<code>/` is mandatory per the Module
Creation Guide and has not been written. The design documentation in `dev-docs/`
is thorough, but it is not the same artefact.

*`indent_line.uom` and `grn_line.uom` are still free text.* Migrating them to the
new master is F6.2 phases 2–5 and is the point of no return — after phase 2 two
systems describe a line's unit until phase 5 closes the gap. Held until after
the client demo on purpose.

**One behaviour worth knowing before merge.** `Migration20260818045330` deletes
`product_packaging` rows whose `inventory_item_id` still holds a `prod_`-prefixed
value. Those could never resolve to stock, and no translation existed because the
product→variant→inventory_item path only exists for variants with
`manage_inventory` enabled. On a fresh database this is a no-op.

**`money.ts` in the first commit carries pre-existing work** — the browser-safe
rewrite that removes the framework dependency — alongside the two functions the
pricing engine needed. They could not be cleanly separated without leaving the
commit unable to compile.
