const rad = Math.PI / 180,
  wrap = (a, n) => ((a % n) + n) % n;
export const hhmm = (minutes) => {
  const m = wrap(Math.round(minutes), 1440);
  return (
    String(Math.floor(m / 60)).padStart(2, "0") +
    ":" +
    String(m % 60).padStart(2, "0")
  );
};
// Fractional-year solar equations, zenith 90.833 degrees. East-positive longitude.
export function daylight([lat, lon], at, offset = 0) {
  const date = new Date(at);
  const n = Math.floor(
    (+date - Date.UTC(date.getUTCFullYear(), 0, 1)) / 86400000,
  );
  const g = (2 * Math.PI * n) / 365;
  const eq =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(g) -
      0.032077 * Math.sin(g) -
      0.014615 * Math.cos(2 * g) -
      0.040849 * Math.sin(2 * g));
  const dec =
    0.006918 -
    0.399912 * Math.cos(g) +
    0.070257 * Math.sin(g) -
    0.006758 * Math.cos(2 * g) +
    0.000907 * Math.sin(2 * g) -
    0.002697 * Math.cos(3 * g) +
    0.00148 * Math.sin(3 * g);
  const cos =
    Math.cos(90.833 * rad) / (Math.cos(lat * rad) * Math.cos(dec)) -
    Math.tan(lat * rad) * Math.tan(dec);
  if (Math.abs(cos) > 1)
    return Array(2).fill(cos > 1 ? "POLAR NIGHT" : "POLAR DAY");
  const delta = (4 * Math.acos(cos)) / rad,
    noon = 720 - 4 * lon - eq + offset;
  return [hhmm(noon - delta), hhmm(noon + delta)];
}
// Dry air and a subsonic approximation. No calibrated airspeed correction table.
export function airData({ alt, baro, temp, ias, heading, track, gs }) {
  const presAlt = alt + 1000 * (29.92 - baro);
  const rho = ((1 - 6.87535e-6 * presAlt) ** 5.2561 * 288.15) / (temp + 273.15);
  const da = (1 - rho ** (1 / 4.2561)) / 6.87535e-6;
  const tas = ias / Math.sqrt(rho);
  const north = tas * Math.cos(heading * rad) - gs * Math.cos(track * rad);
  const east = tas * Math.sin(heading * rad) - gs * Math.sin(track * rad);
  return {
    da: Math.round(da),
    tas: Math.round(tas),
    wind: Math.round(Math.hypot(north, east)),
    from: wrap(Math.round(Math.atan2(east, north) / rad), 360),
    headwind: Math.round(tas - gs * Math.cos((track - heading) * rad)),
  };
}
// A geometry exercise with synthetic circular orbits. Never use as a prediction.
export function sky([lat, lon], date, excluded = 0) {
  const t = date / 1000 / 86164;
  return Array.from({ length: 24 }, (_, i) => {
    const plane = Math.floor(i / 4),
      u = (2 * t + i / 4 + plane / 19) * 2 * Math.PI,
      omega = (plane / 6 - t) * 2 * Math.PI - lon * rad;
    const a = Math.cos(u),
      b = Math.cos(55 * rad) * Math.sin(u),
      z = Math.sin(55 * rad) * Math.sin(u);
    const x = a * Math.cos(omega) - b * Math.sin(omega),
      east = a * Math.sin(omega) + b * Math.cos(omega);
    const north = z * Math.cos(lat * rad) - x * Math.sin(lat * rad);
    const up = x * Math.cos(lat * rad) + z * Math.sin(lat * rad) - 6371 / 26560;
    return {
      id: i + 1,
      az: Math.atan2(east, north),
      el: Math.atan2(up, Math.hypot(north, east)) / rad,
    };
  }).filter((s) => s.id !== excluded && s.el >= 5);
}
function solution(sats) {
  if (sats.length < 5) return null;
  const rows = sats.map(({ az, el }) => [
    Math.cos(az) * Math.cos(el * rad),
    Math.sin(az) * Math.cos(el * rad),
    Math.sin(el * rad),
    1,
  ]);
  const a = Array.from({ length: 4 }, (_, i) =>
    Array.from({ length: 8 }, (_, j) =>
      j < 4
        ? rows.reduce((sum, row) => sum + row[i] * row[j], 0)
        : +(j - 4 === i),
    ),
  );
  for (let i = 0; i < 4; i++) {
    const p = a[i][i];
    if (Math.abs(p) < 1e-9) return null;
    for (let k = 0; k < 8; k++) a[i][k] /= p;
    for (let j = 0; j < 4; j++)
      if (i !== j) {
        const v = a[j][i];
        for (let k = 0; k < 8; k++) a[j][k] -= v * a[i][k];
      }
  }
  const covariance = a.map((row) => row.slice(4));
  return {
    horizontal: Math.sqrt(a[0][4] + a[1][5]),
    vertical: Math.sqrt(a[2][6]),
    rows,
    covariance,
  };
}
export const geometry = (sats) => solution(sats)?.horizontal ?? null;
// Least-squares residual check on simulated line-of-sight observations only.
// The injected error and thresholds are lesson parameters, not WAAS limits.
export function solveSky(sats, bias = new Map()) {
  const fit = (list) => {
    const s = solution(list);
    if (!s) return null;
    const { rows, covariance, horizontal, vertical } = s;
    const error = list.map((sat) => bias.get(sat.id) || 0);
    const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0);
    const rhs = covariance.map((_, i) =>
      dot(
        rows.map((row) => row[i]),
        error,
      ),
    );
    const state = covariance.map((row) => dot(row, rhs));
    return {
      horizontal,
      vertical,
      residual: Math.hypot(...rows.map((row, i) => dot(row, state) - error[i])),
    };
  };
  const all = fit(sats);
  if (!all) return { status: "Unavailable" };
  if (all.residual < 8) return { ...all, status: "Normal" };
  const candidates = sats
    .map((s) => ({ id: s.id, result: fit(sats.filter((t) => t.id !== s.id)) }))
    .filter((t) => t.result && t.result.residual < 8);
  return candidates.length === 1
    ? {
        ...candidates[0].result,
        status: "Excluded",
        excluded: candidates[0].id,
      }
    : { status: "Integrity" };
}
export function exclusionAvailable(sats) {
  return (
    sats.length >= 6 &&
    sats.every((s) => {
      const g = geometry(sats.filter((t) => t.id !== s.id));
      return g != null && g < 4;
    })
  );
}

// Query the 1-degree FAA CIFP AS grid. Sample great circles conservatively
// with overlapping discs. A missing cell invalidates the entire readout.
export function gridAltitude(grid, points, vector, advance) {
  if (!grid || !points.length || points.some((p) => !p || Math.abs(p[0]) >= 85))
    return null;
  let highest = 0;
  const visit = ([lat, lon], margin) => {
    const scale = 60 * Math.cos((Math.abs(lat) + 0.2) * rad);
    const dy = margin / 60,
      dx = margin / scale;
    for (let y = Math.floor(lat - dy); y <= Math.floor(lat + dy); y++)
      for (let x = Math.floor(lon - dx); x <= Math.floor(lon + dx); x++) {
        const d = Math.hypot(
          Math.max(0, y - lat, lat - y - 1) * 60,
          Math.max(0, x - lon, lon - x - 1) * scale,
        );
        if (d > margin) continue;
        const value = grid[y + "," + (wrap(x + 180, 360) - 180)];
        if (!Number.isFinite(value)) return false;
        highest = Math.max(highest, value);
      }
    return true;
  };
  if (!visit(points[0], 10)) return null;
  for (let i = 1; i < points.length; i++) {
    const from = points[i - 1],
      [distance, course] = vector(from, points[i]);
    const n = Math.max(1, Math.ceil(distance / 2));
    for (let j = 0; j <= n; j++) {
      const p = advance(from, course, (distance * j) / n);
      if (Math.abs(p[0]) >= 85 || !visit(p, Math.hypot(10, distance / (2 * n))))
        return null;
    }
  }
  return highest || null;
}

// Forward WGS84 grid conversion. Transverse Mercator uses the Krüger
// series through n^4. The two polar caps use UPS stereographic coordinates.
export function gridReference([lat, lon], format) {
  const a = 6378137,
    f = 1 / 298.257223563,
    e = Math.sqrt(f * (2 - f)),
    phi = lat * rad;
  const polar = lat < -80 || lat >= 84,
    south = lat < 0;
  let x,
    y,
    zone = "",
    band,
    cols,
    rows,
    x0 = 1,
    y0 = 0;
  const alpha = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  if (polar) {
    const t = Math.abs(phi),
      s = e * Math.sin(t);
    const rho =
      (2 *
        a *
        0.994 *
        Math.tan(Math.PI / 4 - t / 2) *
        ((1 + s) / (1 - s)) ** (e / 2)) /
      Math.sqrt((1 + e) ** (1 + e) * (1 - e) ** (1 - e));
    x = 2e6 + rho * Math.sin(lon * rad);
    y = 2e6 + (south ? 1 : -1) * rho * Math.cos(lon * rad);
    const i = (south ? 0 : 2) + (x >= 2e6 ? 1 : 0);
    band = "ABYZ"[i];
    cols = ["JKLPQRSTUXYZ", "ABCFGHJKLPQR", "RSTUXYZ", "ABCFGHJ"][i];
    rows = south ? alpha : alpha.slice(0, 14);
    y0 = south ? 8 : 13;
    x0 = x >= 2e6 ? 20 : y0;
  } else {
    let z = Math.max(1, Math.min(60, Math.floor((lon + 180) / 6) + 1));
    if (lat >= 56 && lat < 64 && lon >= 3 && lon < 12) z = 32;
    if (lat >= 72 && lon >= 0 && lon < 42)
      z = lon < 9 ? 31 : lon < 21 ? 33 : lon < 33 ? 35 : 37;
    const n = f / (2 - f),
      m = n * n,
      k = m * n,
      l = m * m;
    const coeff = [
      n / 2 - (2 * m) / 3 + (5 * k) / 16 + (41 * l) / 180,
      (13 * m) / 48 - (3 * k) / 5 + (557 * l) / 1440,
      (61 * k) / 240 - (103 * l) / 140,
      (49561 * l) / 161280,
    ];
    const scale = ((0.9996 * a) / (1 + n)) * (1 + m / 4 + l / 64);
    const delta = (lon - (z * 6 - 183)) * rad;
    const tau = Math.sinh(
      Math.asinh(Math.tan(phi)) - e * Math.atanh(e * Math.sin(phi)),
    );
    const xi = Math.atan2(tau, Math.cos(delta)),
      eta = Math.asinh(Math.sin(delta) / Math.hypot(tau, Math.cos(delta)));
    let north = xi,
      east = eta;
    coeff.forEach((c, i) => {
      const j = 2 * (i + 1);
      north += c * Math.sin(j * xi) * Math.cosh(j * eta);
      east += c * Math.cos(j * xi) * Math.sinh(j * eta);
    });
    x = 500000 + scale * east;
    y = (south ? 1e7 : 0) + scale * north;
    zone = String(z).padStart(2, "0");
    band = "CDEFGHJKLMNPQRSTUVWXX"[Math.floor((lat + 80) / 8)];
    cols = alpha.slice(((z - 1) % 3) * 8);
    rows = alpha.slice(0, 20);
    y0 = z % 2 ? 0 : -5;
  }
  if (format === "UTM/UPS")
    return [zone + band + " " + Math.round(x) + " E", Math.round(y) + " N"];
  const col = cols[Math.floor(x / 1e5) - x0],
    row = rows[(Math.floor(y / 1e5) - y0) % rows.length];
  const digits = (v) => String(Math.floor(v) % 100000).padStart(5, "0");
  return [zone + band + " " + col + row, digits(x) + " " + digits(y)];
}

// Printed pages 200-201 (400W) and 218-219 (500W). Nominal LP / LPV
// beam only. Distances and the lateral full-scale deflection are in NM.
export function approachScale(along, fafDistance, vectors, angular) {
  const threshold = 350 / 6076.12;
  const width = (nm) => threshold + Math.max(0, nm) * Math.tan(2 * rad);
  if (vectors && angular) return Math.min(1, width(along));
  const atFix = angular ? Math.min(0.3, width(fafDistance)) : 0.3;
  if (along <= fafDistance)
    return angular ? Math.min(atFix, width(along)) : atFix;
  return atFix + (1 - atFix) * Math.min(1, (along - fafDistance) / 2);
}
