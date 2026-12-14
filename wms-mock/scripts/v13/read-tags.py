"""read-tags.py - every tag row from the real UMPESL tag / IO lists.

Run:  <venv>/bin/python -I scripts/v13/read-tags.py
Writes docs/v13/data/tags.json

Sources (read-only):
  8. Tag List .../Jhansi Tag List InputOutput List.xlsx      (Jhansi WTP + distribution)
  8. Tag List .../Farrukhabad_ETAWAH_Bareilly_Lakhimpur_Tag List.xlsx
  5. P&IDs .../InputOutput List Jhansi.xlsx is cell-for-cell the same as the
     Jhansi tag list (checked here) and is not counted twice.
Header names are kept as found; column_map records which found header fed
which output field, per sheet.
"""
import json
import os
import re
from collections import OrderedDict

import openpyxl

BASE = "/Users/shanky/Documents/UMPESL/WMS/01. UMPESL Data"
JHANSI_TAGS = os.path.join(BASE, "8. Tag List and API Document and MQTT Document", "Jhansi Tag List InputOutput List.xlsx")
JHANSI_IO = os.path.join(BASE, "5. P&IDs of NRW Project", "InputOutput List Jhansi.xlsx")
MULTI = os.path.join(BASE, "8. Tag List and API Document and MQTT Document", "Farrukhabad_ETAWAH_Bareilly_Lakhimpur_Tag List.xlsx")
REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = os.path.join(REPO, "docs", "v13", "data", "tags.json")

SHEET_ULB = {"Bareilly ": "Bareilly", "Lakhimpur": "Lakhimpur", "Farrukhabad_": "Farrukhabad", "ETAWAH ": "Etawah"}
SIGNALS = ["DI", "DO", "AI", "AO"]
SKIP_WORDS = ("total", "spare", "selected", "grand total", "rtu/ plc selection", "note")

# found header (normalised) -> output field
HEADER_FIELDS = [
    (r"^tag ?number$|^tag\. ?no\.?$|^valve / instrument tag no$", "tag_id"),
    (r"^name of instrument / equipment$", "description"),
    (r"^type of valve / instrument$", "description"),
    (r"^type of instrument$", "instrument_type"),
    (r"^description$", "purpose"),
    (r"^location/purpose$", "description"),
    (r"^filter bed no \d+$", "location"),
    (r"^location$", "location"),
    (r"^range$", "range"),
    (r"^signal ?o ?/ ?p$", "signal_output"),
    (r"^signal to equipment$", "plc_rtu"),
    (r"^to$", "plc_rtu"),
    (r"^from$", "from"),
    (r"^qty$", "qty"),
    (r"^sample data$", "sample_data"),
    (r"^data type$", "data_type"),
    (r"^remark$", "remark"),
    (r"^s\.? ?no\.?$|^sr\.? ?no\.?$", "serial"),
]
UNIT_PATTERNS = [
    (r"\bbar\b", "bar"), (r"\bppm\b", "ppm"), (r"\bntu\b", "NTU"), (r"\blph\b", "L/h"),
    (r"\bpsi\b", "psi"), (r"^\s*0\s*-\s*14\s*$", "pH"), (r"\d\s*m\s*$", "m"),
]


def norm(value):
    return re.sub(r"\s+", " ", str(value)).strip().lower() if value is not None else ""


def clean(value):
    if value is None:
        return None
    text = re.sub(r"\s+", " ", str(value)).strip()
    return text or None


def unit_from_range(value):
    if not value:
        return None
    for pattern, unit in UNIT_PATTERNS:
        if re.search(pattern, value, re.I):
            return unit
    return None


def unit_from_tag(tag, description):
    prefix = re.sub(r"[^A-Z]", "", (tag or "").upper().replace("EX.", ""))
    text = (description or "").lower()
    if "FIT" in prefix or "flow" in text and "transmitter" in text:
        return "m3/h (not stated in source)"
    return None


def tag_pattern(tag):
    pattern = re.sub(r"\d", "9", tag)
    return re.sub(r"9+", lambda m: "9" * len(m.group(0)), pattern)


def parse_dma(*texts):
    dma = sub = point = None
    for text in texts:
        if not text:
            continue
        match = re.search(r"sub[ -]?dma\s*-?\s*(\d+)\s*([A-Z])\b", text, re.I)
        if match and not sub:
            dma, sub = match.group(1), match.group(1) + match.group(2).upper()
        match = re.search(r"\bdma\s*-?\s*(\d+)\s*[-,]\s*(cpp|azp)", text, re.I)
        if match:
            dma, point = match.group(1), match.group(2).upper()
        match = re.search(r"(?<!sub-)(?<!sub )\bdma\s*-?\s*(\d+)\b", text, re.I)
        if match and not dma:
            dma = match.group(1)
    return dma, sub, point


def site_of(ulb, sheet_area, section, location, purpose, dma, sub, point, tag):
    """Return (site name, site type). Location text is kept separately as found."""
    loc = (location or section or "").strip()
    low = loc.lower()
    if sheet_area:
        return sheet_area, "wtp"
    if tag == "BPS":
        return "BPS (booster pumping station)", "booster"
    if point:
        return f"DMA-{dma} {point}", point.lower()
    if sub:
        return f"Sub-DMA {sub} inlet chamber", "subdma_inlet"
    if re.match(r"^dma\s*-?\s*\d+$", low):
        return f"DMA-{dma} inlet chamber", "dma_inlet"
    if "tubewell" in low:
        match = re.search(r"tubewell\s*-?\s*(\d+)", low)
        number = match.group(1) if match else "?"
        existing = "(ex)" in low or "ex." in (section or "").lower()
        return f"Tubewell-{number}" + (" (EX)" if existing else ""), "tubewell"
    if "cwr" in low:
        return "CWR Campus", "cwr"
    if "oht" in low:
        text = (purpose or "").lower()
        if dma and re.search(r"inlet of dma|in dma|at dma|dma \d", text):
            return f"DMA-{dma} inlet chamber (at OHT Campus)", "dma_inlet"
        return "OHT Campus", "oht"
    if "as per hydraulic" in low:
        return f"DMA-{dma} {point or 'field point'}", (point or "field").lower()
    return loc or "unassigned", "other"


def read_sheet(path, sheet, ulb, wtp):
    rows = list(sheet.iter_rows(values_only=False))
    tags, column_map, notes = [], {}, []
    header = None  # col letter -> field
    signal_cols = {}
    area = None
    section = None
    for index, row in enumerate(rows):
        cells = {c.column_letter: c.value for c in row if c.value is not None}
        if not cells:
            continue
        values = {k: norm(v) for k, v in cells.items()}
        # header row?
        if any(re.search(r"^tag ?number$|^tag\. ?no\.?$|^valve / instrument tag no$", v) for v in values.values()):
            header = {}
            for letter, value in values.items():
                for pattern, field in HEADER_FIELDS:
                    if re.search(pattern, value):
                        header[letter] = field
                        column_map[str(cells[letter]).strip()] = field
                        break
            # signal columns are on the next row
            nxt = {c.column_letter: norm(c.value) for c in rows[index + 1] if c.value is not None}
            signal_cols = {k: v.upper() for k, v in nxt.items() if v.upper() in SIGNALS}
            for letter, value in signal_cols.items():
                column_map[f"{value} (under 'Signal Type' / 'INPUTS / OUTPUTS')"] = f"io.{value}"
            continue
        first = values.get("A", "")
        only_a = list(cells.keys()) == ["A"]
        if only_a and not re.match(r"^\d+$", first):
            text = clean(cells["A"])
            if wtp and re.match(r"^i/? ?o\s+list", first):
                area = text
                section = None
            elif not any(first.startswith(w) for w in ("level transmitter", "motorised", "agitator", "clariflocculator", "for fcp", "for mov", "instruments")):
                section = text
            elif first.startswith("instruments"):
                pass
            continue
        if header is None:
            continue
        rec = {field: clean(cells.get(letter)) for letter, field in header.items()}
        tag = rec.get("tag_id")
        if not tag:
            continue
        joined = " ".join(str(v) for v in cells.values()).lower()
        if any(joined.startswith(w) for w in SKIP_WORDS) or norm(cells.get("C")) in ("total", "spare 20%", "grand total"):
            continue
        io = {}
        for letter, sig in signal_cols.items():
            raw = cells.get(letter)
            try:
                count = float(raw)
            except (TypeError, ValueError):
                continue
            if count:
                io[sig] = int(count) if count == int(count) else count
        sheet_area = None
        if wtp:
            sheet_area = (area or sheet.title.strip()) + (f" / {section}" if section and "panel" in section.lower() else "")
        dma, sub, point = parse_dma(section, rec.get("location"), rec.get("purpose"))  # section heading wins over Location cell
        site, site_type = site_of(ulb, sheet_area, section, rec.get("location"), rec.get("purpose"), dma, sub, point, tag)
        description = rec.get("description")
        unit = unit_from_range(rec.get("range"))
        tags.append(OrderedDict([
            ("tag_id", tag),
            ("tag_pattern", tag_pattern(tag)),
            ("description", description),
            ("instrument_type", rec.get("instrument_type")),
            ("purpose", rec.get("purpose")),
            ("signal_types", [s for s in SIGNALS if s in io]),
            ("io_points", io),
            ("signal_output", rec.get("signal_output")),
            ("range", rec.get("range")),
            ("unit", unit or unit_from_tag(tag, description)),
            ("unit_source", "range" if unit else ("assumed" if unit_from_tag(tag, description) else None)),
            ("location_as_found", rec.get("location")),
            ("section_as_found", section),
            ("site", site),
            ("site_type", site_type),
            ("plc_rtu", rec.get("plc_rtu")),
            ("dma", dma),
            ("sub_dma", sub),
            ("pressure_point", point),
            ("qty", rec.get("qty")),
            ("remark", rec.get("remark")),
            ("sheet", sheet.title),
            ("row", row[0].row),
        ]))
    return tags, column_map


def same_workbook(path_a, path_b):
    a = openpyxl.load_workbook(path_a, data_only=True)
    b = openpyxl.load_workbook(path_b, data_only=True)
    if a.sheetnames != b.sheetnames:
        return False
    for name in a.sheetnames:
        va = [tuple(r) for r in a[name].iter_rows(values_only=True)]
        vb = [tuple(r) for r in b[name].iter_rows(values_only=True)]
        if va != vb:
            return False
    return True


def summarise(tags):
    sites = OrderedDict()
    for tag in tags:
        site = sites.setdefault(tag["site"], {"site": tag["site"], "site_type": tag["site_type"], "tag_count": 0,
                                              "signal_tag_count": 0, "io_points": {s: 0 for s in SIGNALS},
                                              "plc_rtu": set(), "dma": tag["dma"], "sub_dma": tag["sub_dma"]})
        site["tag_count"] += 1
        if tag["io_points"]:
            site["signal_tag_count"] += 1
        for sig, count in tag["io_points"].items():
            site["io_points"][sig] += count
        if tag["plc_rtu"]:
            site["plc_rtu"].add(tag["plc_rtu"])
    for site in sites.values():
        site["plc_rtu"] = sorted(site["plc_rtu"])
    patterns = OrderedDict()
    for tag in tags:
        patterns.setdefault(tag["tag_pattern"], []).append(tag["tag_id"])
    by_type = OrderedDict()
    for site in sites.values():
        by_type[site["site_type"]] = by_type.get(site["site_type"], 0) + 1
    return {
        "total_tags": len(tags),
        "tags_with_io": sum(1 for t in tags if t["io_points"]),
        "io_points_sum": {s: sum(t["io_points"].get(s, 0) for t in tags) for s in SIGNALS},
        "sites": list(sites.values()),
        "site_type_counts": by_type,
        "tag_patterns": {p: {"count": len(v), "examples": v[:4]} for p, v in sorted(patterns.items(), key=lambda kv: -len(kv[1]))},
    }


def main():
    result = OrderedDict(generated_by="wms-mock/scripts/v13/read-tags.py", sources=[], column_mapping={}, ulbs=OrderedDict(), notes=[])
    identical = same_workbook(JHANSI_TAGS, JHANSI_IO)
    result["notes"].append(f"'InputOutput List Jhansi.xlsx' (folder 5) identical cell-for-cell to 'Jhansi Tag List InputOutput List.xlsx' (folder 8): {identical}. Only folder 8 is counted.")

    jobs = []
    workbook = openpyxl.load_workbook(JHANSI_TAGS, data_only=True)
    for sheet in workbook.worksheets:
        jobs.append(("Jhansi", JHANSI_TAGS, sheet, "Lahargird" not in sheet.title))
    workbook = openpyxl.load_workbook(MULTI, data_only=True)
    for sheet in workbook.worksheets:
        jobs.append((SHEET_ULB.get(sheet.title, sheet.title.strip()), MULTI, sheet, False))

    per_ulb = OrderedDict()
    for ulb, path, sheet, wtp in jobs:
        tags, column_map = read_sheet(path, sheet, ulb, wtp)
        header_cell = None
        for row in sheet.iter_rows(min_row=1, max_row=8, values_only=True):
            cells = [c for c in row if c is not None]
            if cells and str(cells[0]).startswith("ULB"):
                header_cell = str(cells[-1]).strip()
        per_ulb.setdefault(ulb, {"tags": [], "sheets": []})
        per_ulb[ulb]["tags"].extend(tags)
        per_ulb[ulb]["sheets"].append({"file": os.path.basename(path), "sheet": sheet.title, "ulb_cell": header_cell,
                                       "part": "WTP" if wtp else "distribution", "tag_rows": len(tags)})
        result["column_mapping"][f"{os.path.basename(path)} :: {sheet.title}"] = column_map
    result["sources"] = [os.path.relpath(JHANSI_TAGS, BASE), os.path.relpath(MULTI, BASE)]

    for ulb, data in per_ulb.items():
        entry = OrderedDict(ulb=ulb, sheets=data["sheets"])
        entry.update(summarise(data["tags"]))
        if ulb == "Jhansi":
            entry["wtp"] = summarise([t for t in data["tags"] if t["site_type"] == "wtp"])
            entry["distribution"] = summarise([t for t in data["tags"] if t["site_type"] != "wtp"])
            dma3 = [t for t in data["tags"] if t["dma"] == "3" and t["tag_id"].upper().startswith("FIT") and not t["sub_dma"]]
            entry["dma3_inlet_flow_tags"] = [{"tag_id": t["tag_id"], "purpose": t["purpose"], "location": t["location_as_found"], "row": t["row"]} for t in dma3]
            entry["fit_332_present"] = any(re.sub(r"\W", "", t["tag_id"]).upper() == "FIT332" for t in data["tags"])
        entry["tags"] = data["tags"]
        result["ulbs"][ulb] = entry

    result["notes"] += [
        "Signal type: a row's DI/DO/AI/AO counts come from the 'Signal Type' (distribution) or ' INPUTS / OUTPUTS' (WTP) sub-columns; one tag can carry several (e.g. EOV = 4 DI + 2 DO). Mechanical items (NRV, DJ, BV, SV, ARV, ACV, TCV) have none and are kept as tags with empty signal_types.",
        "Unit: taken from the Range text when it has one (BAR, M, ppm, NTU, LPH, PSI, 0-14 = pH). Flow transmitters have no range in any list; their unit is marked 'assumed'.",
        "Site: derived from the Location column (or section heading). Tags at 'OHT Campus' whose purpose names a DMA (e.g. 'Flow Measurement At inlet of DMA 3') are grouped as a 'DMA-n inlet chamber (at OHT Campus)' site; location_as_found keeps the original text. CPP/AZP rows ('As per Hydraulic') become 'DMA-n CPP' / 'DMA-n AZP'. Jhansi WTP sites are the I/O list titles (plus filter console panel numbers).",
        "Lakhimpur sheet has two sections titled 'DMA - 1,  AZP (Average Zone Pressure)'; the second follows 'DMA - 2, CPP' and is probably DMA-2 (kept as found).",
        "Lakhimpur sub-DMA sections: headings 'SUB DMA -2A', 'SUB DMA -2B', 'SUB DMA 2C' but their Location cells say 'SUB DMA -1F', '-1G', '-1H'. The section heading is used for dma/sub_dma. Lakhimpur sub-DMA inlets list only DJ and TCV (no FIT/PIT/RTU), matching the LKO P&ID revision note removing FM, PIT and RTU at sub-DMA inlets.",
        "Lakhimpur OHT Campus: FCV 101/102, FIT 101/102 and PIT 101/102 are all described as 'DMA 1' in the source, although the P&ID shows DMA 1 and DMA 2 outlets.",
        "Farrukhabad 'DMA -1'..'DMA -4' sections hold the DMA inlet chambers (FIT 201/301/... described 'Flow Measurement At Sub-DMA Inlet'); Farrukhabad has no sub-DMA sections.",
        "Etawah has no sub-DMA sections; DMA 1-4 inlets are at the OHT Campus, plus a 'BPS' row ('For inline pressure maintain').",
        "Jhansi WTP grouped rows such as 'PS - 1A/1B/1C' are one row for three pump motors, as in the source.",
    ]
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as handle:
        json.dump(result, handle, indent=1, ensure_ascii=False)
    print("wrote", OUT)
    for ulb, entry in result["ulbs"].items():
        print(f"\n## {ulb}: {entry['total_tags']} tags, {entry['tags_with_io']} with I/O, io={entry['io_points_sum']}")
        for site in entry["sites"]:
            print(f"   {site['site_type']:13} {site['site']:55} {site['tag_count']:4} ({site['signal_tag_count']} I/O)")
        print("   patterns:", ", ".join(f"{p}x{v['count']}" for p, v in list(entry["tag_patterns"].items())[:14]))
        if ulb == "Jhansi":
            print("   DMA3 inlet flow:", entry["dma3_inlet_flow_tags"], "FIT 332 present:", entry["fit_332_present"])


if __name__ == "__main__":
    main()
