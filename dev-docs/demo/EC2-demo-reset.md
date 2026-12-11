# Resetting the demo data on EC2

**Recommendation: SSH and run one command. Do not build a CI workflow for this.**

The reasoning is in §4 — but briefly: this deletes rows from an append-only
ledger, it is needed rarely and always when a person is already at a keyboard,
and a pipeline that can wipe a running instance's data is a bigger liability
than the keystrokes it saves.

---

## 1. The one command

```bash
ssh cortex-dev            # or: plink -m <command-file> ubuntu@3.6.43.169
cd /path/to/cortex-base
pnpm demo:reset
```

`demo:reset` runs four steps in order and **stops at the first failure**:

| Step | Script | What it does |
|---|---|---|
| 1 | `purge:distribution` | Removes seeded locations, movements, rules, packaging, demo POs |
| 2 | `seed:distribution` | Rebuilds 90 days of history, ladders, rates, 11 purchase orders |
| 3 | `demo:personas` | Four roles, four users, location scoping |
| 4 | `demo:check` | Verifies the result matches the demo script |

It must end with:

```
✓ Ready. The numbers in the script will match the screen.
```

**If it does not, do not start the demo.** The check prints exactly what is
wrong and the command that fixes it.

### 1.1 Why it is one command and not four

The seed **silently does nothing if data already exists**. Run it without
purging first and you get a stale database that still looks seeded, while the
history ages underneath: consumption rates fall, cover shrinks, and items that
should read `ORDER` start reading `insufficient_history`. The visible symptom is
"Generate from Demand" proposing one order instead of three.

Chaining the steps with `&&` removes the sequence as something anyone has to
remember.

---

## 2. First run on a fresh instance

The instance may still carry procurement data from the earlier naval build —
twelve vendors, two hundred purchase orders, a handful of hand-made products.
Check before assuming:

```bash
PURGE_DRY_RUN=1 pnpm demo:purge-legacy    # lists what it WOULD delete
pnpm demo:purge-legacy                    # actually deletes it
```

**Always dry-run first.** It is scoped by exclusion — anything whose vendor code
does not start with `SEED-` — so a vendor somebody added by hand for a real
reason will be listed. Read the list before running it for real.

This is a one-off. `demo:reset` does not touch it.

---

## 3. Prerequisites on the box

```bash
docker start cortex-base-postgres cortex-base-redis cortex-base-cerbos
```

Cerbos must be up or every `/admin/*` call fails authorization — including the
ones the seed makes. If policies have changed since the last deploy:

```bash
pnpm cerbos:seed
```

**The database must be reachable at the URL in `.env`.** On this instance that
is a container, not a managed service, so a stopped container looks exactly like
a broken app.

---

## 4. Why not a GitHub Actions workflow

Considered and rejected. Recorded so it is not re-proposed as an oversight.

| | |
|---|---|
| **It is destructive** | `purge-distribution-demo.ts` disables an append-only trigger on `stock_movement`, deletes rows, and re-enables it. That is deliberately awkward — removing ledger history should be a conscious act, visible in a script somebody ran, not a job anyone can trigger from a browser tab |
| **The safety rail is environment-based** | The purge refuses to run when `NODE_ENV=production` without `PURGE_DEMO_CONFIRM=yes`. A runner would need that variable set to be useful, which defeats it |
| **It needs database access from CI** | Either the runner reaches into the VPC, or a self-hosted runner lives on the box. The first widens the network surface; the second is the SSH session with extra steps |
| **The trigger is always manual anyway** | Nobody resets demo data on a schedule or on merge. It happens before a rehearsal or a demo — when somebody is already at a terminal |
| **Failure is worse remotely** | If step 2 fails halfway you want to read the output and decide. A red tick in a workflow log, twenty minutes later, is a worse place to learn that |

### 4.1 What would change the answer

Build the workflow when **all three** are true:

1. Someone other than the developer needs to reset it — a salesperson before a
   call, say
2. The instance is a dedicated demo environment with nothing else on it
3. `purge-legacy` is no longer needed, so the destructive surface is only ever
   the seeded rows

Until then, the SSH route is fewer moving parts and fails in front of the person
who can fix it.

---

## 5. Scheduled option, if you do want one

The middle ground — a cron entry on the box itself, no CI involved:

```cron
# Rebuild the demo data every weekday at 06:00 so a rehearsal always finds
# fresh history. Logged so a silent failure is still discoverable.
0 6 * * 1-5  cd /path/to/cortex-base && /usr/bin/pnpm demo:reset >> /var/log/cortex-demo-reset.log 2>&1
```

This keeps the destructive command on the machine that owns the data, and gives
the freshness the ageing-history problem asks for. **Only do this on an instance
whose data nobody minds losing** — it is unconditional.

---

## 6. Verifying without the UI

If the demo is not behaving and you want to know whether it is the data:

```bash
pnpm demo:check
```

Six checks, five seconds, and it names the fix for each failure. The one that
matters most is the first: `history ends 0 day(s) ago`. Anything above 1 and the
numbers in the script will not match the screen.
