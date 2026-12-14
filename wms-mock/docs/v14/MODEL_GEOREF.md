# v1.4 model georeferencing (V14-Q1)

_Written by `node scripts/v14/read-inp.mjs` (set `PYPROJ_PY` to a Python with pyproj to add the pyproj column)._

Every delivered `.inp` has its `[COORDINATES]` and `[VERTICES]` in the GIS frame, EPSG:32644 (WGS 84 / UTM 44N, metres). They are projected to EPSG:4326 in the build with the Krüger series (`src/wms/modules/hyd/geo.ts`), so no local transform was needed. Nodes with no GIS junction of the same id (pump and valve end nodes, tanks, reservoirs) are drawn at their model coordinates and carry `gis: false` in the GIS layer, as in v1.3.

| Model | `.inp` | Method | Nodes | Matched to a GIS junction | Same point (< 5 cm) | Median offset | 95th pct | Max | Model-only nodes | pyproj check (max) |
|---|---|---|---|---|---|---|---|---|---|---|
| jhansi | Jhansi_SourceToEnd.inp | UTM 44N, projected | 591 | 548 | 546 | 0 m | 0 m | 0.1 m | 43 | 0 mm |
| bareilly | BAREILLY.inp | UTM 44N, projected | 395 | 371 | 371 | 0 m | 0 m | 0 m | 24 | 0 mm |
| lakhimpur | LAKHIMPUR.inp | UTM 44N, projected | 311 | 281 | 281 | 0 m | 0 m | 0 m | 30 | 0 mm |
| lakhimpur.without10 | LAKHIMPUR-2.inp | UTM 44N, projected | 311 | 281 | 281 | 0 m | 0 m | 0 m | 30 | 0 mm |
| farrukhabad | FARRUKHABAD.inp | UTM 44N, projected | 422 | 397 | 397 | 0 m | 0 m | 0 m | 25 | 0 mm |
| farrukhabad.without10 | FARRUKHABAD-2.inp | UTM 44N, projected | 422 | 397 | 397 | 0 m | 0 m | 0 m | 25 | 0 mm |
| etawah | Etawah_ULB_with10%.inp | UTM 44N, projected | 286 | 261 | 261 | 0 m | 0 m | 0 m | 25 | 0 mm |
| etawah.without10 | Etawah_ULB_without10%.inp | UTM 44N, projected | 286 | 261 | 261 | 0 m | 0 m | 0 m | 25 | 0 mm |

Offsets are between the model node and the GIS junction point with the same id after projection. Matched junctions in the "without 10 % length" files share coordinates with the approved files (only lengths differ).
