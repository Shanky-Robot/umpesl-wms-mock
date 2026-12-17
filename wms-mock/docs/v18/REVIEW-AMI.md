# v1.8 – AMI and Phase 1 basic billing prompt: review against PRD v2.4.1

Prompt received 17-12-2026 (M3-01..20, TP-01/02/06/21/24/36, W-16..18, W-39..41, W-55). Most of it was built in step 4, BA v1.1 and v1.6.

| Item | PRD | Verdict | Result |
|---|---|---|---|
| Vendor adapters: Ripple live, Xylem and Baylan awaiting; unit, scaling, battery range, Water_Flow polarity, sample payload test, credential rotation | M3-01, M3-02, M3-08, M3-09, W-16 | Valid | Done before (`/settings/meter-vendors`). **Added** "Scaling unverified" badge on adapters not yet verified, and an inbound push key that is shown once on issue/rotate, with Revoke (D-144). |
| Lifecycle In store → Installed → Commissioned → Active → Faulty → Replaced → Retired | TP-36 | Valid | Only 5 states existed. **Added** Installed, Commissioned and Retired and a lifecycle filter strip with counts (D-145). |
| Battery voltage and predicted months left | M3-06, TP-21 | Valid | Voltage was shown. **Added** "Battery left (est.)" in months. |
| LoRaWAN gateway On/Off and Ethernet/Cellular; "not reporting" | M3-06 | Valid | Gateway list and not reporting done. **Added** the link type (blank when Off). |
| Tamper only for vendors that send a flag (none for Ripple) | M3-07 | Valid | **Added** a Tamper column: "Not sent by vendor" for Ripple. |
| Exception queue: register decrease, spike, long zero; short batch "readings missing"; accept, exclude, labelled estimate; received value never changed | TP-06, M3-02, M3-03, SEC-19 | Valid | Done before. |
| Manual reading with mandatory photo, kept beside the received value | TP-24 | Valid | **Added** "Add manual reading" in the queue: value and photo required; the decided item shows Received and Manual side by side (D-146). |
| Installation sheet upload (19 columns): DevEUI 16-hex unique, ULB/DMA match, point inside boundary, unique flat, new vs changed links, rejected-rows report, Aadhaar last 4 only | M3-20, W-55, TP-02 | Valid | Done before (Installation mapping). |
| Tariff: fixed + slabs, lifeline, seasonal, per ULB and DMA, per category, effective-from | M3-14, W-39 | Valid | Fixed, slabs, lifeline slab, effective-from and categories done. **Added** "Applies to" (ULB or one DMA) and the seasonal factor with its line in the preview bill (D-147). |
| Bill run from validated reads; estimated bill on 3-month moving average; backdated tariff impact preview before re-billing | M3-15, M3-16, M3-18 | Valid | Done before. |
| Manual payments (amount, date, mode, reference), Unpaid / Part-paid / Paid with balance, correction with reason; no gateway, UPI or QR | M3-17, W-40 | Valid | Done before. |
| Billing dashboard (Expansion badge): cycle, billed vs collected, outstanding by zone | M8-13, W-41 | Valid | Done before. |
| Masking and OP-52 | OP-52 | Kept | Personal data shown only with the grant, as decided 12-12-2026. |

Check: `tests/scripts/checks-v18.cjs` V18-10.
