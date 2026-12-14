"""read-org.py - circles and ULBs from the real UMPESL project documents.

Run:  <venv>/bin/python -I scripts/v13/read-org.py
Writes docs/v13/data/org-sources.json

Machine-read sources: PDF text layer (pypdf), xlsx header cells (openpyxl),
folder names (folders 10 and 11), DWG version bytes, PRD.txt.
The four circle approval-letter PDFs are scanned images with no text layer.
Their page-level ULB names were read visually from the page images during the
v1.3 extraction and are embedded below in VISUAL_READS, each marked
method="visual read of scanned page image" so it is never mistaken for
machine-extracted text.
"""
import dataclasses
import glob
import json
import os
import re

import openpyxl
import pypdf
from pypdf import _configuration as pypdf_config

pypdf_config.CURRENT_CONFIGURATION.set(
    dataclasses.replace(pypdf_config.DEFAULT_CONFIGURATION, stream_parsing_work_maximum_count=200_000_000)
)

BASE = "/Users/shanky/Documents/UMPESL/WMS/01. UMPESL Data"
PID_DIR = os.path.join(BASE, "5. P&IDs of NRW Project")
TAG_DIR = os.path.join(BASE, "8. Tag List and API Document and MQTT Document")
ELEC_DIR = os.path.join(BASE, "10. Electrical Data NRW (Pumps)")
CIVIL_DIR = os.path.join(BASE, "11. Civil Structures Details NRW Project")
REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
PRD = os.path.join(REPO, "inputs", "PRD.txt")
OUT = os.path.join(REPO, "docs", "v13", "data", "org-sources.json")

LETTERS = {
    "Jhansi": "Approved Letter with P&ID and IO's list_Jhansi Circle_.pdf",
    "Kanpur": "Approved Letter with P&ID and IO's list_Kanpur Circle_.pdf",
    "Bareilly": "Approved P&IDs with Letter and IOs List_Doc_Bareilly Circle_.pdf",
    "Lucknow": "Approved with P&ID_LKO Circle_.pdf",
}
VISUAL = "visual read of scanned page image"

# (circle, file key, pages, ULB as spelled, exact text seen, confidence)
VISUAL_READS = [
    ("Jhansi", "Jhansi", [1, 2, 3], "Banda", "IO list header 'Banda, Under E&M Division Jhansi', doc no .../IOS/JHS/BNDA/01", "high"),
    ("Jhansi", "Jhansi", [4], "BANDA", "P&ID title 'PROCESS & INSTRUMENTATION DRAWING FOR WARD-14, SWARAJ COLONY, DISTRICT: BANDA'", "high"),
    ("Jhansi", "Jhansi", [5], "JALAUN", "P&ID title '... WARD-17, SUSHIL NAGAR, NPP ORAI, DISTRICT: JALAUN'", "high"),
    ("Jhansi", "Jhansi", [6, 7, 8, 9, 10, 11], "Jalaun", "IO list header 'Jalaun, Under E&M Division Jhansi' (p9 is an empty continuation sheet)", "high"),
    ("Jhansi", "Jhansi", [12], "LALITPUR", "P&ID title '... WARD-21, TALABPURA, DISTRICT: LALITPUR'", "high"),
    ("Jhansi", "Jhansi", [13, 14], "Lalitpur", "IO list header 'Lalitpur, Under E&M Division Jhansi'", "high"),
    ("Kanpur", "Kanpur", [1], "FARRUKHABAD", "P&ID title '... WARD-10, DISTRICT: FARRUKHABAD', DWG no UMPESL/24X7/KNP/FBD/...", "high"),
    ("Kanpur", "Kanpur", [2, 3, 4, 5], "Farrukhabad", "IO list header 'Farrukhabad, Under E&M Division Bareilly' (division read at low resolution; same text is machine-read in the tag-list xlsx)", "medium"),
    ("Kanpur", "Kanpur", [6], "ETAWAH", "P&ID title 'PROCESS & INSTRUMENTATION DRAWING FOR DISTRICT: ETAWAH'", "high"),
    ("Kanpur", "Kanpur", [7, 8, 9, 10], "Etawah", "IO list header 'Etawah, Under E&M Division Kanpur'", "high"),
    ("Bareilly", "Bareilly", [1], "PILIBHIT", "P&ID title '... WARD-05, CIVIL LINES NORTH PILIBHIT, DISTRICT: PILIBHIT'", "high"),
    ("Bareilly", "Bareilly", [2], "Pilibhit", "IO list header 'Pilibhit, Under E&M Division Bareilly'", "medium"),
    ("Bareilly", "Bareilly", [3], "SHAHJAHANPUR", "P&ID title '... WARD-6, LODHIPUR, DISTRICT: SHAHJAHANPUR'", "high"),
    ("Bareilly", "Bareilly", [4], "Shahjahanpur", "IO list header 'Shahjahanpur, Under E&M Division Bareilly'", "medium"),
    ("Bareilly", "Bareilly", [5], "BAREILLY", "P&ID title '... INDIRA NAGAR, DISTRICT: BAREILLY'", "high"),
    ("Bareilly", "Bareilly", [6], "Bareilly", "IO list (photo too blurred to read the header; follows the Bareilly P&ID)", "low"),
    ("Lucknow", "Lucknow", [1], "HARDOI", "P&ID title '... ASHRAF TOLA WARD, DISTRICT: HARDOI', DWG no UMPESL/24X7/PID/LKO/HRI/01 (text layer in CCITT image)", "high"),
    ("Lucknow", "Lucknow", [2], "Hardoi", "IO list page following the Hardoi P&ID; header not legible", "low"),
    ("Lucknow", "Lucknow", [3], "SITAPUR", "P&ID title '... WARD-20, CIVIL LINES IN NAGAR PALIKA PARISHAD, DISTRICT: SITAPUR', DWG no .../PID/LKO/STP/01", "high"),
    ("Lucknow", "Lucknow", [4, 5], "Sitapur", "IO list pages following the Sitapur P&ID; header not legible", "low"),
    ("Lucknow", "Lucknow", [6], "RAEBARELI", "P&ID title 'PROCESS & INSTRUMENTATION DRAWING FOR RAEBARELI, DISTRICT: RAEBARELI'", "high"),
    ("Lucknow", "Lucknow", [7, 8, 9], "Raebareli", "IO list pages following the Raebareli P&ID; header not legible", "low"),
    ("Lucknow", "Lucknow", [10], "LAKHIMPUR", "P&ID title '...WARD-9, BARKHERWA, DISTRICT: LAKHIMPUR' (title block 'BARKHERWA, DISTRICT: LAKHIMPUR')", "high"),
    ("Lucknow", "Lucknow", [11, 12, 13], "Lakhimpur", "IO list pages following the Lakhimpur P&ID; header not legible", "low"),
    ("Lucknow", "Lucknow", [14], "LUCKNOW", "P&ID title '... CHINHAT 2, VASTUKHAND, LUCKNOW'", "high"),
    ("Lucknow", "Lucknow", [15, 16], "Lucknow", "IO list pages following the Lucknow P&ID; header not legible", "low"),
]

# canonical name -> regex of spellings seen anywhere
CANON = {
    "Lucknow": r"lucknow|\blko\b",
    "Raebareli": r"ra[ei]bar[ae]i?ly|raebareli|raibaraily",
    "Unnao": r"unnao",
    "Hardoi": r"hardoi",
    "Sitapur": r"sitapur",
    "Lakhimpur": r"lakhimpur",
    "Jhansi": r"jhansi",
    "Lalitpur": r"lalitpur",
    "Jalaun": r"jalaun",
    "Banda": r"^banda$|\bbanda\b",
    "Kanpur": r"kanpur",
    "Etawah": r"etawah|etwah|etawh",
    "Farrukhabad": r"farrukhabad|ferrkhabad|farrukhbad",
    "Pilibhit": r"pilibhit",
    "Badaun": r"badaun|bandau",
    "Shahjahanpur": r"shahjahan?pur|shahjahapur",
    "Bareilly": r"bareill?y|bareily",
}
CIRCLE_OF = {  # from the approval letters; None = not in any letter
    "Banda": "Jhansi", "Jalaun": "Jhansi", "Lalitpur": "Jhansi",
    "Farrukhabad": "Kanpur", "Etawah": "Kanpur",
    "Pilibhit": "Bareilly", "Shahjahanpur": "Bareilly", "Bareilly": "Bareilly",
    "Hardoi": "Lucknow", "Sitapur": "Lucknow", "Raebareli": "Lucknow",
    "Lakhimpur": "Lucknow", "Lucknow": "Lucknow",
}
CIRCLE_FALLBACK = {  # not in any letter: inferred, to confirm
    "Jhansi": ("Jhansi", "medium", "Not in the Jhansi circle letter; own approved P&ID PDF and xlsx header 'Jhansi, Under E&M Division Jhansi'."),
    "Kanpur": ("Kanpur", "low", "Not in the Kanpur circle letter (it holds Farrukhabad and Etawah only); circle assumed from the name. To confirm."),
    "Badaun": ("Bareilly", "low", "Not in any letter; only folder 11 'Badaun' and pump-house file 'BADAUN'. Circle assumed geographically (Bareilly division). To confirm."),
    "Unnao": ("Lucknow", "low", "Not in any letter; only folder 11 'Unnao' and a septic-tank file. Circle assumed geographically (Lucknow). To confirm."),
}


def canon_of(text):
    hits = []
    for name, rx in CANON.items():
        if re.search(rx, text, re.I):
            hits.append(name)
    return hits


def pdf_extractability():
    out = {}
    for path in sorted(glob.glob(os.path.join(PID_DIR, "*.pdf"))):
        reader = pypdf.PdfReader(path)
        pages = []
        for index, page in enumerate(reader.pages, 1):
            try:
                text = (page.extract_text() or "").strip()
            except Exception as error:  # noqa: BLE001
                text = ""
                pages.append({"page": index, "chars": 0, "status": f"error: {error}"})
                continue
            pages.append({
                "page": index,
                "chars": len(text),
                "status": "text extractable" if text else "scanned image, no text layer - names read visually, see visual_reads",
            })
        out[os.path.basename(path)] = pages
    return out


def jhansi_pid_text():
    path = os.path.join(PID_DIR, "Approved Jhansi P&ID.pdf")
    reader = pypdf.PdfReader(path)
    full = []
    for index, page in enumerate(reader.pages, 1):
        full.append((index, page.extract_text() or ""))
    scope = None
    for index, text in full:
        match = re.search(r"24x7 water supply scheme in selected words\s*of (.*?) towns of Uttar Pradesh", text, re.S)
        if match:
            scope = {"page": index, "text": " ".join(match.group(1).split())}
            break
    return full, scope


def dwg_files():
    rows = []
    for path in sorted(glob.glob(os.path.join(PID_DIR, "DWG File for P&ID", "**", "*.dwg"), recursive=True)):
        with open(path, "rb") as handle:
            magic = handle.read(6).decode("ascii", "replace")
        rows.append({
            "file": os.path.relpath(path, PID_DIR),
            "folder": os.path.basename(os.path.dirname(path)),
            "dwg_version": magic,
            "autocad_release": {"AC1032": "AutoCAD 2018-2025 format", "AC1027": "AutoCAD 2013-2017 format", "AC1024": "AutoCAD 2010-2012 format", "AC1021": "AutoCAD 2007-2009 format", "AC1018": "AutoCAD 2004-2006 format"}.get(magic, "unknown"),
            "bytes": os.path.getsize(path),
        })
    return rows


def xlsx_headers():
    rows = []
    for path in [os.path.join(PID_DIR, "InputOutput List Jhansi.xlsx"),
                 os.path.join(TAG_DIR, "Jhansi Tag List InputOutput List.xlsx"),
                 os.path.join(TAG_DIR, "Farrukhabad_ETAWAH_Bareilly_Lakhimpur_Tag List.xlsx")]:
        workbook = openpyxl.load_workbook(path, read_only=True, data_only=True)
        for sheet in workbook.worksheets:
            ulb = doc = None
            for row in sheet.iter_rows(min_row=1, max_row=8, values_only=True):
                cells = [c for c in row if c is not None]
                if cells and str(cells[0]).strip().startswith("ULB"):
                    ulb = str(cells[-1]).strip()
                if cells and str(cells[0]).strip().startswith("Document No"):
                    doc = str(cells[-1]).strip()
            rows.append({"file": os.path.relpath(path, BASE), "sheet": sheet.title, "ulb_cell": ulb, "document_no": doc})
    return rows


def folder_names():
    folder10 = sorted(os.listdir(os.path.join(ELEC_DIR, "ULB Wise")))
    folder11 = sorted(os.listdir(CIVIL_DIR))
    pump_house = sorted(os.listdir(os.path.join(CIVIL_DIR, "Pump House Drawing NRW")))

    def describe(names, root):
        out = []
        for name in names:
            if name.startswith("."):
                continue
            is_dir = os.path.isdir(os.path.join(root, name))
            out.append({"name": name, "is_folder": is_dir, "ulbs_matched": canon_of(os.path.splitext(name)[0])})
        return out

    return {
        "folder_10_ulb_wise": describe(folder10, os.path.join(ELEC_DIR, "ULB Wise")),
        "folder_11_civil": describe(folder11, CIVIL_DIR),
        "folder_11_pump_house_drawings": describe(pump_house, os.path.join(CIVIL_DIR, "Pump House Drawing NRW")),
    }


def pump_summary_names():
    path = os.path.join(ELEC_DIR, "Summary_ULB_Pump_Details_NRW_Electrical.xlsx")
    workbook = openpyxl.load_workbook(path, data_only=True)
    names = []
    for row in workbook.worksheets[0].iter_rows(min_row=2, values_only=True):
        if len(row) > 1 and row[1]:
            names.append(str(row[1]).strip())
    return {"file": os.path.relpath(path, BASE), "sheet": workbook.worksheets[0].title, "ulb_names": list(dict.fromkeys(names))}


def prd_statement():
    with open(PRD, encoding="utf-8") as handle:
        for number, line in enumerate(handle, 1):
            if "17 ULBs" in line:
                return {"file": "wms-mock/inputs/PRD.txt", "line": number, "section": "2.1 Problem (Executive Summary)",
                        "text": line.strip().split(". ")[0] + "."}
    return None


def main():
    extract = pdf_extractability()
    jhansi_pages, scope = jhansi_pid_text()
    folders = folder_names()
    headers = xlsx_headers()
    pump = pump_summary_names()
    prd = prd_statement()

    circles = {}
    for circle, key, pages, spelled, seen, confidence in VISUAL_READS:
        entry = circles.setdefault(circle, {"circle": circle, "letter_file": LETTERS[key], "ulbs": {}})
        canon = canon_of(spelled)[0]
        ulb = entry["ulbs"].setdefault(canon, {"ulb": canon, "spellings": [], "sources": []})
        if spelled not in ulb["spellings"]:
            ulb["spellings"].append(spelled)
        ulb["sources"].append({"file": LETTERS[key], "pages": pages, "method": VISUAL, "text_seen": seen, "confidence": confidence})
    for entry in circles.values():
        entry["ulbs"] = list(entry["ulbs"].values())

    # every spelling seen, per canonical ULB
    mentions = {name: [] for name in CANON}

    def add(name, spelling, source):
        mentions[name].append({"spelling": spelling, **source})

    for circle, key, pages, spelled, seen, confidence in VISUAL_READS:
        add(canon_of(spelled)[0], spelled, {"source": f"{LETTERS[key]} p{','.join(map(str, pages))}", "method": VISUAL})
    if scope:
        for token in re.split(r",\s*|\s*&\s*", scope["text"]):
            token = token.strip()
            for name in canon_of(token):
                add(name, token, {"source": f"Approved Jhansi P&ID.pdf p{scope['page']} (project scope text)", "method": "pdf text layer"})
    for index, text in jhansi_pages:
        if "DISTRICT: JHANSI" in text:
            add("Jhansi", "JHANSI", {"source": f"Approved Jhansi P&ID.pdf p{index} (title block 'DISTRICT: JHANSI')", "method": "pdf text layer"})
    for group, items in folders.items():
        for item in items:
            for name in item["ulbs_matched"]:
                add(name, item["name"], {"source": group, "method": "folder/file name"})
    for header in headers:
        if header["ulb_cell"]:
            spelled = header["ulb_cell"].split(",")[0]
            for name in canon_of(spelled):
                add(name, spelled, {"source": f"{header['file']} sheet '{header['sheet']}' ULB cell: {header['ulb_cell']!r}", "method": "xlsx cell"})
    for spelled in pump["ulb_names"]:
        for name in canon_of(spelled):
            add(name, spelled, {"source": f"{pump['file']} column 'ULB Name'", "method": "xlsx cell"})

    # de-duplicate mentions that repeat per sheet
    for name, items in mentions.items():
        seen, unique = set(), []
        for item in items:
            key = (item["spelling"], item["source"])
            if key not in seen:
                seen.add(key)
                unique.append(item)
        mentions[name] = unique

    preferred = {"Raebareli": "Raebareli", "Badaun": "Badaun", "Bareilly": "Bareilly", "Etawah": "Etawah"}
    reconciled = []
    for name in CANON:
        spellings = sorted({m["spelling"] for m in mentions[name]})
        conflicts = []
        if name in CIRCLE_OF:
            circle, confidence, note = CIRCLE_OF[name], "high", "Named in that circle's approval letter (P&ID title)."
            if name == "Jhansi":
                pass
        else:
            circle, confidence, note = CIRCLE_FALLBACK[name]
        lowered = {s.lower().replace(" ", "") for s in spellings}
        if name == "Bareilly":
            conflicts.append("Spelled 'Bareily' in the tag-list xlsx ULB cell, folder 10 'BAREILY', DWG folder 'Bareily' and project scope text; 'Bareilly'/'BAREILLY' in the P&ID title, E&M division name and pump summary. Chosen: Bareilly.")
        if name == "Farrukhabad":
            conflicts.append("In the Kanpur circle letter (DWG no .../KNP/FBD/...), but its IO list header (letter and tag-list xlsx) says 'Under E&M Division Bareilly'. Circle kept as Kanpur; E&M division Bareilly. To confirm.")
        if name == "Etawah":
            conflicts.append("'Etwah' in the project scope text; 'Etawah'/'ETAWAH' elsewhere.")
        if name == "Badaun":
            conflicts.append("'Bandau' in the project scope text (typo); 'Badaun'/'BADAUN' in folder 11.")
        if name == "Raebareli":
            conflicts.append("'Raibaraily' in the project scope text; 'RAEBARELI' in the LKO P&ID title and pump-house file. Not in folders 10/11 as its own folder.")
        if name == "Lakhimpur":
            conflicts.append("No folder in 10 or 11; appears in folder 10 loose PDF names ('LAKHIMPUR AND SITAPUR') and the DWG folder 'Lakhimpur Zone-1 Updated_18032026'.")
        if name == "Hardoi":
            conflicts.append("No folder in 10 or 11; only folder 10 loose PDF 'QAP, DATA SHEET- DG SET-LUCKNOW, HARDOI.pdf'.")
        if name == "Unnao":
            conflicts.append("Not in any approval letter or folder 10; only folder 11 'Unnao' and the project scope text.")
        if name == "Kanpur":
            conflicts.append("Not in the Kanpur circle letter; present in folders 10 and 11 and the pump summary.")
        if name == "Jhansi":
            conflicts.append("Not in the Jhansi circle letter (Banda, Jalaun, Lalitpur only); approved separately as the WTP P&ID PDF and the Jhansi IO xlsx.")
        reconciled.append({
            "ulb": name,
            "spelling_chosen": preferred.get(name, name),
            "spellings_seen": spellings,
            "circle": circle,
            "circle_confidence": confidence,
            "circle_basis": note,
            "status": "confirmed" if confidence == "high" else "to confirm",
            "in_approval_letter": name in CIRCLE_OF,
            "in_folder_10": any(name in i["ulbs_matched"] for i in folders["folder_10_ulb_wise"] if i["is_folder"]),
            "in_folder_11": any(name in i["ulbs_matched"] for i in folders["folder_11_civil"] if i["is_folder"]),
            "sources": mentions[name],
            "conflicts": conflicts,
        })

    result = {
        "generated_by": "wms-mock/scripts/v13/read-org.py",
        "base_folder": BASE,
        "statement_17_ulbs": {"prd": prd, "project_scope_text": scope},
        "pdf_text_extractability": extract,
        "pdf_note": "Only 'Approved Jhansi P&ID.pdf' (9 pages, CAD-exported) has a text layer. The four circle letters are scans (JPEG/CCITT images, 0 characters per page): their names come from visual reads of the page images.",
        "circles_from_letters": list(circles.values()),
        "folder_names": folders,
        "xlsx_ulb_header_cells": headers,
        "pump_summary": pump,
        "dwg_files": dwg_files(),
        "reconciled_ulbs": reconciled,
        "reconciled_count": len(reconciled),
        "circle_summary": {c: [r["ulb"] for r in reconciled if r["circle"] == c] for c in ["Lucknow", "Kanpur", "Jhansi", "Bareilly"]},
    }
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as handle:
        json.dump(result, handle, indent=2, ensure_ascii=False)
    print("wrote", OUT, "ulbs:", len(reconciled))
    for circle, names in result["circle_summary"].items():
        print(f"  {circle}: {', '.join(names)}")


if __name__ == "__main__":
    main()
