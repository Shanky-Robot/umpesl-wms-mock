# HitoMile — Cortex POM Demo Script

**Audience:** HitoMile (FMCG distribution)
**Duration:** 35–40 minutes + questions
**Data:** `seed-distribution-demo.ts`, deterministic — every figure below is what
will actually be on screen.

> **Both §0 blockers are resolved.** The database holds only HitoMile data, and
> four personas with real permissions sign in to play the four parts.

---

## 0. Setup facts (both former blockers resolved)

### 0.1 ~~Naval data in the purchase-order list~~ — RESOLVED

205 defence purchase orders, 12 naval vendors and 4 hand-made test products have
been removed (`purge-legacy-procurement.ts`). The database now contains **only**
HitoMile data. Nothing needs avoiding.

### 0.2 ~~Only one user~~ — RESOLVED

Four personas now exist, each with real permissions. **Every restriction in this
script is enforced at the API by Cerbos** — nothing below is narration.

| Sign in as | Role | Approval limit | Sees |
|---|---|---|---|
| `store.north@hitomile.demo` | Store Manager | — | **Store North only.** No costs, no prices |
| `warehouse@hitomile.demo` | Warehouse Officer | — | All locations, all pack sizes. **No money at all** |
| `buyer@hitomile.demo` | Buyer | ₹50,000 | Costs and rates. **Cannot approve above ₹50k** |
| `approver@hitomile.demo` | Procurement Head | ₹50,00,000 | Everything commercial |

**Password for all four: `Demo123!`**

Seed them with:

```bash
pnpm exec medusa exec ./src/scripts/seed-demo-personas.ts
```

> **Run in four browser profiles, not four logins.** Signing out and back in on
> screen kills the pace and risks a typo in front of the client. Chrome →
> `⋮ → New Incognito window` gives a second session; separate profiles give four.

---

## 1. Setup — 10 minutes before

```bash
docker start cortex-base-postgres cortex-base-redis cortex-base-cerbos
cd cortex-base && pnpm dev
```

Rehearsal reset (deterministic — same numbers every time):

```bash
pnpm exec medusa exec ./src/scripts/purge-distribution-demo.ts
pnpm exec medusa exec ./src/scripts/seed-distribution-demo.ts
pnpm exec medusa exec ./src/scripts/seed-demo-personas.ts
pnpm exec medusa exec ./src/scripts/check-demo-ready.ts
```

**Do not skip the purge, and do not skip the check.**

The seed **does nothing at all** if data already exists — it prints a notice and
exits. Meanwhile the history it wrote last time keeps ageing: consumption rates
fall, cover shrinks, and items that should read `ORDER` start reading
`insufficient_history` instead. The symptom is that **Generate from Demand
produces one purchase order instead of three**, which looks like a broken engine
rather than stale data.

`check-demo-ready.ts` takes five seconds and is the difference between finding
that out now and finding it out in front of the client. It must end with:

```
✓ Ready. The numbers in the script will match the screen.
```

One-off, if the database still holds defence data from the earlier build:

```bash
PURGE_DRY_RUN=1 pnpm exec medusa exec ./src/scripts/purge-legacy-procurement.ts
pnpm exec medusa exec ./src/scripts/purge-legacy-procurement.ts
```

**Browser:** one window, zoom 110%, tabs pre-opened in demo order:

1. `/app/items`
2. `/app/items/<lays-id>?tab=packaging`
3. `/app/reorder-suggestions`
4. `/app/purchase-orders/create`
5. `/app/indents`
6. `/app/stock`

> Get the Lay's item id once and keep it: **Items → Lay's Classic Salted 52g**,
> copy the URL.

---

## 2. The world you are demonstrating

State this once, in ten seconds, then never re-explain it.

| | |
|---|---|
| **1 warehouse** | SEED Central Warehouse |
| **3 stores** | North, South, East |
| **9 items** | Lay's, Amul, Fortune, Lifebuoy, Dove, Surf Excel, MDH, Diet Pepsi, Tata Tea |
| **3 suppliers** | Metro Foods Distribution (7d) · Dairy Direct (2d) · Household Supplies Co (14d) |
| **90 days** | of real movement history behind every number |

> "One warehouse, three stores, ninety days of trading. Everything you see is
> computed from that history — nothing is typed in for the demo.
>
> And that history is the point. What I want to show you is the system reading
> ninety days of actual movement and deciding, on its own, what needs ordering
> and in what quantity — then turning that into purchase orders your buyer only
> has to approve."

---

## 3. Act I — The catalogue *(4 min)*

**Screen:** Catalogue → Items

### Say

> "This is everything HitoMile stocks. One row per item — what it's called, how
> much is on hand, and how it's packed."

### Point at

| Column | Value on screen |
|---|---|
| Lay's Classic Salted 52g | On hand **894 packets · 37 cases** |
| Packaging | `Packet → Case ×24 → Carton ×144` |
| Diet Pepsi 300ml | Packaging: **Set up packaging** ← unconfigured |

### The line that matters

> "Notice the stock figure. It doesn't say 894 — it says **894 packets, thirty-seven
> cases**. Nobody in a warehouse thinks in packets."

**Click** the Packaging chain on Lay's → lands on the item, **Packaging & Pricing** tab open.

---

## 4. Act II — Packaging and price *(6 min)*

**Screen:** Items → Lay's Classic Salted 52g → **Packaging & Pricing**

> One tab, not two — the ladder and its rates are the same editor.

### 4.1 The ladder

```
TIER 1   Packet    × 1  (base unit)
   │
TIER 2   Case      × 24 packets
   │
TIER 3   Carton    × 144 packets · 6 cases
```

> "Three levels. A case is twenty-four packets, a carton is a hundred and
> forty-four. Note the carton is defined against the *packet*, not the case — so
> if the case size ever changes, the carton doesn't silently change with it."

### 4.2 The prices — do this slowly

Point at each line:

| Tier | Rate | Per packet | Badge |
|---|---|---|---|
| Packet | ₹20.00 | ₹20.00 | ✎ set manually |
| Case | ₹456.00 | ₹19.00 | ✎ set manually · **4.8% below derived ₹480.00** |
| Carton | ₹2,592.00 | ₹18.00 | ✎ set manually · **10% below derived ₹2,880.00** |

> "₹456 for a case. Divide by 24 — nineteen rupees a packet, against twenty loose.
> And the carton is eighteen. The bigger the pack, the cheaper the unit, which is
> exactly how FMCG actually trades."

### 4.3 The one to make them lean in

**Open** Items → **Surf Excel Easy Wash 1kg** → Packaging & Pricing.

| Tier | Rate | Badge |
|---|---|---|
| Pack | ₹140.00 | ✎ set manually |
| Case ×9 | **₹1,260.00** | **≡ derived** |

> "Nobody ever priced this case. The system worked it out — a hundred and forty
> times nine. And it says so.
>
> Change the pack price and the case follows. The moment somebody types a real
> case price, it stops following and says *set manually* instead."

**Do it live:** change Pack to `150`, save. Case becomes **₹1,350.00**, still derived.
Change it back to `140`.

> "That's the difference between a price somebody decided and a price arithmetic
> produced. Most systems can't tell you which you're looking at."

---

## 5. Act III — Replenishment rules and what they produce *(7 min)*

### 5.1 First, what a rule is

**Screen:** Planning → Replenishment Rules

> "Before anything is automatic, somebody states the policy. One rule per item
> per location — nine of them here, all at the warehouse."

Open one and read the fields aloud:

| Field | Means |
|---|---|
| **Reorder point** | The level at which we must order. Below this and we run out before the supplier arrives |
| **Safety stock** | The buffer under the reorder point, sized from how *variable* demand is — not just how large |
| **Max quantity** | The ceiling. Stops the engine ordering a year's supply because it was briefly cheap |
| **Review period** | How often we look. A gap between reviews is time the stock keeps falling |

> "That's the whole policy. No forecasting jargon — four numbers a buyer can
> argue with."

### 5.2 Now let the engine apply them

**Screen:** Planning → Reorder Suggestions

> "Nobody has asked for anything yet. This is the engine reading ninety days of
> actual movements against those four numbers."

**Four rows appear.** The screen shows **actionable** suggestions by default —
`ok` and `exception`. Everything it decided *not* to act on is behind the
**Include skipped** toggle.

| Item | Status | Suggested order |
|---|---|---|
| Lay's Classic 52g | ok | raw 480 → **528 packets · 22 cases** |
| Fortune Oil 5L | ok | raw 223 → **228 cans · 38 cases** |
| Dove Shampoo 180ml | ok | **455 bottles** — already whole |
| Amul Taaza Milk 1L | **exception** | raw 1,148 → capped 549 → **552 pouches**, held |

Behind **Include skipped**:

| Item | Status | Why |
|---|---|---|
| Lifebuoy Soap · Surf Excel | not required | **Stock is already on order** |
| MDH Garam Masala | no vendor | Nobody is mapped to supply it |
| Diet Pepsi · Tata Tea | no demand | Nothing sold in the window |

> ⚠️ **Read the quantities off the screen, not off this page.** They move with
> the run date. The pattern — every figure landing on whole cases — is what
> stays true.

### 5.3 The point to make here ★

> "Look at the Lay's row — the order quantity, and beside it the number of
> cases.
>
> The raw calculation came out at four hundred and eighty. Metro Foods ships in
> twenty-fours, and four eighty is not a whole number of cases — so the engine
> rounded **up** to the next one. That happened here, automatically, before any
> human saw it.
>
> Same on the Fortune line. Dove needed no rounding at all — it landed on a
> whole figure by itself, and the engine left it alone."

**Click the row** to open the derivation drawer.

> "And it shows its working. Every constraint that moved the number, in order,
> with the value before and after each one — and why it moved."

### 5.4 The exception — and what you do about it

**Click** the Amul Taaza Milk row.

The exception code reads **`moq_exceeds_shelf_life`**.

> "This one stopped. The raw suggestion was eleven hundred and forty-eight
> pouches — that is what the demand rate asks for. But milk does not keep long
> enough to sell eleven hundred before it turns, so the shelf-life cap pulled it
> back to five hundred and forty-nine.
>
> Then Dairy Direct's order multiple of twelve nudged it to five five two — and
> that is the point. The number that clears the shelf-life cap and the number the
> supplier will actually ship are not the same number.
>
> So it **flagged it** rather than quietly picking one. Ordering eleven hundred
> wastes milk. Ordering less stocks out. Neither is a decision arithmetic should
> make alone."

**What the buyer actually does — say this, because a flag with no next step is
just an alarm:**

| Option | When |
|---|---|
| **Accept the capped 552** and order more often | Usual answer — shorter cycle, less waste |
| **Split across two deliveries** in the review period | If the supplier will do it |
| **Raise the shelf-life figure** on the item, if it was wrong | Planning tab → Shelf life |
| **Find a supplier with a lower minimum** | Sourcing tab — a standing problem, not a one-off |

> "The system's job was to stop, name the conflict, and hand it to somebody. It
> did all three."

---

## 6. Act IV — Automating the purchase order *(9 min)* ★★ THE POINT OF THE DEMO

> **This is what HitoMile came to see.** Everything before it was setup: the
> catalogue so items have pack sizes, the pricing so money is real, the rules and
> history so the engine has something to reason from. This act is the payoff, and
> it should get the most time and the slowest delivery.

**Screen:** Procurement → Purchase Orders → Create

### 6.1 Generate from Demand — the whole thing in one click ★★

**Screen:** Procurement → Purchase Orders

> "Four suggestions. Now watch what turning them into orders costs a buyer."

**Click "Generate from Demand"** (top right).

The dialog proposes orders **grouped by vendor**, because minimum order value is
assessed per basket, not per line.

> "One purchase order per supplier, not one per item. Metro Foods gets Lay's and
> the oil on a single order — which is what makes their minimum order value
> reachable at all.
>
> Every line is already whole cases. Nobody typed a quantity."

**Approve two lines, reject one, then raise the orders.**

> "The buyer's job is not typing. It's deciding — yes, yes, not this week. The
> quantities, the vendor split, the pack rounding, the delivery dates all came
> from the rules and the history."

**Result:** new draft purchase orders in the list, each traceable to the run that
produced it.

### 6.2 A word on scheduling — be straight about this

> "Today this is triggered by a person clicking that button, or by an API call.
> There is no nightly cron running it unattended yet — deliberately, because
> nobody wants a system spending money at three in the morning before they trust
> its numbers.
>
> The engine is the hard part and it's done. Putting it on a schedule is
> configuration, and it's the right thing to do *after* a few weeks of watching
> what it proposes."

**Do not overclaim here.** If asked when: it is a small piece of work, gated on
confidence rather than effort.

### 6.3 And when a buyer needs a one-off

> "That's the automatic path. Sometimes a buyer just needs to order something —
> a promotion, a new line, a supplier deal that isn't in the rules. The same
> pack intelligence applies there too."

**This is the secondary path. Move faster through it than §6.1.**

#### 6.3.1 Start a new order

1. On **Procurement → Purchase Orders**, click **Create Purchase Order** (top right)
2. You land on a blank form — **no edit mode to enter**, every field is already editable

Fill the top section:

| Field | What to do | Value |
|---|---|---|
| Contract | Leave as-is | `No Contract` |
| **Vendor** | Pick from the dropdown — shows lead times | `Metro Foods Distribution · 7d lead time` |
| Expected Delivery Date | Date picker | *(today + 7 days)* |
| Payment Terms | Leave as-is | — |
| Currency | Leave as-is | `INR` |

> **Get the vendor id before the call.** The field takes an id, not a name, and
> hunting for it live is dead air. Run this once and keep it on the clipboard:
>
> ```bash
> docker exec cortex-base-postgres psql -U postgres -d medusa-v2 -tc >   "select id from vendor where vendor_code = 'SEED-V-METRO';"
> ```
>
> *(That the field is an id rather than a searchable vendor picker is a known
> rough edge. Do not draw attention to it; paste and move on.)*

#### 6.3.2 The line — type these exact values

| Field | Value |
|---|---|
| Item | **Lay's Classic Salted 52g** |
| Qty | **100** |
| Unit price | **15** |

**Pause after typing 100.** The panel appears:

```
ⓘ Ships as 4 × cases + 4 × packets
  4 loose packets at the packet rate.
  Dropping 4 saves ₹80.00 at ₹19.00 per packet.

  [ Order 96 — save ₹80.00 ]    [ Order 120 — add ₹376.00 ]
```

### Say

> "I asked for a hundred. Metro Foods ships cases of twenty-four — so a hundred
> isn't a thing they can send. It's four cases and four loose packets, and those
> four cost more per packet than the ones in the case.
>
> The system isn't refusing. It's showing me the two whole-case options and what
> each costs. Ninety-six saves eighty rupees. A hundred and twenty costs three
> hundred and seventy-six more but every packet comes at the case rate."

**Click** `Order 96`. Quantity becomes 96, panel disappears.

> "Now it's four clean cases. Nothing to unpack, nothing to argue about on the
> delivery note."

#### 6.3.3 The point to make explicitly

> "That advice only appears when it's worth something. Ask for ninety-six and
> it stays silent — you were already right. Ask for an item where a case costs
> the same per unit as loose stock, and it stays silent too, because there's
> nothing to gain. It speaks when there's money in it."

**Prove it:** change qty to `96`. Panel vanishes. Change to `100`. It returns.

---

## 7. Act V — Four perspectives *(8 min)* ★ hand the control over

> **This act is a relay.** At each handover, say who you are becoming and switch
> window. The switch is the point — the client should see the same system change
> shape around the person using it.

### 7.0 The handover map

| # | Window | You are | Handing over because |
|---|---|---|---|
| 1 | Store North | Store Manager | The store is what runs out first |
| 2 | Warehouse | Warehouse Officer | Only they can dispatch and receive |
| 3 | Buyer | Buyer | Only they can raise a purchase order |
| 4 | Approver | Procurement Head | ₹74,880 is above the buyer's ₹50,000 limit |

> "Everything so far I've done as an administrator, which is nobody's real job.
> Let me hand this to the four people who actually do it."

### 7.1 The store — sign in as `store.north@hitomile.demo`

**Open** any of the three draft indents.

> "This is Store North's manager. Notice what's missing — no Procurement, no
> Vendors, no Planning. Not hidden buttons; those routes refuse them at the API.
>
> The store doesn't raise purchase orders. It raises an **indent** — a request to
> the warehouse."

**Open Stock on Hand.**

> "And here's the important part: **only Store North.** South and East aren't
> filtered out of the view — this user is scoped to their location, so the data
> never leaves the server. There are three stores in this system and they can
> see one."

**Open an item → Sourcing tab.**

> "Vendors and lead times, and a dash where the cost should be. Cost is a
> protected field. They can see who supplies it and how long it takes — which is
> what they need — and not what we pay."

> ⟶ **HANDOVER.** "Store North has asked for stock. That request now belongs to
> the warehouse — the store cannot dispatch to itself."

### 7.2 The warehouse — sign in as `warehouse@hitomile.demo`

| Item | Location | On hand | Reserved | Available |
|---|---|---|---|---|
| Lay's Classic 52g | Central Warehouse | 144 packets · 6 cases | 0 | 144 |
| Amul Taaza Milk 1L | Central Warehouse | 240 pouches · 20 crates | 0 | 240 |
| Lay's Classic 52g | Store — North | 248 packets · 10 cases | 0 | 248 |

> "Different person, same screen, more data. The warehouse sees **every**
> location — the warehouse itself and all three stores.
>
> Same figures, in packs: six cases of Lay's here, ten at North. Nothing is
> reserved today — when it is, it shows as a negative, because it's subtracted.
> Three related numbers in a row with no operator between them makes people
> guess."

**Open an item → Packaging & Pricing tab.**

> "Here's the split that matters. Full sight of the ladder — a case is
> twenty-four, a carton is a hundred and forty-four, because a picker cannot do
> their job without knowing that.
>
> And on Pricing: **nothing.** Not a blank screen — the tiers are all there, and
> every rate is withheld. Pack sizes and money are different questions, and this
> role only needs one of them."

> ⟶ **HANDOVER.** "The warehouse is short too. It can't buy — that's the buyer's
> job."

### 7.3 The buyer — sign in as `buyer@hitomile.demo`

**Open** Items → Lay's Classic Salted 52g → **Sourcing** tab.

| Vendor | Cost | Lead time | Min order | Multiple | |
|---|---|---|---|---|---|
| Metro Foods Distribution | ₹15.00 | 3 days | 24 | 24 | **Preferred** |
| Household Supplies Co | ₹14.00 | 12 days | 24 | 24 | |

> "The buyer sees what the store manager could not — **₹15.00 a packet from
> Metro, ₹14.00 from Household.** Same screen, same tab, different person.
>
> Household is a rupee cheaper and nine days slower. The engine chose Metro, and
> it can tell you why.
>
> And this is where the case size on the purchase order came from: Metro's order
> multiple is twenty-four — the same twenty-four as the case on the packaging
> ladder. One fact, one place."

**Open** Procurement → Purchase Orders → **PO-DEMO-0006** (₹74,880, *submitted*).

> "The buyer raised this order and submitted it. They cannot approve it — their
> limit is fifty thousand rupees and this is nearly seventy-five. There is no
> Approve button on this screen for them."

> ⟶ **HANDOVER.** "So it stops here and waits for somebody senior enough."

### 7.4 The approver — sign in as `approver@hitomile.demo`

**Open** Procurement → **Purchase Orders** → **PO-DEMO-0006**.

> Approve from the **purchase order itself**, not the Approval Requests screen —
> the buttons live on the order. Approval Requests is a UAM surface and does not
> drive this flow.

> "Procurement Head, limit fifty lakh — so this is well within reach. **Approve**
> and **Reject** sit at the top right of the order, and they were absent for the
> last three windows.
>
> That isn't a workflow setting. It's the same permission system that hid the
> costs from the store manager and the prices from the warehouse, doing the
> fourth thing it does."

**Approve it.**

> "Four people, four views, one order — and nobody saw more than their job
> needs."

---

## 8. Act VI — Where it lands *(3 min)*

**Screen:** back to Catalogue → Items

> "So: ninety days of sales produced a suggestion. The suggestion became a
> purchase order rounded to whole cases. The order will arrive as a receipt, the
> receipt moves stock, and the stock is what the next forecast reads.
>
> Every step in the same units the goods physically move in."

### Close on the three claims

1. **"It reads your history and proposes the order"** — ninety days of movement
   became four suggestions and a set of purchase orders, with one click and no
   typing
2. **"It orders in the units you actually trade in"** — every quantity landed on
   a whole case, rounded up before anyone saw it, because that is what the
   supplier can actually ship
3. **"It tells you when it can't help"** — no vendor, no demand, milk that won't
   keep. Named plainly, with the decision handed to a person

> "The buyer's job stops being data entry and becomes judgement. That's the
> whole proposition."

---

## 9. Questions you should expect

| Question | Answer |
|---|---|
| *"Can a case be a different size per supplier?"* | Order multiple is per supplier today; the pack size is per item. Divergence is a known design question, not an oversight |
| *"What if we change a case from 24 to 20?"* | Refused while any document references it — you deactivate and add a new one. Past orders keep the size they were placed at |
| *"Can we price by margin instead of a fixed rate?"* | Supported in the engine — cost-plus-margin and MRP-less-discount are both modelled. Not yet exposed in the UI |
| *"Does this handle a partial case on delivery?"* | Receipt-side partial packs are an open decision. Say so |
| *"Can the store order in cases?"* | Not yet — indent lines still carry a text unit. It's the next piece of work |
| *"Does it run on a schedule?"* | Not yet, deliberately. The engine is done; putting it on a cron is configuration, and worth doing after a few weeks of watching what it proposes |
| *"What happens when it flags an exception every day?"* | Then the rule or the supplier terms are wrong, and that is the useful signal. The exception names which |
| *"Is this live data?"* | No — ninety days of generated history, marked as seeded so it can never be mistaken for real demand |

**Do not oversell any of the five gaps above.** Each has a real answer and a
stated next step, which is a stronger position than a vague yes.

---

## 10. Rehearsal checklist

- [ ] Four browser profiles open, one signed in per persona, **before** the call
- [ ] Approve on PO-DEMO-0006 rehearsed — then **re-seed**, or the beat is spent
- [ ] Purge + seed run clean; suggestions show all four statuses
- [ ] Lay's item id copied; tabs pre-opened
- [ ] Surf Excel derived-price change rehearsed **and reverted to ₹140**
- [ ] PO create: 100 → advice → click 96 → confirm 96 sticks
- [ ] PO create: 96 → confirm the panel stays silent
- [ ] Vendor id for Metro Foods copied to clipboard
- [ ] Browser zoom 110%, notifications off, one window only
- [ ] Timed once end to end under 40 minutes
- [ ] **Generate from Demand** rehearsed — then **re-seed**, or the suggestions are spent
- [ ] Amul exception drawer opened once, so `moq_exceeds_shelf_life` is not a surprise
