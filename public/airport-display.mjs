// WPT, NRST and NAVCOM share the same airport identifier and runway symbol.
import { airportGlyph, menuWindow, scroll, units } from "./flight-display.mjs";

export function bestApproach(records = []) {
  if (records.some((p) => p.vertical?.service === "ILS")) return "ILS";
  if (records.some((p) => p.radio?.service === "LOC")) return "LOC";
  for (const type of ["LDA", "SDF", "LOC BC"])
    if (records.some((p) => p.radio?.service === type))
      return type === "LOC BC" ? "LOC" : type;
  if (records.some((p) => p.name.startsWith("R"))) return "RNV";
  if (records.some((p) => p.radio?.service === "VOR")) return "VOR";
  // Only a subset of instrument procedures is loaded. Absence doesn't imply VFR.
  return "___";
}
export function fuelLabels(codes = "") {
  const types = codes.split(",");
  return [
    types.some((t) => /^(?:80|100|G100|UL|MOGAS)/.test(t)) && "Avgas",
    types.some((t) => /^(?:A|J)/.test(t)) && "Jet",
  ].filter(Boolean);
}
export function airportRadio(a) {
  for (const [label, tag] of [
    ["Tower", "twr"],
    ["CTAF", "ctf"],
    ["Unicom", "uni"],
  ]) {
    const pair = a?.radio.find(([name]) => name === label);
    if (pair) return [tag, pair[1]];
  }
  return ["___", null];
}
function tag(lcd, ink, s, x, y, w, h, hi = false, align = "left") {
  if (hi) lcd.rect(x - 1, y - Math.ceil(h / 2) - 1, w + 1, h + 2, ink.green);
  lcd.label(
    s,
    align === "right" ? x + w : x,
    y,
    h,
    hi ? ink.black : ink.green,
    align,
    w,
  );
}
function airportHeader(lcd, ink, state) {
  const { black, cyan, white, pink, green, yellow } = ink;
  const { id, focus, name, editing, done, error, caret } = state;
  const small = lcd.compact,
    com = name !== "APT",
    xx = small ? 58 : 70;
  const x = small ? (com ? 121 : 81) : com ? 149 : 97,
    w = small ? (com ? 114 : 118) : com ? 139 : 148;
  const y = small ? 8 : 10;
  lcd.label(name, xx + 1, y, 7, white, "left", x - xx - 2);
  lcd.frame(x, 0, w, small ? 17 : 20, cyan, black);
  const step = small ? 8 : 10;
  if (editing != null) {
    for (let j = 0; j < 5; j++) {
      const sel = j === caret && focus === 0,
        at = x + 4 + j * step;
      if (sel) lcd.rect(at - 1, y - 6, step, 13, green);
      if (editing[j])
        lcd.label(
          editing[j],
          at,
          y,
          small ? 10 : 12,
          sel ? black : green,
          "left",
          step - 1,
        );
      else lcd.rect(at, y + 5, step - 1, 1, sel ? black : green);
    }
  } else tag(lcd, ink, id, x + 4, y, step * 5, small ? 10 : 12, focus === 0);
  if (error) lcd.label(error, x + w - 3, y, 7, yellow, "right", w - 51);
  else if (id) {
    airportGlyph(lcd, x + (small ? 53 : 67), y, pink, white);
    lcd.label(
      "Public",
      x + (small ? 63 : 80),
      y,
      small ? 10 : 12,
      green,
      "left",
      w - (small ? 66 : 84),
    );
  }
  if (done) {
    const dx = x + w + 1,
      dw = lcd.w - dx - 1;
    if (focus === -1) lcd.rect(dx, y - 7, dw, 14, white);
    lcd.label(
      "Done?",
      dx + dw / 2,
      y,
      small ? 9 : 11,
      focus === -1 ? ink.blue : white,
      "center",
      dw - 2,
    );
  }
}
export function locationPage(lcd, ink, state) {
  airportHeader(lcd, ink, state);
  const { cyan, green, black } = ink;
  const { airport, record, position, elevation, airspace, apr } = state;
  const small = lcd.compact,
    x = small ? 58 : 73,
    w = lcd.w - x - (small ? 1 : 5);
  const heading = small ? 23 : 33,
    top = small ? 28 : 39;
  lcd.label(
    small ? "FACILITY & CITY NAME" : "FACILITY, CITY & REGION",
    x + 3,
    heading,
    7,
    cyan,
  );
  lcd.frame(x, top, w, small ? 30 : 56, cyan, black);
  const name = record?.[3] || "_________________";
  const city = airport?.city || "_________________";
  [name, city].forEach((v, i) => {
    const y = top + (small ? 8 + i * 14 : 10 + i * 18),
      active = state.focus === i + 1;
    if (active)
      lcd.rect(x + 1, y - (small ? 6 : 8), w - 2, small ? 12 : 16, green);
    lcd.label(
      v,
      x + 3,
      y,
      small ? 10 : 12,
      active ? black : green,
      "left",
      w - 6,
    );
  });
  if (!small) lcd.label(airport ? "USA" : "___", x + 3, top + 45, 12, green);
  const row = small ? 70 : 117,
    h = small ? 28 : 35;
  const b = x + (small ? 91 : 110),
    d = x + (small ? 141 : 176);
  for (const [title, left] of [
    ["POSITION", x],
    ["ELEV", b],
    ["FUEL", d],
  ])
    lcd.label(title, left + 3, row - 6, 7, cyan);
  lcd.frame(x, row, w, h, cyan, black);
  for (const left of [b, d]) lcd.rect(left, row, 1, h, cyan);
  for (let i = 0; i < 2; i++)
    lcd.label(
      position?.[i] || "___°__.__'",
      b - 4,
      row + ((i + 0.5) * h) / 2,
      small ? 9 : 11,
      green,
      "right",
      b - x - 7,
    );
  lcd.label(
    elevation || "____",
    (b + d) / 2,
    row + h / 2,
    small ? 10 : 12,
    green,
    "center",
    d - b - 6,
  );
  const fuel = fuelLabels(airport?.fuel);
  if (!fuel.length) fuel.push("___");
  fuel.forEach((s, i) =>
    lcd.label(
      s,
      (d + x + w) / 2,
      row + ((i + 0.5) * h) / fuel.length,
      small ? 9 : 11,
      green,
      "center",
      x + w - d - 4,
    ),
  );
  const facts = [
    ["APR", "APPROACH", apr],
    ["RADAR", "RADAR", "___"],
    ["ARSPC", "AIRSPACE", airspace || "_"],
  ];
  if (small) {
    const fields = [x, x + 54, x + 119];
    facts.forEach(([title, , value], i) => {
      const a = fields[i],
        t = a + [21, 34, 36][i],
        length = [28, 28, 25][i];
      lcd.label(title, a, 108, 7, cyan);
      lcd.frame(t, 100, length, 16, cyan, black);
      lcd.label(value, t + length / 2, 108, 10, green, "center", length - 3);
    });
  } else {
    lcd.frame(x, 176, w, 21, cyan, black);
    facts.forEach(([, title, value], i) => {
      const a = x + [0, 111, 176][i],
        width = [111, 65, w - 176][i];
      lcd.label(title, a + 3, 169, 7, cyan);
      lcd.rect(a, 176, 1, 21, cyan);
      lcd.label(value, a + width / 2, 186, 12, green, "center");
    });
  }
}
export function frequencyPage(lcd, ink, state) {
  airportHeader(lcd, ink, state);
  const { rows, focus, sel, pop, choices, pick } = state;
  const small = lcd.compact,
    x = small ? 58 : 74,
    top = small ? 21 : 26,
    w = small ? 175 : 230,
    n = small ? 5 : 8,
    step = small ? 18 : 22;
  const h = n * step + 4;
  lcd.frame(x, top, w, h, ink.cyan, ink.black);
  const first = Math.max(0, Math.min(rows.length - n, sel - n));
  rows.slice(first, first + n).forEach(([name, f, notes], i) => {
    const y = top + 2 + (i + 0.5) * step,
      rx = x + w - (small ? 58 : 74);
    const receive = ["ATIS", "ASOS", "AWOS"].includes(name);
    const more = notes?.length;
    const ctaf = name === "CTAF";
    if (ctaf) tag(lcd, ink, "C", x + 3, y, 10, 8, true, "center");
    lcd.label(
      name,
      x + (ctaf ? 15 : 4),
      y,
      small ? 10 : 12,
      ink.green,
      "left",
      rx - x - (more ? 54 : ctaf ? 30 : 17),
    );
    if (more)
      tag(
        lcd,
        ink,
        "Info?",
        rx - 44,
        y,
        39,
        small ? 9 : 11,
        focus === first + i + 1 && state.frequencyInfo,
      );

    if (receive) {
      lcd.label("R", rx - 8, y - 3, 6, ink.green);
      lcd.label("X", rx - 8, y + 4, 6, ink.green);
    }
    tag(
      lcd,
      ink,
      f,
      rx,
      y,
      x + w - rx - 4,
      small ? 11 : 13,
      focus === first + i + 1 && !state.frequencyInfo,
      "right",
    );
  });
  if (!rows.length)
    lcd.label("NO FREQUENCIES", x + w / 2, top + 18, 10, ink.green, "center");
  scroll(lcd, x + w + 2, top + 3, h - 6, n, rows.length, first, ink.cyan);
  if (pop)
    menuWindow(
      lcd,
      ink,
      "AIRPORT",
      choices.map((label) => ({ label })),
      pick,
      {
        maxRows: small ? 4 : 7,
        minWidth: small ? 75 : 86,
        right: small ? 199 : 231,
        dim: false,
        offset: small ? -15 : -65,
      },
    );
}
export function nearestAirports(lcd, ink, { rows, sel, focus, onRadio, unit }) {
  const small = lcd.compact,
    x = small ? 57 : 76,
    w = small ? 176 : 232,
    n = small ? 3 : 4;
  const top = small ? 21 : 31,
    step = small ? 31 : 44,
    h = step * n + 3;
  const { cyan, black, green, pink, white } = ink;
  const font = small ? 10 : 12;
  lcd.label("NEAREST AIRPORT", x + w / 2, 5, 7, white, "center", w, {
    fixed: true,
  });
  for (const [i, s] of ["APT", "BRG", "DIS", "APR"].entries())
    lcd.label(
      s,
      x + (small ? [7, 62, 104, 149] : [11, 83, 142, 202])[i],
      top - 6,
      7,
      cyan,
    );
  lcd.frame(x, top, w, h, cyan, black);
  const first = Math.max(0, sel - n + 1);
  rows
    .slice(first, first + n)
    .forEach(({ id, radio, frequency, bearing, distance, apr, length }, i) => {
      const y = top + (small ? 8 : 13) + step * i,
        y2 = y + (small ? 14 : 17),
        hi = focus && first + i === sel;
      tag(lcd, ink, id, x + 5, y, small ? 35 : 46, font, hi && !onRadio);
      airportGlyph(lcd, x + (small ? 44 : 57), y, pink, white);
      lcd.label(
        bearing,
        x + (small ? 86 : 115),
        y,
        font,
        green,
        "right",
        small ? 35 : 47,
      );
      lcd.label(
        distance,
        x + (small ? 125 : 164),
        y,
        font,
        green,
        "right",
        small ? 37 : 45,
      );
      units(lcd, unit, x + (small ? 125 : 165), y, green);
      lcd.label(apr, x + w - 4, y, font, green, "right", small ? 31 : 37);
      lcd.label(radio, x + (small ? 14 : 20), y2, font, green);
      tag(
        lcd,
        ink,
        frequency,
        x + (small ? 39 : 53),
        y2,
        small ? 58 : 68,
        font,
        hi && onRadio,
      );
      lcd.label("rwy", x + (small ? 102 : 135), y2, font, green);
      lcd.label(length, x + w - 4, y2, font, green, "right", small ? 43 : 59);
      if (i < n - 1) lcd.rect(x + 4, top + step * (i + 1), w - 8, 1, cyan);
    });
  if (!rows.length)
    lcd.label("NONE WITHIN 200 NM", x + w / 2, top + 18, 10, green, "center");
  scroll(lcd, x + w + 2, top + 3, h - 6, n, rows.length, first, cyan);
}

// Scale is the vertical span of the inset in NM. Each end is the FAA coordinate.
export const runwayScales = [
  0.1, 0.2, 0.3, 0.5, 0.75, 1, 1.5, 2, 3.5, 5, 10, 15, 20,
];
function diagramCentre(rows, p) {
  const ends = rows.flatMap((r) => r[5]);
  if (!ends.length) return p;
  return [0, 1].map((axis) => {
    const values = ends.map((end) => end[axis]);
    return (Math.min(...values) + Math.max(...values)) / 2;
  });
}
export function defaultRunwayScale(rows, p) {
  const centre = diagramCentre(rows, p);
  const extent = Math.max(
    0.2,
    ...rows
      .flatMap((r) => r[5])
      .map(
        ([lat, lon]) =>
          60 *
          Math.max(
            Math.abs(lat - centre[0]),
            Math.abs(lon - centre[1]) * Math.cos((centre[0] * Math.PI) / 180),
          ),
      ),
  );
  const index = runwayScales.findIndex((n) => n >= extent * 2.8);
  return index < 0 ? runwayScales.length - 1 : index;
}
function surfaceName(code = "") {
  if (/ASPH|CONC|BIT|PAVED/.test(code)) return "HARD";
  if (/TURF|GRASS/.test(code)) return "TURF";
  if (/GRVL|GRAVEL/.test(code)) return "GRAVEL";
  if (/DIRT/.test(code)) return "DIRT";
  if (/WATER/.test(code)) return "WATER";
  return code || "___";
}
const labelOffsets = [];
for (let i = -8; i <= 8; i++)
  for (let j = -8; j <= 8; j++) {
    const distance = i * i + j * j;
    if (distance <= 72) labelOffsets.push([2 * i, 2 * j, distance]);
  }
labelOffsets.sort((a, b) => a[2] - b[2]);
function diagram(lcd, ink, state, x, y, w, h) {
  const { id, record, scale, rows, range, pick } = state;
  const { black, white, cyan, pink } = ink;
  const cx = Math.round(x + w / 2),
    cy = Math.round(y + h / 2);
  if (!record) {
    lcd.frame(x, y, w, h, cyan, black);
    return;
  }
  const zoom = (60 * h) / scale,
    cos = Math.cos((record[0] * Math.PI) / 180);
  const centre = diagramCentre(rows, record);
  const project = ([lat, lon]) => [
    cx + (lon - centre[1]) * cos * zoom,
    cy - (lat - centre[0]) * zoom,
  ];
  const [ax, ay] = project(record).map(Math.round);
  lcd.frame(x, y, w, h, cyan, black);
  const labels = [],
    strips = [];
  // Paint in whole LCD pixels and clip the strips as the pilot zooms in.
  const ctx = lcd.c;
  ctx.save();
  ctx.beginPath();
  ctx.rect(
    (x + 1) * lcd.k,
    (y + 1) * lcd.sy,
    (w - 2) * lcd.k,
    (h - 2) * lcd.sy,
  );
  ctx.clip();
  for (const [index, r] of rows.entries()) {
    if (r[5].length !== 2) continue;
    const [[a, b], [d, e]] = r[5].map(project);
    const dx = d - a,
      dy = e - b,
      span = Math.hypot(dx, dy);
    if (!span) continue;
    const size = index === pick ? 3 : 2;
    const count = Math.min(
      Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))),
      8192,
    );
    for (let j = 0; j <= count; j++) {
      const u = Math.round(a + (dx * j) / count),
        v = Math.round(b + (dy * j) / count);
      if (u < x || u > x + w || v < y || v > y + h) continue;
      strips.push([u, v]);
      lcd.rect(u - 1, v - 1, size, size, white);
    }
    for (const [n, [u, v]] of [
      [a, b],
      [d, e],
    ].entries()) {
      const sign = n === 0 ? -1 : 1;
      labels.push([
        r[5][n][2],
        Math.round(u + ((sign * dx) / span) * 10),
        Math.round(v + ((sign * dy) / span) * 8),
        index === pick,
      ]);
    }
  }
  if (!labels.length) lcd.label("NO DIAGRAM", cx, cy + 18, 7, cyan, "center");
  // Reserve the airport and scale, then place the selected runway's labels
  // before looking for room beside the remaining endpoints.
  const rangeWidth = Math.ceil(range.length * 6) + 4;
  const boxes = [
    [ax - 5, ay - 5, 10, 10],
    [x + 1, y + h - 14, rangeWidth + 2, 13],
  ];
  // A displaced label must not erase a nearby runway on the small display.
  const fits = (left, t, width) =>
    left >= x + 2 &&
    left + width <= x + w - 2 &&
    t >= y + 2 &&
    t + 9 <= y + h - 2 &&
    !boxes.some(
      ([a, b, c, d]) =>
        left <= a + c && left + width >= a && t <= b + d && t + 9 >= b,
    ) &&
    !strips.some(
      ([u, v]) =>
        u >= left - 1 && u < left + width + 1 && v >= t - 1 && v < t + 10,
    );
  labels.sort((a, b) => Number(b[3]) - Number(a[3]));
  for (const [s, u, v, hi] of labels) {
    const width = s.length * 6 + 2;
    if (u < x - 3 || u > x + w + 3 || v < y - 4 || v > y + h + 4) continue;
    // Search a small neighborhood of the endpoint, nearest positions first.
    // Suppress a label at the edge rather than put it on an unrelated runway.
    for (const [ox, oy] of labelOffsets) {
      const left = Math.round(u + ox - width / 2),
        t = v + oy - 4;
      if (!fits(left, t, width)) continue;
      lcd.rect(left, t, width, 9, hi ? white : black);
      lcd.label(s, u + ox, v + oy, 7, hi ? black : white, "center", width, {
        fixed: true,
      });
      boxes.push([left, t, width, 9]);
      break;
    }
  }
  airportGlyph(lcd, ax, ay, pink, white);
  for (const [ox, oy] of [
    [0, -11],
    [0, 11],
    [20, 0],
    [-20, 0],
    [18, -10],
    [-18, 10],
    [-18, -10],
    [18, 10],
  ]) {
    if (!fits(ax + ox - 13, ay + oy - 4, 26)) continue;
    lcd.label(id, ax + ox, ay + oy, 7, white, "center", 26);
    break;
  }
  lcd.rect(x + 2, y + h - 13, rangeWidth, 11, black);
  lcd.label(range, x + 4, y + h - 8, 7, white, "left", 41);
  ctx.restore();
}
export function runwayPage(lcd, ink, state) {
  airportHeader(lcd, ink, state);
  const { black, cyan, green } = ink;
  const { rows, pick, focus, pop, dimension } = state;
  const r = rows[pick],
    small = lcd.compact,
    x = small ? 58 : 69,
    top = small ? 19 : 25,
    edge = small ? 165 : 232,
    bottom = small ? 116 : 216,
    w = lcd.w - edge - 1;
  diagram(lcd, ink, state, x, top, edge - x - 1, bottom - top);
  const labels = rows.map((row) => ({ label: row[0].replace("/", "-") }));
  lcd.label("RUNWAY", edge + 3, top + 4, 7, cyan);
  lcd.frame(edge, top + 9, w, small ? 18 : 24, cyan, black);
  tag(
    lcd,
    ink,
    labels[pick]?.label || "_____",
    edge + 4,
    top + (small ? 18 : 21),
    w - 7,
    small ? 10 : 12,
    focus === 1,
  );
  const info = small ? 59 : 75;
  lcd.label("INFO", edge + 3, info - 6, 7, cyan);
  lcd.frame(edge, info, w, small ? bottom - info : 46, cyan, black);
  if (r) {
    const sizes = [dimension(r[1]), "x " + dimension(r[2])];
    for (let i = 0; i < 2; i++)
      lcd.label(
        sizes[i],
        i ? lcd.w - 5 : edge + 4,
        info + (small ? 9 : 13) + i * (small ? 13 : 18),
        small ? 10 : 12,
        green,
        i ? "right" : "left",
        w - 8,
      );
    if (!small) {
      lcd.frame(edge, 124, w, 43, cyan, black);
      lcd.frame(edge, 170, w, 46, cyan, black);
      lcd.label("Surface", edge + w / 2, 153, 11, green, "center");
      lcd.label("Lights", edge + 4, 182, 10, green);
    }
    lcd.label(
      surfaceName(r[3]),
      edge + 4,
      small ? 94 : 136,
      small ? 10 : 12,
      green,
      "left",
      w - 8,
    );
    lcd.label(
      r[4] || "___",
      edge + 4,
      small ? 108 : 201,
      small ? 10 : 12,
      green,
      "left",
      w - 8,
    );
  }
  if (pop)
    menuWindow(lcd, ink, "RUNWAY", labels, pick, {
      maxRows: small ? 5 : 9,
      minWidth: small ? 71 : 86,
      right: edge,
      dim: false,
      offset: small ? -5 : -22,
    });
}
