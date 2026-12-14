"""BA prompt v1.5: read the Figma PDF exports in inputs/figma/ (git-ignored, internal).
Writes inputs/figma/out/p<NNN>.png (screens at 2x) and p<NNN>.json (text runs: text, font, size, colour, box).
Dev tool only (PyMuPDF, AGPL, not shipped). Usage: python -I scripts/v15/read-figma-pdf.py "inputs/figma/WMS (Copy) (1).pdf"
"""
import sys, json, os, fitz
src = sys.argv[1]; out = os.path.join(os.path.dirname(src), 'out', os.path.splitext(os.path.basename(src))[0].replace(' ', '_'))
os.makedirs(out, exist_ok=True)
d = fitz.open(src); index = []
for i, p in enumerate(d):
    w, h = round(p.rect.width), round(p.rect.height)
    runs = []
    for b in p.get_text('dict')['blocks']:
        for l in b.get('lines', []):
            for s in l['spans']:
                if s['text'].strip():
                    runs.append({'t': s['text'], 'f': s['font'], 's': round(s['size'], 1), 'c': '#%06x' % s['color'], 'b': [round(v) for v in s['bbox']]})
    first = ' / '.join(r['t'] for r in runs[:4])[:120]
    index.append({'page': i, 'w': w, 'h': h, 'head': first})
    if w >= 1000 and h >= 700 and w <= 1400:  # screens only
        p.get_pixmap(matrix=fitz.Matrix(1, 1)).save(f'{out}/p{i:03d}.png')
        json.dump({'page': i, 'w': w, 'h': h, 'runs': runs}, open(f'{out}/p{i:03d}.json', 'w'), ensure_ascii=False)
    elif w < 1000:
        json.dump({'page': i, 'w': w, 'h': h, 'runs': runs}, open(f'{out}/p{i:03d}.json', 'w'), ensure_ascii=False)
json.dump(index, open(f'{out}/index.json', 'w'), ensure_ascii=False, indent=0)
print(out, d.page_count)
