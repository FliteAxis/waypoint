// Training rasters contain signed feet, with an explicit void sentinel.
const VOID = -32768,
  RAD = Math.PI / 180;
// GNS 500W Rev K, Terrain Alerts, p. 48. DOF also includes shorter objects.
const MIN_OBSTACLE_AGL = 200;
const wrap = (x) => (x < 0 ? x + 360 : x >= 360 ? x - 360 : x);
const east = (l, lon) => wrap(l - lon + 180) - 180;
export const terrainRanges = [1, 2, 5, 10, 25, 50, 100];
export function tileName([lat, lon]) {
  const north = Math.floor(lat) + 1,
    west = Math.floor(lon);
  return (
    (north < 0 ? "s" : "n") +
    String(Math.abs(north)).padStart(2, "0") +
    (west < 0 ? "w" : "e") +
    String(Math.abs(west)).padStart(3, "0")
  );
}
export function allowsDetail([lat, lon]) {
  const n = Math.floor(lat) + 1,
    w = Math.floor(lon);
  return (
    (n >= 25 && n <= 50 && w >= -126 && w <= -67) ||
    (n >= 51 && n <= 72 && w >= -180 && w <= -130)
  );
}
const fineID = (lat, lon) =>
  (Math.floor(lat) + 90) * 360 + Math.floor(lon) + 180;
const now = () => Date.now();
function coarsen(grid, ratio) {
  const size = 1200 / ratio,
    out = new Int16Array(size * size).fill(VOID);
  for (let r = 0; r < 1200; r++) {
    const to = Math.floor(r / ratio) * size;
    for (let x = 0; x < 1200; x++) {
      const i = to + Math.floor(x / ratio);
      out[i] = Math.max(out[i], grid[r * 1200 + x]);
    }
  }
  return out;
}
export class TerrainStore {
  base = new Map();
  detail = new Map();
  pending = new Map();
  failed = new Map();
  constructor(index, onReady = () => {}) {
    this.index = index || { base: false, details: {} };
    this.onReady = onReady;
    this.shift = index?.shift ?? 1 / 7200;
  }
  refresh(index) {
    for (const [key, value] of this.detail) {
      if (index.details[value.name] !== this.index.details[value.name])
        this.detail.delete(key);
    }
    this.index = index;
  }
  request(id, name) {
    const detailed = !!name,
      cache = detailed ? this.detail : this.base;
    const hit = cache.get(id);
    if (hit) {
      hit.seen = now();
      return;
    }
    const key = detailed ? "detail/" + name : "base/" + id;
    if (this.pending.has(key) || (this.failed.get(key) || 0) > now()) return;
    const load = async () => {
      try {
        // The local server sends Content-Encoding: gzip. Pages serves .bin
        // files verbatim, so decode that extra layer in the browser.
        const compressed = this.index.encoding === "gzip";
        const response = await fetch(
          "./terrain/" + key + (compressed ? ".bin" : ""),
        );
        if (!response.ok) throw Error("Missing elevation grid");
        const bytes = compressed
          ? await new Response(
              response.body.pipeThrough(new DecompressionStream("gzip")),
            ).arrayBuffer()
          : await response.arrayBuffer();
        if (bytes.byteLength !== 2 * (detailed ? 1200 : 240) ** 2)
          throw Error("Incomplete elevation grid");
        const data = new Int16Array(bytes);
        cache.set(
          id,
          detailed
            ? {
                name,
                data,
                medium: coarsen(data, 4),
                wide: coarsen(data, 10),
                seen: now(),
              }
            : { data, seen: now() },
        );
        this.failed.delete(key);
        if (cache.size > (detailed ? 12 : 220)) {
          const oldest = [...cache].sort((a, b) => a[1].seen - b[1].seen)[0][0];
          cache.delete(oldest);
        }
      } catch {
        this.failed.set(key, now() + 60000);
      } finally {
        this.pending.delete(key);
        this.onReady();
      }
    };
    this.pending.set(key, load());
  }
  // Fetch only local tiles. Prefetch along all headings so turns don't expose
  // blank strips. Longitude wraps at the international date line.
  prepare([lat, lon], radius) {
    const dy = radius / 60,
      dx = dy / Math.max(0.12, Math.cos(lat * RAD));
    if (this.index.base) {
      const y = (84 - this.shift - lat) / 2,
        x = wrap(180 + this.shift + lon) / 2;
      for (
        let row = Math.max(0, Math.floor(y - dy / 2));
        row <= Math.min(69, Math.floor(y + dy / 2));
        row++
      )
        for (
          let col = Math.floor(x - dx / 2);
          col <= Math.floor(x + dx / 2);
          col++
        )
          this.request(row * 180 + ((col + 180) % 180));
    }
    // Use the coarser base at very wide ranges to avoid excessive detail loads.
    for (
      let j = Math.floor(lat - Math.min(dy, 0.6));
      j <= Math.floor(lat + Math.min(dy, 0.6));
      j++
    )
      for (
        let i = Math.floor(lon - Math.min(dx, 0.6));
        i <= Math.floor(lon + Math.min(dx, 0.6));
        i++
      ) {
        const name = tileName([j, i]);
        if (this.index.details[name]) this.request(fineID(j, i), name);
      }
  }
  source([lat, lon]) {
    const item = this.detail.get(fineID(lat, lon));
    if (item) {
      const y = Math.min(1199, Math.floor((Math.floor(lat) + 1 - lat) * 1200));
      const x = Math.min(1199, Math.floor((lon - Math.floor(lon)) * 1200));
      if (item.data[y * 1200 + x] !== VOID) return "3DEP";
    }
    return this.sample(lat, lon) == null ? "No data" : "GMTED2010";
  }
  sample(lat, lon, scale = 0) {
    lon = wrap(lon + 180) - 180;
    const fine = this.detail.get(fineID(lat, lon));
    if (fine) {
      const size = scale > 0.25 ? 120 : scale > 0.075 ? 300 : 1200;
      const field =
        size === 1200 ? fine.data : size === 300 ? fine.medium : fine.wide;
      const y = Math.min(
        size - 1,
        Math.floor((Math.floor(lat) + 1 - lat) * size),
      );
      const x = Math.min(size - 1, Math.floor((lon - Math.floor(lon)) * size));
      const value = field[y * size + x];
      if (value !== VOID) return value;
    }
    const x = Math.floor(wrap(180 + this.shift + lon) * 120),
      y = Math.floor((84 - this.shift - lat) * 120);
    if (y < 0 || y >= 16800) return null;
    const cell = this.base.get(Math.floor(y / 240) * 180 + Math.floor(x / 240));
    const value = cell?.data[(y % 240) * 240 + (x % 240)];
    return value == null || value === VOID ? null : value;
  }
}
export function viewport(pos, track, nm, sector, L, B) {
  const w = 640 - L,
    center = L + w / 2;
  const radius = sector
    ? Math.min(B * 0.885, (w / 2 - 7) / Math.sin(Math.PI / 3))
    : B * 0.49;
  const y = sector ? B - 25 : B / 2;
  const step = nm / radius,
    cos = Math.cos(track * RAD),
    sin = Math.sin(track * RAD);
  const parallel = 60 * Math.max(0.12, Math.cos(pos[0] * RAD));
  function point(right, forward) {
    return [
      pos[0] + ((forward * cos - right * sin) * step) / 60,
      wrap(180 + pos[1] + ((right * cos + forward * sin) * step) / parallel) -
        180,
    ];
  }
  function project([lat, lon]) {
    const north = ((lat - pos[0]) * 60) / step,
      e = (east(lon, pos[1]) * parallel) / step;
    return [center + e * cos - north * sin, y - (north * cos + e * sin)];
  }
  const visible = (u, v) =>
    !sector ||
    (v <= y &&
      Math.abs(u - center) <= (y - v) * Math.sqrt(3) &&
      (u - center) ** 2 + (y - v) ** 2 <= radius ** 2);
  return { L, w, B, center, y, step, radius, sector, point, project, visible };
}
export function drawHeights(c, db, view, alt) {
  const { L, w, B, center, y, step, point, visible } = view;
  const img = c.createImageData(w, B),
    pixels = img.data;
  const origin = point(0, 0),
    across = point(1, 0),
    down = point(0, -1);
  const dx = across[0] - origin[0],
    dy = down[0] - origin[0],
    ex = east(across[1], origin[1]),
    ey = east(down[1], origin[1]);
  let missing = 0,
    shown = 0;
  for (let v = 0; v < B; v++) {
    const lat = origin[0] + (v - y) * dy,
      lon = origin[1] + (v - y) * ey;
    for (let u = 0; u < w; u++) {
      const offset = 4 * (v * w + u),
        a = u + L - center;
      pixels[offset + 3] = 255;
      if (!visible(u + L, v)) continue;
      const height = db.sample(lat + dx * a, lon + ex * a, step);
      if (height == null) {
        missing++;
        const color = (u + v) % 15 < 3 ? 65 : 25;
        pixels[offset] = pixels[offset + 1] = pixels[offset + 2] = color;
      } else {
        shown++;
        if (alt - height <= 1000) {
          pixels[offset] = alt - height <= 100 ? 238 : 255;
          pixels[offset + 1] = alt - height <= 100 ? 37 : 235;
          pixels[offset + 2] = alt - height <= 100 ? 32 : 0;
        }
      }
    }
  }
  c.putImageData(img, L, 0);
  return { missing, shown };
}

// Training projection. This deliberately uses a straight line and a fixed
// horizon. It is not Garmin's proprietary FLTA/PDA algorithm.
// Training approximation digitized from the PDA plot, 400W guide p.48.
// Heights are above sampled terrain. Never extrapolate past the diagram.
export function prematureDescent(nm, agl) {
  if (!Number.isFinite(nm) || nm <= 0.5 || nm > 15 || (nm <= 1 && agl < 125))
    return false;
  const profile = [
    [0.5, 0],
    [1, 115],
    [2, 215],
    [3, 275],
    [4, 320],
    [5, 350],
    [7, 370],
    [10, 385],
    [12, 405],
    [13, 435],
    [14, 505],
    [14.5, 570],
    [15, 700],
  ];
  for (let i = 1; i < profile.length; i++) {
    const [x0, y0] = profile[i - 1],
      [x, y] = profile[i];
    if (nm <= x) return agl < y0 + ((y - y0) * (nm - x0)) / (x - x0);
  }
  return false;
}
export function lookAhead({
  pos,
  track,
  altitude,
  speed,
  vs,
  mode,
  runway,
  inbound = false,
  obstacles,
  grid,
  advance,
  vector,
}) {
  if (speed < 30) return null;
  const distance = speed / 60;
  const ground = grid.sample(pos[0], pos[1]);
  if (ground == null) return null;
  const height = altitude - ground;
  const closeToRunway = runway ? vector(pos, runway)[0] : Infinity;
  if (
    mode === "approach" &&
    ((height < 200 && closeToRunway <= 0.5) ||
      (height < 125 && closeToRunway <= 1))
  )
    return null;
  const min = {
    enroute: [700, 500],
    terminal: [350, 300],
    approach: [150, 100],
    departure: [100, 100],
  }[mode][vs < 0 ? 1 : 0];
  let hazard = null;
  function consider(type, location, elevation, d) {
    const seconds = (d * 3600) / speed;
    const clearance = altitude + (vs * seconds) / 60 - elevation;
    if (clearance >= min) return;
    const warning = seconds <= 30 && clearance <= 100;
    if (
      !hazard ||
      (warning && !hazard.warning) ||
      (warning === hazard.warning && seconds < hazard.seconds)
    ) {
      hazard = { type, warning, location, seconds, clearance };
    }
  }
  // Use the same narrow training corridor for terrain and obstacles.
  // Sample the center first so equal hazards prefer the on-track point.
  const halfWidth = 0.08;
  const steps = Math.max(60, Math.ceil(distance / 0.04));
  for (let n = 0; n <= steps; n++) {
    const d = (distance * n) / steps;
    const center = advance(pos, track, d);
    for (const side of [0, -1, 1, -0.5, 0.5]) {
      const p = side
        ? advance(
            center,
            track + Math.sign(side) * 90,
            Math.abs(side) * halfWidth,
          )
        : center;
      const z = grid.sample(...p);
      if (z != null) consider("TERRAIN", p, z, d);
    }
  }
  for (const item of obstacles?.(pos, distance + 0.2) || []) {
    if (item[2] < MIN_OBSTACLE_AGL) continue;
    const [r, b] = vector(pos, item),
      delta = (b - track) * RAD,
      along = r * Math.cos(delta);
    if (
      along >= 0 &&
      along <= distance &&
      Math.abs(r * Math.sin(delta)) <= halfWidth
    )
      consider("OBSTACLE", item, item[3], along);
  }
  if (
    !hazard &&
    inbound &&
    mode === "approach" &&
    prematureDescent(closeToRunway, height)
  ) {
    return {
      type: "TERRAIN",
      caption: "TOO LOW - TERRAIN",
      warning: false,
      location: pos,
      seconds: 0,
      clearance: height,
    };
  }
  return hazard;
}

export function renderTerrain({
  c,
  db,
  view,
  track,
  nm,
  alt,
  metric,
  route,
  navaids,
  obstacles,
  pos,
  hazard,
  inhibited,
  ink,
}) {
  const { L, w, B, y, center, radius, visible, project, sector, step } = view;
  const { box, text, line, circle, black, cyan, white, green, yellow } = ink;
  const reach = sector ? nm : Math.hypot(w / 2, B / 2) * step;
  db.prepare(pos, reach + 0.1);
  const { missing, shown } = drawHeights(c, db, view, alt);
  const tag = (s, x, y, width, color = cyan, size = 17) => {
    box(x, y, width, size + 6, black);
    text(s, x + width / 2, y + size / 2 + 3, size, color, "center", width - 4);
  };
  if (!shown) {
    text(
      db.pending.size ? "LOADING TERRAIN" : "TERRAIN NOT AVAILABLE",
      center,
      B / 2,
      24,
      yellow,
      "center",
    );
    return "Unavailable";
  }
  c.save();
  c.beginPath();
  c.rect(L, 0, w, B);
  c.clip();
  if (sector) {
    c.beginPath();
    c.moveTo(center, y);
    c.arc(center, y, radius, (-Math.PI * 5) / 6, -Math.PI / 6);
    c.closePath();
    c.strokeStyle = "#077891";
    c.lineWidth = 1.5;
    c.stroke();
    c.clip();
  }
  const inside = (x, v) =>
    x >= L + 14 && x <= 627 && v > 24 && v < B - 25 && visible(x, v);
  c.setLineDash([3, 5]);
  for (const r of [radius, radius / 2]) circle(center, y, r, "#008aa4");
  c.setLineDash([]);
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    const tick = (r) => [center + Math.sin(a) * r, y - Math.cos(a) * r];
    line([tick(radius - 6), tick(radius)], cyan, 2);
  }
  if (navaids) {
    const occupied = [];
    const annotate = (id, x, v, color) => {
      if (
        Math.hypot(x - center, v - y) < 24 ||
        occupied.some(([a, b]) => Math.abs(a - x) < 66 && Math.abs(b - v) < 25)
      )
        return;
      occupied.push([x, v]);
      const width = id.length * 11 + 6;
      tag(
        id,
        Math.min(638 - width, Math.max(L + 1, x - width / 2)),
        v - 30,
        width,
        color,
        16,
      );
    };
    for (const [id, p] of navaids) {
      if (Math.abs(p[0] - pos[0]) > (reach + 0.1) / 60) continue;
      const [x, v] = project(p);
      if (!inside(x, v) || (p[2] === "NDB" && nm > 25)) continue;
      const color = p[2] === "APT" ? "#a8efff" : "#68bcff";
      circle(x, v, 5, black);
      circle(x, v, 4, color);
      if (p[2] === "APT")
        line(
          [
            [x - 3, v + 3],
            [x + 3, v - 3],
          ],
          color,
        );
      if (nm <= 50) annotate(id, x, v, white);
    }
    for (let i = 0; i < route.length; i++) {
      const { id, from, to } = route[i];
      const [x, v] = project(to);
      if (from) {
        line([project(from), [x, v]], black, 4);
        line([project(from), [x, v]], i === 0 ? "#ff57e4" : white, 2);
      }
      if (inside(x, v)) {
        circle(x, v, 6, "#ff57e4");
        annotate(id, x, v, "#ff93ef");
      }
    }
  }
  if (obstacles && nm <= 10) {
    const cells = new Map();
    for (const pt of obstacles(pos, reach)) {
      if (pt[2] < MIN_OBSTACLE_AGL) continue;
      const [x, v] = project(pt);
      if (!inside(x, v) || Math.hypot(x - center, v - y) < 21) continue;
      const key = Math.floor(x / 31) * 100 + Math.floor(v / 27);
      if (!cells.has(key) || cells.get(key)[2] < pt[3])
        cells.set(key, [x, v, pt[3], pt[2]]);
    }
    for (const [x, v, z, h] of cells.values()) {
      const color =
        alt - z <= 100 ? "#ff3732" : alt - z <= 1000 ? yellow : white;
      const triangle = [
        [x, v - 8],
        [x - 6, v + 5],
        [x + 6, v + 5],
        [x, v - 8],
      ];
      line(triangle, black, 5);
      line(triangle, color, 2);
      if (h >= 1000) circle(x, v, 10, color);
      if (nm <= 2)
        tag(
          String(metric ? Math.round(z * 0.3048) : z),
          x - 20,
          v + 7,
          40,
          color,
          13,
        );
    }
  }
  if (hazard && !inhibited && hazard.seconds > 0) {
    const [x, v] = project(hazard.location);
    const color = hazard.warning ? "#ff3a30" : yellow;
    c.setLineDash([8, 6]);
    line(
      [
        [center, y],
        [x, v],
      ],
      white,
      3,
    );
    c.setLineDash([]);
    for (const sign of [-1, 1]) {
      const points = [
        [x - 11, v - 11 * sign],
        [x + 11, v + 11 * sign],
      ];
      line(points, black, 8);
      line(points, color, 4);
    }
  }
  c.restore();
  const aircraft = [
    [0, -15],
    [2, -11],
    [2, -3],
    [15, 1],
    [15, 4],
    [2, 3],
    [2, 10],
    [7, 12],
    [7, 15],
    [-7, 15],
    [-7, 12],
    [-2, 10],
    [-2, 3],
    [-15, 4],
    [-15, 1],
    [-2, -3],
    [-2, -11],
    [0, -15],
  ].map(([x, v]) => [x + center, v + y]);
  line(aircraft, black, 5);
  line(aircraft, white, 1, true);
  const range = (value) => value + " NM";
  for (const r of [radius, radius / 2]) {
    const a = sector ? 0.68 : 0.82;
    const sx = center + Math.sin(a) * r,
      sy = y - Math.cos(a) * r;
    const label = range(r === radius ? nm : nm / 2);
    tag(label, sx - 31, Math.max(26, sy - 10), 65, cyan, 15);
  }
  tag(
    inhibited ? "TER INHB" : "TERRAIN",
    L,
    0,
    101,
    inhibited ? yellow : cyan,
    19,
  );
  tag(
    "TRK " + String(Math.round(track) % 360).padStart(3, "0") + "°",
    center - 52,
    0,
    104,
    cyan,
    18,
  );
  tag("GSL", 562, 0, 78, cyan, 15);
  tag(
    metric
      ? Math.round((alt * 0.3048) / 10) * 10 + " M"
      : Math.round(alt / 20) * 20 + " FT",
    537,
    20,
    103,
    green,
    21,
  );
  tag(sector ? "120°" : "360°", L, B - 23, 57, cyan, 16);
  const note = missing
    ? "HATCH = NO DATA"
    : !obstacles
      ? "OBSTACLES OFF"
      : nm <= 10
        ? "SIM • FAA OBSTACLES"
        : "SIM • " + db.source(pos);
  tag(note, 455, B - 21, 185, missing ? yellow : cyan, 15);
  return missing ? "Partial" : "Ready";
}
