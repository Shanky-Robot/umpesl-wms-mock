// Vendored from Voltas-main frontend/src/lib/gisdecode.js — MIT License, Copyright (c) 2026 viveksridhar-ux.
// Used at build time only (scripts/build-gis.mjs) to expand the delivered town files into GeoJSON.
// The shape of a delivered town, and the one way to finish building it.
//
// A town reaches the app from GeoServer (lib/gisdata.js) and reaches PostGIS
// from the encoded delivery files (backend/gis/load-network.js). Both end here, so a
// town has exactly one definition whichever way it arrived — and the test that
// compares the two (a town decoded from the file against the same town read
// back from GeoServer) is comparing like with like.
//
// ⚠ Nothing in here invents a value. A pipe with no material in the delivery
// decodes to `material: null`, not to a guess, and every screen that groups by
// material has to show that bucket rather than quietly dropping the pipe. The
// only computed fields are marked: `lengthGeo` (the geodesic length of the
// pipe's own polyline, kept BESIDE the modelled length, never replacing it)
// and a consumer's `attach` point.

/** Undo the delta encoding. Empty string is an empty list, not [0]. */
function dec(s) {
  if (!s) return [];
  const parts = s.split(',');
  const out = new Array(parts.length);
  let run = 0;
  for (let i = 0; i < parts.length; i++) {
    run += +parts[i];
    out[i] = run;
  }
  return out;
}

/** Vocabulary lookup. Index 0 means the attribute was never surveyed. */
function word(vocab, i) {
  return i > 0 ? (vocab[i - 1] ?? null) : null;
}

/**
 * The closest point on a polyline to [lng, lat].
 *
 * ⚠ Degrees of longitude are SHORTER than degrees of latitude everywhere but
 * the equator, so longitude is multiplied by cos(lat) to make the two axes the
 * same unit before any distance is compared. At 27°N a degree of longitude is
 * 0.89 of a degree of latitude; getting that factor the wrong way up still puts
 * the foot on the line — any point between two vertices is — but it is the
 * wrong point on it, and the leader comes out consistently about 0.2 m long.
 * The result is divided back out, so callers still get lng/lat.
 */
function footOn(line, lng, lat) {
  if (!line || line.length < 2) return null;
  const kx = Math.cos((lat * Math.PI) / 180) || 1e-6;
  const px = lng * kx;
  let best = null;
  let bd2 = Infinity;
  for (let i = 1; i < line.length; i += 1) {
    const ax = line[i - 1][0] * kx; const ay = line[i - 1][1];
    const bx = line[i][0] * kx; const by = line[i][1];
    const vx = bx - ax; const vy = by - ay;
    const l2 = vx * vx + vy * vy;
    const tt = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * vx + (lat - ay) * vy) / l2)) : 0;
    const qx = ax + vx * tt; const qy = ay + vy * tt;
    const d2 = (px - qx) * (px - qx) + (lat - qy) * (lat - qy);
    if (d2 < bd2) { bd2 = d2; best = [qx / kx, qy]; }
  }
  return best;
}

/**
 * The derived parts of a town, from its delivered parts.
 *
 *   · each consumer's `attach` — where its leader line lands: the foot of the
 *     perpendicular on the pipe it is attached to, or the junction itself.
 *     Computed from the SAME polyline the map draws, so the line always
 *     touches the pipe rather than ending slightly off it.
 *   · `byNode`, the node index by id
 *   · `bbox` and `center`, from the nodes
 */
export function finishTown(parts) {
  const { nodes, pipes } = parts;
  const consumers = parts.consumers.map((c) => {
    let attach = null;
    if (c.pipeIndex >= 0 && pipes[c.pipeIndex]) attach = footOn(pipes[c.pipeIndex].line, c.lng, c.lat);
    else if (c.nodeIndex >= 0 && nodes[c.nodeIndex]) attach = [nodes[c.nodeIndex].lng, nodes[c.nodeIndex].lat];
    return { ...c, attach };
  });
  const lngs = nodes.map((n) => n.lng);
  const lats = nodes.map((n) => n.lat);
  const bbox = [Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)];
  return {
    ...parts,
    consumers,
    byNode: new Map(nodes.map((n, i) => [n.id, i])),
    bbox,
    center: [(bbox[0] + bbox[2]) / 2, (bbox[1] + bbox[3]) / 2],
  };
}

/**
 * One encoded delivery file (data/gis-delivered/<town>.js), expanded.
 *
 * Coordinates were quantised to 1e-6 degrees and delta-encoded into strings
 * when the delivery was first packed. This is what backend/gis/load-network.js reads
 * them with on the way INTO PostGIS; the browser never sees these files.
 */
export function decodeTown(t) {
  const [oLng, oLat] = t.o;
  const X = (v) => oLng + v / 1e6;
  const Y = (v) => oLat + v / 1e6;

  /* nodes ---------------------------------------------------------------- */
  const nIds = t.N.id ? t.N.id.split('|') : [];
  const nx = dec(t.N.x), ny = dec(t.N.y), nz = dec(t.N.z), nd = dec(t.N.d);
  const na = dec(t.N.a), ns = dec(t.N.s), nL = dec(t.N.L), nk = dec(t.N.kd);
  // ⚠ This list is junctions THEN tanks THEN reservoirs, because a pipe may end
  // on any of them and the index a pipe stores has to resolve to all three.
  const KIND = ['junction', 'tank', 'reservoir'];
  const nodes = nIds.map((id, i) => ({
    id,
    lng: X(nx[i]), lat: Y(ny[i]),
    elevation: nz[i] / 100,
    demand: nd[i] / 1e6,
    dma: word(t.V.nd, na[i]),
    sub: word(t.V.ns, ns[i]),
    linkNode: nL[i] === 1,
    kind: KIND[nk[i]] || 'junction',
  }));

  /* pipes ---------------------------------------------------------------- */
  const pIds = t.P.id ? t.P.id.split('|') : [];
  const pf = dec(t.P.f), pt = dec(t.P.t), pnv = dec(t.P.nv);
  const pvx = dec(t.P.vx), pvy = dec(t.P.vy);
  const pdia = dec(t.P.dia), pc = dec(t.P.c);
  const plen = dec(t.P.len), pgeo = dec(t.P.geo);
  const pm = dec(t.P.m), pr = dec(t.P.r), pa = dec(t.P.a), ps = dec(t.P.s);
  const pdup = dec(t.P.dup);

  let vcur = 0;
  const pipes = pIds.map((id, i) => {
    const a = nodes[pf[i]], b = nodes[pt[i]];
    const line = [];
    if (a) line.push([a.lng, a.lat]);
    for (let k = 0; k < pnv[i]; k++, vcur++) line.push([X(pvx[vcur]), Y(pvy[vcur])]);
    if (b) line.push([b.lng, b.lat]);
    return {
      id,
      from: a ? a.id : null,
      to: b ? b.id : null,
      fromIndex: pf[i], toIndex: pt[i],
      line,
      diameter: pdia[i] / 10,
      roughness: pc[i] / 10,
      length: plen[i] / 100,        // as modelled, the value EPANET solves
      lengthGeo: pgeo[i] / 100,     // computed from this polyline
      material: word(t.V.mat, pm[i]),
      road: word(t.V.road, pr[i]),
      dma: word(t.V.pd, pa[i]),
      sub: word(t.V.ps, ps[i]),
      duplicate: pdup[i] === 1,
    };
  });

  /* consumers ------------------------------------------------------------ */
  //
  // ⚠ `pipe` IS THE DELIVERED LINK, NOT THE NEAREST MAIN. The consumer layer
  // names the pipe — or, for ten of Jhansi's, the junction — that each
  // connection is attached to. `linkNearest: false` marks the ones where the
  // nearest main would have been a different pipe, which is a question for the
  // client rather than something to quietly correct.
  const cIds = t.C.id ? t.C.id.split('|') : [];
  const cx = dec(t.C.x), cy = dec(t.C.y), cb = dec(t.C.b);
  const ca = dec(t.C.a), cs = dec(t.C.s), cp = dec(t.C.p), cd = dec(t.C.dist);
  const cdup = dec(t.C.dup);
  const cNode = new Map((t.C.lj ? t.C.lj.split('|') : [])
    .map((s) => s.split(':').map(Number)).map(([i, n]) => [i, n]));
  const notNearest = new Set(dec(t.C.nn));
  const guessed = new Set(dec(t.C.fb));

  const consumers = cIds.map((id, i) => {
    const ni = cNode.has(i) ? cNode.get(i) : -1;
    const pi = ni >= 0 ? -1 : cp[i];
    return {
      id: id || null,
      lng: X(cx[i]), lat: Y(cy[i]),
      baseflow: cb[i] / 1000,
      dma: word(t.V.cd, ca[i]),
      sub: word(t.V.cs, cs[i]),
      pipeIndex: pi,
      pipe: pi >= 0 && pipes[pi] ? pipes[pi].id : null,
      nodeIndex: ni,
      node: ni >= 0 && nodes[ni] ? nodes[ni].id : null,
      linkKind: pi >= 0 ? 'pipe' : (ni >= 0 ? 'node' : null),
      distance: cd[i] / 10,   // metres to the link it is attached to
      linkNearest: !notNearest.has(i),
      linkGuessed: guessed.has(i),
      duplicate: cdup[i] === 1,
    };
  });

  /* Point layers keep every delivered attribute; x/y become lng/lat. */
  const point = ({ x, y, ...r }) => ({ ...r, lng: X(x), lat: Y(y) });
  const ringOf = (b) => {
    const rx = dec(b.x), ry = dec(b.y);
    return { label: b.label, ring: rx.map((v, i) => [X(v), Y(ry[i])]) };
  };

  return finishTown({
    key: t.k, code: t.c, name: t.n, inpFile: t.inp,
    nodes, pipes, consumers,
    tanks: (t.T || []).map(point),
    reservoirs: (t.R || []).map(point),
    pumps: (t.PU || []).map(point),
    valves: (t.VA || []).map(point),
    iso: (t.ISO || []).map(point),
    scv: (t.SCV || []).map(point),
    boundary: (t.B || []).map(ringOf),
    dmaBoundary: (t.DB || []).map(ringOf),
    options: t.opt || {},
    curves: t.curves || [],
    statusRows: t.statusRows || [],
  });
}
