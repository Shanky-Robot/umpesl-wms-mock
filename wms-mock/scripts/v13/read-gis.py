#!/usr/bin/env python3
"""
read-gis.py - factual inventory of the GIS layers and EPANET models of the 5 UMPESL pilot ULBs.

Reads (read-only) the source folder
  "/Users/shanky/Documents/UMPESL/WMS/01. UMPESL Data/9. Hydraulic Model from Source to Consumer/"
and writes
  wms-mock/docs/v13/data/gis-inventory.json

Usage (run with an isolated interpreter that has pyshp, pyproj, shapely):
  python -I wms-mock/scripts/v13/read-gis.py [SOURCE_DIR] [OUTPUT_JSON]

PRIVACY: for consumer / connection layers only an allow-list of technical fields
(model IDs, associated-node label, DMA, sub-DMA, base flow, pattern) gets sample values.
Every other field in those layers (e.g. LABEL = consumer number) is listed by NAME only,
flagged "personal": true, without samples or value counts. Any field anywhere whose name
looks like a name / address / phone / email field is treated the same way.
"""
import collections
import difflib
import hashlib
import json
import os
import re
import sys
import warnings

import shapefile  # pyshp
from pyproj import CRS, Transformer
from shapely.geometry import Point, shape as shapely_shape
from shapely.ops import unary_union

warnings.filterwarnings("ignore")

DEFAULT_SOURCE = ("/Users/shanky/Documents/UMPESL/WMS/01. UMPESL Data/"
                  "9. Hydraulic Model from Source to Consumer")
SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
DEFAULT_OUTPUT = os.path.normpath(os.path.join(SCRIPT_DIR, "..", "..", "docs", "v13", "data",
                                               "gis-inventory.json"))

SOURCE = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_SOURCE
OUTPUT = sys.argv[2] if len(sys.argv) > 2 else DEFAULT_OUTPUT
BOUNDARY_DIR = "Boundary Data ZONE, DMA, SUB DMA"

# ULB -> list of (variant, GIS folder of shapefiles, GeoJSON folder or None, list of .inp)
ULBS = {
    "Jhansi": {
        "folder": "Jhansi",
        "boundary_folder": None,
        "variants": [
            {"variant": "single", "gis": "Jhansi/GIS Files Jhansi", "geojson": None,
             "inp": ["Jhansi/INP Files Jhansi/Jhansi_SourceToEnd.inp"]},
        ],
    },
    "Bareilly": {
        "folder": "BAREILLY",
        "boundary_folder": "BAREILLY",
        "variants": [
            {"variant": "single", "gis": "BAREILLY/1. GIS", "geojson": "BAREILLY/2. GEOJSON",
             "inp": ["BAREILLY/3. EPANET/BAREILLY.inp"]},
        ],
    },
    "Lakhimpur": {
        "folder": "LAKHIMPUR",
        "boundary_folder": "LAKHIMPUR",
        "variants": [
            {"variant": "with_10pct_length", "gis": "LAKHIMPUR/1. APPROVED WITH 10% LENGTH/1. GIS",
             "geojson": "LAKHIMPUR/1. APPROVED WITH 10% LENGTH/2. GEOJSON",
             "inp": ["LAKHIMPUR/1. APPROVED WITH 10% LENGTH/3. EPANET/LAKHIMPUR.inp"]},
            {"variant": "without_10pct_length",
             "gis": "LAKHIMPUR/2. APPROVED WITHOUT 10% LENGTH/1. GIS",
             "geojson": "LAKHIMPUR/2. APPROVED WITHOUT 10% LENGTH/2. GEOJSON",
             "inp": ["LAKHIMPUR/2. APPROVED WITHOUT 10% LENGTH/3. EPANET/LAKHIMPUR-2.inp"]},
        ],
    },
    "Farrukhabad": {
        "folder": "FARRUKHABAD",
        "boundary_folder": "FARRUKHABAD",
        "variants": [
            {"variant": "with_10pct_length",
             "gis": "FARRUKHABAD/1. APPROVED WITH 10% LENGTH/1. GIS",
             "geojson": "FARRUKHABAD/1. APPROVED WITH 10% LENGTH/2. GEOJSON",
             "inp": ["FARRUKHABAD/1. APPROVED WITH 10% LENGTH/3. EPANET/FARRUKHABAD.inp"]},
            {"variant": "without_10pct_length",
             "gis": "FARRUKHABAD/2. APPROVED WITHOUT 10% LENGTH/1. GIS",
             "geojson": "FARRUKHABAD/2. APPROVED WITHOUT 10% LENGTH/2. GEOJSON",
             "inp": ["FARRUKHABAD/2. APPROVED WITHOUT 10% LENGTH/3. EPANET/FARRUKHABAD-2.inp"]},
        ],
    },
    "Etawah": {
        "folder": "Etawah",
        "boundary_folder": None,
        "variants": [
            {"variant": "single", "gis": "Etawah/Etawah Model", "geojson": "Etawah/Etawah Model",
             "inp": ["Etawah/Etawah Model/Etawah_ULB_10.inp",
                     "Etawah/Output with 10 %/Etawah_ULB_with10%.inp",
                     "Etawah/Output Without 10%/Etawah_ULB_without10%.inp"]},
        ],
        "rpt": ["Etawah/Etawah Model/Etawah_ULB.rpt",
                "Etawah/Output with 10 %/Etawah_ULB_reprtwith10%.rpt",
                "Etawah/Output Without 10%/Etawah_ULB_1outputwithout10%.rpt"],
    },
}

# Paired EPANET versions to diff (with 10% length vs without)
INP_PAIRS = {
    "Lakhimpur": ("LAKHIMPUR/1. APPROVED WITH 10% LENGTH/3. EPANET/LAKHIMPUR.inp",
                  "LAKHIMPUR/2. APPROVED WITHOUT 10% LENGTH/3. EPANET/LAKHIMPUR-2.inp"),
    "Farrukhabad": ("FARRUKHABAD/1. APPROVED WITH 10% LENGTH/3. EPANET/FARRUKHABAD.inp",
                    "FARRUKHABAD/2. APPROVED WITHOUT 10% LENGTH/3. EPANET/FARRUKHABAD-2.inp"),
    "Etawah": ("Etawah/Output with 10 %/Etawah_ULB_with10%.inp",
               "Etawah/Output Without 10%/Etawah_ULB_without10%.inp"),
}

# Field names that may receive sample values in consumer / connection layers
CONSUMER_SAFE_FIELDS = {"ID", "AID", "AL", "ASSCT_ELE", "LABEL1", "DMA", "SUB_DMA", "BASEFLOW",
                        "PATT_DMD", "PATT_DMDID"}
PERSONAL_NAME_RE = re.compile(r"name|addr|phone|mobile|email|owner|father|contact|aadhar|aadhaar",
                              re.I)

# ---------------------------------------------------------------------------------------------
# helpers
# ---------------------------------------------------------------------------------------------


def rel(path):
    return os.path.relpath(path, SOURCE)


def md5_of(path):
    digest = hashlib.md5()
    with open(path, "rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def classify_layer(basename):
    """Map a file base name to a layer class."""
    name = basename.upper()
    if re.search(r"CONSUM|CONNECTION", name):
        return "consumer"
    if re.search(r"SUB ?DMA|SUBDMA", name):
        return "subdma_boundary"
    if re.search(r"DMA", name):
        return "dma_boundary"
    if re.search(r"ZONE|ULB_BOUNDARY|_BOUND$|BOUND\b", name):
        return "zone_boundary"
    if re.search(r"PIPE", name):
        return "pipe"
    if re.search(r"JUNCTION", name):
        return "junction"
    if re.search(r"FCV", name):
        return "valve_fcv"
    if re.search(r"TCV", name):
        return "valve_tcv"
    if re.search(r"PRV", name):
        return "valve_prv"
    if re.search(r"SCV", name):
        return "valve_scv"
    if re.search(r"ISO", name):
        return "valve_isolation"
    if re.search(r"TANK", name):
        return "tank"
    if re.search(r"SCADA|SACDA", name):
        return "scada"
    if re.search(r"TUBE|TUBW", name):
        return "tubewell"
    if re.search(r"PUMP", name):
        return "pump"
    if re.search(r"WTP", name):
        return "wtp"
    if re.search(r"ULB", name):
        return "zone_boundary"
    return "other"


_CRS_CACHE = {}


def crs_from_prj(prj_path):
    if not os.path.exists(prj_path):
        return {"prj": None, "name": None, "epsg": None}
    with open(prj_path, "r", errors="replace") as handle:
        wkt = handle.read().strip()
    if wkt in _CRS_CACHE:
        return _CRS_CACHE[wkt]
    info = {"prj": os.path.basename(prj_path), "name": None, "epsg": None}
    try:
        crs = CRS.from_wkt(wkt)
        info["name"] = crs.name
        info["epsg"] = crs.to_epsg(min_confidence=50)
        if info["epsg"] is None and re.search(r"WGS_1984", wkt) and re.search(
                r"Transverse_Mercator", wkt) and re.search(r"Central_Meridian\",81(\.0+)?\]", wkt) and \
                re.search(r"Scale_Factor\",0\.9996", wkt) and re.search(r"False_Easting\",500000", wkt):
            info["epsg"] = 32644
            info["epsg_inferred_from_parameters"] = True
    except Exception as error:  # noqa: BLE001
        info["error"] = str(error)
    _CRS_CACHE[wkt] = info
    return info


_TRANSFORMERS = {}


def bbox_to_wgs84(bbox, epsg):
    if bbox is None or epsg is None or any(v is None for v in bbox):
        return None
    if epsg == 4326:
        return [round(bbox[0], 6), round(bbox[1], 6), round(bbox[2], 6), round(bbox[3], 6)]
    if epsg not in _TRANSFORMERS:
        _TRANSFORMERS[epsg] = Transformer.from_crs(epsg, 4326, always_xy=True)
    transformer = _TRANSFORMERS[epsg]
    xs, ys = [], []
    for x in (bbox[0], bbox[2]):
        for y in (bbox[1], bbox[3]):
            lon, lat = transformer.transform(x, y)
            xs.append(lon)
            ys.append(lat)
    return [round(min(xs), 6), round(min(ys), 6), round(max(xs), 6), round(max(ys), 6)]


def to_wgs84_point(x, y, epsg):
    if epsg not in _TRANSFORMERS:
        _TRANSFORMERS[epsg] = Transformer.from_crs(epsg, 4326, always_xy=True)
    lon, lat = _TRANSFORMERS[epsg].transform(x, y)
    return [round(lon, 6), round(lat, 6)]


def clean_value(value):
    if isinstance(value, bytes):
        value = value.decode("utf-8", "replace")
    if isinstance(value, str):
        return value.strip()
    if hasattr(value, "isoformat"):
        return value.isoformat()
    return value


def is_blank(value):
    return value is None or (isinstance(value, str) and value.strip() == "")


DBF_TYPES = {"C": "string", "N": "number", "F": "float", "L": "boolean", "D": "date", "M": "memo"}


def field_type_code(field):
    code = field[1]
    code = getattr(code, "name", None) or getattr(code, "value", None) or str(code)
    code = str(code).replace("FieldType.", "")
    return code


def is_personal_field(layer_class, field_name):
    if PERSONAL_NAME_RE.search(field_name):
        return True
    if layer_class == "consumer" and field_name.upper() not in CONSUMER_SAFE_FIELDS:
        return True
    return False


def describe_fields(layer_class, field_defs, records):
    """field_defs: list of (name, type_code, size, decimal)."""
    described = []
    for index, (name, type_code, size, decimal) in enumerate(field_defs):
        entry = {"name": name, "type": DBF_TYPES.get(type_code, type_code), "dbf_type": type_code,
                 "size": size, "decimal": decimal}
        values = [clean_value(record[index]) for record in records]
        blanks = sum(1 for v in values if is_blank(v))
        entry["blank_count"] = blanks
        if is_personal_field(layer_class, name):
            entry["personal"] = True
            described.append(entry)
            continue
        distinct = []
        seen = set()
        for value in values:
            if is_blank(value):
                continue
            key = json.dumps(value, default=str)
            if key not in seen:
                seen.add(key)
                distinct.append(value)
        entry["samples"] = distinct[:3]
        counter = collections.Counter(json.dumps(v, default=str) for v in values)
        entry["distinct_count"] = len(counter)
        if type_code in ("C", "L") and len(counter) <= 30:
            entry["value_counts"] = {json.loads(k) if not is_blank(json.loads(k)) else "(blank)": c
                                     for k, c in counter.most_common()}
        described.append(entry)
    return described


def read_shapefile(path, layer_class):
    reader = shapefile.Reader(path, encoding="utf-8", encodingErrors="replace")
    field_defs = [(f[0], field_type_code(f), f[2], f[3]) for f in reader.fields[1:]]
    records = [list(r) for r in reader.records()]
    shapes = reader.shapes()
    crs = crs_from_prj(path[:-4] + ".prj")
    bbox = list(reader.bbox) if len(reader) else None
    info = {
        "file": rel(path),
        "format": "shapefile",
        "layer_class": layer_class,
        "geometry_type": reader.shapeTypeName,
        "feature_count": len(reader),
        "crs": crs,
        "bbox_native": [round(v, 3) for v in bbox] if bbox else None,
        "bbox_wgs84": bbox_to_wgs84(bbox, crs.get("epsg")),
        "md5_shp": md5_of(path),
    }
    info["fields"] = describe_fields(layer_class, field_defs, records)
    names = [f[0] for f in field_defs]
    rows = [dict(zip(names, [clean_value(v) for v in r])) for r in records]
    return info, rows, shapes, crs.get("epsg")


def read_geojson(path, layer_class):
    with open(path, "r", encoding="utf-8", errors="replace") as handle:
        data = json.load(handle)
    features = data.get("features", [])
    crs_name = (data.get("crs") or {}).get("properties", {}).get("name")
    epsg = None
    if crs_name:
        match = re.search(r"EPSG::?(\d+)", crs_name)
        if match:
            epsg = int(match.group(1))
        elif "CRS84" in crs_name:
            epsg = 4326
    else:
        epsg = 4326  # RFC 7946 default (checked against the coordinates below)
    geometry_types = collections.Counter((f.get("geometry") or {}).get("type") for f in features)
    xs, ys = [], []

    def walk(coords):
        if not coords:
            return
        if isinstance(coords[0], (int, float)):
            xs.append(coords[0])
            ys.append(coords[1])
        else:
            for c in coords:
                walk(c)

    for feature in features:
        geometry = feature.get("geometry") or {}
        walk(geometry.get("coordinates"))
    bbox = [min(xs), min(ys), max(xs), max(ys)] if xs else None
    crs_note = None
    if not crs_name and bbox and (abs(bbox[2]) > 180 or abs(bbox[3]) > 90):
        epsg = 32644
        crs_note = ("GeoJSON has no 'crs' member but coordinates are projected metres; "
                    "assumed EPSG:32644 like the sibling layers")
    prop_names = []
    for feature in features:
        for key in (feature.get("properties") or {}).keys():
            if key not in prop_names:
                prop_names.append(key)
    field_defs = []
    records = []
    for name in prop_names:
        sample = next((f["properties"].get(name) for f in features
                       if (f.get("properties") or {}).get(name) is not None), None)
        code = "N" if isinstance(sample, (int, float)) and not isinstance(sample, bool) else (
            "L" if isinstance(sample, bool) else "C")
        field_defs.append((name, code, None, None))
    for feature in features:
        props = feature.get("properties") or {}
        records.append([props.get(n) for n in prop_names])
    info = {
        "file": rel(path),
        "format": "geojson",
        "layer_class": layer_class,
        "geometry_type": ", ".join(f"{k}" for k in geometry_types if k) or None,
        "feature_count": len(features),
        "crs": {"name": crs_name, "epsg": epsg, "note": crs_note},
        "bbox_native": [round(v, 3) for v in bbox] if bbox else None,
        "bbox_wgs84": bbox_to_wgs84(bbox, epsg),
        "fields": describe_fields(layer_class, field_defs, records),
    }
    return info


def representative_point(shp):
    """Return a shapely Point for a pyshp shape (point, or line midpoint)."""
    geo = shp.__geo_interface__
    geom = shapely_shape(geo)
    if geom.is_empty:
        return None
    if geom.geom_type in ("Point", "MultiPoint"):
        return geom.centroid if geom.geom_type == "MultiPoint" else geom
    if "LineString" in geom.geom_type:
        return geom.interpolate(0.5, normalized=True)
    return geom.representative_point()


def line_length(shp):
    geom = shapely_shape(shp.__geo_interface__)
    return geom.length


def count_values(rows, field):
    counter = collections.Counter()
    for row in rows:
        value = row.get(field)
        counter["(blank)" if is_blank(value) else value] += 1
    return dict(counter.most_common())


def spatial_counts(shapes, polygons):
    """polygons: list of (name, shapely geom). Count features whose representative point falls
    inside each polygon. Returns dict name->count plus '(outside all)'."""
    counts = collections.OrderedDict((name, 0) for name, _ in polygons)
    counts["(outside all)"] = 0
    counts["(in more than one)"] = 0
    for shp in shapes:
        point = representative_point(shp)
        if point is None:
            counts["(outside all)"] += 1
            continue
        hits = [name for name, geom in polygons if geom.covers(point)]
        if not hits:
            counts["(outside all)"] += 1
        else:
            counts[hits[0]] += 1
            if len(hits) > 1:
                counts["(in more than one)"] += 1
    return dict(counts)


def polygons_from_shapefile(path, name_getter):
    reader = shapefile.Reader(path, encoding="utf-8", encodingErrors="replace")
    names = [f[0] for f in reader.fields[1:]]
    out = []
    for shp_rec in reader.shapeRecords():
        record = dict(zip(names, [clean_value(v) for v in shp_rec.record]))
        geom = shapely_shape(shp_rec.shape.__geo_interface__)
        if not geom.is_valid:
            geom = geom.buffer(0)
        out.append((name_getter(record, path), geom))
    return out


# ---------------------------------------------------------------------------------------------
# EPANET .inp / .rpt
# ---------------------------------------------------------------------------------------------


def parse_inp(path):
    sections = collections.OrderedDict()
    current = None
    with open(path, "r", encoding="utf-8", errors="replace") as handle:
        for raw in handle:
            line = raw.split(";", 1)[0].strip()
            if not line:
                continue
            match = re.match(r"^\[(.+?)\]", line)
            if match:
                current = match.group(1).strip().upper()
                sections.setdefault(current, [])
                continue
            if current is not None:
                sections[current].append(line.split())
    return sections


def summarise_inp(path):
    sections = parse_inp(path)
    valves = collections.Counter(row[4].upper() for row in sections.get("VALVES", []) if len(row) > 4)
    pipes = sections.get("PIPES", [])
    pipe_lengths = [float(r[3]) for r in pipes if len(r) > 4]
    diameters = collections.Counter()
    for r in pipes:
        if len(r) > 4:
            diameters[r[4]] += 1
    pattern_ids = collections.OrderedDict()
    for row in sections.get("PATTERNS", []):
        pattern_ids.setdefault(row[0], 0)
        pattern_ids[row[0]] += len(row) - 1
    curve_ids = collections.OrderedDict()
    for row in sections.get("CURVES", []):
        curve_ids.setdefault(row[0], 0)
        curve_ids[row[0]] += 1

    def option(section, *keys):
        for row in sections.get(section, []):
            joined = " ".join(row).upper()
            for key in keys:
                if joined.startswith(key + " ") or joined == key:
                    return " ".join(row)[len(key):].strip()
        return None

    title = " ".join(" ".join(r) for r in sections.get("TITLE", [])) or None
    summary = {
        "file": rel(path),
        "md5": md5_of(path),
        "size_bytes": os.path.getsize(path),
        "title": title,
        "sections_present": list(sections.keys()),
        "counts": {
            "JUNCTIONS": len(sections.get("JUNCTIONS", [])),
            "RESERVOIRS": len(sections.get("RESERVOIRS", [])),
            "TANKS": len(sections.get("TANKS", [])),
            "PIPES": len(pipes),
            "PUMPS": len(sections.get("PUMPS", [])),
            "VALVES": sum(valves.values()),
            "VALVES_BY_TYPE": dict(valves),
            "PATTERNS": len(pattern_ids),
            "CURVES": len(curve_ids),
            "CONTROLS": len(sections.get("CONTROLS", [])),
            "RULES_LINES": len(sections.get("RULES", [])),
            "DEMANDS_LINES": len(sections.get("DEMANDS", [])),
            "STATUS_LINES": len(sections.get("STATUS", [])),
            "COORDINATES": len(sections.get("COORDINATES", [])),
        },
        "ids": {
            "reservoirs": [r[0] for r in sections.get("RESERVOIRS", [])],
            "tanks": [r[0] for r in sections.get("TANKS", [])],
            "pumps": [r[0] for r in sections.get("PUMPS", [])],
            "valves": [{"id": r[0], "type": r[4].upper() if len(r) > 4 else None,
                        "diameter": r[3] if len(r) > 3 else None,
                        "setting": r[5] if len(r) > 5 else None}
                       for r in sections.get("VALVES", [])],
            "patterns": pattern_ids,
            "curves": curve_ids,
        },
        "controls": [" ".join(r) for r in sections.get("CONTROLS", [])],
        "options": {
            "units": option("OPTIONS", "UNITS"),
            "headloss": option("OPTIONS", "HEADLOSS"),
            "demand_multiplier": option("OPTIONS", "DEMAND MULTIPLIER"),
            "pattern": option("OPTIONS", "PATTERN"),
            "duration": option("TIMES", "DURATION"),
            "hydraulic_timestep": option("TIMES", "HYDRAULIC TIMESTEP"),
            "pattern_timestep": option("TIMES", "PATTERN TIMESTEP"),
            "reporting_timestep": option("TIMES", "REPORTING TIMESTEP"),
            "start_clocktime": option("TIMES", "START CLOCKTIME"),
        },
        "pipe_total_length_m": round(sum(pipe_lengths), 2),
        "pipe_diameter_counts": dict(diameters.most_common()),
        "_pipes": {r[0]: (float(r[3]), r[4]) for r in pipes if len(r) > 4},
        "_junctions": [r[0] for r in sections.get("JUNCTIONS", [])],
        "_sections": sections,
    }
    return summary


def diff_inps(first, second, label_first, label_second):
    pipes_a, pipes_b = first["_pipes"], second["_pipes"]
    common = set(pipes_a) & set(pipes_b)
    length_diff = [p for p in common if abs(pipes_a[p][0] - pipes_b[p][0]) > 1e-6]
    diameter_diff = [p for p in common if pipes_a[p][1] != pipes_b[p][1]]
    ratios = [pipes_a[p][0] / pipes_b[p][0] for p in length_diff if pipes_b[p][0]]
    count_keys = ["JUNCTIONS", "RESERVOIRS", "TANKS", "PIPES", "PUMPS", "VALVES", "PATTERNS",
                  "CURVES", "CONTROLS"]
    return {
        "a": {"label": label_first, "file": first["file"]},
        "b": {"label": label_second, "file": second["file"]},
        "identical_files": first["md5"] == second["md5"],
        "element_counts": {k: {"a": first["counts"][k], "b": second["counts"][k]}
                           for k in count_keys},
        "valves_by_type": {"a": first["counts"]["VALVES_BY_TYPE"],
                           "b": second["counts"]["VALVES_BY_TYPE"]},
        "pipes_only_in_a": sorted(set(pipes_a) - set(pipes_b)),
        "pipes_only_in_b": sorted(set(pipes_b) - set(pipes_a)),
        "pipes_common": len(common),
        "pipes_with_length_difference": len(length_diff),
        "pipes_with_diameter_difference": len(diameter_diff),
        "length_ratio_a_over_b": ({"min": round(min(ratios), 4), "max": round(max(ratios), 4),
                                   "median": round(sorted(ratios)[len(ratios) // 2], 4)}
                                  if ratios else None),
        "total_length_m": {"a": first["pipe_total_length_m"], "b": second["pipe_total_length_m"]},
        "options_differences": {k: {"a": first["options"][k], "b": second["options"][k]}
                                for k in first["options"]
                                if first["options"][k] != second["options"][k]},
    }


def summarise_rpt(path):
    info = {"file": rel(path), "md5": md5_of(path), "size_bytes": os.path.getsize(path)}
    warnings_count = 0
    node_periods = 0
    pressures = []
    in_node_table = False
    with open(path, "r", encoding="utf-8", errors="replace") as handle:
        for raw in handle:
            line = raw.strip()
            if line.startswith("Input File:"):
                info["input_file_referenced"] = line.split(":", 1)[1].strip()
            elif line.startswith("Scenario:"):
                info["scenario"] = line.split(":", 1)[1].strip()
            elif line.startswith("Date:") and "run_date" not in info:
                info["run_date"] = line.split(":", 1)[1].strip()
            elif "Version" in line and "epanet_version" not in info and line.startswith("*"):
                info["epanet_version"] = line.strip("* ").strip()
            if "WARNING" in line.upper():
                warnings_count += 1
            if line.startswith("Node Results"):
                node_periods += 1
                in_node_table = True
                continue
            if line.startswith("Link Results") or line.startswith("Page "):
                in_node_table = False if line.startswith("Link Results") else in_node_table
            if in_node_table:
                parts = line.split()
                if len(parts) >= 4 and re.match(r"^J", parts[0]):
                    try:
                        pressures.append(float(parts[3]))
                    except ValueError:
                        pass
    info["warning_lines"] = warnings_count
    info["node_results_headers (incl. page continuations)"] = node_periods
    if pressures:
        info["junction_pressure_m"] = {"min": min(pressures), "max": max(pressures),
                                       "values_read": len(pressures)}
    return info


# ---------------------------------------------------------------------------------------------
# main per-ULB analysis
# ---------------------------------------------------------------------------------------------

EXPECTED_WORDS = {"PIPE", "JUNCTION", "FCV", "TCV", "VALVES", "ISOLATION", "TANK", "CONSUMERS",
                  "SCADA", "ELEMENTS", "ZONE", "BOUNDARY", "DMA", "SUB", "TUBEWELLS", "PUMPS",
                  "PUMP", "BAREILLY", "LAKHIMPUR", "FARRUKHABAD", "ETAWAH", "JHANSI", "TUBEWELL",
                  "CONSUMER", "CONNECTION", "MODEL", "OUTPUT", "WITH", "WITHOUT", "LENGTH",
                  "APPROVED", "ULB", "GIS", "GEOJSON", "EPANET", "FILES", "INP", "BOUND",
                  "SUBDMA", "WTP", "PRV", "SCV", "ISO", "UTM", "REPORT"}
IGNORE_WORDS = {"N", "UTM44N", "SOURCETOEND", "OUTPUTWITHOUT", "REPRTWITH"}


def misspelling_findings(paths):
    findings = []
    seen = set()
    for path in paths:
        base = os.path.splitext(os.path.basename(path))[0]
        for token in re.findall(r"[A-Za-z]+", base):
            upper = token.upper()
            if upper in EXPECTED_WORDS or upper in IGNORE_WORDS or len(upper) < 4:
                continue
            match = difflib.get_close_matches(upper, EXPECTED_WORDS, n=1, cutoff=0.75)
            if match:
                key = (upper, match[0], os.path.dirname(rel(path)))
                if key in seen:
                    continue
                seen.add(key)
                findings.append({"token": token, "probably": match[0], "file": os.path.splitext(rel(path))[0] + ".*"})
    return findings


DMA_FIELD_CANDIDATES = ["DMA_NO", "DMA"]
SUBDMA_FIELD_CANDIDATES = ["SUB_DMA_NO", "SUB-DMA", "SUB_DMA"]
SUBDMA_VALUE_RE = re.compile(r"SUB\s*-?_?DMA[-_ ]?\d+[A-Z]|^\d+[A-Z]$", re.I)
DMA_VALUE_RE = re.compile(r"^DMA[-_ ]?\d+$", re.I)
ROAD_VALUE_RE = re.compile(r"road|^(BT|CC|IL|KC|BR)$", re.I)


def pick_field(rows, candidates, value_re):
    """Pick the candidate field whose values best match value_re; report every candidate."""
    report = {}
    best, best_score = None, 0
    if not rows:
        return None, report
    for name in rows[0].keys():
        if name.upper() not in [c.upper() for c in candidates] and not (
                candidates is DMA_FIELD_CANDIDATES and name == "OD"):
            continue
        values = [r[name] for r in rows]
        score = sum(1 for v in values if isinstance(v, str) and value_re.search(v.strip()))
        report[name] = score
        if score > best_score:
            best, best_score = name, score
    return best, report


def analyse_variant(ulb_name, ulb, variant):
    gis_dir = os.path.join(SOURCE, variant["gis"])
    layers = []
    data = {}
    all_paths = []
    for base in sorted(os.listdir(gis_dir)):
        path = os.path.join(gis_dir, base)
        all_paths.append(path)
        if not base.lower().endswith(".shp"):
            continue
        layer_class = classify_layer(os.path.splitext(base)[0])
        try:
            info, rows, shapes, epsg = read_shapefile(path, layer_class)
        except Exception as error:  # noqa: BLE001
            layers.append({"file": rel(path), "error": str(error)})
            continue
        layers.append(info)
        data.setdefault(layer_class, []).append({"info": info, "rows": rows, "shapes": shapes,
                                                 "epsg": epsg})
    geojson_layers = []
    if variant.get("geojson"):
        gj_dir = os.path.join(SOURCE, variant["geojson"])
        for base in sorted(os.listdir(gj_dir)):
            if not base.lower().endswith(".geojson"):
                continue
            path = os.path.join(gj_dir, base)
            all_paths.append(path)
            try:
                geojson_layers.append(read_geojson(path, classify_layer(os.path.splitext(base)[0])))
            except Exception as error:  # noqa: BLE001
                geojson_layers.append({"file": rel(path), "error": str(error)})
    return layers, geojson_layers, data, all_paths


def first(data, layer_class):
    items = data.get(layer_class) or []
    return items[0] if items else None


def analyse_ulb(ulb_name, ulb, findings):
    result = {"ulb": ulb_name, "source_folder": ulb["folder"], "variants": {}}
    variant_data = {}
    every_path = []
    for variant in ulb["variants"]:
        layers, geojson_layers, data, paths = analyse_variant(ulb_name, ulb, variant)
        every_path.extend(paths)
        variant_data[variant["variant"]] = data
        result["variants"][variant["variant"]] = {
            "gis_folder": variant["gis"],
            "geojson_folder": variant.get("geojson"),
            "shapefile_layers": layers,
            "geojson_layers": geojson_layers,
        }
        # GeoJSON vs shapefile feature-count comparison
        shp_counts = collections.defaultdict(list)
        for layer in layers:
            if "layer_class" in layer:
                shp_counts[layer["layer_class"]].append(layer["feature_count"])
        gj_counts = collections.defaultdict(list)
        for layer in geojson_layers:
            if "layer_class" in layer:
                gj_counts[layer["layer_class"]].append(layer["feature_count"])
        mismatch = {k: {"shapefile": shp_counts.get(k), "geojson": gj_counts.get(k)}
                    for k in set(shp_counts) | set(gj_counts)
                    if sorted(shp_counts.get(k, [])) != sorted(gj_counts.get(k, []))
                    } if variant.get("geojson") else {}
        if not variant.get("geojson"):
            findings.append({"ulb": ulb_name, "severity": "low", "category": "missing_layer",
                             "finding": "no GeoJSON copies supplied (shapefiles only)",
                             "source": variant["gis"]})
        result["variants"][variant["variant"]]["geojson_vs_shapefile_count_mismatch"] = mismatch
        for klass, counts in mismatch.items():
            findings.append({"ulb": ulb_name, "severity": "medium", "category": "geojson_mismatch",
                             "finding": f"{variant['variant']}: {klass} feature count differs between "
                                        f"shapefile {counts['shapefile']} and GeoJSON {counts['geojson']}",
                             "source": variant.get("geojson")})
        # GeoJSON layers that have no shapefile twin
        for layer in geojson_layers:
            if layer.get("layer_class") and layer["layer_class"] not in shp_counts:
                findings.append({"ulb": ulb_name, "severity": "low", "category": "missing_layer",
                                 "finding": f"GeoJSON layer ({layer['layer_class']}) has no shapefile "
                                            f"counterpart", "source": layer["file"]})

    # pick the primary variant (first) for the network summary
    primary_variant = ulb["variants"][0]["variant"]
    data = variant_data[primary_variant]
    network = {"primary_variant": primary_variant}

    # ---- boundary polygons ---------------------------------------------------------------
    dma_polygons, subdma_polygons = [], []
    polygon_source = {}
    if ulb_name == "Jhansi":
        sub = first(data, "subdma_boundary")
        if sub:
            path = os.path.join(SOURCE, sub["info"]["file"])
            subdma_polygons = polygons_from_shapefile(path, lambda r, p: r.get("LABEL") or "(no name)")
            polygon_source["sub_dma"] = sub["info"]["file"] + " (field LABEL)"
            groups = collections.defaultdict(list)
            for name, geom in subdma_polygons:
                match = re.search(r"(\d+)[A-Z]$", name)
                groups["DMA-%02d (derived from %s)" % (int(match.group(1)), "SUBDMA_" + match.group(1) + "*")
                       if match else "(unparsed)"].append(geom)
            dma_polygons = [(k, unary_union(v)) for k, v in sorted(groups.items())]
            polygon_source["dma"] = ("no DMA polygon layer; DMA areas derived by dissolving "
                                     "Jhansi_SUBDMA polygons on the digit of LABEL")
    elif ulb_name == "Etawah":
        dma = first(data, "dma_boundary")
        if dma:
            path = os.path.join(SOURCE, dma["info"]["file"])
            dma_polygons = polygons_from_shapefile(path, lambda r, p: r.get("LABEL") or "(no name)")
            polygon_source["dma"] = dma["info"]["file"] + " (field LABEL)"
    if ulb.get("boundary_folder"):
        bdir = os.path.join(SOURCE, BOUNDARY_DIR, ulb["boundary_folder"], "GIS")
        for base in sorted(os.listdir(bdir)):
            if not base.lower().endswith(".shp"):
                continue
            stem = os.path.splitext(base)[0]
            polys = polygons_from_shapefile(os.path.join(bdir, base),
                                            lambda r, p: os.path.splitext(os.path.basename(p))[0])
            if stem.upper().startswith("SUB DMA"):
                subdma_polygons.extend(polys)
            elif stem.upper().startswith("DMA"):
                dma_polygons.extend(polys)
        polygon_source["dma"] = (f"{BOUNDARY_DIR}/{ulb['boundary_folder']}/GIS/DMA-*.shp "
                                 "(name taken from FILE NAME; polygons carry no name attribute)")
        if subdma_polygons:
            polygon_source["sub_dma"] = (f"{BOUNDARY_DIR}/{ulb['boundary_folder']}/GIS/SUB DMA-*.shp "
                                         "(name taken from FILE NAME)")
    network["boundary_polygons"] = {
        "dma": [{"name": n, "area_km2": round(g.area / 1e6, 4), "valid": g.is_valid}
                for n, g in dma_polygons],
        "sub_dma": [{"name": n, "area_km2": round(g.area / 1e6, 4), "valid": g.is_valid}
                    for n, g in subdma_polygons],
        "source": polygon_source,
    }

    # ---- attribute DMA / sub-DMA per layer -----------------------------------------------
    def attribute_block(layer_class):
        item = first(data, layer_class)
        if not item:
            return None
        rows = item["rows"]
        dma_field, dma_scores = pick_field(rows, DMA_FIELD_CANDIDATES, DMA_VALUE_RE)
        sub_field, sub_scores = pick_field(rows, SUBDMA_FIELD_CANDIDATES, SUBDMA_VALUE_RE)
        block = {"layer": item["info"]["file"], "count": len(rows),
                 "dma_field": dma_field, "sub_dma_field": sub_field,
                 "field_match_scores": {"dma": dma_scores, "sub_dma": sub_scores}}
        if dma_field:
            block["per_dma"] = count_values(rows, dma_field)
        if sub_field:
            block["per_sub_dma"] = count_values(rows, sub_field)
        if dma_polygons:
            block["spatial_per_dma_polygon"] = spatial_counts(item["shapes"], dma_polygons)
        if subdma_polygons:
            block["spatial_per_sub_dma_polygon"] = spatial_counts(item["shapes"], subdma_polygons)
        return block

    counts = {}
    for klass in ["pipe", "junction", "consumer", "valve_fcv", "valve_tcv", "valve_prv", "valve_scv",
                  "valve_isolation", "tank", "tubewell", "pump", "wtp", "scada"]:
        items = data.get(klass) or []
        counts[klass] = sum(len(i["rows"]) for i in items)
    network["counts"] = counts

    pipe = first(data, "pipe")
    if pipe:
        rows = pipe["rows"]
        length_field = "LENGTH" if "LENGTH" in rows[0] else None
        network["pipes"] = attribute_block("pipe")
        network["pipes"]["material_counts"] = count_values(rows, "MATERIAL") if "MATERIAL" in rows[0] else None
        network["pipes"]["diameter_counts"] = count_values(rows, "D") if "D" in rows[0] else None
        if length_field:
            network["pipes"]["total_LENGTH_field_m"] = round(sum(float(r[length_field] or 0) for r in rows), 2)
        if "USER_L" in rows[0]:
            network["pipes"]["total_USER_L_field_m"] = round(sum(float(r["USER_L"] or 0) for r in rows), 2)
            network["pipes"]["USER_L?_counts"] = count_values(rows, "USER_L?")
        network["pipes"]["total_geometric_length_m"] = round(sum(line_length(s) for s in pipe["shapes"]), 2)
        for road_field in ("ROAD", "ROAD_TYPE"):
            if road_field in rows[0]:
                network["pipes"]["road_type_counts"] = count_values(rows, road_field)
    if first(data, "junction"):
        network["junctions"] = attribute_block("junction")
    if first(data, "consumer"):
        network["consumers"] = attribute_block("consumer")
        consumer_rows = first(data, "consumer")["rows"]
        # consumers -> DMA through their associated junction label, when junction has a DMA field
        assoc_field = next((f for f in ("AL", "LABEL1") if f in consumer_rows[0]), None)
        # the associated element is a pipe (P-xxx) or junction (J-xxx) label
        if assoc_field:
            lookup, used = {}, {}
            for klass in ("junction", "pipe"):
                item = first(data, klass)
                if not item:
                    continue
                field, _ = pick_field(item["rows"], DMA_FIELD_CANDIDATES, DMA_VALUE_RE)
                sub_field, _ = pick_field(item["rows"], SUBDMA_FIELD_CANDIDATES, SUBDMA_VALUE_RE)
                used[klass] = {"dma_field": field, "sub_dma_field": sub_field}
                for r in item["rows"]:
                    lookup[r.get("LABEL")] = (r.get(field) if field else None,
                                              r.get(sub_field) if sub_field else None)
            prefixes = collections.Counter(re.sub(r"-.*", "", str(r.get(assoc_field)))
                                           for r in consumer_rows)
            dma_counter, sub_counter = collections.Counter(), collections.Counter()
            for r in consumer_rows:
                key = r.get(assoc_field)
                if key not in lookup:
                    dma_counter["(associated element not found)"] += 1
                    sub_counter["(associated element not found)"] += 1
                    continue
                dma_value, sub_value = lookup[key]
                dma_counter["(blank)" if is_blank(dma_value) else dma_value] += 1
                sub_counter["(blank)" if is_blank(sub_value) else sub_value] += 1
            network["consumers"]["per_dma_via_associated_element"] = {
                "consumer_field": assoc_field, "associated_label_prefixes": dict(prefixes),
                "lookup_fields": used, "per_dma": dict(dma_counter.most_common()),
                "per_sub_dma": dict(sub_counter.most_common())}
        dup = sum(c - 1 for c in collections.Counter(r.get("LABEL") for r in consumer_rows).values() if c > 1)
        network["consumers"]["duplicate_LABEL_values"] = dup

    valves = {}
    for klass, label in [("valve_fcv", "FCV"), ("valve_tcv", "TCV"), ("valve_prv", "PRV"),
                         ("valve_scv", "SCV"), ("valve_isolation", "ISOLATION/SV")]:
        item = first(data, klass)
        if item:
            entry = {"layer": item["info"]["file"], "count": len(item["rows"]),
                     "labels": [r.get("LABEL") for r in item["rows"]]}
            if dma_polygons:
                entry["spatial_per_dma_polygon"] = spatial_counts(item["shapes"], dma_polygons)
            if subdma_polygons:
                entry["spatial_per_sub_dma_polygon"] = spatial_counts(item["shapes"], subdma_polygons)
            valves[label] = entry
    network["valves"] = valves
    # inlet / sub-inlet meters: valve labels containing "FM"
    meters = []
    for label, entry in valves.items():
        for value in entry["labels"]:
            if value and re.search(r"FM", value, re.I):
                meters.append({"valve_type": label, "label": value})
    network["inlet_meters_in_valve_labels"] = meters

    for klass in ("tank", "tubewell", "pump", "wtp"):
        item = first(data, klass)
        if item:
            keep = [k for k in ("LABEL", "DIAMETER", "BASEELEV", "INIT_ELEV", "MAX_ELEV", "MINELEV",
                                "ELEV", "PUMP_DEF", "PUMP_HEAD", "TOTQ") if k in item["rows"][0]]
            network[klass + "s"] = {
                "layer": item["info"]["file"], "count": len(item["rows"]),
                "items": [{k: r.get(k) for k in keep} for r in item["rows"]],
            }
    scada = first(data, "scada")
    if scada:
        rows = scada["rows"]
        network["scada"] = {
            "layer": scada["info"]["file"], "count": len(rows),
            "elmtype_counts": count_values(rows, "ELMTYPE"),
            "signal_type_counts (FIELD_(LA))": count_values(rows, "FIELD_(LA)") if "FIELD_(LA)" in rows[0] else None,
            "elements": [{"LABEL": r.get("LABEL"), "ELMTYPE": r.get("ELMTYPE"),
                          "ELEMENTL": r.get("ELEMENTL"), "FIELD_(LA)": r.get("FIELD_(LA)")} for r in rows],
            "label_prefix_counts": dict(collections.Counter(
                re.sub(r"-.*", "", r.get("LABEL") or "") for r in rows).most_common()),
        }
    else:
        network["scada"] = None

    # DMA / sub-DMA lists as found
    def values_like(block_key, field_key, value_re):
        block = network.get(block_key) or {}
        field = block.get(field_key)
        counts_key = "per_dma" if field_key == "dma_field" else "per_sub_dma"
        if not field:
            return []
        return sorted(v for v in (block.get(counts_key) or {}) if isinstance(v, str) and value_re.search(v))

    network["dma_list"] = {
        "from_pipes": values_like("pipes", "dma_field", DMA_VALUE_RE),
        "from_junctions": values_like("junctions", "dma_field", DMA_VALUE_RE),
        "from_consumers": values_like("consumers", "dma_field", DMA_VALUE_RE),
        "from_boundary_polygons": [p["name"] for p in network["boundary_polygons"]["dma"]],
        "field_used": {k: (network.get(k) or {}).get("dma_field") for k in ("pipes", "junctions", "consumers")},
    }
    network["sub_dma_list"] = {
        "from_pipes": values_like("pipes", "sub_dma_field", SUBDMA_VALUE_RE),
        "from_junctions": values_like("junctions", "sub_dma_field", SUBDMA_VALUE_RE),
        "from_consumers": values_like("consumers", "sub_dma_field", SUBDMA_VALUE_RE),
        "from_boundary_polygons": [p["name"] for p in network["boundary_polygons"]["sub_dma"]],
        "field_used": {k: (network.get(k) or {}).get("sub_dma_field") for k in ("pipes", "junctions", "consumers")},
    }
    result["network"] = network

    # ---- paired GIS variant comparison ---------------------------------------------------
    if len(ulb["variants"]) == 2:
        a_name, b_name = ulb["variants"][0]["variant"], ulb["variants"][1]["variant"]
        comp = {}
        for klass in sorted(set(variant_data[a_name]) | set(variant_data[b_name])):
            ca = sum(len(i["rows"]) for i in variant_data[a_name].get(klass, []))
            cb = sum(len(i["rows"]) for i in variant_data[b_name].get(klass, []))
            comp[klass] = {a_name: ca, b_name: cb}
        pa, pb = first(variant_data[a_name], "pipe"), first(variant_data[b_name], "pipe")
        pipe_comp = {}
        if pa and pb:
            la = {r["LABEL"]: r for r in pa["rows"]}
            lb = {r["LABEL"]: r for r in pb["rows"]}
            common = set(la) & set(lb)
            pipe_comp = {
                "total_LENGTH": {a_name: round(sum(float(r["LENGTH"] or 0) for r in pa["rows"]), 2),
                                 b_name: round(sum(float(r["LENGTH"] or 0) for r in pb["rows"]), 2)},
                "total_USER_L": {a_name: round(sum(float(r.get("USER_L") or 0) for r in pa["rows"]), 2),
                                 b_name: round(sum(float(r.get("USER_L") or 0) for r in pb["rows"]), 2)},
                "USER_L?": {a_name: count_values(pa["rows"], "USER_L?"),
                            b_name: count_values(pb["rows"], "USER_L?")},
                "pipes_LENGTH_differs": sum(1 for k in common if la[k]["LENGTH"] != lb[k]["LENGTH"]),
                "pipes_D_differs": sum(1 for k in common if la[k]["D"] != lb[k]["D"]),
            }
        result["gis_variant_comparison"] = {"feature_counts": comp, "pipes": pipe_comp}

    # ---- EPANET ---------------------------------------------------------------------------
    inps = []
    parsed = {}
    for variant in ulb["variants"]:
        for inp in variant["inp"]:
            path = os.path.join(SOURCE, inp)
            if not os.path.exists(path):
                inps.append({"file": inp, "error": "missing"})
                continue
            summary = summarise_inp(path)
            parsed[inp] = summary
            # GIS vs INP consistency (pipes / junctions by label)
            gis_pipe = first(variant_data[variant["variant"]], "pipe")
            gis_junction = first(variant_data[variant["variant"]], "junction")
            consistency = {}
            if gis_pipe:
                gis_labels = {r.get("LABEL") for r in gis_pipe["rows"]}
                inp_labels = set(summary["_pipes"])
                consistency["gis_pipe_labels_found_in_inp"] = len(gis_labels & inp_labels)
                consistency["gis_pipe_labels_not_in_inp"] = len(gis_labels - inp_labels)
                consistency["inp_pipes_not_in_gis"] = len(inp_labels - gis_labels)
            if gis_junction:
                gis_labels = {r.get("LABEL") for r in gis_junction["rows"]}
                inp_labels = set(summary["_junctions"])
                consistency["gis_junction_labels_found_in_inp"] = len(gis_labels & inp_labels)
                consistency["gis_junction_labels_not_in_inp"] = len(gis_labels - inp_labels)
                consistency["inp_junctions_not_in_gis"] = len(inp_labels - gis_labels)
            summary["gis_consistency"] = consistency
            inps.append({k: v for k, v in summary.items() if not k.startswith("_")})
    result["epanet"] = inps
    if ulb_name in INP_PAIRS:
        a, b = INP_PAIRS[ulb_name]
        result["epanet_version_diff"] = diff_inps(parsed[a], parsed[b], "with 10% length",
                                                  "without 10% length")
    if ulb.get("rpt"):
        result["epanet_reports"] = [summarise_rpt(os.path.join(SOURCE, p)) for p in ulb["rpt"]]

    # ---- boundary folder inventory -------------------------------------------------------
    if ulb.get("boundary_folder"):
        binv = []
        for sub in ("GIS", "GEOJSON"):
            bdir = os.path.join(SOURCE, BOUNDARY_DIR, ulb["boundary_folder"], sub)
            if not os.path.isdir(bdir):
                continue
            for base in sorted(os.listdir(bdir)):
                path = os.path.join(bdir, base)
                every_path.append(path)
                klass = classify_layer(os.path.splitext(base)[0])
                if base.lower().endswith(".shp"):
                    info, _, _, _ = read_shapefile(path, klass)
                    binv.append(info)
                elif base.lower().endswith(".geojson"):
                    binv.append(read_geojson(path, klass))
        result["boundary_folder_layers"] = binv

    # ---- data-quality findings -----------------------------------------------------------
    add_findings(ulb_name, ulb, result, variant_data, findings, every_path)
    return result


def add_findings(ulb_name, ulb, result, variant_data, findings, every_path):
    network = result["network"]
    primary = variant_data[network["primary_variant"]]

    def add(severity, category, text, source):
        findings.append({"ulb": ulb_name, "severity": severity, "category": category,
                         "finding": text, "source": source})

    for item in misspelling_findings(every_path):
        add("low", "file_name", f"File name token '{item['token']}' looks like a misspelling of "
                                f"'{item['probably']}'", item["file"])

    # CRS problems
    inferred = {}
    for variant in result["variants"].values():
        for layer in variant["shapefile_layers"] + variant["geojson_layers"]:
            crs = layer.get("crs") or {}
            if crs.get("note"):
                add("medium", "crs", crs["note"], layer["file"])
            elif crs.get("epsg_inferred_from_parameters"):
                inferred.setdefault(crs.get("name"), []).append(layer["file"])
            elif layer.get("format") == "shapefile" and crs.get("epsg") is None:
                add("medium", "crs", "CRS could not be resolved from the .prj", layer["file"])
    for crs_name, files in inferred.items():
        add("low", "crs", f"{len(files)} .prj file(s) named '{crs_name}' have no EPSG code pyproj can match "
                          f"with confidence; parameters are WGS 84 / UTM 44N, treated as EPSG:32644: "
                          + ", ".join(os.path.basename(f) for f in files), os.path.dirname(files[0]))

    # wrong field content
    for klass in ("pipe", "junction", "consumer"):
        item = first(primary, klass)
        if not item:
            continue
        rows = item["rows"]
        for name in rows[0].keys():
            values = [r[name] for r in rows if isinstance(r[name], str) and r[name].strip()]
            if not values:
                continue
            if "DMA" in name.upper():
                road = sum(1 for v in values if ROAD_VALUE_RE.search(v))
                if road > len(values) / 2:
                    add("high", "wrong_field_content",
                        f"{klass} field '{name}' holds road types, not sub-DMA "
                        f"({count_values(rows, name)})", item["info"]["file"])
            if name.upper() == "OD":
                dma_like = sum(1 for v in values if re.search(r"DMA", v, re.I))
                if dma_like:
                    add("high", "wrong_field_content",
                        f"{klass} field 'OD' (outside diameter) holds DMA / feeder names "
                        f"({count_values(rows, name)})", item["info"]["file"])
                non_int = sum(1 for v in values if re.match(r"^\d+\.\d+$", v))
                if non_int:
                    add("low", "inconsistent_format",
                        f"{klass} field 'OD' mixes integer and decimal text ({non_int} values like '200.0')",
                        item["info"]["file"])
        # naming inconsistency inside one DMA field
        block_key = {"pipe": "pipes", "junction": "junctions", "consumer": "consumers"}[klass]
        block = network.get(block_key) or {}
        field = block.get("dma_field")
        if field:
            dma_vals = [v for v in (block.get("per_dma") or {}) if isinstance(v, str) and DMA_VALUE_RE.search(v)]
            normalised = collections.defaultdict(list)
            for v in dma_vals:
                normalised[re.sub(r"[-_ ]", "", v.upper())].append(v)
            for key, spellings in normalised.items():
                if len(spellings) > 1:
                    add("medium", "inconsistent_naming",
                        f"{klass} field '{field}' spells the same DMA several ways: " +
                        ", ".join(f"'{s}' ({block['per_dma'][s]})" for s in spellings),
                        item["info"]["file"])
            blank = (block.get("per_dma") or {}).get("(blank)", 0)
            if blank:
                add("medium", "missing_dma", f"{blank} of {block['count']} {klass} features have a blank "
                                             f"'{field}'", item["info"]["file"])
        elif klass == "consumer":
            add("medium", "missing_dma", "consumer layer has no DMA or sub-DMA attribute; DMA can only be "
                                         "derived spatially or via the associated junction",
                item["info"]["file"])
        elif klass == "junction":
            add("low", "missing_dma", "junction layer has no DMA attribute", item["info"]["file"])

    # GIS DMA count vs boundary folder / polygons
    gis_dmas = set()
    for key in ("from_pipes", "from_junctions", "from_consumers"):
        gis_dmas.update(re.sub(r"[-_ ]", "", v.upper()).replace("DMA0", "DMA")
                        for v in network["dma_list"][key])
    poly_dmas = network["dma_list"]["from_boundary_polygons"]
    if poly_dmas and gis_dmas and len(set(poly_dmas)) != len(gis_dmas):
        add("high", "conflicting_dma_count",
            f"attribute data name {len(gis_dmas)} DMA(s) {sorted(network['dma_list']['from_pipes'] or network['dma_list']['from_consumers'])} "
            f"but the boundary polygons give {len(poly_dmas)}: {poly_dmas}",
            network["boundary_polygons"]["source"].get("dma"))
    gis_subs = set()
    for key in ("from_pipes", "from_junctions", "from_consumers"):
        gis_subs.update(re.sub(r"[^0-9A-Z]", "", v.upper()).replace("SUBDMA0", "").replace("SUBDMA", "")
                        for v in network["sub_dma_list"][key])
    poly_subs = network["sub_dma_list"]["from_boundary_polygons"]
    if gis_subs and not poly_subs:
        add("medium", "missing_layer",
            f"attribute data name {len(gis_subs)} sub-DMAs but no sub-DMA polygon exists in the boundary "
            f"folder", network["boundary_polygons"]["source"].get("dma"))

    # polygons / CAD boundaries without names
    for variant_name, vdata in variant_data.items():
        for klass in ("dma_boundary", "subdma_boundary", "zone_boundary"):
            for item in vdata.get(klass, []):
                info = item["info"]
                if info["geometry_type"].startswith("POLYLINE"):
                    closed = 0
                    for shp in item["shapes"]:
                        pts = shp.points
                        if pts and tuple(pts[0]) == tuple(pts[-1]):
                            closed += 1
                    layers = [r.get("Layer") for r in item["rows"]]
                    add("medium", "boundary_not_polygon",
                        f"{klass} is a CAD POLYLINE layer ({info['feature_count']} lines, {closed} closed), "
                        f"not polygons; only the CAD 'Layer' text identifies them: {layers}", info["file"])
                if "Text" in (item["rows"][0] if item["rows"] else {}):
                    texts = {r.get("Text") for r in item["rows"]}
                    if texts <= {"SOLID", "ANSI31", ""}:
                        pass
    if ulb.get("boundary_folder"):
        unnamed = [l["file"] for l in result.get("boundary_folder_layers", [])
                   if l["format"] == "shapefile" and l["layer_class"] in ("dma_boundary", "subdma_boundary")]
        if unnamed:
            add("medium", "unnamed_polygons",
                f"{len(unnamed)} DMA/sub-DMA polygons in the boundary folder carry no name attribute "
                f"(fields are CAD Layer/Text/EntityHand; Text holds hatch pattern SOLID/ANSI31); the name "
                f"exists only in the file name", f"{BOUNDARY_DIR}/{ulb['boundary_folder']}/GIS")
        # z-geometry
        z_layers = [l["file"] for l in result.get("boundary_folder_layers", [])
                    if l["format"] == "shapefile" and l["geometry_type"].endswith("Z")]
        if z_layers:
            add("low", "geometry_type", f"{len(z_layers)} boundary layers are POLYGONZ while the rest are "
                                        f"2-D POLYGON", f"{BOUNDARY_DIR}/{ulb['boundary_folder']}/GIS")

    # identical-geometry layers with different names
    for variant_name, vdata in variant_data.items():
        md5s = collections.defaultdict(list)
        for klass, items in vdata.items():
            for item in items:
                md5s[item["info"]["md5_shp"]].append(item["info"]["file"])
        for files in md5s.values():
            if len(files) > 1:
                add("high", "duplicate_layer", "these layers have byte-identical geometry (.shp): " +
                    " | ".join(files), files[0])

    # spatial-only observations for consumers
    consumers = network.get("consumers") or {}
    for key in ("spatial_per_dma_polygon", "spatial_per_sub_dma_polygon"):
        block = consumers.get(key)
        if block and block.get("(outside all)"):
            add("medium", "outside_boundary",
                f"{block['(outside all)']} of {consumers['count']} consumers fall outside every "
                f"{'DMA' if 'dma_polygon' in key and 'sub' not in key else 'sub-DMA'} polygon",
                network["boundary_polygons"]["source"].get("dma" if "sub" not in key else "sub_dma"))
    if consumers.get("duplicate_LABEL_values"):
        add("low", "duplicate_id", f"{consumers['duplicate_LABEL_values']} duplicate consumer LABEL value(s) "
                                   f"(values not shown - personal field)", consumers.get("layer"))
    for key in ("pipes", "junctions"):
        block = network.get(key) or {}
        poly = block.get("spatial_per_dma_polygon")
        if poly and poly.get("(outside all)"):
            add("low", "outside_boundary", f"{poly['(outside all)']} of {block['count']} {key} lie outside "
                                           f"every DMA polygon (feeder / rising main expected)", block.get("layer"))

    # SCADA
    scada = network.get("scada")
    if scada:
        unattached = [e["LABEL"] for e in scada["elements"] if e["ELMTYPE"] in ("<None>", "", None)]
        if unattached:
            add("medium", "scada_unattached",
                f"{len(unattached)} of {scada['count']} SCADA elements are not attached to a model element "
                f"(ELMTYPE '<None>'): {unattached}", scada["layer"])
        prefixes = sorted({re.match(r"^[A-Z]{2}", e["LABEL"] or "").group(0)
                           for e in scada["elements"] if re.match(r"^[A-Z]{2}", e["LABEL"] or "")})
        if len(prefixes) > 1:
            add("low", "inconsistent_naming", f"SCADA LABELs use more than one ULB prefix: {prefixes}",
                scada["layer"])
    else:
        add("medium", "missing_layer", "no SCADA elements layer in this ULB's GIS folder",
            ulb["variants"][0]["gis"])

    # tanks with zero levels
    tanks = network.get("tanks")
    if tanks:
        for t in tanks["items"]:
            if t.get("MAX_ELEV") == 0 and t.get("INIT_ELEV") == 0:
                add("low", "missing_values", f"tank '{t.get('LABEL')}' has INIT_ELEV and MAX_ELEV = 0",
                    tanks["layer"])

    # EPANET
    for inp in result["epanet"]:
        if "error" in inp:
            add("high", "unreadable", f"EPANET file problem: {inp['error']}", inp["file"])
            continue
        c = inp["gis_consistency"]
        if c.get("gis_pipe_labels_not_in_inp") or c.get("inp_pipes_not_in_gis"):
            add("low", "gis_inp_mismatch",
                f"GIS pipe labels vs INP pipe IDs: {c.get('gis_pipe_labels_found_in_inp')} matched, "
                f"{c.get('gis_pipe_labels_not_in_inp')} GIS-only, {c.get('inp_pipes_not_in_gis')} INP-only",
                inp["file"])
    md5_seen = collections.defaultdict(list)
    for inp in result["epanet"]:
        if "md5" in inp:
            md5_seen[inp["md5"]].append(inp["file"])
    for files in md5_seen.values():
        if len(files) > 1:
            add("high", "duplicate_model", "byte-identical EPANET files under different names: " +
                " | ".join(files), files[0])
    for rpt in result.get("epanet_reports", []) or []:
        ref = rpt.get("input_file_referenced")
        if ref and not any(os.path.basename(i["file"]) == ref for i in result["epanet"]):
            add("medium", "report_mismatch", f"report says it was produced from '{ref}', which is not in "
                                             f"the folder", rpt["file"])
    diff = result.get("epanet_version_diff")
    if diff and diff["pipes_with_length_difference"] == 0:
        add("medium", "versions_identical", "with/without-10% EPANET models have identical pipe lengths",
            diff["a"]["file"])
    if diff and diff["length_ratio_a_over_b"]:
        ratio = diff["length_ratio_a_over_b"]
        if ratio["max"] > 1.15 or ratio["min"] < 1.0:
            add("low", "length_uplift_not_uniform",
                f"'with 10%' / 'without 10%' pipe-length ratio ranges {ratio['min']}..{ratio['max']} "
                f"(median {ratio['median']}), i.e. the uplift is not a flat 10% on every pipe",
                diff["a"]["file"])
    comp = (result.get("gis_variant_comparison") or {}).get("pipes")
    if comp and comp.get("pipes_LENGTH_differs") == 0:
        add("medium", "gis_versions_same_geometry",
            f"the two GIS versions carry identical pipe LENGTH values ({comp['total_LENGTH']}); only the "
            f"USER_L? flag differs ({comp['USER_L?']}). The 10% uplift lives in USER_L "
            f"({comp['total_USER_L']}) and in the EPANET file", ulb["variants"][1]["gis"])

    # GIS valve layers vs EPANET valves
    gis_valves = {k: v["count"] for k, v in network["valves"].items()}
    for inp in result["epanet"]:
        by_type = inp.get("counts", {}).get("VALVES_BY_TYPE", {})
        for vtype in ("FCV", "TCV", "PRV"):
            if by_type.get(vtype, 0) != gis_valves.get(vtype, 0):
                add("medium", "gis_inp_mismatch",
                    f"EPANET has {by_type.get(vtype, 0)} {vtype} but the GIS has "
                    f"{gis_valves.get(vtype, 0)} {vtype} features", inp["file"])
        break  # one model per ULB is enough (versions share counts)

    # CAD boundary lines with repeated names
    for variant_name, vdata in variant_data.items():
        for klass in ("dma_boundary", "subdma_boundary"):
            for item in vdata.get(klass, []):
                layers = [r.get("Layer") for r in item["rows"] if r.get("Layer")]
                repeated = {k: c for k, c in collections.Counter(layers).items() if c > 1}
                if repeated:
                    add("low", "duplicate_boundary_name",
                        f"{klass} lines repeat CAD Layer names {repeated} ({len(layers)} lines)",
                        item["info"]["file"])
        break

    # misspelt attribute values
    pipe = first(primary, "pipe")
    if pipe:
        for name in pipe["rows"][0]:
            values = {r[name] for r in pipe["rows"] if isinstance(r[name], str)}
            for value in values:
                if re.search(r"Interlocak|Comon_", value):
                    add("low", "misspelt_value", f"pipe field '{name}' value '{value}' is misspelt",
                        pipe["info"]["file"])


def main():
    if not os.path.isdir(SOURCE):
        sys.exit(f"source folder not found: {SOURCE}")
    findings = []
    out = {
        "generated_by": "wms-mock/scripts/v13/read-gis.py",
        "source_root": SOURCE,
        "privacy_note": ("Consumer/connection layers: only technical fields carry sample values; "
                         "other fields are listed by name with personal=true and no values."),
        "ulbs": {},
    }
    for ulb_name, ulb in ULBS.items():
        out["ulbs"][ulb_name] = analyse_ulb(ulb_name, ulb, findings)
    out["findings"] = findings
    os.makedirs(os.path.dirname(OUTPUT), exist_ok=True)
    with open(OUTPUT, "w", encoding="utf-8") as handle:
        json.dump(out, handle, indent=1, ensure_ascii=False, default=str)
    print(f"wrote {OUTPUT}: {len(out['ulbs'])} ULBs, {len(findings)} findings")


if __name__ == "__main__":
    main()
