import {
  action,
  info,
  entry,
  number,
  choice,
  load,
  save,
} from "./receiver.mjs";
import { daylight, hhmm, airData, sky, geometry } from "./planning.mjs";
const specialTypes = { SR: "RESTRICTED", SMOA: "MOA", Other: "OTHER" };
export const specialSettings = (prefix, setting) =>
  Object.entries(specialTypes).map(([key, label]) =>
    setting(label, prefix + key),
  );
export const factory = {
  ...Object.fromEntries(
    Object.keys(specialTypes).flatMap((key) => [
      ["class" + key, "On"],
      ["warn" + key, "Off"],
    ]),
  ),
  orientation: "North up",
  autoZoom: "Off",
  land: "On",
  aviation: "On",
  ...Object.fromEntries(
    Object.entries({
      largeApt: 200,
      mediumApt: 150,
      smallApt: 50,
      vor: 200,
      ndb: 100,
      fix: 0,
      user: 200,
      fpl: 2000,
      largeCity: 150,
      mediumCity: 50,
      smallCity: 20,
      route: 2000,
      grid: 0,
      majorRoad: 200,
      minorRoad: 50,
      water: 2000,
      state: 500,
      rail: 20,
    }).flatMap(([key, n]) => [
      [key + "Limit", n ? n + " NM" : "Off"],
      [key + "Text", key.endsWith("City") ? "Small" : "Medium"],
    ]),
  ),
  airports: "On",
  vors: "On",
  ndbs: "On",
  intersections: "Off",
  user: "On",
  classB: "On",
  classC: "On",
  classD: "On",
  labels: "Medium",
  trackLine: "Off",
  airportRange: 200,
  vorRange: 200,
  fixRange: 10,
  roads: "Major",
  windVector: "Off",
  cities: "On",
  trafficMode: "All traffic",
  trafficSymbols: "50 NM",
  trafficLabels: "20 NM",
  surface: "Any",
  runway: 0,
  brightness: 100,
  contrastMode: "Auto",
  autoContrast: 0,
  contrast: 100,
  lightMode: "Auto",
  waas: "On",
  spacing: "25 kHz",
  cdi: "Auto",
  arrival: 1,
  arrivalEnabled: "Off",
  warnB: "Off",
  warnC: "Off",
  warnD: "Off",
  distance: "NM / KT",
  altitude: "Feet",
  pressure: "Inches",
  temperature: "Celsius",
  bearing: "True",
  variation: 0,
  position: "Degrees Min",
  time: "UTC",
  offset: 0,
  ils: "Auto",
  vnavAlerts: "Off",
  terrain: "Enabled",
  terrainAviation: "Off",
  terrainView: "360",
  vlocBox: "VOR / LOC",
  vlocField: "GS",
  fpl1: "DTK",
  fpl2: "DIS",
  fpl3: "CUM",
  fuel: "GAL",
  position1: "TRK",
  position2: "GS",
  position3: "ALT",
  satField: "ALT",
  refType: "APT",
  refDir: "FROM",
  refId: "",
  buffer: 200,
};
function settings() {
  const result = { ...factory },
    saved = load("settings", {});
  for (const [k, v] of Object.entries(result)) {
    if (
      typeof saved[k] === typeof v &&
      (typeof v === "string"
        ? saved[k].length <= 24
        : Number.isFinite(saved[k]))
    )
      result[k] = saved[k];
  }
  if (result.surface === "Soft only") result.surface = "Hard / Soft";
  // Migrate the older single airport and combined navaid controls once.
  if (!saved.largeAptLimit) {
    for (const k of [
      "largeApt",
      "mediumApt",
      "smallApt",
      "vor",
      "ndb",
      "fix",
      "user",
    ]) {
      const old = k.endsWith("Apt")
        ? "airports"
        : k === "fix"
          ? "intersections"
          : k === "user"
            ? "user"
            : k + "s";
      if (saved[old] === "Off") result[k + "Limit"] = "Off";
      else if (saved[old] === "On") {
        const nm = k.endsWith("Apt")
          ? saved.airportRange
          : k === "fix"
            ? saved.fixRange
            : k === "user"
              ? 200
              : saved.vorRange;
        if (Number.isFinite(nm)) result[k + "Limit"] = nm + " NM";
      }
      if (saved.labels) result[k + "Text"] = result.labels;
    }
  }
  for (const key of ["warnB", "warnC", "warnD"])
    if (!saved[key] && saved.airspace === "On") result[key] = "On";
  if (!saved.arrivalEnabled && saved.arrival > 0) result.arrivalEnabled = "On";
  return result;
}
export const prefs = settings();
export const persist = () => save("settings", prefs);
export const setting = (label, key, list = ["On", "Off"]) =>
  choice(label, prefs, key, list, persist);
export const amount = (label, key, min, max, step = 1, unit = "", places = 0) =>
  number(label, prefs, key, min, max, step, unit, places, persist);
export const clockOffset = () => (prefs.time === "UTC" ? 0 : prefs.offset);
export function clock(t = Date.now()) {
  const d = new Date(t + 60000 * clockOffset());
  return prefs.time === "Local 12h"
    ? String(d.getUTCHours() % 12 || 12) +
        d.toISOString().slice(13, 19) +
        (d.getUTCHours() >= 12 ? " PM" : " AM")
    : d.toISOString().slice(11, 19);
}
const timerStr = (s) =>
  [Math.floor(s / 3600), Math.floor(s / 60) % 60, Math.floor(s) % 60]
    .map((v) => String(v).padStart(2, "0"))
    .join(":");
// Internal flight state stays in US gallons, feet, knots and NM.
// Mass settings use the same nominal fuel densities in both systems.
const units = {
  GAL: 1,
  "IMP GAL": 3.785411784 / 4.54609,
  LT: 3.785411784,
  "KG AVGAS": 6 * 0.45359237,
  "KG JET A": 6.7 * 0.45359237,
  "LB AVGAS": 6,
  "LB JET A": 6.7,
};
export const distanceRatio = () =>
  prefs.distance === "KM / KMH"
    ? 1.852
    : prefs.distance === "MI / MPH"
      ? 1.150779
      : 1;
const distanceUnit = () => prefs.distance.split(" / ")[0],
  speedUnit = () => prefs.distance.split(" / ")[1];
const feet = () => prefs.altitude === "Feet";
const tripDist = (nm) => count(nm * distanceRatio()) + " " + distanceUnit();
const speedValue = (kt, places = 0) =>
  (kt * distanceRatio()).toFixed(places) + " " + speedUnit();
function converted(label, obj, key, low, high, step, ratio, unit) {
  return number(
    label,
    { n: Math.round(obj[key] * ratio) },
    "n",
    Math.round(low * ratio),
    Math.round(high * ratio),
    step,
    " " + unit,
    0,
    (n) => {
      obj[key] = Math.max(low, Math.min(high, n / ratio));
      if (obj === prefs) persist();
    },
  );
}
const speedField = (label, obj, key, low, high) =>
  converted(label, obj, key, low, high, 1, distanceRatio(), speedUnit());
const heightField = (label, obj, key, low, high, step) =>
  converted(
    label,
    obj,
    key,
    low,
    high,
    step,
    feet() ? 1 : 0.3048,
    feet() ? "FT" : "M",
  );
function signedSetting(zone) {
  const key = zone ? "offset" : "variation";
  const pad = (n) => String(n).padStart(2, "0");
  const field = amount(
    zone ? "OFFSET" : "MAG VAR",
    key,
    zone ? -720 : -179,
    zone ? 840 : 179,
  );
  field.value = () => {
    const n = Math.abs(prefs[key]);
    if (!zone)
      return (prefs[key] < 0 ? "W" : "E") + String(n).padStart(3, "0") + "°";
    return (
      (prefs[key] < 0 ? "-" : "+") + pad(Math.floor(n / 60)) + ":" + pad(n % 60)
    );
  };
  field.dial = (draft, inner, delta) => {
    const s = draft.value,
      slots = zone ? [0, 1, 2, 4, 5] : [0, 1, 2, 3];
    if (!s.match(zone ? /^[+-]\d{2}:\d{2}$/ : /^[EW]\d{3}°$/)) return;
    const i = slots.includes(draft.caret) ? draft.caret : 0;
    if (!inner) {
      draft.caret =
        slots[(slots.indexOf(i) + delta + slots.length) % slots.length];
      return;
    }
    const chars =
      i === 0
        ? zone
          ? "+-"
          : "EW"
        : zone && i === 4
          ? "012345"
          : "0123456789";
    draft.value =
      s.slice(0, i) +
      chars[
        (chars.indexOf(s[i]) + (delta % chars.length) + chars.length) %
          chars.length
      ] +
      s.slice(i + 1);
  };
  const apply = field.apply;
  field.apply = (s) => {
    if (zone && /^[+-]\d{2}:[0-5]\d$/.test(s))
      return apply(
        String(
          (s[0] === "-" ? -1 : 1) *
            (60 * Number(s.slice(1, 3)) + Number(s.slice(4))),
        ),
      );
    if (!zone && /^[EW]\d{3}°$/.test(s))
      return apply(String((s[0] === "W" ? -1 : 1) * Number(s.slice(1, 4))));
    if (!/^-?\d+$/.test(s))
      return zone ? "ENTER OFFSET MINUTES" : "ENTER DEGREES";
    return apply(s);
  };
  return field;
}
const count = (v) => v.toFixed(1);
export function utilities({
  small,
  hasTraffic = () => false,
  ui,
  flight,
  pts,
  vector,
  message,
  transfer,
  apply,
  databases,
}) {
  let tasks = load("checklists", []);
  if (
    !Array.isArray(tasks) ||
    !tasks.every(
      (t) =>
        typeof t?.name === "string" &&
        Array.isArray(t.items) &&
        t.items.every((x) => typeof x === "string"),
    )
  )
    tasks = [];
  let events = load("scheduler", []);
  if (!Array.isArray(events)) events = [];
  events = events.filter(
    (e) =>
      typeof e?.name === "string" &&
      Number.isFinite(e.minutes) &&
      Number.isFinite(e.next),
  );
  const saveEvents = () => save("scheduler", events);
  const saveTasks = () => save("checklists", tasks);
  const checks = new Map();
  const timer = {
    mode: "Up",
    seconds: 0,
    running: false,
    departureMode: "Pwr-on",
    tripMode: "Pwr-on",
    trip: 0,
    departed: Date.now(),
  };
  function resetTimers() {
    timer.seconds = timer.trip = 0;
    timer.running = false;
    timer.departed = timer.departureMode === "Pwr-on" ? Date.now() : null;
  }
  let odometer = Number(load("odometer", 0)) || 0;
  let logged = 0,
    travel = 0,
    maxSpeed = 0;
  let total = Number(load("total", 0)) || 0;
  const planner = {
    capacity: 50,
    fuel: 48,
    flow: 10,
    wind: 0,
    windSpeed: 0,
    tas: 125,
  };
  function reset() {
    logged = travel = maxSpeed = 0;
    resetTimers();
  }
  function tick(dt) {
    const f = flight();
    logged += dt;
    planner.fuel = Math.max(0, planner.fuel - (planner.flow * dt) / 3600);
    total += dt;
    if (timer.tripMode === "Pwr-on" || f.speed > 30) timer.trip += dt;
    if (!timer.departed && f.speed > 30) timer.departed = Date.now();
    const nm = (dt * f.speed) / 3600;
    travel += nm;
    odometer += nm;
    if (Math.floor(total) !== Math.floor(total - dt))
      save("odometer", odometer);
    maxSpeed = Math.max(maxSpeed, f.speed);
    if (Math.floor(total) !== Math.floor(total - dt)) save("total", total);
    if (timer.running) {
      timer.seconds += timer.mode === "Up" ? dt : -dt;
      if (timer.seconds <= 0) {
        timer.running = false;
        timer.seconds = 0;
        message("Timer has expired");
      }
    }
    for (const [i, e] of events.entries())
      if (
        e.on &&
        (e.mode === "Event" ? Date.now() >= e.utc : total >= e.next)
      ) {
        message("Scheduler message " + (i + 1) + " • " + e.name);
        if (e.mode === "Periodic") e.next = total + e.minutes * 60;
        else e.on = false;
        saveEvents();
      }
  }
  function planning(fuel) {
    const f = flight(),
      to = f.route.at(-1);
    const now = utcInput(Date.now() + clockOffset() * 60000);
    const q = {
      mode: "Flight Plan",
      from: "PPOS",
      to,
      leg: 0,
      speed: f.speed,
      slot: 0,
      time: now.slice(8),
      date: now.slice(0, 8),
    };
    const stamp = (date, time) =>
      Date.UTC(
        +date.slice(0, 4),
        +date.slice(4, 6) - 1,
        +date.slice(6),
        +time.slice(0, 2),
        +time.slice(2),
      );
    function departure(label, key) {
      const field = entry(
        label,
        q,
        key,
        q[key].length,
        (v) => {
          const date = key === "date" ? v : q.date,
            time = key === "time" ? v : q.time;
          if (
            !/^\d{12}$/.test(date + time) ||
            utcInput(stamp(date, time)) !== date + time
          )
            return "INVALID DATE / TIME";
        },
        "0123456789",
      );
      field.run = () => ui.active.sel++;
      return field;
    }
    const types = ["REQ", "LFOB", "LRES", "EFF", "RNG", "ENDUR"];
    const layout = load("fuelFields", []);
    const fields = types.map((t, i) => ({
      name: types.includes(layout?.[i]) ? layout[i] : t,
    }));
    const changeFields = () => {
      ui.back();
      ui.open(
        "Change Fields",
        fields.map((r, i) =>
          choice("FIELD " + (i + 1), r, "name", types, () =>
            save(
              "fuelFields",
              fields.map((v) => v.name),
            ),
          ),
        ),
        { selectChoices: true },
      );
    };
    const valid = (id) =>
      id !== "PPOS" && !pts.has(id) ? "UNKNOWN WPT" : null;
    const point = (id) => (id === "PPOS" ? flight().pos : pts.get(id));
    ui.open(
      fuel ? "Fuel Planning" : "Trip Planning",
      () => {
        const a = flight();
        if (q.slot && a.catalog[q.slot - 1]) {
          a.route = a.catalog[q.slot - 1];
          if (q.mode === "Flight Plan" && a.route.some((id) => !point(id))) {
            return [
              choice("MODE", q, "mode", ["Flight Plan", "Point to Point"]),
              number(
                "FPL",
                q,
                "slot",
                0,
                a.catalog.length,
                1,
                "",
                0,
                () => (q.leg = 0),
              ),
              info("FPL WAYPOINT", "LOCKED"),
              action("Done?", () => ui.back()),
            ];
          }
          if (q.mode === "Flight Plan") {
            a.distance = a.route
              .slice(1)
              .reduce(
                (total, id, i) =>
                  total + vector(point(a.route[i]), point(id))[0],
                0,
              );
            a.bearing =
              a.route.length > 1
                ? vector(point(a.route[0]), point(a.route[1]))[1]
                : 0;
          }
        }
        const depart = stamp(q.date, q.time) - clockOffset() * 60000;
        const i = Math.max(1, Math.min(q.leg || 1, a.route.length - 1));
        const destination = point(
          q.mode === "Point to Point"
            ? q.to
            : q.leg
              ? a.route[i]
              : a.route.at(-1),
        );
        const [dist, bearing] =
          q.mode === "Point to Point"
            ? vector(point(q.from), point(q.to))
            : q.leg && a.route.length > 1
              ? vector(point(a.route[i - 1]), point(a.route[i]))
              : [a.distance, a.bearing];
        const legName =
          q.leg && a.route.length > 1
            ? a.route[i - 1] + " / " + a.route[i]
            : "Cum";
        const hours = dist / q.speed,
          req = hours * planner.flow,
          left = planner.fuel - req,
          unit = prefs.fuel,
          conversion = units[unit] || 1;
        const qty = (v) => count(v * conversion) + " " + unit;
        const fuelField = (label, key, low) => {
          const v = { n: +(planner[key] * conversion).toFixed(1) };
          return number(
            label,
            v,
            "n",
            low,
            9999,
            0.5,
            key === "flow" ? " " + unit + "/H" : " " + unit,
            1,
            (n) => (planner[key] = n / conversion),
          );
        };
        return [
          choice("MODE", q, "mode", ["Flight Plan", "Point to Point"]),
          ...(q.mode === "Point to Point"
            ? [
                entry("FROM", q, "from", 5, valid),
                entry("TO", q, "to", 5, valid),
              ]
            : [
                {
                  ...number(
                    "FPL",
                    q,
                    "slot",
                    0,
                    a.catalog.length,
                    1,
                    "",
                    0,
                    () => (q.leg = 0),
                  ),
                  value:
                    String(q.slot).padStart(2, "0") +
                    " " +
                    a.route[0] +
                    " / " +
                    a.route.at(-1),
                },
                {
                  ...number("LEG", q, "leg", 0, a.route.length - 1),
                  value: legName,
                },
              ]),

          ...(fuel
            ? [
                fuelField("FOB", "fuel", 0),
                fuelField("FF", "flow", 0.5),
                speedField("GS", q, "speed", 1, 650),
                ...fields.map(
                  ({ name }) =>
                    [
                      info("REQ", qty(req)),
                      info("LFOB", qty(left)),
                      info(
                        "LRES",
                        left < 0
                          ? "SHORT"
                          : timerStr((left / planner.flow) * 3600),
                      ),
                      info(
                        "EFF",
                        count(
                          (q.speed * distanceRatio()) /
                            (planner.flow * conversion),
                        ) +
                          " " +
                          distanceUnit() +
                          "/" +
                          unit,
                      ),
                      info(
                        "RNG",
                        tripDist((planner.fuel / planner.flow) * q.speed),
                      ),
                      info(
                        "ENDUR",
                        timerStr((planner.fuel / planner.flow) * 3600),
                      ),
                    ][types.indexOf(name)],
                ),
              ]
            : [
                departure("DEP TIME HHMM", "time"),
                departure("DATE YYYYMMDD", "date"),
                speedField("GS", q, "speed", 1, 650),
                info("DTK", a.format(bearing)),
                info("DIS", tripDist(dist)),
                info("ETE", timerStr(hours * 3600)),
                info("ETA", clock(depart + hours * 3600000)),
                info(
                  "ESA",
                  a.safeField(
                    q.mode === "Point to Point"
                      ? [point(q.from), point(q.to)]
                      : q.leg
                        ? [point(a.route[i - 1]), destination]
                        : a.route.map(point),
                  ),
                ),
                info(
                  "SUNRISE",
                  daylight(destination, depart, clockOffset())[0],
                ),
                info("SUNSET", daylight(destination, depart, clockOffset())[1]),
              ]),
          action("Done?", () => ui.back()),
        ];
      },
      {
        hint: "OUTER • FIELD   INNER • VALUE",
        clear: () => {
          const key = ui.current()[2].label;
          if (key === "GS") q.speed = flight().speed;
          else if (key === "FROM") q.from = "PPOS";
          else ui.cancel();
        },
        menu: () =>
          ui.menu("Page Menu", [
            action(
              q.mode === "Flight Plan" ? "Point to Point?" : "Flight Plan?",
              () => {
                q.mode =
                  q.mode === "Flight Plan" ? "Point to Point" : "Flight Plan";
                ui.back();
                ui.active.sel = 1;
              },
            ),
            ...(fuel
              ? [
                  action("Change Fields?", changeFields),
                  action("Restore Defaults?", () => {
                    fields.forEach((r, i) => (r.name = types[i]));
                    save("fuelFields", types);
                    ui.back();
                  }),
                ]
              : []),
          ]),
      },
    );
  }
  function winds() {
    const f = flight();
    const p = {
      alt: Math.round(f.alt),
      baro: 29.92,
      temp: 15,
      ias: f.speed,
      gs: f.speed,
      heading: Math.round(f.track),
      track: Math.round(f.track),
    };
    ui.open(
      "Density Alt / TAS / Winds",
      () => {
        const a = airData(p),
          temp = {
            value:
              prefs.temperature === "Fahrenheit"
                ? Math.round(p.temp * 1.8 + 32)
                : Math.round(p.temp),
          };
        return [
          heightField("IND ALT", p, "alt", -1500, 30000, 100),
          prefs.pressure === "Millibars"
            ? number(
                "BARO",
                { mb: Math.round(p.baro * 33.86389) },
                "mb",
                915,
                1083,
                1,
                " MB",
                0,
                (n) => (p.baro = n / 33.86389),
              )
            : number("BARO", p, "baro", 27, 32, 0.01, " IN", 2),
          number(
            "TAT",
            temp,
            "value",
            -90,
            150,
            1,
            prefs.temperature === "Fahrenheit" ? "°F" : "°C",
            0,
            (v) =>
              (p.temp =
                prefs.temperature === "Fahrenheit" ? (v - 32) / 1.8 : v),
          ),
          speedField("CAS", p, "ias", 0, 600),
          number("HDG TRUE", p, "heading", 0, 360, 1, "°"),
          number("TRK TRUE", p, "track", 0, 360, 1, "°"),
          speedField("GS", p, "gs", 0, 600),
          info(
            "DENS ALT",
            feet() ? a.da + " FT" : Math.round(a.da * 0.3048) + " M",
          ),
          info("TAS", speedValue(a.tas)),
          info(
            "WIND FROM",
            a.wind ? a.from + "° / " + speedValue(a.wind) : "CALM",
          ),
          info(
            a.headwind < 0 ? "TAILWIND" : "HEADWIND",
            speedValue(Math.abs(a.headwind)),
          ),
        ];
      },
      { hint: "SIM • APPROXIMATE AIR DATA" },
    );
  }
  const utcInput = (t) =>
    new Date(t)
      .toISOString()
      .slice(0, 16)
      .replace(/[^0-9]/g, "");
  function scheduled(e, name) {
    if (!e && events.length >= 9) {
      ui.active.error = "SCHEDULER FULL";
      return;
    }
    const p = e ? { ...e } : { name: "", mode: "One Time", minutes: 15 };
    if (name) p.name = name;
    const zone = clockOffset() * 60000,
      zoneLabel = prefs.time === "UTC" ? "UTC" : "LOCAL 24H";
    const q = {
      utc: utcInput(
        zone +
          (Number.isFinite(p.utc) && Math.abs(p.utc) < 8.64e15
            ? p.utc
            : Date.now() + 3600000),
      ),
    };
    ui.open(
      "Scheduled Message",
      () => [
        entry("MESSAGE", p, "name", 20),
        choice("TYPE", p, "mode", ["Event", "One Time", "Periodic"]),
        p.mode === "Event"
          ? entry(
              zoneLabel,
              q,
              "utc",
              12,
              (s) => {
                if (!/^\d{12}$/.test(s)) return "YYYYMMDDHHMM";
                const time = Date.UTC(
                  +s.slice(0, 4),
                  +s.slice(4, 6) - 1,
                  +s.slice(6, 8),
                  +s.slice(8, 10),
                  +s.slice(10),
                );
                if (utcInput(time) !== s || time - zone <= Date.now())
                  return "ENTER FUTURE DATE";
              },
              "0123456789",
            )
          : number("DELAY", p, "minutes", 1, 59999, 1, " MIN"),
        action("Save message?", () => {
          if (!p.name) {
            ui.active.error = "ENTER MESSAGE";
            return;
          }
          if (p.mode === "Event") {
            const v = q.utc;
            p.utc =
              Date.UTC(
                +v.slice(0, 4),
                +v.slice(4, 6) - 1,
                +v.slice(6, 8),
                +v.slice(8, 10),
                +v.slice(10),
              ) - zone;
            if (!Number.isFinite(p.utc) || p.utc <= Date.now()) {
              ui.active.error = "ENTER FUTURE DATE";
              return;
            }
          }
          Object.assign(p, { on: true, next: total + p.minutes * 60 });
          if (e) Object.assign(e, p);
          else events.push(p);
          saveEvents();
          ui.back();
          ui.active.sel = events.indexOf(e || p);
        }),
      ],
      {
        sel: name ? 1 : 0,
        selectChoices: true,
        hint: () =>
          p.mode === "Event"
            ? zoneLabel + " • YYYYMMDDHHMM"
            : "USES SIMULATED FLIGHT TIME",
      },
    );
  }
  function scheduleRow(e) {
    const draft = { name: e?.name || "" };
    return {
      ...entry("MESSAGE", draft, "name", 20, (s) =>
        s ? null : "ENTER MESSAGE",
      ),
      display: e?.name || "____________________",
      run: () => scheduled(e),
      accepted: () => scheduled(e, draft.name),
    };
  }
  function timers() {
    const digits = {
      time: timerStr(Math.floor(timer.seconds)).replaceAll(":", ""),
    };
    const time = entry(
      "TIME",
      digits,
      "time",
      6,
      (s) => {
        if (!/^\d{2}[0-5]\d[0-5]\d$/.test(s)) return "ENTER HHMMSS";
        timer.seconds =
          3600 * Number(s.slice(0, 2)) +
          60 * Number(s.slice(2, 4)) +
          Number(s.slice(4));
        timer.running = false;
      },
      "0123456789",
    );
    time.display = timerStr(timer.seconds);
    return [
      action(
        timer.running ? "Stop?" : "Start?",
        () => {
          if (!timer.running && timer.mode === "Down" && !timer.seconds) {
            ui.active.error = "ENTER TIME";
            return;
          }
          timer.running = !timer.running;
        },
        timerStr(timer.seconds),
      ),
      choice("DIRECTION", timer, "mode", ["Up", "Down"], () => {
        timer.running = false;
        timer.seconds = 0;
      }),
      time,
      choice(
        "DEPARTURE",
        timer,
        "departureMode",
        ["Pwr-on", "In Air"],
        (mode) => {
          timer.departed = mode === "Pwr-on" ? Date.now() : null;
        },
      ),
      action(
        "Reset departure?",
        () => {
          timer.departed = Date.now();
        },
        timer.departed ? clock(timer.departed) : "---",
      ),
      choice("TOTAL TRIP", timer, "tripMode", ["Pwr-on", "In Air"]),
      action(
        "Reset trip?",
        () => {
          timer.trip = 0;
        },
        timerStr(timer.trip),
      ),
    ];
  }
  let byName = false;
  const taskOrder = () =>
    byName ? [...tasks].sort((a, b) => a.name.localeCompare(b.name)) : tasks;
  function checklist(t) {
    const done = checks.get(t) || new Set();
    checks.set(t, done);
    const change = (index, insert, repeat = false) => {
      if (insert && t.items.length >= 30) {
        ui.active.error = "CHECKLIST FULL";
        return;
      }
      const edit = { text: insert ? "" : t.items[index] };
      const row = entry("ITEM", edit, "text", 16, (s) =>
        !s ? "ENTER ITEM" : null,
      );
      row.accepted = () => {
        t.items.splice(index, insert ? 0 : 1, edit.text);
        if (insert) done.clear();
        else done.delete(index);
        saveTasks();
        ui.back();
        ui.active.sel = index;
        if (repeat && t.items.length < 30) change(index + 1, true, true);
      };
      ui.open("Checklist Item", [row]);
    };
    const remove = (i) => {
      if (i >= t.items.length) return;
      ui.confirm("Delete item?", () => {
        t.items.splice(i, 1);
        done.clear();
        saveTasks();
      });
    };
    const rows = () => [
      ...t.items.map((item, i) => ({
        ...action((done.has(i) ? "✓  " : "□  ") + item, () => {
          if (done.has(i)) done.delete(i);
          else {
            done.add(i);
            if (i + 1 < t.items.length) ui.active.sel++;
          }
        }),
        turn: (d) => {
          change(i, true);
          if (ui.active.title === "Checklist Item") ui.turn(true, d);
        },
      })),
      action("Add item?", () => change(t.items.length, true, true)),
    ];
    ui.open(t.name, rows, {
      hint: "ENT • CHECK ITEM   MENU • OPTIONS",
      clear: () => {
        if (ui.active.sel < t.items.length) remove(ui.active.sel);
        else ui.back();
      },
      menu: () => {
        const i = ui.active.sel;
        ui.menu("Page Menu", [
          ...(i < t.items.length
            ? [
                action("Edit Item?", () => {
                  ui.back();
                  change(i, false);
                }),
                action("Delete Item?", () => {
                  ui.back();
                  remove(i);
                }),
              ]
            : []),
          action("Insert Item?", () => {
            ui.back();
            change(i, true);
          }),
          action("Reset Checklist?", () => {
            ui.back();
            done.clear();
          }),
        ]);
      },
    });
  }
  function newChecklist() {
    if (tasks.length >= 9) {
      ui.active.error = "CHECKLISTS FULL";
      return;
    }
    const p = { name: "", items: [] };
    const row = entry("NAME", p, "name", 16, (s) => (!s ? "ENTER NAME" : null));
    row.accepted = () => {
      tasks.push(p);
      saveTasks();
      ui.back();
      ui.active.sel = taskOrder().indexOf(p);
      checklist(p);
      ui.current()[2].run();
    };
    ui.open("New Checklist", [row]);
  }
  function checklistMenu() {
    const t = taskOrder()[ui.active.sel];
    const remove = (all) => {
      ui.back();
      ui.confirm(all ? "Delete all checklists?" : "Delete checklist?", () => {
        if (all) {
          tasks = [];
          checks.clear();
        } else {
          tasks.splice(tasks.indexOf(t), 1);
          checks.delete(t);
        }
        saveTasks();
        ui.active.sel = 0;
      });
    };
    ui.menu("Page Menu", [
      action("Create New Checklist?", () => {
        ui.back();
        newChecklist();
      }),
      ...(t
        ? [
            action("Copy Checklist?", () => {
              ui.back();
              if (tasks.length >= 9) {
                ui.active.error = "CHECKLISTS FULL";
                return;
              }
              const copy = { name: t.name, items: [...t.items] };
              tasks.push(copy);
              saveTasks();
              ui.active.sel = taskOrder().indexOf(copy);
            }),
            action("Delete Checklist?", () => remove(false)),
            action("Delete All Checklists?", () => remove(true)),
            action(
              byName ? "Sort List By Entry?" : "Sort List By Name?",
              () => {
                ui.back();
                byName = !byName;
                ui.active.sel = taskOrder().indexOf(t);
              },
            ),
          ]
        : []),
    ]);
  }
  function selfTest(finish) {
    const unit = prefs.fuel,
      factor = units[unit] || 1;
    const rows = [
      ["CAP", "capacity"],
      ["FOB", "fuel"],
      ["FF", "flow"],
    ].map(([label, key]) => {
      const field = entry(
        label,
        {},
        key,
        5,
        (s) => {
          if (!/^\d{1,4}(?:\.\d)?$/.test(s) || (key === "flow" && !Number(s)))
            return "INVALID VALUE";
          planner[key] = Number(s) / factor;
        },
        "0123456789.",
      );
      field.value = () => (planner[key] * factor).toFixed(1);
      return field;
    });
    rows.push(
      action("Set Full Fuel?", () => {
        planner.fuel = planner.capacity;
        ui.active.sel = 5;
      }),
      action("Go To Chklist?", () => {
        finish();
        open("Checklists");
      }),
      action("OK?", finish),
    );
    ui.open("Instrument Panel Self-Test", rows, {
      selfTest: true,
      locked: true,
      sel: 5,
      unit,
    });
  }
  function prediction(raim) {
    if (raim) {
      const now = utcInput(Date.now() + clockOffset() * 60000);
      const p = {
        id: "PPOS",
        date: now.slice(0, 8),
        time: now.slice(8),
        exclude: 0,
      };
      let result = null;
      const date = (d, t) =>
        Date.UTC(
          +d.slice(0, 4),
          +d.slice(4, 6) - 1,
          +d.slice(6),
          +t.slice(0, 2),
          +t.slice(2),
        );
      const slot = (label, key, n, validate) => {
        const r = entry(
          label,
          p,
          key,
          n,
          (s) => {
            const error = validate(s);
            if (!error) result = null;
            return error;
          },
          key === "id" ? " ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789" : "0123456789",
        );
        r.run = () => ui.active.sel++;
        return r;
      };
      const valid = (d, t) =>
        /^\d{12}$/.test(d + t) && utcInput(date(d, t)) === d + t
          ? null
          : "INVALID DATE / TIME";
      ui.open(
        "RAIM • Simulation",
        () => [
          slot("WPT", "id", 5, (id) =>
            id === "PPOS" || pts.has(id) ? null : "UNKNOWN WPT",
          ),
          slot("DATE YYYYMMDD", "date", 8, (d) => valid(d, p.time)),
          slot("TIME HHMM", "time", 4, (t) => valid(p.date, t)),
          action("Compute RAIM?", () => {
            const point = p.id === "PPOS" ? flight().pos : pts.get(p.id),
              stamp = date(p.date, p.time) - clockOffset() * 60000;
            // Check a synthetic constellation every minute across the arrival window.
            result = Array.from({ length: 31 }, (_, i) =>
              geometry(sky(point, stamp + (i - 15) * 60000, p.exclude)),
            ).every((v) => v != null && v < 3);
            ui.active.sel = 4;
          }),
          info(
            "STATUS",
            result == null
              ? "---"
              : result
                ? "SIM RAIM Available"
                : "SIM RAIM Not Available",
          ),
          number(
            "EXCL PRN",
            p,
            "exclude",
            0,
            24,
            1,
            "",
            0,
            () => (result = null),
          ),
        ],
        {
          hint: "SYNTHETIC SV • NO REAL PREDICTION",
          clear: () => {
            if (ui.active.sel !== 0) return ui.back();
            p.id = "PPOS";
            result = null;
          },
        },
      );
      return;
    }
    const p = {
      id: "PPOS",
      day: 0,
      hour: new Date().getUTCHours(),
      minute: 0,
      exclude: 0,
    };
    ui.open(
      "Sunrise / Sunset",
      () => {
        const date = new Date(Date.now() + p.day * 86400000);
        date.setUTCHours(p.hour, p.minute, 0, 0);
        const location = p.id === "PPOS" ? flight().pos : pts.get(p.id);
        const sun = daylight(location, date, clockOffset());
        return [
          entry("WPT", p, "id", 5, (s) =>
            s !== "PPOS" && !pts.has(s) ? "UNKNOWN WPT" : null,
          ),
          {
            ...number("DATE", p, "day", -366, 366),
            value: date.toISOString().slice(0, 10),
          },
          info("SUNRISE", sun[0]),
          info("SUNSET", sun[1]),
          info("CLOCK", prefs.time),
        ];
      },
      { hint: "STANDARD HORIZON • ESTIMATE" },
    );
  }
  const alarms = () => [
    ...["B", "C", "D"].map((k) => setting("CLASS " + k, "warn" + k)),
    ...specialSettings("warn", setting),
    heightField("ALT BUFFER", prefs, "buffer", 0, 9999, 100),
  ];
  const setup = {
    "Airspace Alarms": [
      "warnB",
      "warnC",
      "warnD",
      ...Object.keys(specialTypes).map((k) => "warn" + k),
      "buffer",
    ],
    "CDI / Alarms": ["cdi", "arrivalEnabled", "arrival", "ils", "vnavAlerts"],
    "Units / Mag Var": [
      "bearing",
      "variation",
      "distance",
      "altitude",
      "temperature",
      "pressure",
      "fuel",
    ],
    "Position / Map Datum": ["position"],
    "Date / Time": ["time", "offset"],
    Display: [
      "lightMode",
      "brightness",
      "contrastMode",
      "contrast",
      "autoContrast",
    ],
    "Nearest Airport Criteria": ["runway", "surface"],
    "Data Field Configuration": ["vlocBox", "vlocField"],
    "SBAS Selection": ["waas"],
    "COM Configuration": ["spacing"],
  };
  setup["Units / Position"] = [...setup["Units / Mag Var"], "position"];
  setup["Display Backlight"] = setup.Display;
  const keys = (name) =>
    name === "CDI / Alarms" && !small()
      ? [...setup[name], ...setup["Airspace Alarms"]]
      : setup[name] || [];
  function statsMenu() {
    const resetTrip = () => {
      travel = logged = 0;
    };
    const resetOdometer = () => {
      odometer = 0;
      save("odometer", 0);
    };
    const resetMax = () => {
      maxSpeed = 0;
    };
    ui.menu(
      "Page Menu",
      [
        ["Reset Trip?", resetTrip],
        ["Reset Max Speed?", resetMax],
        ["Reset Odometer?", resetOdometer],
        [
          "Reset All?",
          () => {
            resetTrip();
            resetMax();
            resetOdometer();
          },
        ],
      ].map(([label, fn]) =>
        action(label, () => {
          fn();
          ui.back();
        }),
      ),
    );
  }
  const initial = load("comPresets", []);
  const presets = Array.from({ length: 15 }, (_, i) => {
    const n = initial?.[i];
    return Number.isInteger(n) &&
      n >= 118000 &&
      n <= 136990 &&
      n % 5 === 0 &&
      n % 25 !== 20
      ? n
      : null;
  });
  let nextPreset = 0;
  const storePreset = (i, f) => {
    presets[i] = f;
    save("comPresets", presets);
  };
  function recall() {
    for (let k = 0; k < 15; k++) {
      const i = nextPreset;
      nextPreset = (i + 1) % 15;
      if (presets[i] && (prefs.spacing !== "25 kHz" || presets[i] % 25 === 0))
        return { slot: i + 1, frequency: presets[i] };
    }
  }
  function comRows() {
    const channels = Array.from({ length: 200 }, (_, i) => 5 * i).filter((n) =>
      prefs.spacing === "25 kHz" ? n % 25 === 0 : n % 25 !== 20,
    );
    return [
      setting("SPACING", "spacing", ["25 kHz", "8.33 kHz"]),
      ...presets.flatMap((f, i) => {
        const mhz = Math.floor((f || 118000) / 1000),
          part = (f || 0) % 1000;
        return [false, true].map((fine) => ({
          label: "PRESET " + (i + 1) + (fine ? " kHz" : " MHz"),
          value: f ? (f / 1000).toFixed(3) : "___.___",
          turn: (d) => {
            if (!fine)
              storePreset(
                i,
                (((mhz - 118 + d + (f ? 19 : 18) + 19) % 19) + 118) * 1000 +
                  part,
              );
            else
              storePreset(
                i,
                1000 * mhz +
                  channels[
                    (Math.max(0, channels.indexOf(part)) +
                      d +
                      channels.length) %
                      channels.length
                  ],
              );
          },
        }));
      }),
    ];
  }
  function open(name) {
    const f = flight();
    let rows;
    switch (name) {
      case "Fuel Planning":
        return planning(true);
      case "Trip Planning":
        return planning(false);
      case "Density Alt / TAS / Winds":
        return winds();
      case "Manual GTN Crossfill":
      case "Crossfill":
        return transfer();
      case "Scheduler":
        rows = () => [
          ...events.map(scheduleRow),
          ...(events.length < 9 ? [scheduleRow()] : []),
        ];
        break;
      case "Checklists":
        rows = () => [
          ...taskOrder().map((t) =>
            action(t.name, () => checklist(t), t.items.length + " ITEMS"),
          ),
          ...(tasks.length ? [] : [action("Create checklist?", newChecklist)]),
        ];
        break;
      case "Flight Timers":
        rows = timers;
        break;
      case "Trip Statistics":
        rows = () => [
          info("TRIP", tripDist(travel)),
          info("ODOMETER", tripDist(odometer)),
          info(
            "AVG GS",
            logged ? speedValue((travel * 3600) / logged, 1) : "---",
          ),
          info("MAX GS", speedValue(maxSpeed, 1)),
          info("TIME", timerStr(logged)),
          action("Reset trip?", () => {
            travel = logged = maxSpeed = 0;
          }),
        ];
        break;
      case "RAIM Prediction":
        return prediction(true);
      case "Sunrise / Sunset":
        return prediction(false);
      case "Software Versions":
        rows = [
          databases()[0],
          info("SOFTWARE", "TRAINER"),
          info("GPS", "SIMULATED"),
        ];
        break;
      case "Database Versions":
        rows = databases().slice(1, 5);
        break;
      case "Terrain Database Versions":
        rows = databases().slice(5);
        break;
      case "Software / Database Ver.":
        rows = databases();
        break;
      case "Airspace Alarms":
        rows = alarms();
        break;
      case "CDI / Alarms":
        rows = [
          setting("SELECTED CDI", "cdi", ["Auto", "0.30", "1.00", "2.00"]),
          {
            ...info("SYSTEM CDI", () => flight().systemCdi.toFixed(2) + " NM"),
            disabled: true,
          },
          setting("ILS CDI", "ils", ["Auto", "Manual"]),
          setting("ARRIVAL ALARM", "arrivalEnabled"),
          amount(
            "DISTANCE",
            "arrival",
            0.1,
            99.9,
            0.1,
            " " + prefs.distance.split(" / ")[0],
            1,
          ),
          setting("VNAV MSG", "vnavAlerts"),
          ...(!small() ? alarms() : []),
        ];
        break;
      case "Units / Position":
      case "Units / Mag Var":
        rows = [
          setting("HDG", "bearing", ["True", "Auto Mag", "User Mag"]),
          signedSetting(false),
          setting("DIS / SPD", "distance", ["NM / KT", "MI / MPH", "KM / KMH"]),
          setting("ALT / VS", "altitude", ["Feet", "Metres", "Metres / sec"]),
          setting("PRESSURE", "pressure", ["Inches", "Millibars"]),
          setting("TEMP", "temperature", ["Celsius", "Fahrenheit"]),
          setting("FUEL", "fuel", Object.keys(units)),
          ...(name === "Units / Position"
            ? [
                setting("FORMAT", "position", [
                  "Degrees Min",
                  "DMS",
                  "MGRS",
                  "UTM/UPS",
                  "Decimal",
                ]),
                info("DATUM", "WGS 84"),
              ]
            : []),
        ];
        break;
      case "Position / Map Datum":
        rows = () => [
          setting("FORMAT", "position", [
            "Degrees Min",
            "DMS",
            "MGRS",
            "UTM/UPS",
            "Decimal",
          ]),
          info("DATUM", "WGS 84"),
          ...flight().coordinates.map((v, i) =>
            info(
              ["UTM/UPS", "MGRS"].includes(prefs.position)
                ? i
                  ? "GRID"
                  : "ZONE"
                : i
                  ? "LON"
                  : "LAT",
              v,
            ),
          ),
        ];
        break;
      case "Date / Time":
        rows = () => [
          setting("FORMAT", "time", ["UTC", "Local 24h", "Local 12h"]),
          signedSetting(true),
          info("TIME", clock()),
          info(
            "DATE",
            new Date(Date.now() + clockOffset() * 60000)
              .toISOString()
              .slice(0, 10),
          ),
        ];
        break;
      case "Display Backlight":
      case "Display":
        rows = () => [
          choice("MODE", prefs, "lightMode", ["Auto", "Manual"], apply),
          ...(prefs.lightMode === "Manual"
            ? [
                number(
                  "BRIGHTNESS",
                  prefs,
                  "brightness",
                  25,
                  100,
                  5,
                  " %",
                  0,
                  apply,
                ),
              ]
            : []),
          ...(small()
            ? [
                choice(
                  "CONTRAST",
                  prefs,
                  "contrastMode",
                  ["Auto", "Manual"],
                  apply,
                ),
                prefs.contrastMode === "Auto"
                  ? number(
                      "OFFSET",
                      prefs,
                      "autoContrast",
                      -20,
                      20,
                      1,
                      "",
                      0,
                      apply,
                    )
                  : number(
                      "LEVEL",
                      prefs,
                      "contrast",
                      60,
                      140,
                      1,
                      "",
                      0,
                      apply,
                    ),
              ]
            : []),
        ];
        break;
      case "Nearest Airport Criteria":
        rows = [
          setting("SURFACE", "surface", [
            "Any",
            "Hard only",
            "Hard / Soft",
            "Water",
          ]),
          heightField("MIN LENGTH", prefs, "runway", 0, 15000, 1),
        ];
        break;
      case "SBAS Selection":
        rows = [setting("WAAS", "waas"), info("RECEIVER", "SIMULATED")];
        break;
      case "Data Field Configuration":
        rows = () => [
          setting("WINDOW", "vlocBox", [
            "VOR / LOC",
            "Nav Data",
            ...(hasTraffic() ? ["Traffic"] : []),
          ]),
          ...(prefs.vlocBox === "Nav Data"
            ? [
                setting("FIELD", "vlocField", [
                  "GS",
                  "TRK",
                  "DIS",
                  "BRG",
                  "DTK",
                  "ETE",
                  "WPT",
                  "ALT",
                  "XTK",
                  "TKE",
                  "VSR",
                ]),
              ]
            : [
                prefs.vlocBox === "Traffic" && hasTraffic()
                  ? info("TRFC", "6 NM")
                  : info("TUNED", "VOR / LOC"),
              ]),
        ];
        break;
      case "COM Configuration":
        rows = comRows;
        break;
      default:
        throw Error("Unknown AUX selection");
    }
    const options = {};
    if (name === "Flight Timers") {
      options.selectChoices = true;
      options.hint = "TIME • HHMMSS   CLR • RESET TIME";
      options.clear = () => {
        if (ui.active.sel !== 2) return ui.back();
        ui.menu("Reset timer?", [
          action("Yes?", () => {
            timer.seconds = 0;
            timer.running = false;
            ui.back();
          }),
          action("No?", () => ui.back()),
        ]);
      };
    }
    if (name === "Scheduler") {
      options.hint = () => {
        const e = events[ui.active.sel];
        if (!e) return "ENTER MESSAGE";
        if (!e.on) return "DONE";
        return (
          e.mode +
          " " +
          (e.mode === "Event" &&
          Number.isFinite(e.utc) &&
          Math.abs(e.utc) < 8.64e15
            ? utcInput(e.utc + clockOffset() * 60000) +
              (prefs.time === "UTC" ? " UTC" : " LOCAL")
            : timerStr(Math.max(0, e.next - total)))
        );
      };
    }
    if (name === "Scheduler")
      options.clear = () => {
        const i = ui.active.sel;
        if (!events[i]) return ui.back();
        ui.menu("Delete message?", [
          action("Yes?", () => {
            events.splice(i, 1);
            saveEvents();
            ui.back();
          }),
          action("No?", () => ui.back()),
        ]);
      };
    if (name === "Checklists") options.menu = checklistMenu;
    if (name === "Trip Statistics") options.menu = statsMenu;
    if (name === "COM Configuration")
      options.clear = () => {
        if (ui.active.sel === 0) return ui.back();
        storePreset(Math.floor((ui.active.sel - 1) / 2), null);
      };
    if (keys(name).length) {
      options.menu = () =>
        ui.menu("Page Menu", [
          action("Restore Defaults?", () => {
            for (const key of keys(name)) prefs[key] = factory[key];
            apply();
            ui.back();
            ui.active.sel = 0;
          }),
        ]);
      options.selectChoices = true;
    }
    ui.open(name, rows, options);
  }
  return { open, tick, reset, resetTimers, keys, recall, selfTest };
}
