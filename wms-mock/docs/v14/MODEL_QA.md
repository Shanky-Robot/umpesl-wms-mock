# v1.4 model QA – EPyT vs epanet-js

_Written by `scripts/v14/check-models.py` with EPyT 2.3.5.4 (EUPL-1.2, dev tool, not shipped)._

Same run everywhere: 24 h extended period, 1 h hydraulic and reporting step, pattern start 00:00, the file's own patterns.

**Check 1 – toolkit agreement (pass / fail).** EPyT always loads its bundled EPANET 2.3.5 library (its `version=2.2` option did not change the library: `getVersion()` = 20305). So the delivered models are also run with epanet-js on its 2.3.5 engine and the two toolkits are compared value by value. Tolerance: 0.01 m head and pressure, 0.1 % flow (relative to at least 1 L/s).

**Check 2 – engine version (explained, V14-Q6).** The mock ships EPANET 2.2 (`epanet-js/engines/v2.2`). The table shows how far 2.2 is from 2.3.5 on the same model. EPANET 2.3 divides SI pressure by the specific gravity (0.998 in every delivered file) and 2.2 does not, so 2.3 pressures are 0.2 % higher at the same head; the last column is the pressure gap left after allowing for that factor.

| Model | `.inp` | Counts EPyT = reader | Units / headloss | Check 1 values | Check 1 max Δ head / pressure / flow | Check 1 outside tolerance | Check 2 max Δ head | Check 2 max Δ pressure | Check 2 max Δ flow | Gap after SG factor | EPANET warnings | Negative pressure (h) | Disconnected | Result |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| jhansi | Jhansi_SourceToEnd.inp | yes | LPS / HW | 47,225 | 0.0006 m / 0.0006 m / 0.0703 % | 0 | 0.045 m | 0.116 m | 0.1 % | 0.0011 m | 0 | none | 0 | **pass** |
| bareilly | BAREILLY.inp | yes | LPS / HW | 31,925 | 0.0005 m / 0.0005 m / 0.05 % | 0 | 0.0 m | 0.108 m | 0.0 % | 0.001 m | 17 | none | 0 | **pass** |
| lakhimpur | LAKHIMPUR.inp | yes | LPS / HW | 24,800 | 0.0005 m / 0.0005 m / 0.0572 % | 0 | 0.001 m | 0.135 m | 0.1 % | 0.001 m | 17 | none | 0 | **pass** |
| lakhimpur.without10 | LAKHIMPUR-2.inp | yes | LPS / HW | 24,800 | 0.0005 m / 0.0005 m / 0.0556 % | 0 | 0.001 m | 0.135 m | 0.1 % | 0.001 m | 17 | none | 0 | **pass** |
| farrukhabad | FARRUKHABAD.inp | yes | LPS / HW | 33,250 | 0.0005 m / 0.0005 m / 0.05 % | 0 | 0.0 m | 0.138 m | 0.0 % | 0.001 m | 25 | none | 0 | **pass** |
| farrukhabad.without10 | FARRUKHABAD-2.inp | yes | LPS / HW | 33,250 | 0.0005 m / 0.0005 m / 0.05 % | 0 | 0.0 m | 0.138 m | 0.0 % | 0.001 m | 25 | none | 0 | **pass** |
| etawah | Etawah_ULB_with10%.inp | yes | LPS / HW | 22,975 | 0.0005 m / 0.0005 m / 0.0499 % | 0 | 0.0 m | 0.103 m | 0.0 % | 0.001 m | 0 | none | 0 | **pass** |
| etawah.without10 | Etawah_ULB_without10%.inp | yes | LPS / HW | 22,975 | 0.0005 m / 0.0005 m / 0.05 % | 0 | 0.0 m | 0.103 m | 0.0 % | 0.001 m | 0 | none | 0 | **pass** |

## Largest engine differences (2.3.5 vs 2.2)

- **jhansi**: head ['J-512', 0, 263.592, 263.637], flow ['P-299', 0, -0.293, -0.292] ([element, hour, 2.3.5, 2.2])
- **bareilly**: head None, flow None ([element, hour, 2.3.5, 2.2])
- **lakhimpur**: head ['J-9', 1, 164.493, 164.492], flow ['P-129', 10, 0.766, 0.765] ([element, hour, 2.3.5, 2.2])
- **lakhimpur.without10**: head ['J-89', 2, 165.184, 165.185], flow ['P-129', 5, 0.765, 0.766] ([element, hour, 2.3.5, 2.2])
- **farrukhabad**: head None, flow None ([element, hour, 2.3.5, 2.2])
- **farrukhabad.without10**: head None, flow None ([element, hour, 2.3.5, 2.2])
- **etawah**: head None, flow None ([element, hour, 2.3.5, 2.2])
- **etawah.without10**: head None, flow None ([element, hour, 2.3.5, 2.2])

## EPANET warnings per model (epanet-js 2.2 run report)

- **jhansi**: 0 warning lines
- **bareilly**: 17 warning lines: WARNING 5: WARNING: Valves cannot deliver enough flow.; WARNING: FCV FCV-19 open but cannot deliver flow at 5:00:00 hrs.; WARNING: FCV FCV-20 open but cannot deliver flow at 5:00:00 hrs.
- **lakhimpur**: 17 warning lines: WARNING 5: WARNING: Valves cannot deliver enough flow.; WARNING: FCV FCV-17 open but cannot deliver flow at 5:00:00 hrs.; WARNING: FCV FCV-18 open but cannot deliver flow at 5:00:00 hrs.
- **lakhimpur.without10**: 17 warning lines: WARNING 5: WARNING: Valves cannot deliver enough flow.; WARNING: FCV FCV-17 open but cannot deliver flow at 5:00:00 hrs.; WARNING: FCV FCV-18 open but cannot deliver flow at 5:00:00 hrs.
- **farrukhabad**: 25 warning lines: WARNING 5: WARNING: Valves cannot deliver enough flow.; WARNING: FCV FCV-12 open but cannot deliver flow at 5:00:00 hrs.; WARNING: FCV FCV-13 open but cannot deliver flow at 5:00:00 hrs.
- **farrukhabad.without10**: 25 warning lines: WARNING 5: WARNING: Valves cannot deliver enough flow.; WARNING: FCV FCV-12 open but cannot deliver flow at 5:00:00 hrs.; WARNING: FCV FCV-13 open but cannot deliver flow at 5:00:00 hrs.
- **etawah**: 0 warning lines
- **etawah.without10**: 0 warning lines

These findings also feed the validation report (WEB-M4-07), labelled "Source: EPyT cross-check" and "Source: EPANET report".
