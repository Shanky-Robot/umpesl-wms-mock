"""BA prompt v1.3 §3: compact the delivered tag lists (docs/v13/data/tags.json, from scripts/v13/read-tags.py) into
mock/data/tag-list.json for the master register. Engineering data only (tag, type, unit, range, site, DMA, PLC)."""
import json, pathlib, re
ROOT = pathlib.Path(__file__).resolve().parents[2]
src = json.loads((ROOT / 'docs/v13/data/tags.json').read_text())
ULB = {'Jhansi': 'ulb_jhs', 'Bareilly': 'ulb_brl', 'Lakhimpur': 'ulb_lkp', 'Farrukhabad': 'ulb_fkb', 'Etawah': 'ulb_etw'}
def sub_code(sub):
    m = re.match(r'(\d+)\s*([A-Za-z]*)', str(sub or ''))
    return f"{int(m[1])}{m[2].upper()}" if m else None
out = []
for name, u in src['ulbs'].items():
    for r in u['tags']:
        tag = (r.get('tag_id') or '').strip()
        if not tag: continue
        dma = r.get('dma'); sub = r.get('sub_dma')
        out.append({'ulb_id': ULB[name], 'tag': re.sub(r'\s+', ' ', tag), 'desc': r.get('description') or '', 'purpose': r.get('purpose') or '',
                    'unit': r.get('unit') or '', 'unit_assumed': r.get('unit_source') == 'assumed', 'range': r.get('range') or '',
                    'signals': '/'.join(r.get('signal_types') or []), 'site': r.get('site') or '', 'site_type': r.get('site_type') or '',
                    'dma': f"DMA-{int(dma):02d}" if dma and str(dma).isdigit() else None, 'sub': sub_code(sub),
                    'plc': r.get('plc_rtu') or '', 'sheet': r.get('sheet') or '', 'row': r.get('row')})
(ROOT / 'mock/data/tag-list.json').write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')))
by = {}
for r in out: by[r['ulb_id']] = by.get(r['ulb_id'], 0) + 1
print(len(out), by)
