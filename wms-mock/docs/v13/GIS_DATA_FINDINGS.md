# GIS and EPANET data findings: 5 pilot ULBs (v1.3)

Every number below was produced by `scripts/v13/read-gis.py`. Full machine-readable output: `docs/v13/data/gis-inventory.json`, which lists every layer with its fields, 3 samples per field, CRS, WGS84 bbox, all counts and 73 findings.

Source root (read-only): `/Users/shanky/Documents/UMPESL/WMS/01. UMPESL Data/9. Hydraulic Model from Source to Consumer/`. All paths below are relative to it.

Regenerate:

```
python -I wms-mock/scripts/v13/read-gis.py
```

Use any Python that has pyshp, pyproj and shapely installed.

Privacy: consumer and connection layers are summarised by count, DMA and sub-DMA only. The consumer `LABEL` field (consumer number) is listed by name with `personal: true`. No values from it appear anywhere.

CRS: every layer is WGS 84 / UTM 44N (EPSG:32644). Two exceptions are listed in the findings: Etawah ISO has a non-standard .prj, and `Etawah_ISO.geojson` has no `crs` member.

---

## 1. Summary per ULB

The DMA and sub-DMA names below are copied exactly as they are coded in the data.

| | Jhansi | Bareilly | Lakhimpur | Farrukhabad | Etawah |
|---|---|---|---|---|---|
| DMAs (attribute) | `DMA-01`, `DMA-02`, `DMA-03` (also `DMA_03`) in Pipe.`OD` | `DMA_01`, `DMA_02` | `DMA_01`, `DMA_02` | `DMA_01` only | `DMA-1`..`DMA-4` |
| DMAs (polygons) | none; derived from sub-DMA polygons | `DMA-1`, `DMA-2` (file names) | `DMA-1`, `DMA-2` (file names) | **`DMA-1`..`DMA-4`** (file names) | `DMA_01`..`DMA_04` (LABEL) |
| Sub-DMAs | `SubDMA-01A`, `01B`, `02A`, `02B`, `03A`, `03B`, `03C` (Pipe.`SUB-DMA`); polygons `SUBDMA_1A`..`SUBDMA_3C` | `SUB DMA_01A`, `01B`, `01C`, `02A`, `02B` | `SUB DMA_01A`..`01D`, `02A`..`02C` | `SUB DMA_01A`..`01D` (no sub-DMA polygons in the boundary folder) | none (`SUB_DMA` = `NO SUB DMA` on all 336 pipes) |
| DMA inlet meters | `FCV & FM-01`..`03` | `FCV-1 & FM-1`, `FCV-2 & FM-2` | no FM in FCV labels; SCADA `LAEMF-01`, `-02` | no FM in valve labels; SCADA `FAEMF-01` | none labelled (`FCV-1`..`4`) |
| Sub-DMA inlet meters | `TCV&FM-1A`, `1B`, `2B`, `3A`, `3D`, `TCV & FM-3B`, `TCV FM-2A` | `TCV-n & FM-1A`, `1B`, `1C`, `2A`, `2B` | `TCV-n & FM- 1A`, `1B`, `1C`, `1D`, `2A`, `2B`, `2C` | SCADA `FAEMF-01A`..`01D`; TCV-1..4 | none |
| Pipes | 689 (all DI), 64.7 km | 476 (427 HDPE, 49 DI), 18.9 km | 357, 19.7 km (21.6 km USER_L) | 475, 18.65 km (20.45 km USER_L) | 336, 17.1 km |
| Junctions | 546 | 370 | 280 | 396 | 260 |
| FCV / TCV / PRV / SCV / isolation | 5 / 7 / 3 / 6 / 25 SV | 4 / 5 / 0 / 0 / 25 ISO | 4 / 7 / 0 / 0 / 23 SV | 4 / 4 / 0 / 0 / 12 ISO | 4 / 0 / 0 / 0 / 14 ISO |
| Tanks | 2 (OHT, CWR) | 1 (`Barelli OHT`) | 1 | 1 | 1 (`OHT (2250KL 20 M)`) |
| Sources / pumps | 1 WTP (`Babina_WTP-1`), no pump layer | 2 TW / 2 pumps | 2 / 2 | 3 / 3 | 3 TW / 4 pumps (BPS + 3 TW) |
| Consumers / connections | 2,957 | 2,981 | 2,371 | 2,033 | 1,159 |
| SCADA elements | no layer | 18 | 42 (20 not attached) | 12 | no layer |
| EPANET J / R / T / P / Pu / V | 588 / 1 / 2 / 689 / 3 / 15 (5 FCV, 7 TCV, 3 PRV) | 392 / 2 / 1 / 476 / 2 / 9 (4 FCV, 5 TCV) | 308 / 2 / 1 / 357 / 2 / 11 (4 FCV, 7 TCV) | 418 / 3 / 1 / 475 / 3 / 8 (4 FCV, 4 TCV) | 282 / 3 / 1 / 336 / 4 / 7 (4 FCV, 3 TCV) |

### Connections per DMA and sub-DMA

Three methods are shown where they apply:

- **attr**: the DMA field on the consumer itself.
- **via pipe**: the DMA of the consumer's associated pipe (`AL` or `LABEL1`).
- **spatial**: point-in-polygon against the boundary polygons.

| ULB | attr | via pipe | spatial |
|---|---|---|---|
| Jhansi | `DMA-02` 984, `DMA-03` 1,214, blank 759 | `DMA-01` 749, `DMA-02` 984, `DMA_03` 1,214, blank 10 | DMA-01 728, DMA-02 984, DMA-03 1,218, outside 27; `SUBDMA_1A` 400, `1B` 328, `2A` 606, `2B` 378, `3A` 380, `3B` 372, `3C` 466 |
| Jhansi sub-DMA | (no field) | `SubDMA-01A` 422, `01B` 327, `02A` 606, `02B` 378, `03A` 380, `03B` 368, `03C` 466, blank 10 | (see above) |
| Bareilly | `DMA_01` 1,334, `DMA_02` 1,647; `SUB DMA_01A` 661, `01B` 314, `01C` 359, `02A` 1,192, `02B` 455; none blank | `DMA_01` 1,335, `DMA_02` 1,646 | DMA-1 1,295, DMA-2 1,658, outside 28 |
| Lakhimpur | `DMA_01` 1,359, `DMA_02` 1,012; `SUB DMA_01A` 360, `01B` 320, `01C` 319, `01D` 360, `02A` 266, `02B` 393, `02C` 353; none blank | identical | DMA-1 1,355, DMA-2 1,011, outside 5 |
| Farrukhabad | `DMA_01` 2,033; `SUB DMA_01A` 377, `01B` 605, `01C` 468, `01D` 583; none blank | identical | boundary DMA-1 389, DMA-2 573, DMA-3 380, DMA-4 523, outside 168 |
| Etawah | no DMA field on consumers | `DMA-1` 355, `DMA-2` 292, `DMA-3` 196, `DMA-4` 316 | DMA_01 354, DMA_02 291, DMA_03 195, DMA_04 316, outside 3 |

### SCADA elements: LABEL values in full

The prefix codes follow this pattern:

- **AZP**: average zone pressure
- **CPP**: critical pressure point
- **EMF**: electromagnetic flow meter
- **PT**: pressure transmitter

- **Bareilly** (`BAREILLY/1. GIS/8. BAREILLY SCADA ELEMENTS.shp`): 11 Junction and 7 Pipe elements. `BAAZP-01`, `BAAZP-02`, `BICPP-01`, `BICPP-02`, `BIEMF-01`, `BIEMF-01A`, `BIEMF-01B`, `BIEMF-01C`, `BIEMF-02`, `BIEMF-02A`, `BIEMF-02B`, `BIPT-01`, `BIPT-01A`, `BIPT-01B`, `BIPT-01C`, `BIPT-02`, `BIPT-02A`, `BIPT-02B`.
- **Lakhimpur** (`.../8. LAKHIMPUR SCADA ELEMENTS.shp`): 13 Junction, 9 Pipe and 20 `<None>` elements.
  - Attached: `LAAZP-01`, `-02`, `LACPP-01`, `-02`, `LAEMF-01`, `-01A`, `-01B`, `-01C`, `-01D`, `-02`, `-02A`, `-02B`, `-02C`, `LAPT-01`, `-01A`, `-01B`, `-01C`, `-01D`, `-02`, `-02A`, `-02B`, `-02C`.
  - Not attached: `LPAZP-10`, `LPCPP-09`, `LPEMF-01`..`09`, `LPPT-01`..`09`.
- **Farrukhabad** (`.../8. FARRUKHABAD SACDA ELEMENTS.shp`): 7 Junction and 5 Pipe elements. `FAAZP-01`, `FACPP-01`, `FAEMF-01`, `FAEMF-01A`..`01D`, `FAPT-01`, `FAPT-01A`..`01D`.

### EPANET

All models share the same options: LPS units, H-W headloss, 24 h duration, 1 h hydraulic and pattern timestep. Jhansi writes the times as `24:00` and `1:00`. No model has CONTROLS.

Jhansi has 6 patterns and 6 curves. Bareilly and Lakhimpur have 6 patterns and 4 curves each. Farrukhabad has 8 and 6. Etawah has 7 and 8.

Every GIS pipe and junction label is found in the matching .inp. Each .inp has 22 to 42 extra junctions, which are model-only nodes such as valve and pump ends.

Comparison of the "with 10%" and "without 10%" versions. Element counts are identical in each pair.

| ULB | Pipes whose length differs | Pipes whose diameter differs | Total length with / without | Length ratio min..max (median) |
|---|---|---|---|---|
| Lakhimpur | 357 / 357 | 0 | 21,611.0 / 19,711.3 m | 0.9994..1.1013 (1.10) |
| Farrukhabad | 475 / 475 | 0 | 20,442.3 / 18,653.4 m | 0.9989..1.1036 (1.10) |
| Etawah | 336 / 336 | 0 | 18,850.7 / 17,134.8 m | 1.0063..1.2983 (1.10) |

The Etawah report files (.rpt) were produced with EPANET 2.2, scenario "With BPS", and have no warning lines. Junction pressure ranges from 22.82 to 35.15 m without the uplift and from 22.58 to 35.14 m with it.

---

## 2. Verification of the stated claims

| Claim | Result | Real value |
|---|---|---|
| Jhansi DMA-01..03 | TRUE | Pipe.`OD` holds `DMA-01` 196, `DMA-02` 201, `DMA_03` 263 + `DMA-03` 2 |
| Jhansi sub-DMAs 1A, 1B, 2A, 2B, 3A, 3B, 3C | TRUE | 7 polygons `SUBDMA_1A`..`SUBDMA_3C`; Pipe.`SUB-DMA` `SubDMA-01A`..`SubDMA-03C` |
| Jhansi 546 junctions | TRUE | 546 |
| Jhansi 689 pipes, all DI | TRUE | 689, MATERIAL = `DI` on all |
| Jhansi 2,957 connections | TRUE | 2,957 |
| Jhansi DMA-02 984, DMA-03 1,214, 759 without DMA | TRUE | Same numbers. There are 0 connections coded DMA-01; the 759 blanks are mostly DMA-01 (749 by associated pipe, 728 spatially) |
| Jhansi Pipe.SUB_DMA holds road types, SUB-DMA holds sub-DMA | TRUE | SUB_DMA: `Interlocak Road` 466, `Kachha Road` 108, `BT Road` 70, `CC Road` 45 |
| Bareilly DMA-01/02, sub 1A, 1B, 1C, 2A, 2B | TRUE | coded `DMA_01`/`DMA_02`, `SUB DMA_01A`.. |
| Bareilly 476 pipes, 370 junctions, 2,981 consumers | TRUE | 476 / 370 / 2,981 |
| Lakhimpur DMA-01/02, sub 1A-1D, 2A-2C | TRUE | 2 DMAs, 7 sub-DMAs |
| Lakhimpur 357 pipes, 280 junctions, 2,371 consumers | TRUE | 357 / 280 / 2,371 |
| Farrukhabad GIS DMA-01 only with 1A-1D vs boundary folder DMA-1..4 | TRUE | GIS: `DMA_01` only. Boundary folder: 4 DMA polygons and no sub-DMA polygons |
| Farrukhabad 475 pipes, 396 junctions, 2,033 consumers | TRUE | 475 / 396 / 2,033 |
| Etawah DMA-01..04, no sub-DMA | TRUE (count) | 4 DMAs, but coded `DMA-1`..`DMA-4` in attributes and `DMA_01`..`DMA_04` in polygons |
| Etawah 336 pipes, 260 junctions, 1,159 consumers | TRUE | 336 / 260 / 1,159 |
| Etawah 25 pipes with no DMA | TRUE | 25 blank (there are also 25 `RM-` rising-main pipes); 16 junctions are also blank |

---

## 3. Data-quality findings

| # | ULB | Finding | Source |
|---|---|---|---|
| 1 | Jhansi | Pipe field `OD` (normally outside diameter) holds DMA and feeder names (`DMA-01`, `DMA_03`, `WTPtoCWR`, `CWRtoOHT`, `OHTOutlet`). | `Jhansi/GIS Files Jhansi/Jhansi_Pipe.shp` |
| 2 | Jhansi | Pipe field `SUB_DMA` holds road types. The sub-DMA is in `SUB-DMA`. The value `Interlocak Road` is misspelt. | same |
| 3 | Jhansi | DMA-03 is spelt two ways: `DMA_03` (263) and `DMA-03` (2). | same |
| 4 | Jhansi | 759 of 2,957 connections have a blank `DMA`, and none are coded DMA-01. There is no sub-DMA field on connections. | `Jhansi/GIS Files Jhansi/Jhansi_Connection.shp` |
| 5 | Jhansi | The junction layer has no DMA attribute. There is no DMA polygon layer (sub-DMA only), no SCADA layer, no pump/tubewell layer and no GeoJSON copies. | `Jhansi/GIS Files Jhansi/` |
| 6 | Jhansi | Tank `CWR` has INIT_ELEV and MAX_ELEV = 0. | `Jhansi_Tank.shp` |
| 7 | Jhansi | TCV label `TCV&FM-3D`, but the sub-DMA polygons are named up to `SUBDMA_3C`. TCV labels use three different formats: `TCV&FM-`, `TCV & FM-`, `TCV FM-`. | `Jhansi_TCV.shp` |
| 8 | Jhansi | The EPANET model has 42 more junctions than the GIS (588 vs 546). | `Jhansi/INP Files Jhansi/Jhansi_SourceToEnd.inp` |
| 9 | Bareilly | File names are misspelt: `BAREILLLY FCV VALVES`, `BAREIILY FCV VALVES` / `TANK` / `CONSUMERS` (GeoJSON). The tank label is `Barelli OHT`. | `BAREILLY/1. GIS/3. BAREILLLY FCV VALVES.*`, `BAREILLY/2. GEOJSON/` |
| 10 | Bareilly | The DMA, sub-DMA and zone boundary layers in the GIS folder are CAD POLYLINES, not polygons. The 2 DMA lines are both named `DMA Boundary`, so DMA-1 and DMA-2 cannot be told apart. | `BAREILLY/1. GIS/10. BAREILLY DMA BOUNDARY.shp`, `11. ... SUB DMA BOUNDARY.shp` |
| 11 | Bareilly | SCADA labels mix prefixes `BA` (AZP) and `BI` (all others). | `BAREILLY/1. GIS/8. BAREILLY SCADA ELEMENTS.shp` |
| 12 | Bareilly, Lakhimpur, Farrukhabad | The polygons in the boundary folder carry no name. Their fields are CAD `Layer`/`Text`/`EntityHand`, and `Text` holds the hatch pattern (`SOLID`/`ANSI31`). The DMA name exists only in the file name. | `Boundary Data ZONE, DMA, SUB DMA/<ULB>/GIS/` |
| 13 | Bareilly / Lakhimpur / Farrukhabad / Jhansi / Etawah | Some consumers fall outside every DMA polygon: 28 / 5 / 168 / 27 / 3. | boundary polygons as listed in JSON |
| 14 | Lakhimpur | File name misspelt: `LAHIMPUR ISOLATION VALVES-2`. | `LAKHIMPUR/2. APPROVED WITHOUT 10% LENGTH/1. GIS/5. LAHIMPUR ISOLATION VALVES-2.*` |
| 15 | Lakhimpur | 20 of 42 SCADA elements (`LP*`) are not attached to any model element (ELMTYPE `<None>`). This duplicate-looking second naming set coexists with the attached `LA*` set. | `LAKHIMPUR/1. APPROVED WITH 10% LENGTH/1. GIS/8. LAKHIMPUR SCADA ELEMENTS.shp` |
| 16 | Lakhimpur | Pipe `OD` mixes `200` and `200.0`. TCV labels reuse `TCV-1` for both `FM- 1A` and `FM- 1D`. FCV labels carry no meter tag. | `.../1. LAKHIMPUR PIPE.shp`, `4. LAKHIMPUR TCV VALVES.shp` |
| 17 | Farrukhabad | **Conflicting DMA count.** GIS attributes name 1 DMA (`DMA_01`, sub-DMAs 01A-01D), while the boundary folder has 4 DMA polygons (`DMA-1`..`DMA-4`) and no sub-DMA polygons. There is one TCV and 3 ISO valves in each boundary DMA, which suggests the boundary "DMA-1..4" are the GIS sub-DMAs 1A-1D. This is inferred and not confirmed. | `Boundary Data ZONE, DMA, SUB DMA/FARRUKHABAD/GIS/DMA-1..4 FARRUKHABAD.shp` vs `FARRUKHABAD/*/1. GIS/7. FARRUKHABAD CONSUMERS*.shp` |
| 18 | Farrukhabad | `10. FARRUKHABAD DMA BOUNDARY.shp` is byte-identical to `10. FARRUKHABAD SUB DMA BOUNDARY.shp` (both hold `SDMA1A`..`1D`, with `SDMA1A` twice), in both versions. Both files also carry the same number prefix, 10. | `FARRUKHABAD/*/1. GIS/10. *` |
| 19 | Farrukhabad | File name misspelt: `SACDA ELEMENTS`. Tubewell files are named inconsistently: `TUBE-WELLS` vs `TUBEWELLS`. | `FARRUKHABAD/1. APPROVED WITH 10% LENGTH/1. GIS/8. FARRUKHABAD SACDA ELEMENTS.*` |
| 20 | Farrukhabad | Boundary-folder DMA polygons are POLYGONZ, while the zone polygon is 2-D. | `Boundary Data ZONE, DMA, SUB DMA/FARRUKHABAD/GIS/` |
| 21 | Lakhimpur, Farrukhabad | The two GIS versions have identical pipe `LENGTH`. Only the `USER_L?` flag differs (T vs F). The 10% uplift lives in `USER_L` and in the .inp. In the .inp the uplift is not exactly 10% on every pipe (ratio 0.999..1.10). | `*/1. GIS/1. * PIPE*.shp`, `*/3. EPANET/*.inp` |
| 22 | Etawah | `Etawah_ULB_10.inp`, despite its name, is byte-identical to `Etawah_ULB_without10%.inp`. The "with 10%" report says it was produced from `Etawah_ULB_11.inp`, which is not in the folder. | `Etawah/Etawah Model/Etawah_ULB_10.inp`, `Etawah/Output with 10 %/Etawah_ULB_reprtwith10%.rpt` |
| 23 | Etawah | The with-10% uplift ranges up to 1.298x on some pipes. | `Etawah/Output with 10 %/Etawah_ULB_with10%.inp` |
| 24 | Etawah | Consumers have no DMA or sub-DMA field; DMA is derivable only via `LABEL1` (associated pipe) or spatially. 1 duplicate consumer LABEL (value not shown). | `Etawah/Etawah Model/Etawah_Consumer_UTM44N.shp` |
| 25 | Etawah | 25 pipes and 16 junctions have a blank `DMA`. Values `Comon_In` and `Comon_Out` are misspelt. | `Etawah_Pipe_UTM44N.shp`, `Etawah_Junction_UTM44N.shp` |
| 26 | Etawah | The EPANET model has 3 TCVs but there is no TCV layer in the GIS. There is no SCADA layer. | `Etawah/Etawah Model/` |
| 27 | Etawah | `Etawah_ISO.geojson` has no `crs` member although its coordinates are UTM metres. `Etawah_ISO_UTM44N.prj` is named `EPSG_32644` and is non-standard. The file name `Etawah_Tubwell.geojson` is misspelt. | `Etawah/Etawah Model/` |

The complete list (73 entries, including CRS notes and per-layer outside-boundary counts) is in `gis-inventory.json` under `findings`.
