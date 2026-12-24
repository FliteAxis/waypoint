import { menuWindow } from "./flight-display.mjs";
// Dialogs on the receiver LCD. Parent selection and drafts survive nested lists.
// Finite lists have end stops. Character wheels and rotary values still roll.
export const boundedIndex = (index, length) =>
  Math.max(0, Math.min(index, length - 1));
const wrap = (n, m) => ((n % m) + m) % m;
const read = (v) => (typeof v === "function" ? v() : v);
export const action = (label, run, value = "") => ({ label, run, value });
export const info = (label, value) => ({ label, value });
export function number(
  label,
  obj,
  key,
  min,
  max,
  step = 1,
  suffix = "",
  digits = 0,
  changed = () => {},
) {
  const set = (n) => {
    obj[key] = +Math.min(max, Math.max(min, n)).toFixed(digits);
    changed(obj[key]);
  };
  return {
    label,
    value: () => Number(obj[key]).toFixed(digits) + suffix,
    turn: (d) => set(+obj[key] + step * d),
    numeric: true,
    apply: (s) => {
      const n = Number(s);
      if (!s || !Number.isFinite(n) || n < min || n > max)
        return min + " TO " + max;
      set(n);
    },
  };
}
export function choice(label, obj, key, values, changed = () => {}) {
  return {
    label,
    value: () => String(obj[key]),
    choices: values,
    turn: (d) => {
      const next =
        values[boundedIndex(values.indexOf(obj[key]) + d, values.length)];
      if (next === obj[key]) return false;
      obj[key] = next;
      changed(obj[key]);
    },
  };
}
export function entry(
  label,
  obj,
  key,
  max = 5,
  apply = () => {},
  alphabet = " ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789",
) {
  return {
    label,
    value: () => obj[key] || "",
    max,
    alphabet,
    apply: (s) => {
      const message = apply(s);
      if (message) return message;
      obj[key] = s;
    },
  };
}
export class Receiver {
  stack = [];
  get active() {
    return this.stack.at(-1);
  }
  close() {
    this.stack = [];
  }
  back() {
    this.stack.pop();
  }
  open(title, rows, settings = {}) {
    this.stack.push({ title, rows, sel: 0, ...settings });
  }
  menu(title, rows, settings = {}) {
    this.open(title, rows, { popup: true, ...settings });
  }
  confirm(title, commit, defaultYes = false) {
    this.menu(
      title,
      [
        action("No", () => this.back()),
        action("Yes", () => {
          this.back();
          commit();
        }),
      ],
      { sel: defaultYes ? 1 : 0 },
    );
  }
  message(title, message) {
    this.open(title, [info(message, ""), action("OK?", () => this.back())], {
      sel: 1,
    });
  }
  current() {
    const p = this.active;
    const rows = read(p.rows);
    p.sel = boundedIndex(p.sel, rows.length);
    return [p, rows, rows[p.sel]];
  }
  edit(r, clear = false) {
    const p = this.active;
    p.draft = { value: clear ? "" : String(read(r.value)), caret: 0 };
  }
  turn(inner, d) {
    const [p, rows, r] = this.current();
    if (!r) return;
    p.error = "";
    if (r.dial && (p.draft || inner)) {
      if (!p.draft) this.edit(r);
      r.dial(p.draft, inner, d);
    } else if (p.draft || (inner && r.alphabet)) {
      if (!p.draft) this.edit(r);
      const a = p.draft,
        n = r.max || 10,
        abc = r.alphabet || " 0123456789.-";
      if (!inner) a.caret = wrap(a.caret + d, n);
      else {
        const i = a.caret;
        const prior = abc.indexOf(a.value[i] || " ");
        // A blank numeric digit rolls to 0 clockwise and 9 counterclockwise.
        const start = prior === -1 && d < 0 ? 0 : prior;
        a.value =
          a.value.padEnd(n).slice(0, i) +
          abc[wrap(start + d, abc.length)] +
          a.value.slice(i + 1);
      }
    } else if (inner && r.choices && p.selectChoices) {
      const pos = r.choices.indexOf(read(r.value));
      this.menu(
        r.label,
        r.choices.map((label, i) =>
          action(label, () => {
            this.back();
            r.turn(i - pos);
            const all = read(p.rows);
            const next = all.findIndex(
              (row, index) => index > p.sel && !row.disabled,
            );
            if (next >= 0) p.sel = next;
          }),
        ),
        { sel: boundedIndex(pos + d, r.choices.length) },
      );
    } else if (inner && r.turn) return r.turn(d);
    else {
      const start = p.sel;
      const direction = Math.sign(d);
      for (let n = 0; n < Math.abs(d); n++) {
        let next = p.sel + direction;
        while (rows[next]?.disabled) next += direction;
        if (!rows[next]) break;
        p.sel = next;
      }
      return p.sel !== start;
    }
  }
  type(k) {
    const [p, , r] = this.current();
    if (!r?.apply) return;
    const abc = r.alphabet || "0123456789.-";
    if (k !== "Backspace" && (k.length !== 1 || !abc.includes(k.toUpperCase())))
      return;
    if (!p.draft) this.edit(r, true);
    const a = p.draft;
    p.error = "";
    if (k === "Backspace") {
      a.value = a.value.trimEnd().slice(0, -1);
      a.caret = a.value.length;
      return;
    }
    const i = a.caret;
    if (i < (r.max || 10)) {
      a.value =
        a.value.padEnd(i).slice(0, i) + k.toUpperCase() + a.value.slice(i + 1);
      a.caret++;
    }
  }
  enter() {
    const [p, rows, r] = this.current();
    if (!r) return this.back();
    if (r.disabled) return;
    p.error = "";
    if (p.draft) {
      const error = r.apply(p.draft.value.trim());
      if (error) {
        p.error = error;
        return;
      }
      p.draft = null;
      if (r.accepted) return r.accepted();
    } else if (r.run) {
      r.run();
      return;
    } else if (r.alphabet) {
      this.edit(r);
      return;
    }
    p.sel = (p.sel + 1) % Math.max(1, read(p.rows).length);
  }
  cancel() {
    const p = this.active;
    if (p.draft) {
      p.draft = null;
      p.replace = false;
      p.error = "";
      return;
    }
    if (!p.locked) this.back();
  }
  code() {
    const [p, , r] = this.current();
    return [p.title, read(r?.label), p.draft?.value ?? read(r?.value), p.error]
      .filter(Boolean)
      .join(" ");
  }
  paint({ lcd, L, B, box, text, blue, cyan, white, green, black, yellow }) {
    const [p, rows] = this.current(),
      pop = p.popup,
      W = 640 - L;
    if (pop && (p.window || rows.every((r) => !r.value))) {
      menuWindow(
        lcd,
        { cyan, blue, black, white },
        p.caption || p.title,
        rows.map((r) => ({ label: read(r.label), disabled: r.disabled })),
        p.sel,
        p.window,
      );
      return;
    }
    const count = Math.max(
      1,
      Math.min(rows.length, Math.floor((B - (pop ? 72 : 66)) / 34)),
    );
    const start = Math.min(
      Math.max(0, rows.length - count),
      Math.max(0, p.sel - count + 2),
    );
    const row = pop ? 34 : Math.min(52, Math.floor((B - 70) / count));
    const x = L + (pop ? 24 : 3),
      w = W - (pop ? 48 : 6),
      h = pop ? count * row + 48 : B - 2,
      y = (B - h) / 2;
    if (pop) box(x - 3, y - 3, w + 6, h + 6, white);
    box(x, y, w, h, blue);
    text(
      p.title.toUpperCase(),
      x + w / 2,
      y + 21,
      22,
      pop ? cyan : white,
      "center",
      w - 18,
    );
    if (pop) box(x + 6, y + 37, w - 12, 2, cyan);
    else box(x + 1, y + 40, w - 2, h - 68, black);
    rows.slice(start, start + count).forEach((r, i) => {
      const hi = p.sel === start + i,
        yy = y + 41 + (i + 0.5) * row;
      const label = read(r.label),
        edit = hi && p.draft;
      const val = edit
        ? edit.value
            .padEnd(r.max || Math.max(1, edit.caret + 1), "_")
            .replaceAll(" ", "_")
        : read(r.display ?? r.value);
      const has = !!val || r.alphabet || r.turn;
      const split = has
        ? Math.min(0.59, Math.max(0.37, (String(label).length * 13 + 23) / w)) *
          w
        : w - 14;
      const chip = !!(r.turn || r.alphabet) && !pop;
      if (hi)
        box(
          x + (chip ? split : 6),
          yy - row * 0.44,
          chip ? w - split - 14 : w - 20,
          row * 0.88,
          pop ? white : green,
        );
      const ink = pop ? blue : black;
      text(
        label,
        x + 12,
        yy + 1,
        pop ? 22 : 21,
        hi && !chip ? ink : pop ? white : has ? cyan : green,
        "left",
        split - 18,
      );
      if (has)
        text(
          val || "____",
          x + w - 19,
          yy + 1,
          22,
          hi ? ink : pop ? white : green,
          "right",
          w - split - 24,
        );
      if (edit) {
        const cw = Math.min(13, (w - split - 24) / val.length);
        box(
          x + w - 19 - (val.length - Math.min(val.length - 1, edit.caret)) * cw,
          yy + 12,
          cw,
          2,
          ink,
        );
      }
    });
    if (rows.length > count)
      box(
        x + w - 10,
        y + 41 + (row * count * start) / rows.length,
        5,
        (row * count * count) / rows.length,
        cyan,
      );
    if (!pop)
      text(
        p.error ||
          (p.draft
            ? "ENT • ACCEPT     CLR • CANCEL"
            : read(p.hint) || "CRSR / CLR • RETURN"),
        x + w / 2,
        B - 13,
        17,
        p.error ? yellow : cyan,
        "center",
        w - 10,
      );
  }
}
export function load(name, fallback) {
  try {
    return (
      JSON.parse(localStorage.getItem("gns." + name) ?? "null") ?? fallback
    );
  } catch {
    return fallback;
  }
}
export function save(name, value) {
  try {
    localStorage.setItem("gns." + name, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

// Rotate through digits individually. The keyboard also accepts signed
// decimal degrees, regardless of the selected coordinate display format.
export function waypointField(
  label,
  readValue,
  applyValue,
  axis = "",
  format = "",
) {
  const lon = axis === "lon",
    digits = lon ? 3 : 2;
  const seconds = format === "DMS",
    decimal = format === "Decimal";
  const factor = decimal ? 100000 : seconds ? 36000 : 60000;
  const encode = () => {
    const n = readValue();
    if (!axis) return n.toFixed(1).padStart(5, "0");
    const h = lon ? (n < 0 ? "W" : "E") : n < 0 ? "S" : "N";
    const x = Math.round(Math.abs(n) * factor);
    const d = String(Math.floor(x / factor)).padStart(digits, "0");
    const rest = x % factor;
    if (decimal) return h + d + "." + String(rest).padStart(5, "0") + "°";
    const min = String(Math.floor(rest / (seconds ? 600 : 1000))).padStart(
      2,
      "0",
    );
    return (
      h +
      d +
      "°" +
      min +
      (seconds
        ? "'" + ((rest % 600) / 10).toFixed(1).padStart(4, "0") + '"'
        : "." + String(rest % 1000).padStart(3, "0") + "'")
    );
  };
  return {
    label,
    value: encode,
    dial(draft, inner, step) {
      const s = draft.value;
      const indices = Array.from(s, (c, i) =>
        /[0-9NSEW]/.test(c) ? i : -1,
      ).filter((i) => i >= 0);
      if (!indices.length) return;
      const i = indices.includes(draft.caret) ? draft.caret : indices[0];
      if (!inner) {
        draft.caret = indices[wrap(indices.indexOf(i) + step, indices.length)];
        return;
      }
      const alphabet = /[NSEW]/.test(s[i]) ? (lon ? "EW" : "NS") : "0123456789";
      draft.value =
        s.slice(0, i) +
        alphabet[wrap(alphabet.indexOf(s[i]) + step, alphabet.length)] +
        s.slice(i + 1);
      draft.caret = i;
    },
    apply(s) {
      let n = Number(s);
      if (axis && /^[NSEW]/.test(s)) {
        const chunks =
          s
            .slice(1)
            .match(/\d+(?:\.\d+)?/g)
            ?.map(Number) || [];
        if (
          chunks.length !== (decimal ? 1 : seconds ? 3 : 2) ||
          chunks.slice(1).some((x) => x >= 60)
        )
          return "INVALID POSITION";
        n =
          (chunks[0] + (chunks[1] || 0) / 60 + (chunks[2] || 0) / 3600) *
          (/[SW]/.test(s[0]) ? -1 : 1);
      }
      if (!s || !Number.isFinite(n) || (axis && Math.abs(n) > (lon ? 180 : 90)))
        return "INVALID " + label;
      return applyValue(n);
    },
  };
}

// The 400W uses the whole page. The 500W shows a smaller message window
// over the interrupted page. Each right knob detent scrolls one message.
export function messagePage(lcd, ink, items, first) {
  const { cyan, white, black, green, blue } = ink;
  const small = lcd.compact;
  const [x, y, w, h] = small ? [57, 0, 183, 117] : [86, 17, 214, 185];
  const [top, bottom, size, pitch] = small
    ? [10, 113, 9, 13]
    : [17, 162, 10, 15];
  if (small) lcd.rect(x, y, w, h, blue);
  else {
    lcd.frame(x - 3, y - 3, w + 6, h + 6, black, cyan);
    lcd.frame(x - 1, y - 1, w + 2, h + 2, black, blue);
  }
  lcd.label("MESSAGES", x + w / 2, y + top / 2, small ? 7 : 8, white, "center");
  lcd.frame(x + 4, y + top, w - 8, bottom - top, cyan, black);
  if (!small) {
    const mid = x + w / 2,
      base = y + h - 11;
    lcd.label("Press", mid - 19, base, 11, cyan, "right");
    lcd.frame(mid - 15, base - 8, 31, 17, cyan, blue);
    lcd.label("MSG", mid, base, 11, cyan, "center");
    lcd.label("to continue", mid + 19, base, 11, cyan);
  }
  const count = Math.max(1, items.length);
  const visible = [];
  let line = y + top + pitch - 4;
  for (let i = first; i < count; i++) {
    const message = items[i]?.text || "No new messages";
    const rows = [];
    const cols = small ? 25 : 24;
    let rest = message;
    while (rest) {
      const n = cols - (rows.length ? 2 : 0);
      let k = rest.length <= n ? rest.length : rest.lastIndexOf(" ", n);
      if (k <= 0) k = n;
      rows.push(rest.slice(0, k));
      rest = rest.slice(k).trimStart();
    }
    if (
      line + pitch * (rows.length - 1) + size / 2 >= y + bottom &&
      visible.length
    )
      break;
    visible.push(message);
    for (const [j, row] of rows.entries()) {
      const indent = j ? 9 : 0;
      if (line + size / 2 < y + bottom)
        lcd.label(
          row,
          x + 9 + indent,
          line,
          size,
          green,
          "left",
          w - 20 - indent,
        );
      line += pitch;
    }
    line += Math.round(pitch * 0.74);
  }
  if (first || visible.length < count) {
    const length = bottom - top - 4;
    lcd.rect(
      x + w - 8,
      y + top + 2 + (length * first) / count,
      2,
      Math.max(2, (length * visible.length) / count),
      cyan,
    );
  }
  return visible;
}

// Instructor inputs are volatile. Never modify the installed databases,
// saved radio/display settings or provider credentials during a failure.
const channels = [429, 429, 232, 232, 232, 232, 232].map((bus, i) => {
  const n = i < 2 ? i + 1 : i - 1;
  return [
    bus + "-" + n,
    (bus === 429 ? "ARINC " : "RS-") + bus + " #" + n,
    "Not receiving input data on " + bus + " Channel #" + n,
    bus === 429 ? 5000 : 10000,
  ];
});
const gdlFailure = ["gdl", "GDL 88 receiver", "GDL 88 Traffic Failure"];
const exercises = [
  [
    "Traffic and ADS-B",
    [
      ["traffic", "Receiver failure", "ADS-B traffic has failed"],
      ["link", "Lost connection", "ADS-B - Connection has been lost"],
      [
        "alerts",
        "Alerting unavailable",
        "ADS-B Traffic Alerting not available",
      ],
      ["transmit", "Transmitter", "ADS-B transmit has failed"],
      ["position", "Position input", "ADS-B is not transmitting position"],
      ["tcad", "TCAD altitude", "TCAD altitude data invalid"],
      gdlFailure,
      ["trafficService", "Service advisory", "Traffic device needs service"],
    ],
  ],
  [
    "Maps and terrain",
    [
      ["basemap", "Land data", "Basemap database integrity error"],
      ["obstacles", "Obstacles", "Obstacle database integrity error"],
      [
        "airportTerrain",
        "Airport terrain",
        "Airport terrain database integrity error",
      ],
      ["terrainData", "Terrain data", "Terrain database integrity error"],
      ["proximity", "Configuration conflict", "TERRAIN configuration conflict"],
    ],
  ],
  [
    "Display and power",
    [
      ["cooling", "Overtemperature", "Check unit cooling"],
      ["backlight", "Backlight", "Display backlight failure"],
      [
        "lowPower",
        "Reduced COM power",
        "COM transmitter power has been reduced",
      ],
      ["battery", "Memory battery", "Low Battery - Unit Needs Service"],
      ["processor", "Main processor", "MAIN processor requires service"],
    ],
  ],
  [
    "Radios and indicators",
    [
      ["comLink", "COM link", "COM is not responding"],
      ["vlocLink", "VLOC link", "VLOC is not responding"],
      ["gsLink", "Glideslope link", "G/S is not responding"],
      ["gad", "GAD 42 interface", "GAD configuration required"],
      ["comService", "COM service", "COM needs service"],
      ["vlocService", "VLOC service", "VLOC needs service"],
      ["gsService", "Glideslope service", "G/S needs service"],
      ["gpsService", "GPS service", "GPS needs service"],
    ],
  ],
  ["External inputs", channels],
  [
    "Crossfill",
    [
      [
        "busy",
        "Other unit busy",
        "Data transfer cancelled (crossfill is busy)",
      ],
      [
        "version",
        "Database mismatch",
        "Data transfer cancelled (version mismatch)",
      ],
      ["invalid", "Invalid data", "Data transfer cancelled (data invalid)"],
      [
        "transfer",
        "Link interrupted",
        "Data transfer error, please re-transmit",
      ],
    ],
  ],
];
export class Equipment {
  active = new Set();
  waiting = new Map();
  constructor(changed) {
    this.changed = changed;
  }
  has(key) {
    return this.active.has(key);
  }
  any(...keys) {
    return keys.some((k) => this.has(k));
  }
  selected(k) {
    return this.has(k) || this.waiting.has(k);
  }
  toggleGdl() {
    this.toggle(gdlFailure);
  }
  disconnectFifthPort() {
    const port = channels.at(-1);
    if (this.selected(port[0])) this.toggle(port);
  }
  get crossfillError() {
    return exercises
      .find(([group]) => group === "Crossfill")[1]
      .find(([key]) => this.has(key))?.[2];
  }
  reset() {
    for (const timer of this.waiting.values()) clearTimeout(timer);
    this.waiting.clear();
    this.active.clear();
  }
  toggle([key, label, message, delay]) {
    if (this.selected(key)) {
      clearTimeout(this.waiting.get(key));
      this.waiting.delete(key);
      this.active.delete(key);
      this.changed(key, label + " restored");
      return;
    }
    const fail = () => {
      this.waiting.delete(key);
      this.active.add(key);
      this.changed(key, message);
    };
    // Use receiver time even when the instructor pauses or accelerates flight.
    if (delay) this.waiting.set(key, setTimeout(fail, delay + 1));
    else fail();
  }
  menu(ui, compact) {
    ui.open(
      "Equipment faults",
      [
        ...exercises.map(([group, all]) => {
          const items = compact && all === channels ? all.slice(0, -1) : all;
          return action(
            group,
            () => {
              ui.open(
                group,
                items.map((item) =>
                  action(
                    item[1],
                    () => {
                      ui.close();
                      this.toggle(item);
                    },
                    () =>
                      this.has(item[0])
                        ? "FAILED"
                        : this.waiting.has(item[0])
                          ? "WAIT"
                          : "OK",
                  ),
                ),
                {
                  hint:
                    all === channels
                      ? "429 >5 S   232 >10 S"
                      : "ENT • FAIL / RESTORE",
                },
              );
            },
            () => String(items.filter(([k]) => this.selected(k)).length),
          );
        }),
        action("Restore equipment", () => {
          ui.close();
          this.reset();
          this.changed("all", "Equipment restored");
        }),
      ],
      { hint: "SIMULATION • ACTIVE FAULTS" },
    );
  }
}

// Airspace detail is a form with an initial Done? cursor. Keep the trainer's
// supplemental FAA schedule and boundary information one level deeper.
export function airspacePage(lcd, ink, p, highlight) {
  const { blue, green, black, white, cyan } = ink;
  const sm = lcd.compact;
  const x = sm ? 57 : 65,
    w = lcd.w - x,
    h = sm ? 117 : 220;
  const a = p.area;
  lcd.rect(x, 0, w, h, blue);
  const header = (s, x, y) => lcd.label(s, x, y, sm ? 7 : 8, cyan);
  const field = (u, v, width, height) =>
    lcd.frame(u, v, width, height, cyan, black);
  const control = (label, i, u, v, width) => {
    const focus = p.sel === i && highlight;
    if (focus) lcd.rect(u, v - (sm ? 6 : 8), width, sm ? 12 : 16, white);
    lcd.label(
      label,
      u + width / 2,
      v,
      sm ? 9 : 11,
      focus ? blue : i === 1 && sm ? green : white,
      "center",
      width - 3,
    );
  };
  lcd.label(
    p.title,
    sm ? x + 4 : x + w / 2,
    sm ? 7 : 9,
    sm ? 7 : 9,
    white,
    sm ? "left" : "center",
    w - 93,
  );
  control("Done?", 0, lcd.w - (sm ? 38 : 48), sm ? 7 : 9, sm ? 37 : 47);
  if (!sm) header("NAME", x + 8, 29);
  field(x + 4, sm ? 15 : 36, w - 9, sm ? 17 : 24);
  lcd.label(a.name, x + 8, sm ? 23 : 48, sm ? 9 : 12, green, "left", w - 16);
  header("CONTROLLING AGENCY", x + 6, sm ? 38 : 78);
  field(x + 4, sm ? 44 : 85, w - 9, sm ? 31 : 24);
  lcd.label(a.agency, x + 8, sm ? 52 : 97, sm ? 9 : 12, green, "left", w - 16);
  const y = sm ? 87 : 138,
    half = Math.floor(w / 2),
    height = sm ? 29 : 43;
  header("STATUS", x + 6, y - 6);
  header("VERT LIMITS", x + half + 5, y - 6);
  for (const [j, lines] of [
    [a.status, a.time],
    [a.upper, a.lower],
  ].entries()) {
    const u = x + half * j + 3;
    field(u, y, half - 7, height);
    for (const [i, line] of lines.entries())
      lcd.label(
        line,
        u + (half - 7) / 2,
        y + height * (0.27 + i * 0.45),
        sm ? 9 : 11,
        green,
        "center",
        half - 13,
      );
  }
  control(
    sm ? "Frequencies?" : "View Frequencies?",
    1,
    sm ? lcd.w - 91 : x + 88,
    sm ? 66 : 204,
    sm ? 83 : 158,
  );
  control("More?", 2, x + 7, sm ? 66 : 204, sm ? 39 : 52);
}
