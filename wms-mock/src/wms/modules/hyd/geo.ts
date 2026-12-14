// v1.4 §2.2 · Coordinates of the delivered EPANET models. Every delivered .inp is drawn in EPSG:32644 (WGS 84 / UTM 44N,
// metres), the frame of the GIS delivery. utmToLonLat is the Krüger series (accurate to well under a millimetre in a zone);
// scripts/v14/read-inp.mjs checks it against pyproj. fitSimilarity fits a local drawing frame to known points (V14-Q1).
// No imports: Node runs this file directly in the build scripts.

const A = 6378137, F = 1 / 298.257223563, K0 = 0.9996
const E = Math.sqrt(F * (2 - F)), N = F / (2 - F)
const N2 = N * N, N3 = N2 * N, N4 = N3 * N, N5 = N4 * N, N6 = N5 * N
const AA = A / (1 + N) * (1 + N2 / 4 + N4 / 64 + N6 / 256)
const BETA = [N / 2 - 2 / 3 * N2 + 37 / 96 * N3 - 1 / 360 * N4 - 81 / 512 * N5 + 96199 / 604800 * N6, 1 / 48 * N2 + 1 / 15 * N3 - 437 / 1440 * N4 + 46 / 105 * N5 - 1118711 / 3870720 * N6, 17 / 480 * N3 - 37 / 840 * N4 - 209 / 4480 * N5 + 5569 / 90720 * N6, 4397 / 161280 * N4 - 11 / 504 * N5 - 830251 / 7257600 * N6, 4583 / 161280 * N5 - 108847 / 3991680 * N6, 20648693 / 638668800 * N6]
const ALPHA = [N / 2 - 2 / 3 * N2 + 5 / 16 * N3 + 41 / 180 * N4 - 127 / 288 * N5 + 7891 / 37800 * N6, 13 / 48 * N2 - 3 / 5 * N3 + 557 / 1440 * N4 + 281 / 630 * N5 - 1983433 / 1935360 * N6, 61 / 240 * N3 - 103 / 140 * N4 + 15061 / 26880 * N5 + 167603 / 181440 * N6, 49561 / 161280 * N4 - 179 / 168 * N5 + 6601661 / 7257600 * N6, 34729 / 80640 * N5 - 3418889 / 1995840 * N6, 212378941 / 319334400 * N6]

/** UTM (zone, northern hemisphere by default) → [lon, lat] in degrees. */
export function utmToLonLat(x: number, y: number, zone = 44, north = true): [number, number] {
  const eta = (x - 500000) / (K0 * AA), xi = (north ? y : y - 10000000) / (K0 * AA)
  let xi1 = xi, eta1 = eta
  for (let j = 1; j <= 6; j++) { xi1 -= BETA[j - 1] * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta); eta1 -= BETA[j - 1] * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta) }
  const sh = Math.sinh(eta1), sx = Math.sin(xi1), cx = Math.cos(xi1)
  const tau1 = sx / Math.sqrt(sh * sh + cx * cx); let tau = tau1
  for (let i = 0; i < 10; i++) {
    const sig = Math.sinh(E * Math.atanh(E * tau / Math.sqrt(1 + tau * tau)))
    const ti = tau * Math.sqrt(1 + sig * sig) - sig * Math.sqrt(1 + tau * tau)
    const d = (tau1 - ti) / Math.sqrt(1 + ti * ti) * (1 + (1 - E * E) * tau * tau) / ((1 - E * E) * Math.sqrt(1 + tau * tau))
    tau += d; if (Math.abs(d) < 1e-13) break
  }
  const lon0 = ((zone - 1) * 6 - 180 + 3) * Math.PI / 180
  return [(lon0 + Math.atan2(sh, cx)) * 180 / Math.PI, Math.atan(tau) * 180 / Math.PI]
}

/** [lon, lat] → UTM metres in the given zone. */
export function lonLatToUtm(lon: number, lat: number, zone = 44): [number, number] {
  const lam = (lon - ((zone - 1) * 6 - 180 + 3)) * Math.PI / 180, phi = lat * Math.PI / 180
  const tau = Math.tan(phi), sig = Math.sinh(E * Math.atanh(E * tau / Math.sqrt(1 + tau * tau)))
  const tp = tau * Math.sqrt(1 + sig * sig) - sig * Math.sqrt(1 + tau * tau)
  const xip = Math.atan2(tp, Math.cos(lam)), etap = Math.asinh(Math.sin(lam) / Math.sqrt(tp * tp + Math.cos(lam) ** 2))
  let xi = xip, eta = etap
  for (let j = 1; j <= 6; j++) { xi += ALPHA[j - 1] * Math.sin(2 * j * xip) * Math.cosh(2 * j * etap); eta += ALPHA[j - 1] * Math.cos(2 * j * xip) * Math.sinh(2 * j * etap) }
  return [K0 * AA * eta + 500000, K0 * AA * xi]
}

/** Least-squares similarity transform (scale, rotation, shift) from pairs src → dst. Returns the map and the RMS residual. */
export function fitSimilarity(pairs: { src: [number, number]; dst: [number, number] }[]) {
  const n = pairs.length; if (n < 2) return null
  let sx = 0, sy = 0, dx = 0, dy = 0; for (const p of pairs) { sx += p.src[0]; sy += p.src[1]; dx += p.dst[0]; dy += p.dst[1] }
  sx /= n; sy /= n; dx /= n; dy /= n
  let a = 0, b = 0, d = 0
  for (const p of pairs) { const x = p.src[0] - sx, y = p.src[1] - sy, u = p.dst[0] - dx, v = p.dst[1] - dy; a += x * u + y * v; b += x * v - y * u; d += x * x + y * y }
  if (!d) return null
  const c = a / d, s = b / d
  const apply = (x: number, y: number): [number, number] => [c * (x - sx) - s * (y - sy) + dx, s * (x - sx) + c * (y - sy) + dy]
  const res = pairs.map(p => { const q = apply(p.src[0], p.src[1]); return Math.hypot(q[0] - p.dst[0], q[1] - p.dst[1]) })
  return { apply, scale: Math.hypot(c, s), rotation_deg: Math.atan2(s, c) * 180 / Math.PI, rms: Math.sqrt(res.reduce((t, r) => t + r * r, 0) / n), max: Math.max(...res), n }
}

/** True when a point looks like UTM 44N metres somewhere in Uttar Pradesh (zone 44 covers about 78°–84° E). */
export function looksLikeUtm44(x: number, y: number) { return x > 100000 && x < 900000 && y > 2600000 && y < 3400000 }

/** Metres between two lon/lat points (haversine). */
export function metres(a: [number, number], b: [number, number]) {
  const R = 6371008.8, r = Math.PI / 180, dLa = (b[1] - a[1]) * r, dLo = (b[0] - a[0]) * r
  const h = Math.sin(dLa / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(dLo / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}
