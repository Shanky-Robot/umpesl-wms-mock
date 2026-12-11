# Mock data model

Deterministic: the same data on every fresh start (fixed faker seed 20261209, en_IN locale; no randomness in hierarchy). Stored in memory, persisted to `localStorage` (`wms-mock-db-v1`); **Reset demo data** in `/__demo` restores the seed. Mock "now" = **09-12-2026 18:30 IST** + elapsed time + demo clock offset.

## Step 1 contents
- **Project** UMPESL AMRUT 2.0 (`UMP`). **Circles**: Bundelkhand, Rohilkhand, Awadh, Doab.
- **Pilot ULBs** (live): Jhansi JHS (15 DMAs, 2–3 Sub-DMAs each, e.g. DMA-03 / SDMA-03A), Lakhimpur LKP (6), Bareilly BRL (8), Farrukhabad FKB (6), Etawah ETW (5).
- **Expansion ULBs** (status `onboarding`): Lalitpur, Banda, Mahoba, Orai, Shahjahanpur, Pilibhit, Budaun, Sitapur, Hardoi, Rae Bareli, Mainpuri, Kannauj.
- Org node fields: `id, kind (project|circle|ulb|dma|sub_dma), code, name, parent_id, status, phase, population, connections, supply_hours` – `kind` values match `src/admin/lib/wms.ts` in cortex-base.
- **Users**: the 10 demo personas + 4 demo-state accounts + 60 seeded staff across pilot ULBs. Fields `id, email, name, mobile, role, scope[], scope_label, status, two_factor, support_ticket, support_expires_at`.
- **Roles**: SA, PA, MG, DE, UA, CR, FE, VW, SUP (+ CO consumer, PUB public).
- **Approvals** (maker-checker): pending, approved, stale samples; `diff[]` of field before/after.
- **Notifications**, **audit** (written by every mock write), **flags** (SMS, offline, Expansion per ULB, forced states, clock offset, idle timeout, lock-out counters).

## Coming per increment
SCADA tags and 7-day 1-minute series (generated in code), meters (~10,400 Ripple) and hourly reads, consumers (4,812), bills, tariffs, water balance per DMA/day with versions, MNF, alarms and rules, complaints with SLA clocks, assets, work orders (EXP), reports and exports. Field names follow `Data_Dictionary.md` (DB baseline 1.3), e.g. `meter.dev_eui`, `meter_assignment.opening_read`, `water_balance_day.is_current`.

## API
MSW handlers at SRS v1.3 paths (catalogue copied in `docs/inputs/SRS_v1.3_endpoint_catalogue.txt`): errors `{code, message, requestId, details}`, cursor pagination (`limit ≤ 200`, `next_cursor`), maker-checker writes return **202** with `approval_request.id`.
