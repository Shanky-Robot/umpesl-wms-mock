"""BA prompt v1.3 §3 (D-50): move every seed / page reference from the invented DMAs of v1.0–v1.2 onto the real DMAs
read from the GIS (docs/v13/GIS_DATA_FINDINGS.md). Run once; idempotent. Old Jhansi DMA-04…15 fold onto DMA-01/02
(DMA-03 keeps the burst story); locality names are removed from DMA labels (codes only, V13-Q6)."""
import re, sys, pathlib
ROOT = pathlib.Path(__file__).resolve().parents[2]
REAL = {'jhs': 3, 'brl': 2, 'lkp': 2, 'fkb': 1, 'etw': 4}
JHS = {4: 1, 5: 2, 6: 1, 7: 2, 8: 1, 9: 1, 10: 2, 11: 1, 12: 2, 13: 2, 14: 1, 15: 2}
def new(ulb, n):
    if n <= REAL[ulb]: return n
    return JHS[n] if ulb == 'jhs' else ((n - 1) % REAL[ulb]) + 1
LOC = r'(?:Lahargird|Civil Lines|Sipri Bazar|Nai Basti|Sadar Bazar|Prem Nagar|Nandanpura|Pichhore|Gwalior Road|Medical College|Babina Road|Rani Mahal|Talpura|Barua Sagar Road|Kanpur Road)'
FILES = [p for d in ['mock', 'src/wms', 'tests/scripts'] for p in (ROOT / d).rglob('*') if p.suffix in ('.ts', '.tsx', '.cjs') and 'generated' not in p.parts and 'ghm' not in p.parts]
changed = 0
for p in FILES:
    s = o = p.read_text()
    s = re.sub(r"dma_(jhs|brl|lkp|fkb|etw)_(\d\d)", lambda m: f"dma_{m[1]}_{new(m[1], int(m[2])):02d}", s)
    # Jhansi text codes: "DMA-07" in Jhansi-only files (site, alarm, rule labels) – only where the file is about Jhansi.
    if 'jhs' in s or 'Jhansi' in s:
        s = re.sub(r"\bDMA-(0[4-9]|1[0-5])\b", lambda m: f"DMA-{JHS[int(m[1])]:02d}", s)
        s = re.sub(r"\bSDMA-(0[4-9]|1[0-5])([A-C])\b", lambda m: f"SDMA-{JHS[int(m[1])]:02d}{m[2]}", s)
        s = re.sub(r"JHS/(0[4-9]|1[0-5])/", lambda m: f"JHS/{JHS[int(m[1])]:02d}/", s)
    s = re.sub(r"(DMA-\d\d) " + LOC + r"\b", r"\1", s)            # DMA labels: code only
    s = re.sub(r"'dma_jhs_' \+ String\(1 \+ \(i \* (\d+)\) % 15\)", r"'dma_jhs_' + String(1 + (i * \1) % 3)", s)
    if s != o: p.write_text(s); changed += 1; print('remapped', p.relative_to(ROOT))
print(changed, 'files')
