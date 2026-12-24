// Optional GDL 88 display model. Live reports never participate in synthetic TAs.
import { boundedIndex } from "./receiver.mjs";
const RAD = Math.PI / 180;
export const rings = [
  [0, 1],
  [1, 2],
  [2, 6],
  [6, 12],
  [12, 24],
  [24, 40],
];
const limits = {
  NRM: [-2700, 2700],
  ABV: [-2700, 9000],
  BLW: [-9000, 2700],
  UNR: [-9900, 9900],
};
const modes = Object.keys(limits);
const relative = (bearing, speed) => [
  Math.sin(bearing * RAD) * speed,
  Math.cos(bearing * RAD) * speed,
];
const wrap = (x, n) => ((x % n) + n) % n;
export function classification(own, t, sim) {
  // Simplified closest approach in a tangent plane. These are exercise thresholds.
  if (sim) {
    const [east, north] = relative(t.bearing, t.distance);
    const [a, b] = relative(own.track, own.speed / 3600),
      [x, y] = relative(t.track, t.speed / 3600);
    const u = x - a,
      v = y - b;
    const closest = Math.max(
      0,
      Math.min(30, -(east * u + north * v) / (u * u + v * v || 1)),
    );
    if (
      Math.hypot(east + u * closest, north + v * closest) <= 0.45 &&
      Math.abs(t.delta + ((t.vs - own.vs) * closest) / 60) <= 500
    )
      return "TA";
  }
  return t.distance <= 6 && Math.abs(t.delta) <= 1200 ? "PA" : "TRFC";
}
export function visibleTraffic(items, filter) {
  const [low, high] = limits[filter];
  const priority = { TA: 0, PA: 1, TRFC: 2 };
  return items
    .filter(
      (t) =>
        t.distance <= 40 &&
        (t.delta === null || (t.delta >= low && t.delta <= high)),
    )
    .sort(
      (a, b) => priority[a.kind] - priority[b.kind] || a.distance - b.distance,
    )
    .slice(0, 8);
}
export function canPop({ speed, approach, hazard, invalid }, page) {
  return page !== "TRAFFIC" && speed >= 30 && !approach && !hazard && !invalid;
}
export const exercises = {
  crossing: "Crossing from the right",
  headon: "Head-on encounter",
  overtake: "Overtaking from behind",
  climbing: "Climb through your altitude",
  area: "Local traffic only",
};
export const providers = new Map([
  [
    "fr24",
    {
      name: "Flightradar24",
      label: "FR24 API token",
      url: "https://fr24api.flightradar24.com/docs/authentication",
      hint: "Use a production API token from Key management. App subscriptions are separate.",
      cost: "Flightradar24 bills by result. Each request asks for up to 20 positions.",
    },
  ],
  [
    "flightaware",
    {
      name: "FlightAware",
      label: "AeroAPI key",
      url: "https://www.flightaware.com/commercial/aeroapi/",
      hint: "Use an AeroAPI key with flight search access. Your FlightAware password won’t work here.",
      cost: "FlightAware may bill one result page per request. Only the first page is used.",
    },
  ],
]);
export class Traffic {
  #apiKey = "";
  budget = 1;
  calls = 0;
  autoStopped = false;
  get provider() {
    return providers.get(this.source);
  }
  get needsKey() {
    return !!this.provider && !this.#apiKey;
  }
  get automatic() {
    return (
      this.live &&
      (!this.provider ||
        (this.budget > 1 &&
          !this.autoStopped &&
          this.calls < this.budget &&
          !this.needsKey))
    );
  }
  source = "off";
  exercise = "crossing";
  operating = false;
  filter = 0;
  zoom = 2;
  popup = false;
  pending = false;
  targets = [];
  inView = [];
  advisories = new Set();
  testUntil = 0;
  snapshot = null;
  error = "";
  next = 0;
  request = null;
  anonymous = false;
  reporting = true;
  constructor(advance, vector) {
    this.advance = advance;
    this.vector = vector;
  }
  get installed() {
    return this.source !== "off";
  }
  get live() {
    return this.source === "live" || !!this.provider;
  }
  get mode() {
    return modes[this.filter];
  }
  get testing() {
    return this.testUntil > Date.now();
  }
  get range() {
    return rings[this.zoom];
  }
  // An unavailable receiver invalidates even a fresh cached snapshot.
  // Output failures do not interrupt reception or change the pilot's setup.
  offline = false;
  noAlerts = false;
  noAltitude = false;
  faults(equipment) {
    this.offline = equipment.any("traffic", "link", "gdl", "232-2");
    this.noAlerts = equipment.has("alerts");
    this.noAltitude = equipment.has("tcad");
    if (this.offline) {
      this.request?.abort();
      this.request = null;
      this.snapshot = null;
      this.testUntil = 0;
      this.clear();
    }
  }
  get status() {
    if (this.offline) return "ADS FAIL";
    if (this.testing) return "ADS TEST";
    if (!this.operating) return "ADS OFF";
    if (this.invalid) return "ADS N/A";
    if (this.live) {
      if (this.error === "unavailable") return "ADS FAIL";
      return this.fresh ? "ADS INC" : "ADS N/A";
    }
    return "ADS ON";
  }
  get fresh() {
    return this.snapshot && Date.now() - this.snapshot.at < 30000;
  }
  get feedNote() {
    if (this.provider) {
      if (this.error === "auth") return "Key rejected";
      if (this.error === "access") return "API access denied";
      if (this.error === "credits") return "Check API credits";
      if (this.error === "quota") return "API rate limit";
      if (this.error === "query") return "Search not accepted";
      if (this.needsKey) return "API key required";
      if (this.fresh && this.snapshot.stale) return "No fresh reports";
    }
    if (this.error === "quota") return "Daily limit reached";
    if (this.error === "busy") return "Waiting for feed";
    if (this.error) return "Feed unavailable";
    if (!this.snapshot) return this.request ? "Connecting…" : "No recent data";
    if (!this.fresh) return "Snapshot expired";
    return (
      Math.max(0, Math.floor((Date.now() - this.snapshot.at) / 1000)) + "s old"
    );
  }
  configure(source, exercise, own, key = "", budget = 1) {
    this.#apiKey = providers.has(source)
      ? key || (source === this.source ? this.#apiKey : "")
      : "";
    this.budget = [10, 40].includes(budget) ? budget : 1;
    this.calls = 0;
    this.autoStopped = false;
    this.next = 0;
    this.source = source;
    this.exercise = exercise;
    this.zoom = 2;
    this.filter = 0;
    this.testUntil = 0;
    this.setMode(this.installed);
    if (source === "sim") this.seed(own);
  }
  clear() {
    this.inView = [];
    this.popup = false;
    this.advisories.clear();
    this.pending = false;
  }
  setMode(on) {
    this.request?.abort();
    this.request = null;
    this.operating = on;
    this.testUntil = 0;
    this.clear();
    this.snapshot = null;
    if (!this.provider) this.next = 0;
    this.error = "";
    if (on) this.zoom = 2;
  }
  startTest() {
    if (this.offline) return;
    if (this.operating && this.status !== "ADS FAIL") return;
    this.setMode(false);
    this.testUntil = Date.now() + 6000;
    this.zoom = 2;
    this.filter = 0;
  }
  turn(field, step) {
    if (this.testing) return;
    if (!field) this.filter = boundedIndex(this.filter + step, modes.length);
    else if (Math.abs(step) % 2) this.pending = !this.pending;
  }
  // Place every synthetic aircraft in world coordinates once. Only the
  // initial setup depends on the pilot's track. Turning away changes the CPA.
  seed(own) {
    this.nextArrival = own.elapsed + 24;
    this.sequence = 0;
    this.targets = [];
    const add = (bearing, distance, course, gs, delta, vs = 0) => {
      this.targets.push({
        id: this.sequence++,
        start: own.elapsed,
        pos: this.advance(own.pos, own.track + bearing, distance),
        track: wrap(own.track + course, 360),
        speed: gs,
        alt: own.alt + delta,
        vs,
      });
    };
    add(-51, 3.7, 18, 103, 800);
    add(61, 4.5, -24, 148, 1900, -550);
    add(-125, 4.4, 203, 130, -1600, 650);
    add(133, 3.3, 135, 87, -600);
    add(-18, 5.2, -9, 157, 3600);
    add(154, 5.1, 145, 107, -4200);
    add(27, 9.8, 117, 220, 2100);
    add(-74, 16, 83, 172, -2000);
    add(95, 26, 270, 189, 1400);
    if (this.exercise === "area") return;
    const [course, gs, alt, vs] = {
      crossing: [-90, 138, 200, 0],
      headon: [180, 160, -200, 0],
      overtake: [0, own.speed + 92, 300, 0],
      climbing: [90, 118, -1050, 1200],
    }[this.exercise];
    const meet = 48;
    const cross = this.advance(own.pos, own.track, (own.speed * meet) / 3600);
    const trk = wrap(own.track + course, 360);
    const center = this.advance(cross, own.track + 90, 0.12);
    this.targets.push({
      id: this.sequence++,
      start: own.elapsed,
      pos: this.advance(center, trk + 180, (gs * meet) / 3600),
      track: trk,
      speed: gs,
      alt: own.alt + alt,
      vs,
    });
  }
  async poll(own, explicit = false) {
    if (this.offline || this.needsKey || (!explicit && !this.automatic)) return;
    if (
      !this.live ||
      !this.operating ||
      own.invalid ||
      this.request ||
      Date.now() < this.next
    )
      return;
    const controller = (this.request = new AbortController());
    const id = own.pos
      .slice(0, 2)
      .map((v) => Math.round(10 * v))
      .join("/");
    const timeout = setTimeout(() => controller.abort(), 12500);
    try {
      const radius = this.range[1];
      let path = "/traffic/" + id;
      const headers = { "X-Trainer-Action": "read-traffic" };
      let body;
      if (this.provider) {
        this.calls++;
        path = "/traffic/" + this.source + "/" + id + "/" + radius;
        headers["X-Trainer-Action"] = "read-keyed-traffic";
        headers["Content-Type"] = "application/json";
        body = JSON.stringify({ key: this.#apiKey });
      }
      const response = await fetch(path, {
        method: "POST",
        headers,
        body,
        redirect: "error",
        credentials: "omit",
        referrerPolicy: "no-referrer",
        signal: controller.signal,
        cache: "no-store",
      });
      if (!response.ok) throw Error("Traffic request failed");
      const result = await response.json();
      if (this.request !== controller) return;
      if (
        !result.error &&
        (!Array.isArray(result.tracks) || !Number.isFinite(result.at))
      )
        throw Error("Bad traffic data");
      if (this.provider) {
        result.range = radius;
        if (result.error) this.autoStopped = true;
        if (["auth", "access", "credits"].includes(result.error))
          this.#apiKey = "";
      }
      this.snapshot = result.error ? null : result;
      this.error = result.error || "";
      this.next = Date.now() + (result.retry || 15) * 1000;
    } catch {
      if (this.request !== controller) return;
      this.snapshot = null;
      if (this.provider) this.autoStopped = true;
      this.error = "unavailable";
      this.next = Date.now() + 45000;
    } finally {
      clearTimeout(timeout);
      if (this.request === controller) this.request = null;
    }
  }
  update(own, page) {
    this.invalid = own.invalid;
    if (this.offline) {
      this.clear();
      return;
    }
    if (this.testing) {
      this.inView = [
        [-49, 3, 1700, 650, "TRFC"],
        [90, 3.4, -700, 0, "PA"],
        [-132, 1.95, -300, -700, "TA"],
      ].map(([b, d, delta, vs, kind]) => ({
        bearing: b + own.track,
        distance: d,
        delta: this.noAltitude ? null : delta,
        vs: this.noAltitude ? 0 : vs,
        kind:
          this.noAltitude || (this.noAlerts && kind === "TA") ? "TRFC" : kind,
        track: own.track + 70,
      }));
      return;
    }
    if (
      !this.installed ||
      !this.operating ||
      own.invalid ||
      (this.live && !this.fresh)
    ) {
      this.inView = [];
      this.popup = false;
      this.advisories.clear();
      return;
    }
    if (!this.live && own.elapsed >= this.nextArrival) {
      // Background flights enter from outside the default ring. Keep older
      // tracks in world coordinates so aircraft do not jump as ownship turns.
      const sequence = this.sequence++,
        side = sequence % 2 ? 1 : -1;
      const course = own.track - side * (78 + (sequence % 5) * 8);
      const gs = 145 + (sequence % 7) * 10;
      const ahead = this.advance(own.pos, own.track, (own.speed * 90) / 3600);
      const offset = this.advance(
        ahead,
        own.track + 90,
        side * (0.9 + (sequence % 4) * 0.38),
      );
      this.targets.push({
        id: sequence,
        start: own.elapsed,
        pos: this.advance(offset, course + 180, (gs * 90) / 3600),
        speed: gs,
        track: course,
        alt: own.alt + side * (900 + (sequence % 5) * 300),
        vs: 0,
      });
      this.targets = this.targets.filter((t) => own.elapsed - t.start < 580);
      this.nextArrival = own.elapsed + 25;
    }
    const queue = [],
      now = Date.now();
    for (const t of this.live ? this.snapshot.tracks : this.targets) {
      const dt = this.live
        ? Math.max(0, (now - t.at) / 1000)
        : own.elapsed - t.start;
      if (this.live && dt >= 30) continue;
      const point = t.speed
        ? this.advance(t.pos, t.track, (t.speed * dt) / 3600)
        : t.pos;
      const [distance, bearing] = this.vector(own.pos, point);
      if (distance > 40) continue;
      const delta = t.alt + (t.vs * dt) / 60 - own.alt;
      const item = { ...t, distance, bearing, delta };
      if (this.noAltitude) {
        item.delta = null;
        item.vs = 0;
        item.kind = "TRFC";
      } else
        item.kind = classification(own, item, !this.live && !this.noAlerts);
      queue.push(item);
    }
    this.inView = visibleTraffic(queue, this.mode);
    const alerts = new Set(
      this.inView.filter((i) => i.kind === "TA").map((t) => t.id),
    );
    if (!alerts.size || !canPop(own, page)) this.popup = false;
    else if ([...alerts].some((id) => !this.advisories.has(id)))
      this.popup = true;
    this.advisories = alerts;
  }
}

const signed = (n) =>
  (n < 0 ? "−" : "+") + String(Math.round(Math.abs(n) / 100)).padStart(2, "0");
function marks(ink, points, orientation, labels, size, bounds, occupied = []) {
  const { c, box, text, line, black, yellow, white } = ink;
  const [x, y, w, h] = bounds;
  const outside = (a, b) =>
    a < x + 4 || b < y + 4 || a > x + w - 4 || b > y + h - 4;
  const labelList = [];
  for (const { x: u, y: v, t } of points)
    if (t.track != null && t.speed !== 0) {
      const [dx, dy] = relative(t.track - orientation, size * 1.45);
      occupied.push([u + dx, v - dy, size * 0.14, size * 0.14]);
    }
  for (const p of points) occupied.push([p.x, p.y, size * 0.85, size * 0.85]);
  // Place higher priority labels first, paint the most important symbols last.
  if (labels)
    for (const { x: u, y: v, t } of points) {
      if (t.delta === null) continue;
      const sign = t.delta < 0 ? 1 : -1;
      const choices = [
        [0, 1.22 * sign],
        [-1.05, 1.22 * sign],
        [1.05, 1.22 * sign],
        [-1.65, 1.22 * sign],
        [1.65, 1.22 * sign],
        [0, -1.22 * sign],
      ];
      for (const [a, b] of choices) {
        const lx = u + a * size,
          ly = v + b * size;
        if (
          outside(lx - size, ly - size * 0.5) ||
          outside(lx + size, ly + size * 0.5)
        )
          continue;
        if (
          occupied.some(
            ([ox, oy, r, s]) =>
              Math.abs(ox - lx) < r + size &&
              Math.abs(oy - ly) < s + size * 0.49 &&
              !(ox === u && oy === v),
          )
        )
          continue;
        occupied.push([lx, ly, size, size * 0.49]);
        labelList.push({ lx, ly, t });
        break;
      }
    }
  for (const { x: u, y: v, t } of points.slice().reverse()) {
    const ta = t.kind === "TA",
      color = ta ? yellow : white;
    const r = size * 0.44;
    if (t.track != null && t.speed !== 0) {
      const [dx, dy] = relative(t.track - orientation, size * 1.95);
      const points = [
        [u, v],
        [u + dx, v - dy],
      ];
      line(points, black, 4);
      line(points, color, 1.5);
    }
    if (ta) {
      c.beginPath();
      c.arc(u, v, r, 0, 2 * Math.PI);
      c.strokeStyle = black;
      c.lineWidth = 3;
      c.stroke();
      c.fillStyle = color;
      c.fill();
    } else {
      const path = [
        [u, v - r],
        [u + r, v],
        [u, v + r],
        [u - r, v],
        [u, v - r],
      ];
      line(path, black, 4);
      line(path, t.kind === "PA" ? white : black, 1, true);
      line(path, white, 1.9);
    }
    if (labels && Math.abs(t.vs) >= 500) {
      const z = t.vs < 0 ? 1 : -1;
      const a = u + size * 0.77;
      for (const [color, width] of [
        [black, 4],
        [ta ? yellow : white, 1.8],
      ]) {
        line(
          [
            [a, v - z * r],
            [a, v + z * r],
            [a - r * 0.46, v + z * r * 0.42],
            [a, v + z * r],
            [a + r * 0.46, v + z * r * 0.42],
          ],
          color,
          width,
        );
      }
    }
  }
  for (const { lx, ly, t } of labelList) {
    box(lx - size, ly - size * 0.49, size * 2, size, black);
    text(
      signed(t.delta),
      lx,
      ly,
      size,
      t.kind === "TA" ? yellow : white,
      "center",
      size * 2,
    );
  }
}
export function scope(
  ink,
  traffic,
  track,
  bounds,
  style = "page",
  selected = -1,
) {
  const { c, box, line, text, circle, cyan, green, white, black, yellow } = ink;
  const [x, y, w, h] = bounds,
    cx = x + w / 2,
    cy = y + h / 2;
  const full = style === "page",
    mini = style === "field",
    small = h < 350;
  const obstacles = [];
  const [inner, nm] = full ? traffic.range : rings[2];
  const radius = Math.min(w, h) * 0.477;
  c.save();
  c.beginPath();
  c.rect(x, y, w, h);
  c.clip();
  box(x, y, w, h, black);
  for (const n of [nm, inner]) {
    if (!n) continue;
    const r = (radius * n) / nm;
    c.setLineDash(mini ? [1, 4] : [2.5, 5.5]);
    circle(cx, cy, r, "#0f9bb4");
    c.setLineDash([]);
    for (let i = 0; i < 12; i++) {
      const [a, b] = relative(i * 30, r),
        k = mini ? 1.5 : 3;
      box(cx + a - k / 2, cy + b - k / 2, k, k, cyan);
    }
    if (!mini) {
      const size = full ? 17 : 13;
      const dx = cx - r * 0.69,
        dy = cy + r * 0.73;
      obstacles.push([dx, dy, size, size * 0.55]);
      box(dx - size, dy - size * 0.58, size * 2.2, size * 1.16, black);
      text(n + "", dx - 4, dy, size, cyan, "center");
      text("N", dx + size * 0.52, dy - size * 0.2, size * 0.49, cyan, "center");
      text(
        "M",
        dx + size * 0.52,
        dy + size * 0.25,
        size * 0.49,
        cyan,
        "center",
      );
    }
  }
  const use =
    traffic.testing ||
    (traffic.operating &&
      !traffic.offline &&
      !traffic.invalid &&
      (!traffic.live || traffic.fresh));
  const items = [];
  if (use)
    for (const t of traffic.inView) {
      if (t.distance > nm) continue;
      const [a, b] = relative(t.bearing - track, (t.distance * radius) / nm);
      items.push({ t, x: cx + a, y: cy - b });
    }
  const sz = mini ? 9 : full ? (small ? 18 : 20) : 14;
  marks(ink, items, track, !mini, sz, bounds, [
    [cx, cy, sz * 0.62, sz * 0.75],
    ...obstacles,
  ]);
  const s = mini ? 0.37 : full ? 0.92 : 0.68;
  c.save();
  c.translate(cx, cy);
  c.scale(s, s);
  const plane = [
    [0, -13],
    [2, -10],
    [2, -3],
    [12, 0],
    [12, 3],
    [2, 2],
    [2, 9],
    [6, 11],
    [6, 13],
    [-6, 13],
    [-6, 11],
    [-2, 9],
    [-2, 2],
    [-12, 3],
    [-12, 0],
    [-2, -3],
    [-2, -10],
    [0, -13],
  ];
  line(plane, black, 3);
  line(plane, cyan, 1, true);
  c.restore();
  if (full) {
    const tag = (s, xx, yy, width, color, hi, align = "left") => {
      box(xx, yy, width, 25, hi ? green : black);
      text(
        s,
        align === "right" ? xx + width - 4 : xx + 4,
        yy + 13,
        21,
        hi ? black : color,
        align,
        width - 7,
      );
    };
    tag("TRAFFIC", x, y, 108, cyan, false);
    tag(traffic.mode, x, y + 25, 64, green, selected === 0);
    tag("TRK", cx - 24, y, 50, cyan, false);
    const state = traffic.pending
      ? traffic.operating
        ? "ADS OFF?"
        : "ADS ON?"
      : traffic.status;
    tag(
      state,
      x + w - 118,
      y,
      118,
      state === "ADS FAIL"
        ? yellow
        : ["ADS ON", "ADS INC"].includes(state)
          ? green
          : white,
      selected === 1,
      "right",
    );
    const source = traffic.live
      ? "LIVE • " + (traffic.fresh ? traffic.feedNote.toUpperCase() : "ADS-B")
      : "SIM";
    box(x + w - 132, y + h - 24, 132, 24, black);
    text(source, x + w - 6, y + h - 11, 15, cyan, "right", 125);
    if (traffic.inView.some((t) => t.kind === "TA" && t.distance > nm))
      text("TA OFF SCALE", x + 5, y + h - 12, 17, yellow);
  }
  if (!use) {
    const message = traffic.offline
      ? "FAILED"
      : traffic.invalid
        ? "UNAVAIL"
        : !traffic.operating
          ? "STANDBY"
          : traffic.error === "unavailable"
            ? "FAILED"
            : !traffic.fresh && traffic.snapshot
              ? "STALE"
              : traffic.request
                ? "LOADING"
                : "UNAVAIL";
    const lw = Math.min(185, w * 0.88);
    box(cx - lw / 2, cy - 19, lw, 38, black);
    text(
      message,
      cx,
      cy,
      mini ? 14 : 29,
      message === "STANDBY" ? white : yellow,
      "center",
      lw - 4,
    );
  }
  c.restore();
}
export function alertWindow(ink, traffic, track, L, B) {
  const { box, text, blue, cyan, white } = ink;
  const width = B > 350 ? 302 : 256,
    h = B > 350 ? 320 : 263;
  const x = L + (640 - L - width) / 2,
    y = (B - h) / 2;
  box(x - 3, y - 3, width + 6, h + 6, white);
  box(x, y, width, h, blue);
  scope(ink, traffic, track, [x + 7, y + 7, width - 14, h - 71], "popup");
  text("ENT   TRFC PAGE", x + width / 2, y + h - 43, 20, cyan, "center");
  text("CLR   PREV PAGE", x + width / 2, y + h - 17, 20, cyan, "center");
}
export function mapTraffic(
  ink,
  traffic,
  prefs,
  orientation,
  range,
  scale,
  ox,
  oy,
  bounds,
) {
  const { box, text, yellow, black } = ink;
  const [x, y, w, h] = bounds;
  const result = [];
  if (
    !traffic.installed ||
    !traffic.operating ||
    traffic.invalid ||
    traffic.testing
  )
    return result;
  if (range <= parseFloat(prefs.trafficSymbols)) {
    for (const t of traffic.inView) {
      if (
        (prefs.trafficMode === "TA only" && t.kind !== "TA") ||
        (prefs.trafficMode === "TA + PA" && t.kind === "TRFC")
      )
        continue;
      const [a, b] = relative(t.bearing - orientation, t.distance * scale);
      const u = ox + a,
        v = oy - b;
      if (u < x + 9 || v < y + 9 || u > x + w - 9 || v > y + h - 9) continue;
      // Leave room for ownship. Only hit-test symbols actually drawn.
      if (
        t.kind !== "TA" &&
        (Math.hypot(a, b) < 20 ||
          result.some((q) => Math.hypot(u - q.x, v - q.y) < 18))
      )
        continue;
      result.push({ x: u, y: v, t });
    }
    marks(
      ink,
      result,
      orientation,
      range <= parseFloat(prefs.trafficLabels),
      16,
      bounds,
      [[ox, oy, 16, 16]],
    );
  }
  if (traffic.advisories.size) {
    const inside = result.some((p) => p.t.kind === "TA");
    box(x + w - 134, y + h - 26, 134, 25, inside ? yellow : black);
    text(
      inside ? "TRAFFIC" : "TA OFF SCALE",
      x + w - 67,
      y + h - 13,
      18,
      inside ? black : yellow,
      "center",
      128,
    );
  }
  return result;
}
