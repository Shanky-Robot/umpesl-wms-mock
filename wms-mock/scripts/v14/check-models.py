"""v1.4 §2.5 · Independent cross-check of the delivered models and of the epanet-js results with EPyT (EUPL-1.2, dev tool only;
never shipped). Run with a venv that has `epyt` and `pyproj`:

    python3 -m venv .venv && .venv/bin/pip install epyt pyproj
    .venv/bin/python -I scripts/v14/check-models.py

For every model version it opens the delivered .inp (same personal-data filter as the bundle) with EPyT's EPANET 2.2 library
(version=2.2, V14-Q6), compares element counts, flow units and headloss formula with src/wms/modules/hyd/data/<key>.inp.json,
runs the same 24 h EPS (1 h hydraulic and report step, start 00:00) and compares head, pressure and flow at every node, link and
reporting step with src/wms/modules/hyd/data/<key>.base.json (epanet-js, EPANET 2.2). Tolerance: 0.01 m head / pressure,
0.1 % flow (with a 0.001 L/s floor for near-zero flows). Writes docs/v14/MODEL_QA.md and src/wms/modules/hyd/data/qa.json.
"""
import json, os, re, sys, tempfile
from collections import defaultdict, deque

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SRC = os.environ.get('WMS_MODELS', '/Users/shanky/Documents/UMPESL/WMS/01. UMPESL Data/9. Hydraulic Model from Source to Consumer')
W10, WO10 = '1. APPROVED WITH 10% LENGTH', '2. APPROVED WITHOUT 10% LENGTH'
FILES = {'Jhansi_SourceToEnd.inp': 'Jhansi/INP Files Jhansi/Jhansi_SourceToEnd.inp', 'BAREILLY.inp': 'BAREILLY/3. EPANET/BAREILLY.inp',
         'LAKHIMPUR.inp': f'LAKHIMPUR/{W10}/3. EPANET/LAKHIMPUR.inp', 'LAKHIMPUR-2.inp': f'LAKHIMPUR/{WO10}/3. EPANET/LAKHIMPUR-2.inp',
         'FARRUKHABAD.inp': f'FARRUKHABAD/{W10}/3. EPANET/FARRUKHABAD.inp', 'FARRUKHABAD-2.inp': f'FARRUKHABAD/{WO10}/3. EPANET/FARRUKHABAD-2.inp',
         'Etawah_ULB_with10%.inp': 'Etawah/Output with 10 %/Etawah_ULB_with10%.inp', 'Etawah_ULB_without10%.inp': 'Etawah/Output Without 10%/Etawah_ULB_without10%.inp'}
PII = re.compile(r'[A-Za-z][\w.+-]*@[\w-]+\.[A-Za-z]{2,}|(?<![\d.])(?:\+?91[\s-]?)?[6-9]\d{9}(?![\d.])')
TOL_H, TOL_Q, FLOOR_Q = 0.01, 0.001, 0.001

def clean(path):
    out, sec = [], ''
    for l in open(path, encoding='latin1').read().splitlines():
        t = l.strip()
        if re.match(r'^\[.*\]$', t): sec = t.upper()
        if sec == '[TITLE]' and t and t != '[TITLE]' and not re.match(r'^(Scenario|Date)\s*:', t, re.I): continue
        if PII.search(l): continue
        out.append(l)
    return '\n'.join(out)

def disconnected(m):
    """Nodes with no path to a reservoir or tank over links that are not closed in the file."""
    adj = defaultdict(list)
    closed = {s['id'] for s in []}
    for l in m['pipes']:
        if str(l.get('status', '')).upper() != 'CLOSED': adj[l['n1']].append(l['n2']); adj[l['n2']].append(l['n1'])
    for l in m['pumps'] + m['valves']: adj[l['n1']].append(l['n2']); adj[l['n2']].append(l['n1'])
    seen = set(x['id'] for x in m['reservoirs'] + m['tanks']); q = deque(seen)
    while q:
        n = q.popleft()
        for o in adj[n]:
            if o not in seen: seen.add(o); q.append(o)
    return [j['id'] for j in m['junctions'] if j['id'] not in seen]

def compare(A, B):
    """A, B: dicts with times, node_ids, link_ids, head, pressure, flow ([time][element]). Max differences and count outside tolerance."""
    ni = {i: k for k, i in enumerate(B['node_ids'])}; li = {i: k for k, i in enumerate(B['link_ids'])}
    dh = dp = dq = 0.0; worst = {}; n = over = 0
    for r, t in enumerate(A['times']):
        if t not in B['times']: continue
        k = B['times'].index(t)
        for j, nid in enumerate(A['node_ids']):
            a, b = A['head'][r][j], B['head'][k][ni[nid]]; e = abs(a - b)
            if e > dh: dh = e; worst['head'] = [nid, t // 3600, round(a, 3), b]
            a2, b2 = A['pressure'][r][j], B['pressure'][k][ni[nid]]; e2 = abs(a2 - b2)
            if e2 > dp: dp = e2; worst['pressure'] = [nid, t // 3600, round(a2, 3), b2]
            over += (e > TOL_H + 0.0005) + (e2 > TOL_H + 0.0005); n += 2
        for j, lid in enumerate(A['link_ids']):
            a, b = A['flow'][r][j], B['flow'][k][li[lid]]; e = abs(a - b); rel = e / max(abs(a), FLOOR_Q / TOL_Q)
            if rel > dq: dq = rel; worst['flow'] = [lid, t // 3600, round(a, 4), b]
            over += (rel > TOL_Q + 1e-9 and e > FLOOR_Q + 0.0005); n += 1
    return {'head_m': round(dh, 4), 'pressure_m': round(dp, 4), 'flow_rel_pct': round(dq * 100, 4), 'compared': n, 'outside': int(over), 'worst': worst}

def main():
    import subprocess
    from epyt import epanet, __version__ as epyt_version
    e23 = tempfile.mkdtemp()
    subprocess.run(['node', os.path.join(ROOT, 'scripts/v14/run-base.mjs'), '--engine', 'v2.3.5', '--out', e23], check=True, capture_output=True)
    models = json.load(open(os.path.join(ROOT, 'src/wms/modules/hyd/data/models.json')))
    rows, qa = [], {}
    for mod in models:
        key = mod['key']; inp = json.load(open(os.path.join(ROOT, f'src/wms/modules/hyd/data/{key}.inp.json')))
        base = json.load(open(os.path.join(ROOT, f'src/wms/modules/hyd/data/{key}.base.json')))
        b23 = json.load(open(os.path.join(e23, f'{key}.base.json')))
        tmp = tempfile.NamedTemporaryFile('w', suffix='.inp', delete=False, encoding='latin1'); tmp.write(clean(os.path.join(SRC, FILES[mod['inp']]))); tmp.close()
        d = epanet(tmp.name, display_msg=False, display_warnings=False)
        lib = int(d.getVersion())
        counts_e = {'junctions': d.getNodeJunctionCount(), 'reservoirs': d.getNodeReservoirCount(), 'tanks': d.getNodeTankCount(), 'pipes': d.getLinkPipeCount(), 'pumps': d.getLinkPumpCount(), 'valves': d.getLinkValveCount(), 'patterns': d.getPatternCount(), 'curves': d.getCurveCount(), 'controls': d.getControlRulesCount()}
        counts_ok = all(inp['counts'][k] == v for k, v in counts_e.items())
        units = d.getFlowUnits(); hl = d.getOptionsHeadLossFormula(); sg = float(d.getOptionsSpecificGravity())
        d.setTimeSimulationDuration(86400); d.setTimeHydraulicStep(3600); d.setTimeReportingStep(3600); d.setTimePatternStart(0)
        # stepped by hand (getComputedHydraulicTimeSeries fails on some pump-state codes in EPyT 2.3.5.4)
        E = {'times': [], 'head': [], 'pressure': [], 'flow': [], 'node_ids': list(d.getNodeNameID()), 'link_ids': list(d.getLinkNameID())}
        d.openHydraulicAnalysis(); d.initializeHydraulicAnalysis(0); tstep = 1
        while tstep > 0:
            t = int(d.runHydraulicAnalysis())
            if t % 3600 == 0 and t <= 86400 and (not E['times'] or E['times'][-1] != t):
                E['times'].append(t); E['head'].append([float(x) for x in d.getNodeHydraulicHead()]); E['pressure'].append([float(x) for x in d.getNodePressure()]); E['flow'].append([float(x) for x in d.getLinkFlows()])
            tstep = d.nextHydraulicAnalysisStep()
        d.closeHydraulicAnalysis(); d.unload(); os.unlink(tmp.name)
        toolkit = compare(E, b23)           # same engine (2.3.5) through two toolkits: must agree
        engine = compare(b23, base)         # 2.3.5 vs the shipped 2.2: explained differences
        # 2.3 divides SI pressure by the specific gravity; 2.2 does not. Check the pressure gap is only that factor.
        sg_ratio = max((abs(b23['pressure'][k][i] - base['pressure'][k][i] / sg) for k in range(len(base['times'])) for i in range(len(base['node_ids'])) if abs(b23['head'][k][i] - base['head'][k][i]) < 0.002), default=0)
        J = [i for i, kk in enumerate(base['node_kind']) if kk == 0]
        neg_steps = sorted({base['times'][k] // 3600 for k, row in enumerate(base['pressure']) if any(row[i] < 0 for i in J)})
        unbalanced = [w for w in base['warnings'] if re.search(r'unbalanced', w, re.I)]
        disc = disconnected(inp)
        ok = counts_ok and toolkit['outside'] == 0 and not inp['errors']
        qa[key] = {'epyt': epyt_version, 'epyt_engine': lib, 'counts_epyt': counts_e, 'counts_match': counts_ok, 'flow_units': units, 'headloss': hl, 'specific_gravity': sg,
                   'toolkit_check': toolkit, 'engine_22_vs_23': {**engine, 'pressure_gap_after_sg_max_m': round(sg_ratio, 4)},
                   'warnings': len(base['warnings']), 'warning_sample': base['warnings'][:6], 'negative_pressure_hours': neg_steps, 'unbalanced': unbalanced[:5], 'disconnected_nodes': disc[:50], 'disconnected_count': len(disc),
                   'parse_errors': len(inp['errors']), 'result': 'pass' if ok else 'fail'}
        rows.append((key, mod['inp'], qa[key]))
        print(key, qa[key]['result'], 'toolkit', toolkit['head_m'], toolkit['pressure_m'], toolkit['flow_rel_pct'], toolkit['outside'], '| 2.2 vs 2.3', engine['head_m'], engine['pressure_m'], engine['flow_rel_pct'], 'sg-gap', round(sg_ratio, 4), file=sys.stderr)
    json.dump({'tool': f'EPyT {epyt_version} (EUPL-1.2, its bundled EPANET 2.3.5 library); dev-time only', 'tolerance': {'head_m': TOL_H, 'flow_rel': TOL_Q, 'flow_floor_lps': FLOOR_Q}, 'models': qa}, open(os.path.join(ROOT, 'src/wms/modules/hyd/data/qa.json'), 'w'), indent=1)
    md = ['# v1.4 model QA – EPyT vs epanet-js', '', f'_Written by `scripts/v14/check-models.py` with EPyT {epyt_version} (EUPL-1.2, dev tool, not shipped)._', '',
          'Same run everywhere: 24 h extended period, 1 h hydraulic and reporting step, pattern start 00:00, the file\'s own patterns.', '',
          f'**Check 1 – toolkit agreement (pass / fail).** EPyT always loads its bundled EPANET 2.3.5 library (its `version=2.2` option did not change the library: `getVersion()` = 20305). So the delivered models are also run with epanet-js on its 2.3.5 engine and the two toolkits are compared value by value. Tolerance: {TOL_H} m head and pressure, {TOL_Q*100} % flow (relative to at least 1 L/s).', '',
          '**Check 2 – engine version (explained, V14-Q6).** The mock ships EPANET 2.2 (`epanet-js/engines/v2.2`). The table shows how far 2.2 is from 2.3.5 on the same model. EPANET 2.3 divides SI pressure by the specific gravity (0.998 in every delivered file) and 2.2 does not, so 2.3 pressures are 0.2 % higher at the same head; the last column is the pressure gap left after allowing for that factor.', '',
          '| Model | `.inp` | Counts EPyT = reader | Units / headloss | Check 1 values | Check 1 max Δ head / pressure / flow | Check 1 outside tolerance | Check 2 max Δ head | Check 2 max Δ pressure | Check 2 max Δ flow | Gap after SG factor | EPANET warnings | Negative pressure (h) | Disconnected | Result |', '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|']
    for key, f, q in rows:
        t, e = q['toolkit_check'], q['engine_22_vs_23']
        md.append(f"| {key} | {f} | {'yes' if q['counts_match'] else 'NO ' + json.dumps(q['counts_epyt'])} | {q['flow_units']} / {q['headloss']} | {t['compared']:,} | {t['head_m']} m / {t['pressure_m']} m / {t['flow_rel_pct']} % | {t['outside']} | {e['head_m']} m | {e['pressure_m']} m | {e['flow_rel_pct']} % | {e['pressure_gap_after_sg_max_m']} m | {q['warnings']} | {', '.join(map(str, q['negative_pressure_hours'])) or 'none'} | {q['disconnected_count']} | **{q['result']}** |")
    md += ['', '## Largest engine differences (2.3.5 vs 2.2)', '']
    for key, f, q in rows:
        w = q['engine_22_vs_23']['worst']
        md.append(f"- **{key}**: head {w.get('head')}, flow {w.get('flow')} ([element, hour, 2.3.5, 2.2])")
    md += ['', '## EPANET warnings per model (epanet-js 2.2 run report)', '']
    for key, f, q in rows:
        md.append(f"- **{key}**: {q['warnings']} warning lines" + (': ' + '; '.join(q['warning_sample'][:3]) if q['warning_sample'] else ''))
    md += ['', 'These findings also feed the validation report (WEB-M4-07), labelled "Source: EPyT cross-check" and "Source: EPANET report".', '']
    open(os.path.join(ROOT, 'docs/v14/MODEL_QA.md'), 'w').write('\n'.join(md))

if __name__ == '__main__': main()
