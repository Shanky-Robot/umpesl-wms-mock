# UMPESL WMS — Projects, hierarchy and access: demo script

What this demo proves, against SRS Module 1 v1.1: **the Project is a hard
wall; inside it, each person sees exactly their part of the Circle → ULB →
DMA → Sub-DMA tree; the Circle set-up is maker-checker and then locked; and
every rule is enforced by the server and the database, not the screen.**
Steps that run an SRS acceptance criterion are marked with its id
(AC-UM-…), so the demo doubles as a walk-through of the client's own tests.

Running time: about 30 minutes, in six acts.

> **Demo data.** The Project (**UMPESL AMRUT 2.0**) and the towns
> (**Lucknow, Etawah, Jhansi, Bareilly**) come from the SRS. The SRS names no
> Circle, so Circles are its own placeholders, **Circle A** and **Circle B**.
> DMA and Sub-DMA codes follow the SRS format (`DMA-01`, `DMA-01-A`); their
> names, the consumers ("Consumer JHS-C111") and meter makes ("Vendor A")
> are placeholders. People are test logins. The second Project, **Demo**,
> uses the SRS's placeholder ULBs (`QWE`, and `xyz` / `abc` made live).

---

## 0. Before the demo (once, ~15 minutes)

Use a **fresh database** for the demo: approved Circles can never be
deleted, so leftovers from testing would show in the tree.

```bash
# App running against an empty database, then, in this order:
npx medusa db:migrate
npx medusa exec ./src/scripts/seed.ts                    # base data
npx medusa exec ./src/scripts/seed-tenancy.ts            # the UMPESL Project
npx medusa exec ./src/scripts/seed-wms-roles.ts          # the 8 SRS preset roles
npx medusa exec ./src/scripts/seed-cerbos-policies.ts    # access policies
npx medusa exec ./src/scripts/seed-wms-demo.ts           # Demo Project, Circles, ULBs, network
npx medusa exec ./src/scripts/seed-wms-test-users.ts     # the personas
npx medusa exec ./src/scripts/demo-isolation-report.ts   # must end "N/N checks as expected"
```

The last two seeds are idempotent: re-run them to reset after a rehearsal.
Open **three browser windows** (normal, private, a second browser) so three
people can sit side by side. MailHog (`docker start cortex-base-mailhog`,
<http://localhost:8025>) catches the invitation in Act 5.

### What is seeded

| Project | Circle | ULBs | Network per ULB |
|---|---|---|---|
| UMPESL AMRUT 2.0 | Circle A | Lucknow (LKO), Etawah (ETW) | DMA-01 (Sub-DMAs A, B, C), DMA-02 (A, B), DMA-03 (A, B); 4 consumers and meters per Sub-DMA |
| UMPESL AMRUT 2.0 | Circle B | Jhansi (JHS), Bareilly (BRY) | as above |
| Demo | Circle B | QWE | as above |

### Personas (password `WmsTest123!`, all `@wms.test`)

| Login | Project · role | Area |
|---|---|---|
| `umpesl.sa` | UMPESL · Super Admin | whole Project |
| `umpesl.pa` / `umpesl.de` | UMPESL · Project Admin / Design Engineer | whole Project |
| `circle-b.mg` | UMPESL · Management | Circle B |
| `jhansi.admin`, `bareilly.admin`, `lucknow.admin`, `etawah.admin` | UMPESL · ULB Admin | their ULB |
| `jhansi.cr1` / `cr2` / `cr3` | UMPESL · Control Room | Jhansi / JHS DMA-01 / JHS DMA-02 |
| `jhansi.fe1` / `fe2` / `fe3` | UMPESL · Field Engineer | DMA-01-A / DMA-01-A + B / DMA-03 |
| `jhansi.viewer` | UMPESL · Viewer | Jhansi |
| `control.multi` | UMPESL · Control Room | Jhansi + Bareilly (set by the Super Admin) |
| `viewer.multi` | UMPESL · Viewer | Etawah (Circle A) + Jhansi (Circle B) |
| `demo.sa` / `demo.mg` | Demo · Super Admin / Management | whole Project |
| `two.projects` | UMPESL · Viewer of Bareilly **and** Demo · Project Admin | — |
| `unassigned` | no Project | — |

Jhansi's staff follow the SRS pattern for a ULB (D.3): one ULB Admin, three
Control Room operators, three Field Engineers, Viewers.

---

## Act 1 — The Project wall (5 min)

1. **Window 1 — `two.projects`.** Water Network. The **Project drop-down**
   lists *UMPESL AMRUT 2.0* and *Demo*. In UMPESL they are a **Viewer of
   Bareilly**: read-only, one ULB. Switch to **Demo**: now a **Project
   Admin**, with New buttons everywhere. *"One sign-in; each Project carries
   its own role and scope."* **(AC-UM-15)**
2. **Window 2 — `umpesl.sa`.** The drop-down lists **only UMPESL**: being
   Super Admin of one Project gives nothing in another. Copy a Demo consumer
   id from Window 1 and open `/admin/wms/consumers/<id>` in the address bar:
   **not found** — not "forbidden". **(AC-UM-02, BR-I-05)**
3. **Window 3 — `unassigned`.** Signs in, but there is no Water Network at
   all. *"No membership, no Project data — the platform administrator
   included (DL-19)."*

**They have seen:** each Project is a closed world, even for its Super Admin.

## Act 2 — Setting up a Circle, live (7 min)

All in the **Demo** Project.

1. **Window 1 — `demo.sa`.** Water Network → **New Circle**: code `A`,
   name *Circle A*, Hindi name. It is a **Draft**. Click **Submit**:
   refused — *a Circle needs at least one ULB*. **(AC-UM-06)**
2. Add ULBs **xyz** and **abc** to Circle A (each **Pending**). Submit:
   *Waiting for approval*. **Awaiting approval** lists it as submitted by
   *You*, with **no Approve button**: the maker can never be the checker.
   Forced through the API, the answer is **"You cannot approve your own
   request."** (the integration suite runs exactly that). **(AC-UM-04)**
3. **Window 2 — `demo.mg`.** **Awaiting approval** lists Circle A. Approve.
   Circle A is **Approved**; xyz and abc turn **Active**. **(AC-UM-03)**
4. Back in Window 1: edit Circle A — the **code and ULB list are locked**;
   only the names can change. There is no Delete. **(AC-UM-05, BR-H-13)**
5. Try **New Circle** with code ` a ` (spaces, lower case): **already
   exists**. **(AC-UM-07)**
6. Add a ULB **new1** to the approved Circle A: it stays **Pending** —
   *"this ULB takes no users, DMAs or data until it is approved"* — with no
   New DMA button, and it is not offered in any area picker. It needs its
   own checker: approve it in Window 2. **(AC-UM-09, BR-H-06)**
7. Under **QWE**, create a DMA with code **`DMA_04`** (as an import would
   send it): it is stored as **DMA-04**, "Imported as DMA_04" shown.
   **(AC-UM-10)** Rename its code to `DMA-05`: allowed. Add a Sub-DMA under
   it, then try to change the code again: **"This value is locked and
   cannot be changed."** **(AC-UM-11)**

**They have seen:** the Circle set-up is maker-checker, then fixed for good;
codes are normalised and frozen once used.

## Act 3 — Inside UMPESL: ULB walls and levels (7 min)

1. **Window 1 — `jhansi.admin`**, **Window 2 — `bareilly.admin`.** Same
   screens, each sees only their own ULB. In Window 1, open a Bareilly
   consumer id (copied from Window 2): **not found**. **(AC-UM-39)**
2. **Window 3 — `jhansi.cr2`** (Control Room, DMA-01). The tree holds
   DMA-01 and its Sub-DMAs A, B, C; DMA-02 and DMA-03 are not there.
3. Switch Window 3 to **`jhansi.fe1`** (Field Engineer, DMA-01-A). DMA-01
   shows **greyed, as context**, with only Sub-DMA **A** under it. *"They
   know where they sit, but cannot open the DMA or see the neighbours."* A
   consumer id from Sub-DMA B: **not found**.
4. **`jhansi.fe2`** (A + B): two Sub-DMAs, C absent. *"Several areas add
   up; nothing else leaks in."*
5. **`viewer.multi`** (Etawah + Jhansi). The Circles show **Circle A with
   only Etawah** and **Circle B with only Jhansi** — Lucknow and Bareilly
   do not appear. **(AC-UM-40, DL-24)**
6. **Roles still apply inside the area:** `jhansi.fe1` can update a meter
   but has **no New consumer** button; `jhansi.viewer` has no New buttons
   at all.

**They have seen:** isolation at every level — Project, Circle, ULB, DMA,
Sub-DMA — with the role deciding what may be done inside it.

## Act 4 — The ULB runs its own team (4 min)

1. **Window 1 — `jhansi.admin`.** Water Network → JHS → DMA-02 → **Team**.
   *Add a person* → `jhansi.fe1` as **Field Engineer** on **DMA-02-A**: saved.
2. **Window 3 — `jhansi.fe1`** — refresh: DMA-02-A appears. No log-out, no
   new token. *"Access changes on the next request."* (BR-P-09)
3. Settings → **Access Scope** as `jhansi.admin`: the role list offers
   only **Control Room Operator, Field Engineer and Viewer**, and the area
   picker only Jhansi's DMAs and Sub-DMAs — no Bareilly, no whole ULB, no
   Management. The server refuses the same if forced. **(BR-U-01, BR-P-07)**
4. On **DMA-02**'s Team tab, add the same `jhansi.fe1` again: **"Already
   covered by the assignment …"** — DMA-02 would contain their DMA-02-A.
   **(E-RA-02)**
5. Remove the assignment again; refresh Window 3 — gone.

**They have seen:** the ULB manages its own people, inside fixed fences.

## Act 5 — A new user, end to end (4 min)

1. **Window 1 — `jhansi.admin`.** Settings → Users → *Invite*:
   `operator@demo.test`, role **Control Room Operator**, area
   **JHS › DMA-01**. Send. **(AC-UM-12)**
2. The invite form offers no **Management** role and no **Bareilly** area
   to a ULB Admin; sent through the API anyway, both are refused.
   **(AC-UM-18)**
3. **MailHog** (<http://localhost:8025>): open the invitation, set a
   password.
4. **Window 3 — `operator@demo.test`.** Jhansi DMA-01 only; can register
   consumers there and nowhere else.

**They have seen:** the invitation carries the role and the area; the new
user never chooses their own access.

## Act 6 — The proof (3 min)

```bash
REPORT_HTML=./isolation-report.html npx medusa exec ./src/scripts/demo-isolation-report.ts
```

Open `isolation-report.html`. Every UMPESL persona × every check — list,
Circles and ULBs shown (DL-24), read inside, beside, above and outside their
area (another DMA, another ULB of the same Circle, the other Circle, the
Demo Project), create inside and outside, update, team — with the
**expected** answer computed from the rules and the **actual** answer from
the live API. Then the wall between Projects, and the database checks: a
reporting login sees **nothing** without a Project, only its Project with
one, and cannot write into another. *"Re-run it after any change; a
regression turns a cell red and the script fails."* The same rules run in
the integration suite (`integration-tests/http/wms*.spec.ts`,
`tenancy.spec.ts`).

**They have seen:** the guarantees are tested, not asserted.

---

## Not in this demo yet

| SRS item | Status |
|---|---|
| Temporary access to another ULB (BR-P-08, AC-UM-21 / 38, the Etawah example) | Next layer (L3) |
| Access Explorer (who can see what, and why) | Next layer (L3) |
| Audit trail, sessions, password policy, lockout | Other parts of Module 1 |
| Circle approval per ULB line (RP-03 / RP-04) | Awaiting sign-off |
| Real Circles, the 17 ULBs, DMA plans, consumer and meter formats | Waiting for UMPESL's data |

## Questions you may get

- **Is this enforced in the UI only?** No. The UI only hides what would be
  refused. Every request is checked on the server: the person's Project,
  role and areas are looked up per request (never trusted from the token),
  Cerbos refuses anything outside them for every role — Super Admin
  included — and the data layer filters every query and checks every create.
  Anything out of reach answers **not found**.
- **What about the database?** Postgres row-level security walls off
  Projects for every non-application login (reporting, maps, direct SQL).
  Areas inside a Project are enforced by the application.
- **Can a ULB move to another Circle?** No — once its Circle is approved the
  mapping is permanent (DL-05). New Circles and ULBs can be added at any
  time, through the same approval.
- **Real data?** See the box at the top: the Project and towns are from the
  SRS; Circles, network names, consumers and meters are placeholders until
  UMPESL provides them.

## After the demo

Re-run `seed-wms-test-users.ts` to reset the personas. What Act 2 created in
the Demo Project (Circle A, xyz, abc, new1, DMA-05) and Act 5's
`operator@demo.test` stay — approved Circles cannot be deleted, so for a
clean rehearsal start again from a fresh database.
