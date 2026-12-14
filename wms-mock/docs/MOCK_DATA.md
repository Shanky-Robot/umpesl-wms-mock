# Mock data model

Deterministic: the same data on every fresh start (fixed faker seed 20261209, en_IN locale; no randomness in hierarchy). Stored in memory, persisted to `localStorage` (`wms-mock-db-v1`); **Reset demo data** in `/__demo` restores the seed. Mock "now" = **09-12-2026 18:30 IST** + elapsed time + demo clock offset.

## v1.3 contents (real hierarchy, seed s13c)
Supersedes the Step 1 hierarchy and the Step 6 DMA names below (D-50, OP-25 closed).
- **Circles** from the approval letters: Jhansi (`cir_jhn`), Kanpur (`cir_knp`), Bareilly (`cir_bry`), Lucknow (`cir_lko`).
- **Pilot ULBs and DMAs** from the WMS GIS boundary data. DMAs and sub-DMAs are named by code only (V13-Q6); `display_name` is empty and can be set in Settings.
  - Jhansi: DMA-01, DMA-02 (2A, 2B), DMA-03 (3A, 3B, 3C).
  - Bareilly: DMA-01 (1A–1C), DMA-02 (2A, 2B).
  - Lakhimpur: DMA-01 (1A–1D), DMA-02 (2A–2C). The sub-DMAs are not measurable (V13-Q3).
  - Farrukhabad: DMA-01 (1A–1D) (V13-Q2).
  - Etawah: DMA-01 to DMA-04, no sub-DMAs.
- **Expansion ULBs** (onboarding): Lalitpur, Banda, Jalaun (Orai), Kanpur, Shahjahanpur, Pilibhit, Badaun, Lucknow, Sitapur, Hardoi, Raebareli, Unnao.
- **Jhansi connections:** 2,957 in total, matching the GIS service points: 2A 605, 2B 378, 3A 378, 3B 372, 3C 462. The other 759 have no DMA in the GIS; they are shown as "DMA not assigned" and left out of balances (V13-Q7). Jhansi DMA-01 shows "Awaiting meter data".
- **Burst story kept:** Jhansi DMA-03, 08-12-2026 02:40 IST, inlet FIT 332.
- **Tag register:** `mock/data/tag-list.json` holds 915 rows from the delivered I/O lists, built by `scripts/v13/build-master.py`. Demo tags are marked `source: demo`; see `docs/v13/TAG_MAP.md`. Jhansi DMA inlets are FIT 101, FIT 102 and FIT 332 (the delivered list calls the DMA-03 inlet FIT 103).
- **IWA worked example:** Jhansi DMA-02 on 07-12-2026: SIV 1,046.00, billed 781.20, unbilled 4.00.
- **DWG sample (D-59):** `src/wms/modules/v13/dwg/sample-etawah.json` – the Etawah P&ID drawing (R0, 01-12-2025) pre-parsed by `scripts/v13/build-dwg-sample.mjs`: 1,448 entities, 1 sheet, 133 items. E-mail, phone numbers and drafter initials are removed; the raw DWG is not in the mock.
- **EPANET models (D-60):** `src/wms/modules/ghm/inp/models.ts` – the 8 delivered model versions of the 5 pilot ULBs (gzip + base64) from `scripts/v13/bundle-inp.mjs`, for the in-browser extended-period run. Network geometry and engineering attributes only; [TITLE] keeps scenario and date.
- **Audit trail:** 30 days of seeded entries with ULB, scope path, result, field diffs, maker/checker and a hash chain.

## Step 1 contents
- **Project** UMPESL AMRUT 2.0 (`UMP`). **Circles**: Bundelkhand, Rohilkhand, Awadh, Doab.
- **Pilot ULBs** (live): Jhansi JHS (15 DMAs, 2–3 Sub-DMAs each, e.g. DMA-03 / SDMA-03A), Lakhimpur LKP (6), Bareilly BRL (8), Farrukhabad FKB (6), Etawah ETW (5).
- **Expansion ULBs** (status `onboarding`): Lalitpur, Banda, Mahoba, Orai, Shahjahanpur, Pilibhit, Budaun, Sitapur, Hardoi, Rae Bareli, Mainpuri, Kannauj.
- Org node fields: `id, kind (project|circle|ulb|dma|sub_dma), code, name, parent_id, status, phase, population, connections, supply_hours` – `kind` values match `src/admin/lib/wms.ts` in cortex-base.
- **Users**: the 10 demo personas + 4 demo-state accounts + 60 seeded staff across pilot ULBs. Fields `id, email, name, mobile, role, scope[], scope_label, status, two_factor, support_ticket, support_expires_at`.
- **Roles**: SA, PA, MG, DE, UA, CR, FE, VW, SUP (+ CO consumer, PUB public).
- **Approvals** (maker-checker): pending, approved, stale samples; `diff[]` of field before/after.
- **Notifications**, **audit** (written by every mock write), **flags** (SMS, offline, Expansion per ULB, forced states, clock offset, idle timeout, lock-out counters).

## Step 6 contents (water balance and alarms)
- `mock/seed/ops.ts`: weekly IWA balance per DMA (01–07 Dec 2026) with daily rows, versions (DMA-03 06-12 is v2 after late data), completeness (indicative below 90 %), SIV unavailable (DMA-11 05-12), balance check failed (DMA-14 03-12), no inlet meter (Etawah DMA-05); sub-DMA metering per S56 (Jhansi 2A/2B/3A/3B/3C only); MNF hourly and 30-night series; 10 tanks with geometry; 31 Jhansi loss events; 86 Jhansi alarm rules (plus other ULBs); 45 alarms (41 today in Jhansi, 3 in Bareilly); escalation matrix; 14 sensors with calibration dates.
- Mutable state lives in `DB.records.ops` (alarm acks and closes, rule versions, loss events, matrix, calibrations, NRW target, MNF window). Escalation level and the delivery log are derived from the mock clock, so moving the clock in Demo controls escalates open alarms.
- Seed version `s3`: Jhansi DMA names now follow v1.2 (DMA-03 Sipri Bazar, DMA-07 Nandanpura).

## Coming per increment
SCADA tags and 7-day 1-minute series (generated in code), meters (~10,400 Ripple) and hourly reads, consumers (4,812), bills, tariffs, water balance per DMA/day with versions, MNF, alarms and rules, complaints with SLA clocks, assets, work orders (EXP), reports and exports. Field names follow `Data_Dictionary.md` (DB baseline 1.3), e.g. `meter.dev_eui`, `meter_assignment.opening_read`, `water_balance_day.is_current`.

## API
MSW handlers at SRS v1.3 paths (catalogue copied in `docs/inputs/SRS_v1.3_endpoint_catalogue.txt`): errors `{code, message, requestId, details}`, cursor pagination (`limit ≤ 200`, `next_cursor`), maker-checker writes return **202** with `approval_request.id`.
