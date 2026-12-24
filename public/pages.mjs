// Base configuration in the two Rev K pilot guides, without add-on displays.
const common = {
  WPT: [
    "WPT",
    "RUNWAY",
    "FREQUENCY",
    "APT_APR",
    "ARRIVAL",
    "DEPARTURE",
    "INT",
    "NDB",
    "VOR",
    "USER",
  ],
  AUX: ["AUX", "UTILITY", "SETUP1", "SETUP2"],
  NRST: [
    "NRST",
    "N_INT",
    "N_NDB",
    "N_VOR",
    "N_USER",
    "CENTER",
    "FSS",
    "AIRSPACE",
  ],
  FPL: ["FPL", "CATALOG"],
};
export const titles = {
  NAV: "Default NAV",
  MAP: "Map",
  TERRAIN: "Terrain",
  TRAFFIC: "Traffic",
  ADSB: "ADS-B Status",
  NAVCOM: "NAVCOM",
  POSITION: "Position",
  SAT: "Satellite Status",
  VNAV: "Vertical Navigation",
  WPT: "Airport Location",
  RUNWAY: "Airport Runway",
  FREQUENCY: "Airport Frequency",
  APT_APR: "Airport Approach",
  ARRIVAL: "Airport Arrival",
  DEPARTURE: "Airport Departure",
  INT: "Intersection",
  NDB: "NDB",
  VOR: "VOR",
  USER: "User Waypoint",
  AUX: "Flight Planning",
  UTILITY: "Utility",
  SETUP1: "Setup 1",
  SETUP2: "Setup 2",
  NRST: "Nearest Airports",
  N_INT: "Nearest Intersections",
  N_NDB: "Nearest NDB",
  N_VOR: "Nearest VOR",
  N_USER: "Nearest User Wpt",
  CENTER: "Nearest Center",
  FSS: "Nearest FSS",
  AIRSPACE: "Nearest Airspace",
  FPL: "Active Flight Plan",
  CATALOG: "Flight Plan Catalog",
};
const aux430 = {
  AUX: [
    "Fuel Planning",
    "Trip Planning",
    "Density Alt / TAS / Winds",
    "Crossfill",
    "Scheduler",
  ],
  UTILITY: [
    "Checklists",
    "Flight Timers",
    "Trip Statistics",
    "RAIM Prediction",
    "Sunrise / Sunset",
    "Software Versions",
    "Database Versions",
    "Terrain Database Versions",
  ],
  SETUP1: [
    "Airspace Alarms",
    "CDI / Alarms",
    "Units / Mag Var",
    "Position / Map Datum",
    "Date / Time",
  ],
  SETUP2: [
    "Display",
    "Nearest Airport Criteria",
    "SBAS Selection",
    "COM Configuration",
  ],
};
// The 500W consolidates the setup pages and splits the version pages.
const aux530 = {
  AUX: [...aux430.AUX.slice(0, 3), "Scheduler", "Crossfill"],
  UTILITY: [
    ...aux430.UTILITY.slice(0, 4),
    "Software Versions",
    "Database Versions",
    "Terrain Database Versions",
  ],
  SETUP1: [
    "CDI / Alarms",
    "Units / Position",
    "Date / Time",
    "Display Backlight",
    "Nearest Airport Criteria",
    "Data Field Configuration",
    "COM Configuration",
  ],
  SETUP2: ["SBAS Selection"],
};
export const auxLists = (compact) => (compact ? aux430 : aux530);
export const groups = ["NAV", "WPT", "AUX", "NRST"];
export function stack(compact, equipped = false) {
  const NAV = [
    "NAV",
    "MAP",
    ...(equipped ? ["TRAFFIC"] : []),
    "TERRAIN",
    "NAVCOM",
    ...(compact ? ["POSITION", "SAT", "VNAV"] : ["SAT"]),
  ];
  return {
    ...common,
    NAV,
    AUX: equipped ? [...common.AUX, "ADSB"] : common.AUX,
  };
}
export function groupOf(page, compact, equipped = false) {
  const pages = stack(compact, equipped);
  return Object.keys(pages).find((g) => pages[g].includes(page));
}
export function coordinates(p) {
  return p.slice(0, 2).map((v, i) => {
    const min = Math.round(Math.abs(v) * 60000);
    return (
      (i ? (v < 0 ? "W" : "E") : v < 0 ? "S" : "N") +
      String(Math.floor(min / 60000)).padStart(i ? 3 : 2, "0") +
      "°" +
      ((min % 60000) / 1000).toFixed(3).padStart(6, "0") +
      "'"
    );
  });
}
// Intersect the projected ten-minute ground track with each boundary.
// Surface-relative SUA limits need local relief. Standard flight levels
// use a nominal pressure altitude, without a local altimeter correction.
export function airspaceStatus(
  row,
  pos,
  track,
  speed,
  altitude,
  buffer,
  ground = null,
) {
  const [, , lo, lc, hi, hc, , , exclusive] = row.bounds;
  const limit = (v, c) =>
    c === "AGL"
      ? ground == null
        ? NaN
        : ground + v
      : c === "?"
        ? NaN
        : Number(v);
  const vertical =
    (lc === "SFC" || altitude + buffer >= limit(lo, lc)) &&
    (hc === "UNL" ||
      (exclusive
        ? altitude - buffer < limit(hi, hc)
        : altitude - buffer <= limit(hi, hc)));
  const base = {
    ...row,
    vertical,
    priority: 4,
    status: "EDGE",
    message: "",
    minutes: null,
  };
  if (!vertical)
    return { ...base, status: row.within ? "ABOVE/BELOW" : "EDGE" };
  if (row.within)
    return {
      ...base,
      priority: 0,
      status: "INSIDE OF AIRSPACE",
      message: "Inside Airspace",
    };
  const near = row.d <= 2;
  let first = Infinity;
  if (speed > 0 && row.d <= speed / 6 + 0.1) {
    const rad = Math.PI / 180,
      x = (speed / 60) * Math.sin(track * rad),
      y = (speed / 60) * Math.cos(track * rad),
      lonScale = 60 * Math.cos(pos[0] * rad);
    for (const ring of [row.ring, ...(row.holes || [])])
      for (let i = 1; i < ring.length; i++) {
        const [a, b] = ring[i - 1],
          [c, d] = ring[i],
          dx = (c - a) * lonScale,
          dy = (d - b) * 60;
        const det = x * dy - y * dx;
        if (Math.abs(det) < 1e-10) continue;
        const px = (a - pos[1]) * lonScale,
          py = (b - pos[0]) * 60;
        const t = (px * dy - py * dx) / det,
          u = (px * y - py * x) / det;
        if (t >= 0 && u >= 0 && u <= 1) first = Math.min(first, t);
      }
  }
  if (first <= 10)
    return {
      ...base,
      minutes: first,
      priority: near ? 1 : 2,
      status: near ? "AHEAD <2 NM" : "AHEAD",
      message: near
        ? "Airspace near and ahead"
        : "Airspace ahead -- less than 10 minutes",
    };
  return near
    ? {
        ...base,
        priority: 3,
        status: "WITHIN 2 NM OF AIRSPACE",
        message: "Near airspace less than 2NM",
      }
    : base;
}
export function nearestIndex(db, pts, vector) {
  const f = db.facilities || {},
    sources = {
      NRST: [],
      N_INT: [],
      N_NDB: Object.entries(f.ndb || {}),
      N_VOR: [],
      N_USER: [],
      CENTER: (f.RCAG || []).map((p) => [p[2], p]),
      FSS: (f.RCO || []).map((p) => [p[2], p]),
      AIRSPACE: [...db.areas, ...(db.special?.areas || [])].map(
        ([type, ring, bounds, holes = []]) => [
          {
            SP: "PROHIBITED",
            SR: "RESTRICTED",
            SMOA: "MOA",
            SW: "WARNING",
            SA: "ALERT",
            SD: "DANGER",
          }[type] || "CLASS " + type,
          ring,
          bounds,
          type,
          holes,
          Math.min(...ring.map((p) => p[1])),
          Math.max(...ring.map((p) => p[1])),
        ],
      ),
    };
  const types = { APT: "NRST", FIX: "N_INT", NAV: "N_VOR" };
  for (const [k, p] of pts) if (types[p[2]]) sources[types[p[2]]].push([k, p]);
  let cache = {};
  // Rank the closest boundary segment of each simplified polygon, not its centroid.
  function boundary(ring, [lat, lon]) {
    let best = Infinity,
      point;
    const cos = Math.cos((lat * Math.PI) / 180);
    for (let i = 1; i < ring.length; i++) {
      const [a, b] = ring[i - 1],
        [d, e] = ring[i];
      const x = (a - lon) * cos,
        y = b - lat,
        dx = (d - a) * cos,
        dy = e - b;
      const t = Math.min(
        1,
        Math.max(0, -(x * dx + y * dy) / (dx * dx + dy * dy || 1)),
      );
      const dist = (x + t * dx) ** 2 + (y + t * dy) ** 2;
      if (dist < best) {
        best = dist;
        point = [b + (e - b) * t, a + (d - a) * t];
      }
    }
    return point;
  }
  return (name, pos, minLength = 0, surface = "Any") => {
    if (name === "N_USER")
      sources.N_USER = [...pts].filter(([, p]) => p[2] === "USER");
    const old = cache[name];
    if (
      old &&
      name !== "N_USER" &&
      old.minLength === minLength &&
      old.surface === surface &&
      vector(old.pos, pos)[0] < (name === "AIRSPACE" ? 0.025 : 0.2)
    )
      return old.rows;
    const results = [];
    for (const [k, p, bounds, type, holes, south, north] of sources[name]) {
      if (bounds && (south > pos[0] + 4 || north < pos[0] - 4)) continue;
      if (
        name === "NRST" &&
        (minLength || surface !== "Any") &&
        !f.airports?.[k]?.runways.some((r) => {
          const hard = /ASPH|CONC|BIT|PAVED/.test(r[3]),
            wet = /WATER/.test(r[3]);
          return (
            r[1] >= minLength &&
            (surface === "Any" ||
              (surface === "Hard only"
                ? hard
                : surface === "Water"
                  ? wet
                  : !wet))
          );
        })
      )
        continue;
      let fix = bounds ? boundary(p, pos) : p;
      if (bounds)
        for (const hole of holes) {
          const edge = boundary(hole, pos);
          if (vector(pos, edge)[0] < vector(pos, fix)[0]) fix = edge;
        }
      if (!fix || Math.abs(pos[0] - fix[0]) > 4) continue;
      const [d, b] = vector(pos, fix);
      if (d <= 200)
        results.push({
          id: k,
          p: fix,
          d,
          b,
          bounds,
          type,
          holes,
          within:
            bounds && inside(p, pos) && !holes.some((h) => inside(h, pos)),
          ring: bounds && p,
        });
    }
    const rows = results
      .sort((a, b) => a.d - b.d)
      .slice(0, name === "AIRSPACE" ? results.length : 25);
    cache[name] = { rows, pos, minLength, surface };
    return rows;
  };
}
// DOF records are latitude-sorted fixed-width entries, 12 bytes each.
// Binary search bounds the scan even over dense terminal areas.
export function obstacleIndex(buffer) {
  const view = new DataView(buffer),
    n = Math.floor(view.byteLength / 12);
  function lowerBound(key) {
    let a = 0,
      b = n;
    while (a < b) {
      const i = (a + b) >>> 1;
      if (view.getInt32(12 * i, true) < key * 1e5) a = i + 1;
      else b = i;
    }
    return a;
  }
  return ([lat, lon], distance) => {
    const dy = distance / 60,
      dx = dy / Math.max(0.05, Math.cos((lat * Math.PI) / 180));
    const last = lowerBound(lat + dy),
      rows = [];
    for (let i = lowerBound(lat - dy); i < last; i++) {
      const offset = i * 12,
        x = view.getInt32(offset + 4, true) / 1e5;
      if (Math.abs(((x - lon + 540) % 360) - 180) > dx) continue;
      rows.push([
        view.getInt32(offset, true) / 1e5,
        x,
        view.getInt16(offset + 8, true),
        view.getInt16(offset + 10, true),
      ]);
    }
    return rows;
  };
}
export function inside(ring, [lat, lon]) {
  let inRing = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [x, y] = ring[i],
      [a, b] = ring[j];
    if (y > lat !== b > lat && lon < ((a - x) * (lat - y)) / (b - y) + x)
      inRing = !inRing;
  }
  return inRing;
}
