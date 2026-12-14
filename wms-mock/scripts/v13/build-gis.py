#!/usr/bin/env python3
"""v1.3 build-time GIS + hydraulic data for the WMS mock.

Rebuilds the five ULB network files from the delivered shapefiles and .inp files in
"WMS / 01. UMPESL Data / 9. Hydraulic Model from Source to Consumer" (read-only), runs every
.inp with epanet-js (scripts/v13/run-models.mjs) and writes everything to a staging folder:

    scripts/v13/out/gis/<ulb>.json                 drop-in for src/wms/modules/ghm/data/<ulb>.json (+ extra layers)
    scripts/v13/out/gis/<ulb>[.without10].model.json
    scripts/v13/out/gis/index.json
    scripts/v13/out/gis/version-compare.json
    scripts/v13/out/gis/jhansi-id-map.json
    scripts/v13/out/gis/fields.ts
    scripts/v13/out/gis/BUILD_NOTES.md            (only the "Build results" section is regenerated)

Re-runnable. Needs pyshp, pyproj, shapely and Node with epanet-js in wms-mock/node_modules.

    python -I wms-mock/scripts/v13/build-gis.py [--src <folder 9>] [--out <dir>]

Privacy: consumer layers keep only a sequential id (C-000001), DMA, sub-DMA, base flow and the linked
pipe. Consumer numbers (LABEL), names, addresses and phone numbers are never read into the output.
"""
import argparse
import collections
import json
import math
import os
import re
import subprocess
import sys
import warnings

import shapefile
from pyproj import Transformer
from shapely.geometry import LineString, Point, Polygon, MultiPolygon, mapping, shape
from shapely.ops import unary_union

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..'))
DEFAULT_SRC = '/Users/shanky/Documents/UMPESL/WMS/01. UMPESL Data/9. Hydraulic Model from Source to Consumer'
DEFAULT_OUT = os.path.join(HERE, 'out', 'gis')
OLD_DATA = os.path.join(REPO, 'src', 'wms', 'modules', 'ghm', 'data')  # read-only, only for the Jhansi ID comparison
SIMPLIFY_M = 0.5
warnings.filterwarnings('ignore', 'invalid value encountered in distance')  # zero-length segments in a few delivered lines
TO_UTM = Transformer.from_crs(4326, 32644, always_xy=True)
TO_WGS = Transformer.from_crs(32644, 4326, always_xy=True)
SOURCE_NOTE = 'WMS folder 9, approved with 10 % length'

# ----------------------------------------------------------------------------------------------- per-ULB config
# Every raw field name used below is copied from docs/v13/data/gis-inventory.json.
W10 = '1. APPROVED WITH 10% LENGTH'
WO10 = '2. APPROVED WITHOUT 10% LENGTH'
BND = 'Boundary Data ZONE, DMA, SUB DMA'

STD_FIELDS = {  # Bareilly / Lakhimpur / Farrukhabad share one export template
    'pipe': dict(id='LABEL', start='START', stop='STOP', dia='D', mat='MATERIAL', len='LENGTH', user_len='USER_L', rough='C', dma='DMA_NO', sub='SUB_DMA_NO', road='ROAD'),
    'junction': dict(id='LABEL', elev='ELEV', demand='DEMAND', dma='DMA_NO', sub='SUB_DMA_NO'),
    'consumer': dict(pipe='AL', base='BASEFLOW', dma='DMA', sub='SUB_DMA'),
    'iso': dict(id='LABEL', pipe='REF_PIPE', operable='OPERABLE?', dia='VALD'),
    'fcv': dict(id='LABEL', dia='VALD', gis_id='ID'), 'tcv': dict(id='LABEL', dia='VALD', gis_id='ID'),
    'tank': dict(id='LABEL'), 'pump': dict(id='LABEL', gis_id='ID'), 'tubewell': dict(id='LABEL'),
    'scada': dict(id='LABEL', elmtype='ELMTYPE', element='ELEMENTL', signal='FIELD_(LA)'),
}


def std_ulb(key, code, name, ulb_id, folder, gis, files, inp, inp_wo, bnd, dma_polys, sub_polys, zone):
    return dict(key=key, code=code, name=name, ulb_id=ulb_id, folder=folder, gis=gis, files=files, fields=STD_FIELDS,
                inp=inp, inp_without=inp_wo, boundary_folder=bnd, dma_polys=dma_polys, sub_polys=sub_polys, zone=zone)


ULBS = [
    dict(key='jhansi', code='JHS', name='Jhansi', ulb_id='ulb_jhs', gis='Jhansi/GIS Files Jhansi',
         files=dict(pipe='Jhansi_Pipe', junction='Jhansi_Junction', consumer='Jhansi_Connection', iso='Jhansi_ISO', fcv='Jhansi_FCV',
                    tcv='Jhansi_TCV', prv='Jhansi_PRV', scv='Jhansi_SCV', tank='Jhansi_Tank', wtp='Jhansi_WTP'),
         fields={
             # Jhansi: OD holds DMA / feeder names, SUB_DMA holds ROAD TYPES, SUB-DMA holds the sub-DMA (V13 findings 1-2)
             'pipe': dict(id='LABEL', start='START_NODE', stop='STOP_NODE', dia='D', mat='MATERIAL', len='LENGTH', rough='C', dma='OD', sub='SUB-DMA', road='SUB_DMA'),
             'junction': dict(id='LABEL', elev='ELEV', demand='DEMAND'),
             'consumer': dict(pipe='LABEL1', base='BASEFLOW', dma='DMA'),
             'iso': dict(id='LABEL', pipe='REF_PIPE', operable='OPERABLE?', dia='VALD'),
             'fcv': dict(id='LABEL', dia='VALD'), 'tcv': dict(id='LABEL', dia='VALD'), 'prv': dict(id='LABEL', dia='VALD', gis_id='ID'),
             'scv': dict(id='LABEL', state='VINITSTAT'), 'tank': dict(id='LABEL'), 'wtp': dict(id='LABEL', elev='ELEV'),
         },
         inp='Jhansi/INP Files Jhansi/Jhansi_SourceToEnd.inp', inp_without=None,
         sub_polys=[('Jhansi/GIS Files Jhansi/Jhansi_SUBDMA.shp', 'LABEL')], dma_polys='union_of_sub', zone=('Jhansi/GIS Files Jhansi/Jhansi_Bound.shp', 'Jhansi-Bound')),
    std_ulb('bareilly', 'BRL', 'Bareilly', 'ulb_brl', 'BAREILLY', 'BAREILLY/1. GIS',
            dict(pipe='1. BAREILLY PIPE', junction='2. BAREILLY JUNCTION', fcv='3. BAREILLLY FCV VALVES', tcv='4. BAREILLY TCV VALVES', iso='5. BAREILLY ISOLATION VALVES',
                 tank='6. BAREILLY TANK', consumer='7. BAREILLY CONSUMERS', scada='8. BAREILLY SCADA ELEMENTS', tubewell='12. BAREILLY TUBEWELLS', pump='13. BAREILLY PUMPS'),
            'BAREILLY/3. EPANET/BAREILLY.inp', None, BND + '/BAREILLY/GIS',
            [('DMA-1 BAREILLY', 'DMA-1'), ('DMA-2 BAREILLY', 'DMA-2')],
            [('SUB DMA-%s BAREILLY' % s, s) for s in ('1A', '1B', '1C', '2A', '2B')], (BND + '/BAREILLY/GIS/ZONE BOUNDARY BAREILLY.shp', 'Bareilly-Bound')),
    std_ulb('lakhimpur', 'LKP', 'Lakhimpur', 'ulb_lkp', 'LAKHIMPUR', 'LAKHIMPUR/' + W10 + '/1. GIS',
            dict(pipe='1. LAKHIMPUR PIPE', junction='2. LAKHIMPUR JUNCTION', fcv='3. LAKHIMPUR FCV VALVES', tcv='4. LAKHIMPUR TCV VALVES', iso='5. LAKHIMPUR ISOLATION VALVES',
                 tank='6. LAKHIMPUR TANK', consumer='7. LAKHIMPUR CONSUMERS', scada='8. LAKHIMPUR SCADA ELEMENTS', tubewell='12. LAKHIMPUR TUBEWELLS', pump='13. LAKHIMPUR PUMPS'),
            'LAKHIMPUR/' + W10 + '/3. EPANET/LAKHIMPUR.inp', 'LAKHIMPUR/' + WO10 + '/3. EPANET/LAKHIMPUR-2.inp', BND + '/LAKHIMPUR/GIS',
            [('DMA-1 LAKHIMPUR', 'DMA-1'), ('DMA-2 LAKHIMPUR', 'DMA-2')],
            [('SUB DMA-%s LAKHIMPUR' % s, s) for s in ('1A', '1B', '1C', '1D', '2A', '2B', '2C')], (BND + '/LAKHIMPUR/GIS/ZONE BOUNDARY LAKHIMPUR.shp', 'Lakhimpur-Bound')),
    # Farrukhabad: GIS attributes have one DMA (DMA_01) with sub-DMAs 01A-01D. The boundary folder's "DMA-1..4" polygons are
    # geometrically identical to the GIS SUB DMA BOUNDARY rings SDMA1A..1D (checked: same areas, consumer cross-tab 366/569/379/515),
    # so the named GIS rings are used as sub-DMAs and DMA-01 is their union.
    std_ulb('farrukhabad', 'FKB', 'Farrukhabad', 'ulb_fkb', 'FARRUKHABAD', 'FARRUKHABAD/' + W10 + '/1. GIS',
            dict(pipe='1. FARRUKHABAD PIPE', junction='2. FARRUKHABAD JUNCTION', fcv='3. FARRUKHABAD FCV VALVES', tcv='4. FARRUKHABAD TCV VALVES', iso='5. FARRUKHABAD ISOLATION VALVES',
                 tank='6. FARRUKHABAD TANK', consumer='7. FARRUKHABAD CONSUMERS', scada='8. FARRUKHABAD SACDA ELEMENTS', tubewell='11. FARRUKHABAD TUBE-WELLS', pump='12. FARRUKHABAD PUMPS'),
            'FARRUKHABAD/' + W10 + '/3. EPANET/FARRUKHABAD.inp', 'FARRUKHABAD/' + WO10 + '/3. EPANET/FARRUKHABAD-2.inp', BND + '/FARRUKHABAD/GIS',
            'union_of_sub', 'gis_rings:FARRUKHABAD/' + W10 + '/1. GIS/10. FARRUKHABAD SUB DMA BOUNDARY.shp', (BND + '/FARRUKHABAD/GIS/ZONE BOUNDARY FARRUKHABAD.shp', 'Farrukhabad-Bound')),
    dict(key='etawah', code='ETW', name='Etawah', ulb_id='ulb_etw', gis='Etawah/Etawah Model',
         files=dict(pipe='Etawah_Pipe_UTM44N', junction='Etawah_Junction_UTM44N', consumer='Etawah_Consumer_UTM44N', iso='Etawah_ISO_UTM44N', fcv='Etawah_FCV_UTM44N',
                    tank='Etawah_Tank_UTM44N', pump='Etawah_Pump_UTM44N', tubewell='Etawah_Tubewell_UTM44N'),
         fields={
             'pipe': dict(id='LABEL', start='START_NODE', stop='STOP_NODE', dia='D', mat='MATERIAL', len='LENGTH', rough='C', dma='DMA', sub='SUB_DMA', road='ROAD_TYPE'),
             'junction': dict(id='LABEL', elev='ELEV', dma='DMA'),
             'consumer': dict(pipe='LABEL1', base='BASEFLOW'),  # no DMA field on Etawah consumers (finding 24)
             'iso': dict(id='LABEL', pipe='REF_PIPE', operable='OPERABLE?', dia='VALD'),
             'fcv': dict(id='LABEL', dia='VALD'), 'tank': dict(id='LABEL'), 'pump': dict(id='LABEL', gis_id='ID'), 'tubewell': dict(id='LABEL'),
         },
         inp='Etawah/Output with 10 %/Etawah_ULB_with10%.inp', inp_without='Etawah/Output Without 10%/Etawah_ULB_without10%.inp',
         dma_polys=[('Etawah/Etawah Model/Etawah_DMA_Boundary_UTM44N.shp', 'LABEL')], sub_polys=None, zone=('Etawah/Etawah Model/Etawah_ULB_Boundary_UTM44N.shp', 'Etawah-Boundary')),
]

# ----------------------------------------------------------------------------------------------- helpers
r6 = lambda v: round(v, 6)
r2 = lambda v: None if v is None else round(v, 2)


def wgs(x, y):
    lon, lat = TO_WGS.transform(x, y)
    return [r6(lon), r6(lat)]


def geom_wgs(g):
    """Simplify in metres (UTM), then reproject to WGS84 GeoJSON with 6 decimals."""
    if g.geom_type in ('LineString', 'Polygon', 'MultiPolygon', 'MultiLineString'):
        s = g.simplify(SIMPLIFY_M, preserve_topology=True)
        if not s.is_empty:
            g = s
    m = mapping(g)

    def conv(c):
        if isinstance(c[0], (int, float)):
            return wgs(c[0], c[1])
        return [conv(x) for x in c]
    return {'type': m['type'], 'coordinates': conv(m['coordinates'])}


def norm_dma(v):
    if v is None:
        return None
    m = re.search(r'DMA[\s_-]*0*(\d+)(?![A-Za-z0-9])', str(v), re.I)
    return 'DMA-%02d' % int(m.group(1)) if m else None


def norm_sub(v):
    if v is None:
        return None
    m = re.search(r'S(?:UB)?[\s_-]*DMA[\s_-]*0*(\d+)\s*([A-Z])\b', str(v), re.I)
    if not m:
        m = re.fullmatch(r'\s*0*(\d)([A-Z])\s*', str(v), re.I)
    return '%d%s' % (int(m.group(1)), m.group(2).upper()) if m else None


def clean(v):
    if isinstance(v, bytes):
        v = v.decode('latin-1')
    if isinstance(v, str):
        v = v.strip()
        return v or None
    return v


def nkey(s):
    return re.sub(r'\s+', '', str(s or '')).upper()


def truthy(v):
    return v is True or str(v).strip().upper() in ('T', 'TRUE', 'Y', '1')


def num(v):
    try:
        f = float(v)
        return None if math.isnan(f) else f
    except (TypeError, ValueError):
        return None


def read_shp(path):
    if not path.endswith('.shp'):
        path += '.shp'
    r = shapefile.Reader(path, encoding='utf-8', encodingErrors='replace')
    out = []
    for sr in r.iterShapeRecords():
        rec = {k: clean(v) for k, v in sr.record.as_dict().items()}
        out.append((shape(sr.shape.__geo_interface__) if sr.shape.shapeType != 0 else None, rec))
    return out


def fc(features):
    return {'type': 'FeatureCollection', 'features': features}


def feat(fid, props, geom):
    f = {'type': 'Feature', 'properties': props, 'geometry': geom}
    if fid is not None:
        f['id'] = fid
    return f


# ----------------------------------------------------------------------------------------------- .inp parser
def parse_inp(path):
    text = open(path, encoding='latin-1').read().replace('\r', '')
    sec, data = None, collections.defaultdict(list)
    for line in text.split('\n'):
        s = line.split(';', 1)[0].strip()
        if line.strip().startswith('['):
            sec = line.strip().strip('[]').upper()
            continue
        if s and sec:
            data[sec].append(s.split())
    m = {'junctions': {}, 'reservoirs': {}, 'tanks': {}, 'pipes': {}, 'pumps': {}, 'valves': {}, 'coords': {}, 'vertices': collections.defaultdict(list), 'options': {}, 'times': {}}
    for t in data['JUNCTIONS']:
        m['junctions'][t[0]] = {'elev': num(t[1]), 'demand': num(t[2]) if len(t) > 2 else 0.0}
    dem = collections.defaultdict(float)
    has_dem = set()
    for t in data['DEMANDS']:
        dem[t[0]] += num(t[1]) or 0.0
        has_dem.add(t[0])
    for j in has_dem:  # [DEMANDS] replaces the primary demand when present
        if j in m['junctions']:
            m['junctions'][j]['demand'] = dem[j]
    for t in data['RESERVOIRS']:
        m['reservoirs'][t[0]] = {'head': num(t[1])}
    for t in data['TANKS']:
        m['tanks'][t[0]] = {'elev': num(t[1]), 'init': num(t[2]), 'min': num(t[3]), 'max': num(t[4]), 'dia': num(t[5])}
    for t in data['PIPES']:
        m['pipes'][t[0]] = {'from': t[1], 'to': t[2], 'len': num(t[3]), 'dia': num(t[4]), 'rough': num(t[5]), 'status': t[7] if len(t) > 7 else 'Open'}
    for t in data['PUMPS']:
        m['pumps'][t[0]] = {'from': t[1], 'to': t[2], 'params': ' '.join(t[3:])}
    for t in data['VALVES']:
        m['valves'][t[0]] = {'from': t[1], 'to': t[2], 'dia': num(t[3]), 'type': t[4].upper(), 'setting': num(t[5])}
    for t in data['COORDINATES']:
        m['coords'][t[0]] = (float(t[1]), float(t[2]))
    for t in data['VERTICES']:
        m['vertices'][t[0]].append((float(t[1]), float(t[2])))
    for t in data['OPTIONS']:
        m['options'][t[0].upper()] = ' '.join(t[1:])
    for t in data['TIMES']:
        m['times'][' '.join(t[:-1]).upper()] = t[-1]
    m['title'] = ' '.join(' '.join(t) for t in data['TITLE'])
    return m


def node_kind(m, nid):
    return 'tank' if nid in m['tanks'] else 'reservoir' if nid in m['reservoirs'] else 'junction'


# ----------------------------------------------------------------------------------------------- polygons
def load_polygons(cfg, src):
    """Returns (dmas, subs, zone): lists of (code, raw, shapely geometry in UTM)."""
    subs = []
    sp = cfg.get('sub_polys')
    if isinstance(sp, list) and sp and isinstance(sp[0], tuple) and sp[0][0].endswith('.shp'):
        for path, field in sp:
            for g, rec in read_shp(os.path.join(src, path)):
                subs.append((norm_sub(rec[field]), rec[field], g.buffer(0)))
    elif isinstance(sp, list):
        for fname, raw in sp:
            g, rec = read_shp(os.path.join(src, cfg['boundary_folder'], fname))[0]
            subs.append((norm_sub('SDMA' + raw), fname, shape(mapping(g)).buffer(0)))
    elif isinstance(sp, str) and sp.startswith('gis_rings:'):
        rings = collections.defaultdict(list)
        for g, rec in read_shp(os.path.join(src, sp.split(':', 1)[1])):
            rings[rec['Layer']].append(Polygon(g.coords))
        for raw, polys in sorted(rings.items()):
            subs.append((norm_sub(raw), raw, unary_union(polys).buffer(0)))
    subs = [(c, r, _2d(g)) for c, r, g in subs]
    dmas = []
    dp = cfg.get('dma_polys')
    if dp == 'union_of_sub':
        by = collections.defaultdict(list)
        for c, r, g in subs:
            by['DMA-%02d' % int(c[:-1])].append(g)
        for c, gs in sorted(by.items()):
            dmas.append((c, 'union of sub-DMA polygons', unary_union(gs).buffer(0.05).buffer(-0.05)))
    elif isinstance(dp, list) and dp and dp[0][0].endswith('.shp'):
        for path, field in dp:
            for g, rec in read_shp(os.path.join(src, path)):
                dmas.append((norm_dma(rec[field]), rec[field], g.buffer(0)))
    elif isinstance(dp, list):
        for fname, raw in dp:
            g, rec = read_shp(os.path.join(src, cfg['boundary_folder'], fname))[0]
            dmas.append((norm_dma(raw), fname, g.buffer(0)))
    dmas = [(c, r, _2d(g)) for c, r, g in dmas]
    zg, zrec = read_shp(os.path.join(src, cfg['zone'][0]))[0]
    zone = (cfg['zone'][1], zrec.get('LABEL') or zrec.get('Layer'), _2d(zg.buffer(0)))
    return dmas, subs, zone


def _2d(g):
    return _drop_z(g) if g.has_z else g


def _drop_z(g):
    if g.geom_type == 'Polygon':
        return Polygon([(x, y) for x, y, *_ in g.exterior.coords], [[(x, y) for x, y, *_ in i.coords] for i in g.interiors])
    if g.geom_type == 'MultiPolygon':
        return MultiPolygon([_drop_z(p) for p in g.geoms])
    return g


def locate(pt, polys):
    for code, raw, g in polys:
        if g.contains(pt):
            return code
    return None


# ----------------------------------------------------------------------------------------------- one ULB
def build_ulb(cfg, src, notes):
    F, files = cfg['fields'], cfg['files']
    gis = lambda layer: read_shp(os.path.join(src, cfg['gis'], files[layer])) if layer in files else []
    m = parse_inp(os.path.join(src, cfg['inp']))
    dmas, subs, zone = load_polygons(cfg, src)
    warn = []

    # --- pipes (GIS geometry; topology, length, diameter, roughness from the approved .inp)
    pf = F['pipe']
    gis_pipes = {}
    for g, rec in gis('pipe'):
        gis_pipes[rec[pf['id']]] = (g, rec)
    pipes, pipe_geom_utm = [], {}
    for pid, mp in m['pipes'].items():
        g, rec = gis_pipes.get(pid, (None, {}))
        if g is None:
            pts = [m['coords'][mp['from']]] + m['vertices'].get(pid, []) + [m['coords'][mp['to']]]
            g = LineString(pts)
        if g.geom_type == 'MultiLineString':
            g = LineString([c for part in g.geoms for c in part.coords])
        g = LineString([(c[0], c[1]) for c in g.coords])
        pipe_geom_utm[pid] = g
        dma_raw, sub_raw = rec.get(pf.get('dma')), rec.get(pf.get('sub'))
        props = {'id': pid, 'from': mp['from'], 'to': mp['to'], 'dia': mp['dia'], 'mat': rec.get(pf['mat']), 'len': r2(mp['len']), 'len_geo': r2(g.length),
                 'road': rec.get(pf.get('road')), 'dma': norm_dma(dma_raw), 'sub': norm_sub(sub_raw), 'rough': mp['rough'],
                 'len_gis': r2(num(rec.get(pf['len']))), 'dma_raw': dma_raw, 'sub_raw': sub_raw, 'gis': pid in gis_pipes}
        if 'user_len' in pf and num(rec.get(pf['user_len'])):
            props['len_user'] = r2(num(rec.get(pf['user_len'])))
        pipes.append(feat(pid, props, geom_wgs(g)))
    missing_pipes = sorted(set(gis_pipes) - set(m['pipes']))
    if missing_pipes:
        warn.append('%d GIS pipes not in the .inp: %s' % (len(missing_pipes), ', '.join(missing_pipes[:10])))
    pipe_by_id = {f['id']: f['properties'] for f in pipes}

    # --- nodes (all model nodes; GIS geometry when the label matches, else .inp coordinates)
    jf = F['junction']
    gis_j = {rec[jf['id']]: (g, rec) for g, rec in gis('junction')}
    gis_t = {nkey(rec[F['tank']['id']]): (g, rec) for g, rec in gis('tank')}
    adj_dma = collections.defaultdict(collections.Counter)
    for p in pipe_by_id.values():
        for n in (p['from'], p['to']):
            if p['dma']:
                adj_dma[n][(p['dma'], p['sub'])] += 1
    nodes, node_xy = [], {}
    all_nodes = list(m['junctions']) + list(m['tanks']) + list(m['reservoirs'])
    tank_map = {}
    for nid in all_nodes:
        kind = node_kind(m, nid)
        g, rec = gis_j.get(nid, (None, {}))
        if kind == 'tank':
            hit = gis_t.get(nkey(nid))
            if hit is None and nid in m['coords']:  # match by position (e.g. Jhansi T-2 -> GIS tank CWR)
                p0 = Point(m['coords'][nid])
                best = min(gis_t.values(), key=lambda gr: gr[0].distance(p0), default=None)
                if best is not None and best[0].distance(p0) < 25:
                    hit = best
            if hit:
                g, rec = hit
                tank_map[nid] = rec[F['tank']['id']]
        xy = (g.x, g.y) if g is not None else m['coords'].get(nid)
        if xy is None:
            warn.append('node %s has no coordinates' % nid)
            continue
        node_xy[nid] = xy
        pt = Point(xy)
        raw_attr = rec.get(jf.get('dma'))
        dma, sub, src_ = norm_dma(raw_attr), norm_sub(rec.get(jf.get('sub'))), 'attr'
        if not dma and raw_attr:  # explicit feeder / common inlet attribute: keep it out of any DMA
            src_ = 'feeder'
        elif not dma and adj_dma[nid]:
            (dma, sub2), _ = adj_dma[nid].most_common(1)[0]
            sub = sub or sub2
            src_ = 'pipe'
        if not dma and src_ != 'feeder':
            dma, src_ = locate(pt, dmas), 'location'
        if not sub and subs and dma:
            sub = locate(pt, subs)
        if not dma and src_ != 'feeder':
            src_ = None
        jd = m['junctions'].get(nid, {})
        elev = jd.get('elev') if kind == 'junction' else m['tanks'][nid]['elev'] if kind == 'tank' else m['reservoirs'][nid]['head']
        props = {'id': nid, 'kind': kind, 'elev': elev, 'demand': round(jd.get('demand') or 0.0, 6), 'dma': dma, 'sub': sub,
                 'dma_src': src_, 'gis': nid in gis_j or nid in tank_map}
        if kind == 'tank' and nid in tank_map:
            props['label'] = tank_map[nid]
        nodes.append(feat(nid, props, {'type': 'Point', 'coordinates': wgs(*xy)}))

    # --- consumers (privacy: no LABEL / consumer numbers; sequential ids)
    cf = F['consumer']
    consumers, cons_count = [], collections.Counter()
    spatial_idx = list(pipe_geom_utm.items())
    for i, (g, rec) in enumerate(gis('consumer'), 1):
        pt = Point(g.x, g.y)
        link = rec.get(cf['pipe'])
        guessed = False
        pipe = link if link in pipe_by_id else None
        node = link if (not pipe and link in node_xy) else None
        if not pipe and not node:
            pipe = min(spatial_idx, key=lambda kv: kv[1].distance(pt))[0]
            guessed = True
        dist = r2(pipe_geom_utm[pipe].distance(pt) if pipe else pt.distance(Point(node_xy[node])))
        raw_dma = rec.get(cf.get('dma')) if 'dma' in cf else None
        dma = norm_dma(raw_dma)
        sub = norm_sub(rec.get(cf['sub'])) if 'sub' in cf else None
        dma_src = 'attr' if dma else None
        pp = pipe_by_id.get(pipe) if pipe else None
        if 'dma' not in cf and pp and pp['dma']:  # Etawah: no DMA field -> DMA of the associated pipe
            dma, dma_src = pp['dma'], 'pipe'
        if 'sub' not in cf and pp and pp['sub']:  # Jhansi: no sub-DMA field -> sub-DMA of the associated pipe
            sub = pp['sub']
        props = {'id': 'C-%06d' % i, 'dma': dma, 'sub': sub, 'pipe': pipe, 'node': node, 'dist': dist, 'guessed': guessed,
                 'base': r2(num(rec.get(cf['base']))) if num(rec.get(cf['base'])) is not None else None}
        props['base'] = round(num(rec.get(cf['base'])) or 0.0, 3)
        if dma_src:
            props['dma_src'] = dma_src
        if dma is None:
            props['dma_by_location'] = locate(pt, dmas)
            if subs:
                props['sub_by_location'] = locate(pt, subs)
        cons_count[dma or 'blank'] += 1
        consumers.append(feat(props['id'], props, {'type': 'Point', 'coordinates': wgs(g.x, g.y)}))

    # --- valves
    def valve_pos(vid):
        v = m['valves'][vid]
        a, b = m['coords'].get(v['from']), m['coords'].get(v['to'])
        return ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) if a and b else a or b

    by_kind = collections.defaultdict(list)
    used_model_valves = set()
    for layer, kind in (('fcv', 'FCV'), ('tcv', 'TCV'), ('prv', 'PRV')):
        vf = F.get(layer)
        if not vf:
            continue
        cands = {vid: v for vid, v in m['valves'].items() if v['type'] == kind}
        for g, rec in gis(layer):
            label = rec[vf['id']]
            vid, how = None, None
            if nkey(label) in {nkey(k): k for k in cands}:
                vid, how = {nkey(k): k for k in cands}[nkey(label)], 'id'
            elif vf.get('gis_id') and rec.get(vf['gis_id']) is not None:
                gid = str(int(rec[vf['gis_id']]))
                vid = next((k for k, v in cands.items() if v['from'] == gid + '-A'), None)
                how = 'gis object id' if vid else None
            if not vid:
                near = sorted(((Point(valve_pos(k)).distance(g), k) for k in cands if k not in used_model_valves and valve_pos(k)), key=lambda x: x[0])
                if near and near[0][0] < 10:
                    vid, how = near[0][1], 'position %.1f m' % near[0][0]
            mv = m['valves'].get(vid, {})
            used_model_valves.add(vid)
            props = {'id': vid or label, 'kind': kind, 'label': label, 'from': mv.get('from'), 'to': mv.get('to'), 'setting': mv.get('setting'),
                     'dia': mv.get('dia') or num(rec.get(vf.get('dia'))), 'model_id': vid, 'match': how, 'gis': True}
            by_kind[kind].append(feat(props['id'], props, {'type': 'Point', 'coordinates': wgs(g.x, g.y)}))
    for vid, v in m['valves'].items():  # model-only valves (e.g. pump-discharge FCVs), placed between their end nodes
        if vid in used_model_valves or not valve_pos(vid):
            continue
        props = {'id': vid, 'kind': v['type'], 'label': None, 'from': v['from'], 'to': v['to'], 'setting': v['setting'], 'dia': v['dia'], 'model_id': vid, 'match': 'model only', 'gis': False}
        by_kind[v['type']].append(feat(vid, props, {'type': 'Point', 'coordinates': wgs(*valve_pos(vid))}))
    isf = F['iso']
    for g, rec in gis('iso'):
        props = {'id': rec[isf['id']], 'kind': 'Isolation', 'pipe': rec.get(isf['pipe']), 'operable': truthy(rec.get(isf['operable'])), 'dia': num(rec.get(isf['dia']))}
        by_kind['Isolation'].append(feat(props['id'], props, {'type': 'Point', 'coordinates': wgs(g.x, g.y)}))
    if 'scv' in F:
        for g, rec in gis('scv'):
            props = {'id': rec[F['scv']['id']], 'kind': 'Scour', 'state': rec.get(F['scv']['state'])}
            near = min(pipe_geom_utm.items(), key=lambda kv: kv[1].distance(g))
            props['pipe'] = near[0]
            by_kind['Scour'].append(feat(props['id'], props, {'type': 'Point', 'coordinates': wgs(g.x, g.y)}))
    valves = by_kind['Isolation'] + by_kind['FCV'] + by_kind['TCV'] + by_kind['PRV'] + by_kind['Scour']

    # --- tanks, sources, pumps, wtp, scada
    tanks = []
    for tid, t in m['tanks'].items():
        xy = node_xy.get(tid)
        if xy is None:
            continue
        props = {'id': tid, 'elev': t['elev'], 'max_level': r2(t['max']), 'dia': t['dia'], 'init_level': r2(t['init']), 'min_level': r2(t['min']), 'label': tank_map.get(tid)}
        tanks.append(feat(tid, props, {'type': 'Point', 'coordinates': wgs(*xy)}))
    sources = []
    gis_tw = {nkey(rec[F['tubewell']['id']]): (g, rec) for g, rec in gis('tubewell')} if 'tubewell' in F else {}
    for rid, r in m['reservoirs'].items():
        hit = gis_tw.get(nkey(rid))
        xy = (hit[0].x, hit[0].y) if hit else node_xy.get(rid)
        if xy:
            sources.append(feat(rid, {'id': rid, 'kind': 'WTP' if 'WTP' in rid.upper() else 'Tubewell', 'head': r['head'], 'gis': bool(hit) or rid in gis_j}, {'type': 'Point', 'coordinates': wgs(*xy)}))
    pumps = []
    gis_pu = {}
    if 'pump' in F:
        for g, rec in gis('pump'):
            gis_pu[nkey(rec[F['pump']['id']])] = g
            if F['pump'].get('gis_id') and rec.get(F['pump']['gis_id']) is not None:
                gis_pu['#' + str(int(rec[F['pump']['gis_id']]))] = g
    for uid, u in m['pumps'].items():
        g = gis_pu.get(nkey(uid)) or gis_pu.get('#' + u['from'].split('-')[0])
        a, b = m['coords'].get(u['from']), m['coords'].get(u['to'])
        xy = (g.x, g.y) if g is not None else ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) if a and b else None
        if xy:
            pumps.append(feat(uid, {'id': uid, 'from': u['from'], 'to': u['to'], 'params': u['params'], 'gis': g is not None}, {'type': 'Point', 'coordinates': wgs(*xy)}))
    wtp = []
    if 'wtp' in F:
        for g, rec in gis('wtp'):
            wtp.append(feat(rec[F['wtp']['id']], {'id': rec[F['wtp']['id']], 'name': rec[F['wtp']['id']], 'elev': num(rec.get(F['wtp']['elev'])), 'model_id': rec[F['wtp']['id']] if rec[F['wtp']['id']] in m['reservoirs'] else None},
                            {'type': 'Point', 'coordinates': wgs(g.x, g.y)}))
    scada = []
    if 'scada' in F:
        sf = F['scada']
        for g, rec in gis('scada'):
            lab = rec[sf['id']]
            mm = re.match(r'^[A-Z]{2}(AZP|CPP|EMF|PT)-', lab or '')
            et = rec.get(sf['elmtype'])
            props = {'id': lab, 'LABEL': lab, 'ELMTYPE': et, 'kind': mm.group(1) if mm else None, 'element': None if (rec.get(sf['element']) or '').startswith('<') else rec.get(sf['element']),
                     'attached': bool(et) and not et.startswith('<'), 'signal': None if (rec.get(sf['signal']) or '').startswith('<') else rec.get(sf['signal'])}
            pt = Point(g.x, g.y)
            props['dma'] = locate(pt, dmas)
            props['sub'] = locate(pt, subs) if subs else None
            scada.append(feat(lab, props, {'type': 'Point', 'coordinates': wgs(g.x, g.y)}))

    # --- model-only links (pumps and valves as short lines), so traces can cross them
    model_links = []
    for lid, l in list(m['pumps'].items()) + list(m['valves'].items()):
        a, b = node_xy.get(l['from']), node_xy.get(l['to'])
        if a and b:
            kind = 'Pump' if lid in m['pumps'] else l['type']
            model_links.append(feat(lid, {'id': lid, 'kind': kind, 'from': l['from'], 'to': l['to']}, {'type': 'LineString', 'coordinates': [wgs(*a), wgs(*b)]}))

    # --- polygons
    dma_feats = [feat(None, {'label': c, 'level': 'dma', 'code': c, 'raw': r}, geom_wgs(g)) for c, r, g in dmas]
    sub_feats = [feat(None, {'label': c, 'dma': 'DMA-%02d' % int(c[:-1]), 'raw': r}, geom_wgs(g)) for c, r, g in subs]
    boundary = [feat(None, {'label': zone[0], 'raw': zone[1]}, geom_wgs(zone[2]))]
    # `dmas` stays drop-in for GisMap: DMA polygons "DMA-01", sub-DMA polygons "Sub-DMA01A" (old label style), town boundary.
    legacy_dmas = dma_feats + [feat(None, {'label': 'Sub-DMA%02d%s' % (int(c[:-1]), c[-1]), 'level': 'sub_dma', 'code': c, 'raw': r}, geom_wgs(g)) for c, r, g in subs] \
        + [feat(None, {'label': zone[0], 'level': 'boundary', 'code': None, 'raw': zone[1]}, geom_wgs(zone[2]))]

    def extent(feats):
        xs = [c[0] for f in feats for c in f['geometry']['coordinates']]
        ys = [c[1] for f in feats for c in f['geometry']['coordinates']]
        return [min(xs), min(ys), max(xs), max(ys)]
    bbox_all = extent(pipes)
    # map extent = the distribution network (pipes inside a DMA); Jhansi's 20 km WTP -> CWR main would otherwise shrink the view
    bbox = extent([f for f in pipes if f['properties']['dma']] or pipes)
    vk = lambda k: fc(by_kind[k])
    out = {
        'key': cfg['key'], 'code': cfg['code'], 'name': cfg['name'], 'ulb_id': cfg['ulb_id'], 'inp': os.path.basename(cfg['inp']),
        'bbox': [r6(v) for v in bbox], 'bbox_all': [r6(v) for v in bbox_all], 'center': [r6((bbox[0] + bbox[2]) / 2), r6((bbox[1] + bbox[3]) / 2)],
        'units': {'units': m['options'].get('UNITS', 'LPS'), 'headloss': m['options'].get('HEADLOSS', 'H-W')},
        'source': SOURCE_NOTE, 'crs_source': 'EPSG:32644 reprojected to EPSG:4326, simplified %.1f m' % SIMPLIFY_M,
        'pipes': fc(pipes), 'nodes': fc(nodes), 'consumers': fc(consumers), 'valves': fc(valves), 'tanks': fc(tanks), 'dmas': fc(legacy_dmas),
        'sub_dmas': fc(sub_feats), 'dma_polygons': fc(dma_feats), 'boundary': fc(boundary), 'scada': fc(scada), 'wtp': fc(wtp), 'sources': fc(sources), 'pumps': fc(pumps),
        'model_links': fc(model_links),
        'valves_fcv': vk('FCV'), 'valves_tcv': vk('TCV'), 'valves_prv': vk('PRV'), 'valves_scv': vk('Scour'), 'valves_iso': vk('Isolation'),
    }
    stats = {
        'pipes': len(pipes), 'pipes_gis': len(gis_pipes), 'nodes': len(nodes), 'junctions_gis': len(gis_j), 'junctions_model': len(m['junctions']),
        'consumers': len(consumers), 'consumers_by_dma': dict(cons_count), 'consumers_guessed_link': sum(1 for c in consumers if c['properties']['guessed']),
        'dmas': len(dmas), 'sub_dmas': len(subs), 'valves': {k: len(by_kind[k]) for k in ('FCV', 'TCV', 'PRV', 'Scour', 'Isolation')},
        'valves_model_only': sum(1 for k in ('FCV', 'TCV', 'PRV') for v in by_kind[k] if not v['properties']['gis']),
        'tanks': len(tanks), 'sources': len(sources), 'pumps': len(pumps), 'wtp': len(wtp), 'scada': len(scada), 'scada_attached': sum(1 for s in scada if s['properties']['attached']),
        'total_length_m': round(sum(p['properties']['len'] or 0 for p in pipes), 1), 'total_length_geo_m': round(sum(p['properties']['len_geo'] or 0 for p in pipes), 1),
        'tank_map': tank_map, 'warnings': warn,
    }
    if cfg['key'] == 'jhansi':
        stats['blank_dma_consumers'] = sum(1 for c in consumers if c['properties']['dma'] is None)
        stats['blank_dma_by_location'] = dict(collections.Counter(c['properties'].get('dma_by_location') or 'outside' for c in consumers if c['properties']['dma'] is None))
    return out, stats, m


# ----------------------------------------------------------------------------------------------- Jhansi old -> new IDs
def jhansi_id_map(new_geo, new_model_path):
    old_geo_p, old_model_p = os.path.join(OLD_DATA, 'jhansi.json'), os.path.join(OLD_DATA, 'jhansi.model.json')
    if not os.path.exists(old_geo_p):
        return None
    old = json.load(open(old_geo_p))
    oldm = json.load(open(old_model_p)) if os.path.exists(old_model_p) else {'base': {'pressure': {}, 'flow': {}}}
    new_nodes = {f['properties']['id']: f['geometry']['coordinates'] for f in new_geo['nodes']['features']}
    new_links = set(f['properties']['id'] for f in new_geo['pipes']['features']) | set(f['properties']['id'] for f in new_geo['model_links']['features'])
    newm = json.load(open(new_model_path))
    new_mn, new_ml = set(newm.get('base', {}).get('pressure', {})), set(newm.get('base', {}).get('flow', {}))

    def metres(a, b):
        dy = (a[1] - b[1]) * 111320.0
        dx = (a[0] - b[0]) * 111320.0 * math.cos(math.radians(a[1]))
        return math.hypot(dx, dy)

    def nearest(c):
        best = min(new_nodes.items(), key=lambda kv: metres(kv[1], c))
        return best[0], round(metres(best[1], c), 1)

    old_nodes = {f['properties']['id']: f['geometry']['coordinates'] for f in old['nodes']['features']}
    old_pipes = {f['properties']['id'] for f in old['pipes']['features']}
    old_mn, old_ml = set(oldm['base']['pressure']), set(oldm['base']['flow'])
    moved = []
    for nid, c in old_nodes.items():
        if nid in new_nodes:
            d = metres(c, new_nodes[nid])
            if d > 2:
                moved.append({'id': nid, 'moved_m': round(d, 1)})
    watch = ['J-368', 'J-451', 'J-206', 'J-140', 'FCV&FM-01', 'FCV&FM-02', 'FCV&FM-03', 'OHT']
    table = []
    for wid in watch:
        row = {'old_id': wid, 'in_old_gis': wid in old_nodes or wid in old_pipes, 'in_old_model': wid in old_mn or wid in old_ml,
               'in_new': wid in new_nodes or wid in new_links, 'in_new_model': wid in new_mn or wid in new_ml}
        if wid in old_nodes:
            nn, d = nearest(old_nodes[wid])
            row['new_id'] = wid if wid in new_nodes else nn
            row['nearest_new_node'], row['distance_m'] = nn, d
            if wid in new_nodes:
                row['moved_m'] = round(metres(old_nodes[wid], new_nodes[wid]), 1)
        else:
            row['new_id'] = wid if row['in_new'] else None
        if wid.startswith('FCV'):
            vf = next((f for f in new_geo['valves']['features'] if f['properties'].get('model_id') == wid), None)
            row['new_valve_label'] = vf['properties'].get('label') if vf else None
        table.append(row)
    changed = {}
    for nid, c in old_nodes.items():
        if nid not in new_nodes:
            nn, d = nearest(c)
            changed[nid] = {'new_id': nn if d <= 5 else None, 'nearest_new_node': nn, 'distance_m': d}
    # old links (pipes, valves) that no longer exist -> nearest new link of the same type
    def utm_geom(gj):
        if gj['type'] == 'Point':
            return Point(TO_UTM.transform(*gj['coordinates']))
        return LineString([TO_UTM.transform(*c) for c in gj['coordinates']])
    new_pipe_g = {f['properties']['id']: utm_geom(f['geometry']) for f in new_geo['pipes']['features']}
    new_valve_g = {f['properties']['id']: utm_geom(f['geometry']) for f in new_geo['valves']['features']}
    changed_links = {}
    for f in old['pipes']['features'] + old['valves']['features']:
        lid = f['properties']['id']
        if lid in new_links or lid in new_valve_g or lid in new_pipe_g:
            continue
        g = utm_geom(f['geometry'])
        pool = new_valve_g if f['geometry']['type'] == 'Point' else new_pipe_g
        if f['geometry']['type'] != 'Point':
            g = g.interpolate(0.5, normalized=True)
        best = min(pool.items(), key=lambda kv: kv[1].distance(g))
        changed_links[lid] = {'new_id': best[0], 'distance_m': round(best[1].distance(g), 1), 'type': f['properties'].get('kind', 'pipe')}
    return {
        'changed_link_ids': changed_links,
        'old_source': 'src/wms/modules/ghm/data/jhansi.json + jhansi.model.json (built from Jhansi_HM_simu.inp)',
        'new_source': 'Jhansi/INP Files Jhansi/Jhansi_SourceToEnd.inp + Jhansi GIS shapefiles',
        'old_nodes': len(old_nodes), 'old_nodes_kept': sum(1 for n in old_nodes if n in new_nodes),
        'old_pipes': len(old_pipes), 'old_pipes_kept': sum(1 for p in old_pipes if p in new_links),
        'old_model_nodes': len(old_mn), 'old_model_nodes_kept': len(old_mn & new_mn),
        'old_model_links': len(old_ml), 'old_model_links_kept': len(old_ml & new_ml),
        'old_model_links_missing': sorted(old_ml - new_ml),
        'new_nodes_not_in_old': len(set(new_nodes) - set(old_nodes)), 'new_pipes_not_in_old': len({f['properties']['id'] for f in new_geo['pipes']['features']} - old_pipes),
        'nodes_moved_over_2m': moved[:50], 'nodes_moved_over_2m_count': len(moved),
        'watch_list': table, 'changed_node_ids': changed,
    }


# ----------------------------------------------------------------------------------------------- version compare
def compare_versions(cfg, src, out_dir):
    a, b = parse_inp(os.path.join(src, cfg['inp'])), parse_inp(os.path.join(src, cfg['inp_without']))
    counts = {k: {'with_10': len(a[k]), 'without_10': len(b[k])} for k in ('junctions', 'reservoirs', 'tanks', 'pipes', 'pumps', 'valves')}
    changes = []
    for pid, p in a['pipes'].items():
        q = b['pipes'].get(pid)
        if q and p['len'] is not None and q['len'] is not None:
            d = p['len'] - q['len']
            if abs(d) > 1e-6:
                changes.append((pid, q['len'], p['len'], d))
    changes.sort(key=lambda x: -abs(x[3]))
    res = {'with_10_inp': os.path.basename(cfg['inp']), 'without_10_inp': os.path.basename(cfg['inp_without']), 'element_counts': counts,
           'total_length_m': {'with_10': round(sum(p['len'] for p in a['pipes'].values()), 1), 'without_10': round(sum(p['len'] for p in b['pipes'].values()), 1)},
           'pipes_length_changed': len(changes), 'pipes_diameter_changed': sum(1 for pid, p in a['pipes'].items() if b['pipes'].get(pid) and b['pipes'][pid]['dia'] != p['dia']),
           'top20_length_change': [{'pipe': pid, 'without_10_m': round(lo, 2), 'with_10_m': round(hi, 2), 'delta_m': round(d, 2), 'ratio': round(hi / lo, 4) if lo else None} for pid, lo, hi, d in changes[:20]]}
    ma = json.load(open(os.path.join(out_dir, cfg['key'] + '.model.json')))
    mb = json.load(open(os.path.join(out_dir, cfg['key'] + '.without10.model.json')))
    if ma.get('ok') and mb.get('ok'):
        J = [j for j in ma['junctions'] if j in mb['base']['pressure'] and not re.fullmatch(r'\d+-[AB]', j)]  # skip pump / valve end nodes
        diffs = sorted(((j, ma['base']['pressure'][j] - mb['base']['pressure'][j]) for j in J), key=lambda x: -abs(x[1]))
        vals = [d for _, d in diffs]
        res['pressure_diff_base_m'] = {'definition': 'with_10 minus without_10, steady state at average demand, all junctions', 'n': len(vals),
                                       'min': round(min(vals), 2), 'mean': round(sum(vals) / len(vals), 3), 'max': round(max(vals), 2), 'mean_abs': round(sum(abs(v) for v in vals) / len(vals), 3),
                                       'top10': [{'node': j, 'with_10_m': ma['base']['pressure'][j], 'without_10_m': mb['base']['pressure'][j], 'diff_m': round(d, 2)} for j, d in diffs[:10]]}
        ed = []
        for j in J:
            sa, sb = ma['eps']['pressure'].get(j), mb['eps']['pressure'].get(j)
            if sa and sb:
                hd = [x - y for x, y in zip(sa, sb)]
                k = max(range(len(hd)), key=lambda i: abs(hd[i]))
                ed.append((j, hd[k], ma['eps']['times'][k]))
        ed.sort(key=lambda x: -abs(x[1]))
        ev = [d for _, d, _ in ed]
        res['pressure_diff_eps_m'] = {'definition': 'per junction, the largest |with_10 - without_10| over the 24 hourly EPS values (signed)', 'n': len(ev),
                                      'min': round(min(ev), 2), 'mean': round(sum(ev) / len(ev), 3), 'max': round(max(ev), 2),
                                      'top10': [{'node': j, 'diff_m': round(d, 2), 'hour': h} for j, d, h in ed[:10]]}
    else:
        res['pressure_diff_base_m'] = None
        res['pressure_note'] = 'One of the two runs did not solve: %s / %s' % (ma.get('error'), mb.get('error'))
    return res


# ----------------------------------------------------------------------------------------------- fields.ts
LAYER_FIELDS = [
    # (layer, field, label, unit, type, description, source key in cfg['fields'][src_layer] or literal)
    ('pipes', 'id', 'Pipe ID', None, 'string', 'Pipe label; same ID in the GIS and the EPANET model.', ('pipe', 'id')),
    ('pipes', 'from', 'From node', None, 'string', 'Start node (from the approved .inp).', ('pipe', 'start')),
    ('pipes', 'to', 'To node', None, 'string', 'End node (from the approved .inp).', ('pipe', 'stop')),
    ('pipes', 'dia', 'Diameter', 'mm', 'number', 'Internal diameter used in the model.', ('pipe', 'dia')),
    ('pipes', 'mat', 'Material', None, 'string', 'Pipe material as delivered (e.g. DI, HDPE, DI K7).', ('pipe', 'mat')),
    ('pipes', 'len', 'Length (model)', 'm', 'number', 'Hydraulic length from the approved .inp (with 10 % length where two versions exist).', '.inp [PIPES] Length'),
    ('pipes', 'len_gis', 'Length (GIS attribute)', 'm', 'number', 'LENGTH attribute of the GIS pipe.', ('pipe', 'len')),
    ('pipes', 'len_user', 'User length', 'm', 'number', 'User-entered length (10 % uplift lives here in Lakhimpur / Farrukhabad).', ('pipe', 'user_len')),
    ('pipes', 'len_geo', 'Length (drawn)', 'm', 'number', 'Length of the drawn geometry in UTM 44N.', 'geometry'),
    ('pipes', 'rough', 'Hazen-Williams C', None, 'number', 'Roughness used in the model.', ('pipe', 'rough')),
    ('pipes', 'road', 'Road type', None, 'string', 'Road surface over the pipe. In Jhansi this is the field named SUB_DMA (mis-named in the delivery).', ('pipe', 'road')),
    ('pipes', 'dma', 'DMA', None, 'string', 'DMA normalised to DMA-01; feeders are null (raw in dma_raw). Jhansi stores the DMA in field OD.', ('pipe', 'dma')),
    ('pipes', 'sub', 'Sub-DMA', None, 'string', 'Sub-DMA normalised to 1A (raw in sub_raw). Jhansi: field SUB-DMA (with hyphen).', ('pipe', 'sub')),
    ('nodes', 'id', 'Node ID', None, 'string', 'Junction / tank / reservoir ID as in the .inp.', ('junction', 'id')),
    ('nodes', 'kind', 'Kind', None, 'enum', 'junction | tank | reservoir.', '.inp section'),
    ('nodes', 'elev', 'Elevation', 'm', 'number', 'Ground / bottom elevation (reservoirs: head).', ('junction', 'elev')),
    ('nodes', 'demand', 'Base demand', 'L/s', 'number', 'Sum of [DEMANDS] base demands in the .inp.', ('junction', 'demand')),
    ('nodes', 'dma', 'DMA', None, 'string', 'Attribute, else the DMA of the connected pipes, else the polygon the node falls in (see dma_src).', ('junction', 'dma')),
    ('nodes', 'sub', 'Sub-DMA', None, 'string', 'Sub-DMA, 1A style.', ('junction', 'sub')),
    ('consumers', 'id', 'Service point', None, 'string', 'Sequential ID C-000001 (consumer numbers are not carried).', 'generated'),
    ('consumers', 'pipe', 'Linked pipe', None, 'string', 'Associated pipe label from the GIS.', ('consumer', 'pipe')),
    ('consumers', 'base', 'Base flow', 'L/s', 'number', 'BASEFLOW of the connection.', ('consumer', 'base')),
    ('consumers', 'dma', 'DMA', None, 'string', 'DMA attribute (Etawah: DMA of the linked pipe). Null when blank; see dma_by_location.', ('consumer', 'dma')),
    ('consumers', 'sub', 'Sub-DMA', None, 'string', 'Sub-DMA attribute (Jhansi: sub-DMA of the linked pipe).', ('consumer', 'sub')),
    ('consumers', 'dma_by_location', 'DMA by location', None, 'string', 'Only when dma is null (Jhansi 759 blanks): DMA polygon the point falls in.', 'polygon'),
    ('consumers', 'dist', 'Distance to pipe', 'm', 'number', 'Distance from the point to the linked pipe geometry.', 'geometry'),
    ('valves', 'id', 'Valve ID', None, 'string', 'Model valve ID for FCV / TCV / PRV (spaces removed), GIS label for isolation and scour valves.', ('iso', 'id')),
    ('valves', 'kind', 'Kind', None, 'enum', 'FCV | TCV | PRV | Isolation | Scour.', 'layer'),
    ('valves', 'label', 'GIS label', None, 'string', 'Label as written in the GIS (e.g. "FCV & FM-01").', ('fcv', 'id')),
    ('valves', 'pipe', 'On pipe', None, 'string', 'Pipe the isolation valve sits on.', ('iso', 'pipe')),
    ('valves', 'operable', 'Operable', None, 'boolean', 'Isolation valve can be operated.', ('iso', 'operable')),
    ('valves', 'dia', 'Diameter', 'mm', 'number', 'Valve diameter.', ('iso', 'dia')),
    ('valves', 'setting', 'Setting', None, 'number', 'Initial setting in the .inp (FCV L/s, PRV m, TCV loss coefficient).', '.inp [VALVES] Setting'),
    ('tanks', 'id', 'Tank ID', None, 'string', 'Tank ID in the .inp (GIS label in label).', ('tank', 'id')),
    ('tanks', 'elev', 'Bottom elevation', 'm', 'number', 'Tank bottom elevation.', '.inp [TANKS] Elevation'),
    ('tanks', 'max_level', 'Max level', 'm', 'number', 'Maximum water level above the bottom.', '.inp [TANKS] MaxLevel'),
    ('tanks', 'dia', 'Diameter', 'm', 'number', 'Tank diameter.', '.inp [TANKS] Diameter'),
    ('dmas', 'label', 'DMA', None, 'string', 'DMA-01 for DMA polygons, Sub-DMA01A for sub-DMA polygons (legacy label), town boundary label.', 'polygon'),
    ('sub_dmas', 'label', 'Sub-DMA', None, 'string', 'Sub-DMA code, 1A style; raw value in raw.', 'polygon'),
    ('scada', 'LABEL', 'SCADA tag', None, 'string', 'Instrument label; prefix code AZP / CPP / EMF / PT.', ('scada', 'id')),
    ('scada', 'ELMTYPE', 'Attached element type', None, 'string', 'Junction / Pipe / <None> (not attached).', ('scada', 'elmtype')),
    ('scada', 'element', 'Attached element', None, 'string', 'Label of the junction or pipe the instrument is attached to.', ('scada', 'element')),
]


def write_fields_ts(out_dir):
    by_layer = collections.OrderedDict()
    for layer, field, label, unit, typ, desc, srcref in LAYER_FIELDS:
        sbu = {}
        for cfg in ULBS:
            if isinstance(srcref, tuple):
                lay, k = srcref
                if field == 'label' and layer == 'valves':
                    sbu[cfg['key']] = cfg['fields'].get('fcv', {}).get('id') or ''
                    continue
                sbu[cfg['key']] = cfg['fields'].get(lay, {}).get(k) or ''
            else:
                sbu[cfg['key']] = srcref
        by_layer.setdefault(layer, []).append(dict(field=field, label=label, unit=unit, type=typ, description=desc, source_field_by_ulb=sbu))
    lines = ['// GENERATED by scripts/v13/build-gis.py - draft field dictionary for the v1.3 GIS layers.',
             '// source_field_by_ulb gives the raw delivered field name per ULB ("" = not delivered for that ULB).',
             '// Jhansi quirks: Pipe.OD holds the DMA, Pipe.SUB_DMA holds the ROAD TYPE, Pipe.SUB-DMA holds the sub-DMA.',
             "export type GisLayer = %s" % ' | '.join("'%s'" % k for k in by_layer),
             "export type UlbKey = %s" % ' | '.join("'%s'" % c['key'] for c in ULBS),
             'export interface GisField { field: string; label: string; unit?: string; type: string; description: string; source_field_by_ulb: Record<UlbKey, string> }',
             'export const GIS_FIELDS: Record<GisLayer, GisField[]> = {']
    for layer, fields in by_layer.items():
        lines.append('  %s: [' % layer)
        for f in fields:
            d = {k: v for k, v in f.items() if not (k == 'unit' and v is None)}
            lines.append('    ' + json.dumps(d, ensure_ascii=False) + ',')
        lines.append('  ],')
    lines.append('}')
    open(os.path.join(out_dir, 'fields.ts'), 'w').write('\n'.join(lines) + '\n')


# ----------------------------------------------------------------------------------------------- main
def run_models(jobs, out_dir):
    jp = os.path.join(out_dir, '.jobs.json')
    json.dump(jobs, open(jp, 'w'))
    res = subprocess.run(['node', os.path.join(HERE, 'run-models.mjs'), jp], cwd=REPO, capture_output=True, text=True)
    os.remove(jp)
    if res.returncode != 0:
        sys.exit('run-models.mjs failed:\n' + res.stderr)
    return {s['name']: s for s in json.loads(res.stdout)}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--src', default=DEFAULT_SRC)
    ap.add_argument('--out', default=DEFAULT_OUT)
    a = ap.parse_args()
    src, out_dir = a.src, a.out
    os.makedirs(out_dir, exist_ok=True)
    notes, stats_all, geos = [], {}, {}
    for cfg in ULBS:
        geo, st, _ = build_ulb(cfg, src, notes)
        geos[cfg['key']] = geo
        stats_all[cfg['key']] = st
        json.dump(geo, open(os.path.join(out_dir, cfg['key'] + '.json'), 'w'), separators=(',', ':'), ensure_ascii=False)
        print(cfg['key'], 'pipes', st['pipes'], 'nodes', st['nodes'], 'consumers', st['consumers'], file=sys.stderr)

    jobs = []
    for cfg in ULBS:
        jobs.append({'name': cfg['key'], 'inp': os.path.join(src, cfg['inp']), 'out': os.path.join(out_dir, cfg['key'] + '.model.json')})
        if cfg.get('inp_without'):
            jobs.append({'name': cfg['key'] + '.without10', 'inp': os.path.join(src, cfg['inp_without']), 'out': os.path.join(out_dir, cfg['key'] + '.without10.model.json')})
    runs = run_models(jobs, out_dir)

    # index.json (same list schema as today + inp, variants, source)
    index = []
    for cfg in ULBS:
        k, st, r = cfg['key'], stats_all[cfg['key']], runs[cfg['key']]
        variants = [{'key': k, 'label': 'Approved with 10 % length' if cfg.get('inp_without') else 'Delivered model', 'inp': os.path.basename(cfg['inp']), 'model_file': k + '.model.json',
                     'ok': r['ok'], 'note': r.get('error') or 'Solved', 'pipes': st['pipes'], 'total_length_m': st['total_length_m'], 'p_min': r.get('p_min'), 'p_max': r.get('p_max'), 'approved': True}]
        if cfg.get('inp_without'):
            rw = runs[k + '.without10']
            mw = parse_inp(os.path.join(src, cfg['inp_without']))
            variants.append({'key': k + '.without10', 'label': 'Without 10 % length', 'inp': os.path.basename(cfg['inp_without']), 'model_file': k + '.without10.model.json',
                             'ok': rw['ok'], 'note': rw.get('error') or 'Solved', 'pipes': len(mw['pipes']), 'total_length_m': round(sum(p['len'] for p in mw['pipes'].values()), 1),
                             'p_min': rw.get('p_min'), 'p_max': rw.get('p_max'), 'approved': False})
        note = ('Solved: 24 h EPS with the delivered patterns; base = average demand, peak = demand x 2.5' if r['ok'] else 'Did not solve: ' + str(r.get('error')))
        if r.get('engine_warnings'):
            note += '. EPANET warning: ' + '; '.join(w.split(' (x')[0].replace('W5 WARNING: ', '') for w in r['engine_warnings'])
        index.append({'key': k, 'ulb_id': cfg['ulb_id'], 'name': cfg['name'], 'nodes': st['nodes'], 'pipes': st['pipes'], 'consumers': st['consumers'], 'model': bool(r['ok']),
                      'model_note': note, 'p_min': r.get('p_min'), 'p_max': r.get('p_max'), 'inp': os.path.basename(cfg['inp']), 'source': SOURCE_NOTE, 'variants': variants})
    json.dump(index, open(os.path.join(out_dir, 'index.json'), 'w'), indent=1, ensure_ascii=False)

    compare = {'source': SOURCE_NOTE, 'ulbs': {cfg['key']: compare_versions(cfg, src, out_dir) for cfg in ULBS if cfg.get('inp_without')}}
    json.dump(compare, open(os.path.join(out_dir, 'version-compare.json'), 'w'), indent=1)

    idmap = jhansi_id_map(geos['jhansi'], os.path.join(out_dir, 'jhansi.model.json'))
    if idmap:
        json.dump(idmap, open(os.path.join(out_dir, 'jhansi-id-map.json'), 'w'), indent=1)
    write_fields_ts(out_dir)
    json.dump({'stats': stats_all, 'runs': runs}, open(os.path.join(out_dir, '.build-stats.json'), 'w'), indent=1)
    write_notes(out_dir, stats_all, runs, idmap, compare)


NOTES_HEAD = '''# v1.3 GIS build notes

Staging output of `scripts/v13/build-gis.py` (+ `scripts/v13/run-models.mjs`). Copy into `src/wms/modules/ghm/data/` when the test run is done.

## Inputs and choices

- Source: WMS folder 9 (read-only). Where two versions exist (Lakhimpur, Farrukhabad, Etawah) the GIS and the main model are the
  approved "with 10 % length" version (V13-Q5); the "without" .inp is run as a variant (`<ulb>.without10.model.json`).
- Etawah: `Etawah_ULB_10.inp` is byte-identical to the without-10 % file and is not used; with = `Output with 10 %/Etawah_ULB_with10%.inp`.
- Jhansi model: `Jhansi_SourceToEnd.inp` (WTP -> CWR (model T-2) -> OHT -> DMA-01..03), replacing Jhansi_HM_simu.inp.
- Geometry: EPSG:32644 -> EPSG:4326 with pyproj, lines/polygons simplified 0.5 m in metres first, 6 decimals.
- Pipe `len` = .inp length (hydraulic, with the uplift); `len_gis` = GIS LENGTH; `len_geo` = drawn length.
- Pipe topology, diameter, roughness, node elevation and demand come from the .inp; material, road, DMA, sub-DMA from the GIS.
- Nodes = every model node (junctions incl. model-only valve/pump end nodes, tanks, reservoirs). Model-only nodes use .inp coordinates (`gis:false`).
- Polygons: Jhansi DMAs = union of sub-DMA polygons; Bareilly / Lakhimpur DMA and sub-DMA polygons from the boundary folder (named by
  file name); Farrukhabad sub-DMAs 1A-1D = GIS "SUB DMA BOUNDARY" rings SDMA1A-1D (identical to boundary-folder "DMA-1..4", consumer
  cross-tab 366/569/379/515 confirms), DMA-01 = their union; Etawah DMA polygons from Etawah_DMA_Boundary (no sub-DMAs).
- Consumers: sequential `C-000001` ids; consumer numbers, names, addresses and phones are not read. Etawah DMA = DMA of the linked
  pipe (no field); Jhansi sub-DMA = sub-DMA of the linked pipe (no field); Jhansi blank DMA kept null + `dma_by_location`.
- Models: base = steady state with every demand pattern set to 1.0; peak = demand x 2.5 (same meaning as the old file);
  eps = the file's own 24 h / 1 h patterns, hourly values 0..23 h. Tank level in eps = head - bottom elevation.
- Not in the data, so not in the output: cover depth, installation year, pipe condition, valve turns / direction, meter make.
  WTP point exists only for Jhansi (Babina_WTP-1); other ULBs are fed by tubewells (layer `sources`).

## Schema differences vs today's src/wms/modules/ghm/data files

- `<ulb>.json`: all old keys kept with the old property names. Extra keys: bbox_all (incl. transmission mains; `bbox` = DMA network), sub_dmas, dma_polygons, boundary, scada, wtp, sources,
  pumps, model_links, valves_fcv / valves_tcv / valves_prv / valves_scv / valves_iso. Extra properties: pipes (len_gis, len_user,
  dma_raw, sub_raw, gis), nodes (dma_src, gis, label), valves (label, model_id, match, dia, gis), consumers (dma_src, dma_by_location).
- Values that changed form: `sub` is now "1A" (was "SUB-01A"); feeder pipes have dma null (was "FEEDER"); consumer ids are
  C-000001 (were consumer numbers); `nodes` now includes reservoirs (kind "reservoir") and model-only nodes; `dmas` keeps the
  legacy labels ("DMA-01", "Sub-DMA01A", "<Town>-Bound") so GisMap's area picker still works, plus `level` / `code` / `raw`.
- `<ulb>.model.json`: base / peak {pressure, flow, velocity} as before, plus ok, error, warnings, engine_warnings, junctions,
  p_min, p_max and eps {times, pressure, flow, tank_level}. Written for every model (ok:false files keep error and no results).
- `index.json`: same list; extra per-ULB keys inp, source, variants[].
'''


def write_notes(out_dir, stats, runs, idmap, compare):
    p = os.path.join(out_dir, 'BUILD_NOTES.md')
    head = NOTES_HEAD
    L = ['', '## Build results', '', '_Regenerated by `python -I scripts/v13/build-gis.py` (this section only)._', '', '### Files', '', '| File | Bytes |', '|---|---|']
    tot = 0
    for f in sorted(os.listdir(out_dir)):
        if f.startswith('.') or f == 'BUILD_NOTES.md':
            continue
        s = os.path.getsize(os.path.join(out_dir, f))
        tot += s
        L.append('| %s | %s |' % (f, format(s, ',')))
    L += ['| **total (excl. notes)** | **%s** |' % format(tot, ','), '', '### Counts per ULB', '',
          '| ULB | pipes | nodes (model) | GIS junctions | consumers | DMAs | sub-DMAs | FCV | TCV | PRV | SCV | Isolation | tanks | sources | pumps | SCADA (attached) | length m (model) |', '|' + '---|' * 17]
    for k, s in stats.items():
        v = s['valves']
        L.append('| %s | %d | %d | %d | %d | %d | %d | %d | %d | %d | %d | %d | %d | %d | %d | %d (%d) | %s |' % (k, s['pipes'], s['nodes'], s['junctions_gis'], s['consumers'], s['dmas'], s['sub_dmas'], v['FCV'], v['TCV'], v['PRV'], v['Scour'], v['Isolation'], s['tanks'], s['sources'], s['pumps'], s['scada'], s['scada_attached'], format(s['total_length_m'], ',')))
    L += ['', 'FCV/TCV/PRV counts include model-only valves (pump-discharge FCVs without a GIS point; `gis:false`). Consumers by DMA:', '']
    for k, s in stats.items():
        L.append('- %s: %s; links guessed by nearest pipe: %d%s' % (k, ', '.join('%s %d' % kv for kv in sorted(s['consumers_by_dma'].items())), s['consumers_guessed_link'],
                                                               ('; blank-DMA by location: %s' % s['blank_dma_by_location']) if 'blank_dma_by_location' in s else ''))
    L += ['', '### Model runs (epanet-js 0.9.0 / EPANET 2.2)', '', '| Model | ok | p_min m | p_max m | peak p_min | EPS p_min..max | junctions < 21 m (base) | hours | engine warnings |', '|---|---|---|---|---|---|---|---|---|']
    for n, r in runs.items():
        L.append('| %s | %s | %s | %s | %s | %s..%s | %s | %s | %s |' % (n, r['ok'], r.get('p_min'), r.get('p_max'), r.get('peak_p_min'), r.get('eps_p_min'), r.get('eps_p_max'), r.get('below_21m_base'), r.get('hours'), '; '.join(r.get('engine_warnings') or []) or (r.get('error') or '-')))
    L += ['', 'p_min / p_max are over junctions that are not pump or valve end nodes (those model-only nodes sit at 0-3 m).', '']
    if idmap:
        L += ['### Jhansi: old (Jhansi_HM_simu.inp) vs new (Jhansi_SourceToEnd.inp) IDs', '',
              '- GIS nodes kept: %d of %d; pipes kept: %d of %d' % (idmap['old_nodes_kept'], idmap['old_nodes'], idmap['old_pipes_kept'], idmap['old_pipes']),
              '- model nodes kept: %d of %d; model links kept: %d of %d (missing: %s)' % (idmap['old_model_nodes_kept'], idmap['old_model_nodes'], idmap['old_model_links_kept'], idmap['old_model_links'], ', '.join(idmap['old_model_links_missing'][:20]) or 'none'),
              '- nodes whose position moved > 2 m: %d' % idmap['nodes_moved_over_2m_count'], '',
              '| old ID | in old GIS / model | in new | new ID | note |', '|---|---|---|---|---|']
        for r in idmap['watch_list']:
            note = ('moved %.1f m' % r['moved_m']) if r.get('moved_m') is not None else ('nearest new node %s at %s m' % (r.get('nearest_new_node'), r.get('distance_m')) if r.get('nearest_new_node') else '')
            if r.get('new_valve_label'):
                note = 'GIS label "%s"' % r['new_valve_label']
            L.append('| %s | %s / %s | %s | %s | %s |' % (r['old_id'], r['in_old_gis'], r['in_old_model'], r['in_new'], r['new_id'], note))
        if idmap['changed_link_ids']:
            L += ['', 'Old link IDs not in the new model -> nearest new link: ' + '; '.join('%s -> %s (%s m)' % (k, v['new_id'], v['distance_m']) for k, v in idmap['changed_link_ids'].items())]
        if idmap['changed_node_ids']:
            L += ['', 'Old node IDs not in the new model (first 30; full list in jhansi-id-map.json):', '']
            for k, v in list(idmap['changed_node_ids'].items())[:30]:
                L.append('- %s -> %s (nearest %s, %s m)' % (k, v['new_id'], v['nearest_new_node'], v['distance_m']))
    L += ['', '### Version compare (with vs without 10 % length)', '']
    for k, c in compare['ulbs'].items():
        pd = c.get('pressure_diff_base_m') or {}
        L.append('- %s: length %s -> %s m, %d pipes changed; base pressure diff min/mean/max %s / %s / %s m' % (k, c['total_length_m']['without_10'], c['total_length_m']['with_10'], c['pipes_length_changed'], pd.get('min'), pd.get('mean'), pd.get('max')))
    L += ['', '### Warnings from the build', '']
    for k, s in stats.items():
        for w in s['warnings']:
            L.append('- %s: %s' % (k, w))
        if s['tank_map']:
            L.append('- %s: model tank -> GIS tank label: %s' % (k, s['tank_map']))
    open(p, 'w').write(head + '\n'.join(L) + '\n')


if __name__ == '__main__':
    main()
