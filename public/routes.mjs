// CIFP runway transitions, common routes and enroute transitions use separate records.
export function branches(source, name, kind, runway, transition) {
  const proc = source[name];
  const run = proc.runway?.[runway] || [],
    trans = proc.transition?.[transition] || [];
  const common =
    proc.common?.[runway] ||
    proc.common?.ALL ||
    Object.values(proc.common || {})[0] ||
    [];
  return kind === "departure"
    ? [...run, ...common, ...trans]
    : [...trans, ...common, ...run];
}
export function terminalPath(records, pts) {
  const fixes = [],
    breaks = [],
    details = [];
  let pending = [];
  for (const [type, id, alt, course] of records) {
    const manual = !["IF", "CF", "TF", "DF"].includes(type) || !pts.has(id);
    const note = [type, id, course ? Number(course) / 10 + "°" : "", alt]
      .filter(Boolean)
      .join(" ");
    if (manual) {
      pending.push(note);
      details.push(["MANUAL", note]);
      continue;
    }
    if (fixes.at(-1) === id) continue;
    if (pending.length || (type === "IF" && fixes.length))
      breaks.push([fixes.length, pending.join(" / ") || "DISCONTINUITY"]);
    fixes.push(id);
    details.push([id, [type, alt].join(" ")]);
    pending = [];
  }
  if (pending.length) breaks.push([fixes.length, pending.join(" / ")]);
  return { fixes, breaks, details };
}
// Model a route as an enroute core with optional terminal segments.
// Discontinuities are indexed by the first waypoint *after* the break.
export function assemble(core, departure, arrival) {
  const ids = [],
    gaps = new Map(),
    roles = new Map();
  function insert(segment, role) {
    if (!segment) return;
    const offset = ids.length;
    for (const [idx, note] of segment.breaks) gaps.set(offset + idx, note);
    for (const fix of segment.fixes) {
      roles.set(ids.length, role);
      ids.push(fix);
    }
  }
  ids.push(core[0]);
  insert(departure, "DP");
  if (core.length > 1) {
    ids.push(...core.slice(1, -1));
    insert(arrival, "STAR");
    ids.push(core.at(-1));
  } else if (arrival) {
    ids.length = 0;
    insert(arrival, "STAR");
    ids.push(core[0]);
  }
  return { ids, gaps, roles, core: core.slice(), departure, arrival };
}
export function closestLeg(route, point, pos, vector, advance, gaps) {
  let best;
  for (let i = 1; i < route.length; i++) {
    if (gaps?.has(i)) continue;
    const start = point(route[i - 1]),
      [length, brg] = vector(start, point(route[i]));
    // Great-circle along-track distance, clamped to the finite plan leg.
    const [d, b] = vector(start, pos);
    const radius = 3440.065;
    const angle = ((b - brg) * Math.PI) / 180;
    const along = Math.max(
      0,
      Math.min(
        length,
        radius *
          Math.atan2(
            Math.sin(d / radius) * Math.cos(angle),
            Math.cos(d / radius),
          ),
      ),
    );
    const intercept = advance(start, brg, along),
      distance = vector(pos, intercept)[0];
    if (!best || best.distance > distance) best = { i, intercept, distance };
  }
  return best;
}

// Virtual transfer card. Only read the small, data-only flight-plan XML subset.
// No HTML insertion, external resources, DTDs, stylesheets or remote lookups.
export function readTransfer(xml) {
  const fail = () => {
    throw Error("Flight plan import failed");
  };
  if (xml.length > 524288 || /<!|<\?(?!xml\s)/i.test(xml)) fail();
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  const root = doc.documentElement;
  if (
    root?.localName !== "flight-plan" ||
    doc.querySelector("parsererror") ||
    doc.getElementsByTagName("*").length > 15000
  )
    fail();
  function children(node, name) {
    return Array.from(node.children).filter((n) => n.localName === name);
  }
  function one(node, name) {
    const all = children(node, name);
    if (all.length > 1) fail();
    return all[0];
  }
  function value(node, name) {
    const field = one(node, name);
    if (field?.childElementCount) fail();
    return field?.textContent.trim().toUpperCase() || "";
  }
  const coord = (node, key, bound) => {
    const text = value(node, key);
    if (!/^-?\d{1,3}(\.\d+)?$/.test(text) || Math.abs(Number(text)) > bound)
      fail();
    return Number(text);
  };
  const idOf = (node, key) => {
    const id = value(node, key);
    if (!/^[A-Z0-9]{1,5}$/.test(id)) fail();
    return id;
  };
  const users = new Map(),
    table = one(root, "waypoint-table"),
    route = one(root, "route");
  for (const w of table ? children(table, "waypoint") : []) {
    if (value(w, "type") !== "USER WAYPOINT") continue;
    const id = idOf(w, "identifier");
    if (users.has(id) || users.size >= 1000) fail();
    users.set(id, [coord(w, "lat", 90), coord(w, "lon", 180)]);
  }
  const legs = (route ? children(route, "route-point") : []).map((w) => ({
    id: idOf(w, "waypoint-identifier"),
    kind: value(w, "waypoint-type"),
  }));
  if ((!legs.length && !users.size) || legs.length > 1000) fail();
  return { users, legs };
}
export function prepareTransfer({ users, legs }, points, count, vector) {
  const additions = new Map(),
    aliases = new Map(),
    warnings = [];
  for (const [id, coord] of users) {
    let key = id;
    for (let n = 0; points.has(key) || additions.has(key); n++) {
      const existing = points.get(key) || additions.get(key);
      if (existing[2] === "USER" && vector(existing, coord)[0] * 1852 <= 10)
        break;
      if (n > 9) throw Error("User waypoint name conflict");
      key = id.slice(0, 4) + n;
    }
    if (key !== id) aliases.set(id, key);
    if (!points.has(key) && !additions.has(key)) {
      if (count + additions.size >= 1000) throw Error("User wpt database full");
      additions.set(key, [...coord, "USER", key, "", ""]);
    }
  }
  if (aliases.size) warnings.push("User waypoint(s) renamed");
  if (legs.length > 100) warnings.push("FPL too long, truncated");
  const route = legs.slice(0, 100).map(({ id, kind }) => {
    const key =
      kind === "USER WAYPOINT" || (!kind && users.has(id))
        ? aliases.get(id) || id
        : id;
    const type = (points.get(key) || additions.get(key))?.[2];
    const expected = new Map([
      ["AIRPORT", "APT"],
      ["VOR", "NAV"],
      ["INT", "FIX"],
      ["INTERSECTION", "FIX"],
      ["USER WAYPOINT", "USER"],
    ]);
    if (!type || type === "TEMP" || (kind && type !== expected.get(kind)))
      throw Error("Invalid FPL wpt(s) locked");
    return key;
  });
  return { additions, route, warnings };
}
