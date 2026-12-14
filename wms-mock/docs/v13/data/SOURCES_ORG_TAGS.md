# Org and tag sources (v1.3)

Built by `scripts/v13/read-org.py` → `org-sources.json` and `scripts/v13/read-tags.py` → `tags.json`.
Source folder: `~/Documents/UMPESL/WMS/01. UMPESL Data/` (read-only).

## 1. PDF text

| File | Pages | Text layer |
|---|---|---|
| Approved Jhansi P&ID.pdf | 9 | Yes (exported from CAD) |
| Approved Letter ... Jhansi Circle_.pdf | 14 | No: scanned JPEG |
| Approved Letter ... Kanpur Circle_.pdf | 10 | No: scanned JPEG |
| Approved P&IDs ... Bareilly Circle_.pdf | 6 | No: photographed JPEG |
| Approved with P&ID_LKO Circle_.pdf | 16 | No: JPEG plus CCITT image layers |

The ULB names in the four circle letters were read by eye from the page images. In the JSON these have `method: "visual read of scanned page image"` and a confidence. P&ID titles have high confidence. IO-list pages whose header can't be read are low and are assigned by page order.

## 2. Circles and ULBs (17)

| Circle | ULB (spelling chosen) | Evidence | Confidence |
|---|---|---|---|
| Lucknow | Lucknow | LKO letter p14 "CHINHAT 2, VASTUKHAND, LUCKNOW" | high |
| Lucknow | Raebareli | LKO p6 "RAEBARELI, DISTRICT: RAEBARELI" | high |
| Lucknow | Hardoi | LKO p1 "ASHRAF TOLA WARD, DISTRICT: HARDOI" | high |
| Lucknow | Sitapur | LKO p3 "WARD-20 ... DISTRICT: SITAPUR" | high |
| Lucknow | Lakhimpur | LKO p10 "BARKHERWA, DISTRICT: LAKHIMPUR"; xlsx "Lakhimpur, Under E&M Division Lucknow" | high |
| Lucknow | Unnao | Folder 11 "Unnao" and project scope text only | low, to confirm |
| Kanpur | Farrukhabad | Kanpur letter p1 "WARD-10, DISTRICT: FARRUKHABAD" | high (but see conflicts) |
| Kanpur | Etawah | Kanpur p6 "DISTRICT: ETAWAH"; xlsx "Etawah, Under E&M Division Kanpur" | high |
| Kanpur | Kanpur | Folders 10 and 11 and pump summary; not in the Kanpur letter | low, to confirm |
| Jhansi | Banda | Jhansi letter p4 "WARD-14, SWARAJ COLONY, DISTRICT: BANDA" | high |
| Jhansi | Jalaun | Jhansi p5 "WARD-17, SUSHIL NAGAR, NPP ORAI, DISTRICT: JALAUN" | high |
| Jhansi | Lalitpur | Jhansi p12 "WARD-21, TALABPURA, DISTRICT: LALITPUR" | high |
| Jhansi | Jhansi | Separate WTP P&ID PDF "DISTRICT: JHANSI"; xlsx "Jhansi, Under E&M Division Jhansi" | medium |
| Bareilly | Pilibhit | Bareilly letter p1 "WARD-05, CIVIL LINES NORTH PILIBHIT" | high |
| Bareilly | Shahjahanpur | Bareilly p3 "WARD-6, LODHIPUR, DISTRICT: SHAHJAHANPUR" | high |
| Bareilly | Bareilly | Bareilly p5 "... INDIRA NAGAR, DISTRICT: BAREILLY" | high |
| Bareilly | Badaun | Folder 11 "Badaun" only; circle assumed | low, to confirm |

Where "17 ULBs" comes from:
- `inputs/PRD.txt` line 451, which is §2.1 Problem (the brief calls it §1).
- The scope paragraph on every Jhansi P&ID sheet. It lists "Lucknow, Raibaraily, Unnao, Hardoi, Sitapur, Lakhimpur, Jhansi, Lalitpur, Jalaun, Banda, Kanpur, Etwah, Farrukhabad, Pilibhit, Bandau, Shahjahanpur & Bareily", which is 17 names.

Folder names:
- **Folder 10 (ULB Wise):** BANDA, BAREILY, ETAWAH, FARRUKHABAD, JALAUN, KANPUR, LALITPUR, PILIBHIT, SHAHJAHANPUR. Loose PDFs also name Lakhimpur, Sitapur, Lucknow and Hardoi.
- **Folder 11:** Badaun, Banda, Etawah, Farrukhabad, JHANSI, Jalaun, Kanpur, Lalitpur, Lucknow, Pilibhit, SHAHJAHANPUR, Sitapur, Unnao. The other folders there are structure types, not ULBs.

Conflicts and spellings:
- **Bareilly:** spelled "Bareily" in the xlsx ULB cell, the folder 10 name, the DWG folder and the scope text.
- **Farrukhabad:** it is in the Kanpur circle letter (DWG no .../KNP/FBD), but both IO headers say "Under E&M Division Bareilly".
- **Other variants:** Etwah, Bandau and Raibaraily appear in the scope text only.
- **Not in any approval letter:** Kanpur, Badaun and Unnao.

## 3. Tag lists

- `Jhansi Tag List InputOutput List.xlsx` (folder 8) has the same cells as `InputOutput List Jhansi.xlsx` (folder 5). It is counted once.
- `Farrukhabad_ETAWAH_Bareilly_Lakhimpur_Tag List.xlsx` has sheets `Bareilly `, `Lakhimpur`, `Farrukhabad_` and `ETAWAH `.

Column mapping, with the headers kept as found (full map per sheet is in `tags.json` → `column_mapping`):

| Output field | Distribution sheets | Jhansi WTP sheets |
|---|---|---|
| tag_id | `Tag Number ` | `Tag. No.` or `VALVE / INSTRUMENT TAG NO` |
| description | `Name of Instrument / Equipment` | `Location/Purpose` or `TYPE OF VALVE / INSTRUMENT` |
| purpose | `Description ` | – |
| location | `Location ` | `FILTER BED NO n` (FCP sheets) |
| range | `Range ` | – |
| plc_rtu | `Signal to Equipment` | `TO` (FCP or PLC) |
| io.DI/DO/AI/AO | sub-columns of `Signal Type` | sub-columns of ` INPUTS / OUTPUTS` |

- **Unit:** taken from the Range text. Flow transmitters have no range in any list, so their unit is marked `assumed`.
- **Site:** taken from the Location or section heading. OHT-campus rows that name a DMA are grouped as "DMA-n inlet chamber (at OHT Campus)".
- **Pressure points:** CPP and AZP rows ("As per Hydraulic" in the source) become their own sites.

### Per pilot ULB

| ULB | Tag rows | Rows with I/O | Sites |
|---|---|---|---|
| Jhansi | 536 (WTP 453, distribution 83) | 498 | WTP areas: 25 filter console panels, 3 main-PLC lists, pre-treatment, sludge, PS-1..PS-5. Distribution: CWR Campus (Lahargird) 24, OHT Campus 21, DMA-1/2/3 inlet 4 each, sub-DMA 2A, 2B, 3A, 3B, 3C 4 each, CPP and AZP for DMA-2 and DMA-3 |
| Bareilly | 91 | 49 | TW-1 16, TW-2 16, OHT 25, DMA-1/2 inlet 4 each, sub-DMA 1A, 1B, 1C, 2A, 2B 4 each, CPP and AZP for DMA-1 and DMA-2 |
| Lakhimpur | 73 | 31 | TW-1 (EX, at OHT campus) 8, TW-2 (EX) 13, OHT 26, DMA-1 inlet 6, sub-DMA 1A–1D and 2A–2C 2 each (DJ and TCV only), DMA-1 CPP and AZP, DMA-2 CPP |
| Farrukhabad | 100 | 61 | TW-1 (EX) 14, TW-2 (EX) 16, TW-3 16, OHT 22, DMA-1..4 inlet chambers 5 each, CPP and AZP for each DMA. No sub-DMAs |
| Etawah | 115 | 63 | TW-1/2/3 (EX) 16 each, OHT 20, BPS 1, DMA-1..4 inlets at OHT (7, 9, 9, 9), CPP and AZP for each DMA. No sub-DMAs |

Tag ID patterns:
- **Distribution:** `PIT 101`, `FIT 101`, `RLT 101`, `HLT 001`, `RCA 101`, `PHA 101`, `NTU 001`, `CDS 101`, `EOV 101`, `FCV 101`, `TCV 201`, `VTP 001`, `Pump 001`, `Ex.FIT 002` and mechanical `NRV/DJ/BV/SV/ARV/ACV`.
  - Number bands: 00x is tubewell or CWR, 10x is OHT or DMA inlet, 20x/30x is sub-DMA, CPP or AZP of DMA 1/2 (or 2/3 in Jhansi).
  - Odd tag: Etawah `PIT 1010`.
- **Jhansi WTP:** `MV4059`, `LIT-4007`, `PS-4003`, `MSG4012`, `MGS4027`, `FIT-4002`, `TIT-3001`, `PHIT-3001`, `PIT 5001`, `E FIT 5001`, `LS-5001`, plus grouped equipment rows (`P.S 3.1 A / B`, `P - 601 A / B`, `CLF - 2.1`, `PS - 1A/1B/1C`).
  - No `BIEMF-xx`-style tags appear anywhere.

**Jhansi DMA-3 inlet flow:** the tag is `FIT 103` ("Flow Measurement At inlet of DMA 3", OHT Campus, PLC / RTU 101). There is no FIT 332. Sub-DMA 3A/3B/3C inlets are FIT 301/302/303.

## 4. Jhansi WTP P&ID sheets

The titles below come from the PDF text, pages 2–8, marked "n OF 7":

1. Primary Treatment System (Clariflocculator)
2. Rapid Sand Filter (E) 90 MLD Stage-III
3. Rapid Sand Filter (E) 45 MLD Stage-I
4. Rapid Sand Filter (E) 110 MLD Stage-II
5. Sludge Treatment System
6. Centralized Sump & Pump House
7. Pumping Stations, CWR & OHT

PDF pages 1 and 9 are the overall "P&ID for WTP Capacity 225 MLD" (1 OF 1). The DWG files are named only "Sheet-1".."Sheet-7 Jhansi WTP All Sheet Merge", plus "Jhansi WTP All Sheet Merge" and "Legend". Matching each DWG sheet number to a PDF title is by number and is not verified inside the DWGs.

## 5. DWG files (version from the first 6 bytes)

| File | Version |
|---|---|
| Bareily/Bareily P&ID_KSK_20260722_R2.dwg | AC1024 (2010–2012 format) |
| Etawah/Etawah P&ID_SKU_02122025.dwg | AC1024 |
| Farrukhabad/Farrukhabad P&ID_SKU_10122025.dwg | AC1024 |
| Lakhimpur Zone-1 Updated_18032026/P&ID Lakhimpur_SKU_13042026_R2_VOL2.dwg | AC1024 |
| Jhansi/ (9 files: All Sheet Merge, Legend, Sheet-1..7) | AC1018 (2004–2006 format) |

## 6. Ambiguities

- **Lakhimpur sub-DMA labels:** the headings say SUB DMA 2A/2B/2C, but the Location cells say 1F/1G/1H. The heading is used.
- **Lakhimpur AZP sections:** there are two "DMA-1 AZP" sections; the second is probably DMA-2.
- **Lakhimpur OHT rows:** every OHT DMA row is described as "DMA 1".
- **Jhansi WTP:** a few tag cells are quantities or groups ("1 NO", "402-A/B"), kept as found.
- **Jhansi WTP I/O total:** the I/O sum over WTP rows is DI 1522, DO 656, AI 222, AO 23. This is not the PRD's 1,744 read points, which use another counting basis.
