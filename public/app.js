import {
  vlocBlend,
  mixDeflection,
  radioDeflection,
  capturePath,
  offerHold,
} from "./guidance.mjs";
import { drawHeadingIndicator, drawIndicator } from "./cdi.mjs";
import {
  bestApproach,
  airportRadio,
  nearestAirports,
  locationPage,
  frequencyPage,
  runwayPage,
  defaultRunwayScale,
  runwayScales,
} from "./airport-display.mjs";
import { LCD } from "./lcd.mjs";
import {
  directPage,
  procedureList,
  approachPage,
  flightPlan,
  catalogDisplay,
  menuWindow,
  fplPrompt,
  direction,
  legSymbol,
  fplChoices,
} from "./flight-display.mjs";
import {
  Traffic,
  providers,
  exercises,
  rings,
  scope,
  alertWindow,
  mapTraffic,
} from "./traffic.mjs";
import {
  TerrainStore,
  terrainRanges,
  renderTerrain,
  viewport,
  tileName,
  allowsDetail,
  lookAhead,
} from "./terrain.mjs";
import {
  Receiver,
  Equipment,
  messagePage,
  airspacePage,
  waypointField,
  action,
  info,
  number,
  entry,
  choice,
  boundedIndex,
  save,
  load,
} from "./receiver.mjs";
import {
  utilities,
  specialSettings,
  factory,
  prefs,
  distanceRatio,
  setting,
  amount,
  persist,
  clock,
} from "./utilities.mjs";
import {
  gridAltitude,
  approachScale,
  gridReference,
  sky,
  solveSky,
  exclusionAvailable,
} from "./planning.mjs";
import {
  readTransfer,
  prepareTransfer,
  branches,
  terminalPath,
  assemble,
  closestLeg,
} from "./routes.mjs";
const ui = new Receiver();
const sound = new RadioAudio();
import { bindDials, bindKey, RadioAudio } from "./controls.mjs";
import {
  stack,
  titles,
  auxLists,
  groupOf,
  groups,
  nearestIndex,
  airspaceStatus,
  inside,
  coordinates as coordDmm,
  obstacleIndex,
} from "./pages.mjs";
import {
  pattern,
  entryType,
  arcGuidance,
  arcDistance,
  arcPath,
  arcTrack,
} from "./patterns.mjs";
const $ = (s) => document.querySelector(s),
  canvas = $("canvas"),
  c = canvas.getContext("2d");
const lcd = new LCD(c);
const hosted = document.documentElement.dataset.hosting === "pages";
for (const button of document.querySelectorAll(".close"))
  button.onclick = () => button.parentNode.close();
const json = async (name) => {
  const r = await fetch("./" + name + ".json");
  if (!r.ok) throw Error(name);
  return r.json();
};

const [db, water, chart, procedures, land, obstacleMeta, terrainIndex] =
  await Promise.all([
    json("nav").catch(() => null),
    json("water").catch(() => []),
    json("chart").catch(() => null),
    json("procedures").catch(() => null),
    json("land").catch(() => ({ roads: [], towns: [] })),
    json("obstacles").catch(() => null),
    json("terrain/index").catch(() => null),
  ]);
const image = new Image();
const obstacleData =
  obstacleMeta && /^obstacles-\d{4}-\d{2}-\d{2}\.bin$/.test(obstacleMeta.file)
    ? await fetch("./" + obstacleMeta.file)
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .catch(() => null)
    : null;
const obstacles =
  obstacleData?.byteLength === obstacleMeta?.records * 12
    ? obstacleIndex(obstacleData)
    : null;

function status() {
  const today = new Date().toISOString().slice(0, 10);
  const label = (d) =>
    d?.until && d.date <= today
      ? Date.parse(d.until) <= Date.now()
        ? "Expired"
        : "In cycle"
      : !d
        ? "Unavailable"
        : d.date > today
          ? "Future edition"
          : today >= d.expires
            ? "Expired"
            : "In cycle";
  let ok = [
    db,
    db?.special,
    chart,
    procedures,
    obstacles && obstacleMeta,
  ].every((d) => label(d) === "In cycle");
  $("#data").textContent = ok ? "FAA data in cycle　›" : "Check FAA data　›";
  $("#data").classList.toggle("warn", !ok);
  $("#details div").innerText =
    [
      ["NASR • US airports, runways, frequencies and navaids", db],
      ["FAA special-use airspace • schedules excluded", db?.special],
      ["FAA CIFP • approaches, arrivals and departures", procedures],
      ["Chicago sectional • regional crop", chart],
      ["FAA Digital Obstacle File • US", obstacles && obstacleMeta],
    ]
      .map(
        ([title, d]) =>
          title +
          "\n" +
          label(d) +
          (d
            ? " · " +
              d.date +
              " to " +
              d.expires +
              (d.until ? " 0901Z" : "") +
              " (exclusive)"
            : ""),
      )
      .join("\n\n") +
    (hosted
      ? "\n\nWeb edition. Reload after a site update to get the latest published data."
      : "\n\nServer checks every six hours. Loaded editions stay fixed during a session.");
}
status();
setInterval(status, 60000);
$("#reload").onclick = () => location.reload();
if (!db) {
  // Only change pages during first launch. A running flight keeps its snapshot.
  const setup = $("#install");
  setup.oncancel = (e) => e.preventDefault();
  setup.showModal();
  $("#checkAgain").onclick = () => location.reload();
  if (hosted) {
    $("#installTitle").textContent = "Navigation data unavailable";
    setup.querySelector("ul").hidden = true;
    $("#installDescription").textContent =
      "The web edition could not load the navigation database.";
    $("#installMessage").textContent = "Check your connection and try again.";
    $("#checkAgain").textContent = "Reload trainer";
    // Only the local edition runs an importer and provides a status endpoint.
    await new Promise(() => {});
  }
  while (true) {
    const state = await json("status").catch(() => null);
    const message = $("#installMessage");
    const importing = state?.updates.faa === "checking";
    $("#checkAgain").textContent = state?.nav
      ? "Open with available data"
      : "Check again";
    for (const item of setup.querySelectorAll("[data-file]")) {
      const file = item.dataset.file;
      const job = file === "terrain" ? "terrain" : "faa";
      item.textContent = state?.[file]
        ? "Installed"
        : state?.updates[job] === "checking"
          ? "Pending"
          : "Unavailable";
      item.classList.toggle("installed", Boolean(state?.[file]));
    }
    message.textContent = !state
      ? "Local server unavailable. Restart the app or container to reconnect."
      : importing
        ? "The trainer opens when the FAA checks finish. Elevation can finish in the background."
        : state.updates.faa === "incomplete"
          ? "FAA download incomplete. Check your connection. The server retries within five minutes."
          : "No navigation data. Start the server with downloads enabled.";
    if (state?.nav && !importing) location.reload();
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
}
const pts = new Map(Object.entries(db.points)),
  airports = [...pts].filter(([, p]) => p[2] === "APT"),
  symbols = [...pts].filter(([, p]) => p[2] !== "FIX");
const rad = Math.PI / 180,
  mod = (a, n) => ((a % n) + n) % n,
  deg = (v) => String(mod(Math.round(v), 360)).padStart(3, "0") + "°";
function vector([a, b], [x, y]) {
  let d = (y - b) * rad;
  a *= rad;
  x *= rad;
  let h =
    Math.sin((x - a) / 2) ** 2 +
    Math.cos(a) * Math.cos(x) * Math.sin(d / 2) ** 2;
  return [
    6880.13 * Math.asin(Math.sqrt(Math.min(1, h))),
    mod(
      Math.atan2(
        Math.sin(d) * Math.cos(x),
        Math.cos(a) * Math.sin(x) - Math.sin(a) * Math.cos(x) * Math.cos(d),
      ) / rad,
      360,
    ),
  ];
}
function advance([a, b], track, nm) {
  let d = nm / 3440.065,
    t = track * rad;
  a *= rad;
  let lat = Math.asin(
    Math.sin(a) * Math.cos(d) + Math.cos(a) * Math.sin(d) * Math.cos(t),
  );
  return [
    lat / rad,
    mod(
      b +
        Math.atan2(
          Math.sin(t) * Math.sin(d) * Math.cos(a),
          Math.cos(d) - Math.sin(a) * Math.sin(lat),
        ) /
          rad +
        180,
      360,
    ) - 180,
  ];
}

let cardGeneration = 0,
  navCard = true,
  invalidNavCard = false,
  rightSlot = "Terrain",
  files = [],
  fileNo = 0,
  slotNo = 1,
  userNo = 0,
  restartTimer;
const hasTransfer = () => rightSlot === "FPL";
const navDataUsable = () => navCard && !invalidNavCard;
function updateAvailability() {
  const stopped = equipment.has("processor") || boot === 3 || boot === 4;
  $("#play").disabled = stopped || hasTransfer() || !navDataUsable();
  $("#flight").disabled = stopped;
}
function updateSlots() {
  $(".card1").classList.toggle("empty", !navCard);
  $(".card2").classList.toggle("empty", !rightSlot);
  $(".card2").classList.toggle("transfer", hasTransfer());
  $("#cardPower").textContent = power ? "Switch unit off" : "Switch unit on";
  $("#leftSlot").textContent = navCard ? "Remove NavData" : "Insert NavData";
  $("#badNav").disabled = power;
  $("#badNav").textContent = invalidNavCard
    ? "Insert good NavData"
    : "Insert faulty NavData";
  $("#cardState").textContent =
    (power ? "Power on" : "Power off") +
    " · Left " +
    (invalidNavCard ? "NavData fault" : navCard ? "NavData" : "empty") +
    " · Right " +
    (rightSlot || "empty");
  $("#transferFiles").disabled =
    $("#terrainCard").disabled =
    $("#emptySlot").disabled =
      power;
  $("#cardNote").textContent = power
    ? "Switch off to change the right slot. Removing NavData during operation starts a 30 second restart."
    : "Select up to 19 local .fpl files or insert the sample card. The files stay in this tab.";
  $("#sampleCard").disabled = power;
  updateAvailability();
}
function openCards() {
  updateSlots();
  $("#cards").showModal();
}
$(".card1").onclick = $(".card2").onclick = openCards;
$("#cardPower").onclick = () => {
  if (power) volume(0, -10);
  else {
    bootStart();
    $("#cards").close();
  }
  updateSlots();
};
$("#badNav").onclick = () => {
  if (power) return;
  navCard = true;
  invalidNavCard = !invalidNavCard;
  updateSlots();
};
$("#leftSlot").onclick = () => {
  invalidNavCard = false;
  navCard = !navCard;
  if (power && !navCard && boot !== 3) {
    running = false;
    ui.close();
    resetHazard();
    clearTimeout(fixTimer);
    clearTimeout(skyTimer);
    boot = 3;
    restartTimer = setTimeout(() => {
      if (power && boot === 3) bootStart();
    }, 30000);
    $("#cards").close();
    draw();
  }
  updateSlots();
};
function insertCard(kind, batch = []) {
  if (power) return;
  cardGeneration++;
  files = batch;
  fileNo = 0;
  slotNo = Math.min(catalog.length + 1, catalogCapacity);
  rightSlot = kind;
  if (page === "TRANSFER") page = "FPL";
  $("#transferFiles").value = "";
  updateSlots();
}
$("#terrainCard").onclick = () => insertCard("Terrain");
$("#emptySlot").onclick = () => insertCard("");
$("#sampleCard").onclick = () =>
  insertCard("FPL", [
    {
      name: "TRAINING.FPL",
      users: new Map(),
      legs: ["KARR", "KPWK", "KUGN"].map((id) => ({ id, kind: "AIRPORT" })),
    },
    {
      name: "USER.FPL",
      users: new Map([["US001", [42.15, -88.12]]]),
      legs: [],
    },
  ]);
$("#transferFiles").onchange = async (e) => {
  const version = ++cardGeneration;
  const batch = Array.from(e.target.files);
  if (!batch.length) return;
  if (
    batch.length > 19 ||
    batch.some((f) => f.size > 524288 || !/[.]fpl$/i.test(f.name))
  ) {
    $("#cardNote").textContent = "Choose 1–19 .fpl files, up to 512 KiB each.";
    return;
  }
  const parsed = await Promise.all(
    batch.map(async (f) => {
      const name = f.name
        .toUpperCase()
        .replace(/[^A-Z0-9._ -]/g, "_")
        .slice(0, 32);
      try {
        return { name, ...readTransfer(await f.text()) };
      } catch {
        return { name, invalid: true };
      }
    }),
  );
  if (version === cardGeneration && !power && $("#cards").open)
    insertCard("FPL", parsed);
};
function transferPage(L, B) {
  const file = files[fileNo];
  const num = String(slotNo).padStart(2, "0");
  const items = [
    ["FILE", file.name],
    ["CATALOG", file.legs?.length === 0 ? "WPTS ONLY" : num],
    ["", "Import?"],
  ];
  box(L + 3, 0, 637 - L, B, blue);
  text("FLIGHT PLAN TRANSFER", (640 + L) / 2, 19, 23, white, "center");
  box(L + 8, 37, 623 - L, B - 71, black);
  items.forEach(([label, value], i) => {
    const y = 37 + ((B - 71) * (i + 0.5)) / 3;
    const hi = cursor && sel === i;
    text(label, L + 18, y, 21, cyan);
    if (hi) box(L + 153, y - 15, 467 - L, 30, green);
    text(value, L + 158, y, 23, hi ? black : green, "left", 455 - L);
  });
  text(
    file.invalid
      ? "CHECK FILE"
      : file.legs.length + " WPTS   " + file.users.size + " USER",
    (640 + L) / 2,
    B - 16,
    19,
    cyan,
    "center",
  );
  canvas.ariaLabel +=
    " " +
    items[sel][0] +
    " " +
    items[sel][1] +
    " " +
    file.name +
    " Slot " +
    num;
}
function doTransfer() {
  const file = files[fileNo];
  let batch;
  try {
    if (file.invalid) throw Error("Invalid file");
    batch = prepareTransfer(file, pts, userPoints.size, vector);
  } catch (err) {
    announce("Flight plan import failed");
    ui.message("Flight plan import failed", err.message);
    return;
  }
  const { additions, route, warnings } = batch;
  const commit = () => {
    const plans = catalog.slice(),
      labels = names();
    if (route.length) {
      plans[slotNo - 1] = route;
      labels[slotNo - 1] = "";
    }
    // Stage both sets before committing. Roll back local user points on quota errors.
    const users = [...userList(), ...additions].map(([id, p]) => [
      id,
      p[0],
      p[1],
      p[5] || "",
    ]);
    try {
      const prior = localStorage.getItem("gns.users");
      if (additions.size)
        localStorage.setItem("gns.users", JSON.stringify(users));
      try {
        if (route.length)
          localStorage.setItem(catalogStorageName, JSON.stringify(plans));
      } catch (err) {
        if (additions.size) {
          if (prior == null) localStorage.removeItem("gns.users");
          else localStorage.setItem("gns.users", prior);
        }
        throw err;
      }
    } catch {
      ui.message("Flight plan import failed", "Storage unavailable");
      return;
    }
    for (const [key, p] of additions) pts.set(key, p);
    refreshUsers();
    if (route.length) {
      catalog = plans;
      rememberPositions();
      comments = labels;
      save("comments", labels);
    }
    const title = route.length
      ? "FPL imported successfully"
      : "WPT import successful";
    const messages = [
      ...(!route.length
        ? ["File contains wpts only", "No FPL data was modified"]
        : []),
      ...warnings,
      ...(warnings.length ? ["Verify FPL before use"] : []),
    ];
    for (const line of messages) announce(line);
    announce(title);
    sel = 0;
    ui.open(
      warnings.length ? "FPL import message(s)" : title,
      [
        ...messages.map((m) => ({ ...info(m, ""), disabled: true })),
        action("OK?", () => ui.close()),
      ],
      { sel: messages.length },
    );
  };
  if (route.length && catalog[slotNo - 1])
    ui.confirm("Overwrite plan " + slotNo + "?", commit);
  else commit();
}

let savedRoute;
let compact = false,
  power = true,
  sectional = false,
  detail = 0,
  zoom = 14,
  navZoom = 14,
  radio = 0,
  freq = [
    [121800, 124750],
    [113000, 108400],
  ],
  ident = false;
let pos,
  origin,
  plan,
  index,
  track,
  selectedHeading,
  headingPreselected = false,
  speed,
  auto,
  running,
  elapsed,
  obs,
  gps,
  page,
  sel,
  edit,
  letter,
  confirming,
  adding,
  notice,
  cursor,
  arrived;
const ranges = [
  500 / 6076.12,
  1000 / 6076.12,
  1500 / 6076.12,
  2000 / 6076.12,
  3500 / 6076.12,
  1,
  1.5,
  2,
  3.5,
  5,
  10,
  15,
  20,
  35,
  50,
  100,
  150,
  200,
  350,
  500,
  1000,
  1500,
  2000,
];
const rangeLabel = (z = zoom) =>
  z < 5
    ? altText(ranges[z] * 6076.12)
    : Number((ranges[z] * distanceRatio()).toFixed(1)) + " " + distUnit();
// Loaded procedures leave enroute navigation alone until activation.
let insertAt = 0,
  pendingRemoval = 0,
  directLeg = null,
  directFromHere = false,
  unread = false,
  catalog = [];
// Plan 00 is active. Read up to 30 to preserve older simulator catalogs.
const catalogCapacity = 19;
const catalogStorageName = "waypoint.routes.v1";
// Keep removed fixes in their original slots. Missing fixes never become
// navigable points or fictitious coordinates in the active database.
const storedID = (k) => typeof k === "string" && /^[A-Z0-9]{1,5}$/.test(k);
const lockedRoute = (route) =>
  route.some((id) => !pts.has(id) || pts.get(id)[2] === "TEMP");
const movedFixes = new Set();
function catalogLabel(i) {
  const route = catalog[i];
  const prefix = lockedRoute(route)
    ? "LOCKD "
    : route.some((id) => movedFixes.has(id))
      ? "MOVED "
      : "";
  return prefix + (comments[i] || route[0] + " / " + route.at(-1));
}
function rememberPositions(compare = false) {
  const old = compare ? load("catalogPositions", null) : null;
  const entries = [];
  for (const id of new Set(catalog.flat())) {
    const p = pts.get(id);
    if (!p || p[2] === "USER" || p[2] === "TEMP") continue;
    const previous = old?.fixes?.[id];
    // Great-circle minutes of arc, with the original database cycle recorded.
    if (
      compare &&
      old?.cycle &&
      old.cycle !== db.date &&
      Array.isArray(previous) &&
      previous.length === 2 &&
      previous.every(Number.isFinite) &&
      vector(previous, p)[0] >= 0.33 * ((3440.065 * rad) / 60)
    )
      movedFixes.add(id);
    entries.push([id, p.slice(0, 2)]);
  }
  if (entries.length || old || !compare)
    save("catalogPositions", {
      cycle: db.date,
      fixes: Object.fromEntries(entries),
    });
}
function catalogWarnings() {
  const moved = catalog.flat().find((id) => movedFixes.has(id));
  const locked = catalog
    .flat()
    .find((id) => !pts.has(id) || pts.get(id)[2] === "TEMP");
  if (moved) announce("FPL waypoint moved • " + moved);
  if (locked) announce("FPL waypoint is locked • " + locked);
}
function loadCatalog() {
  try {
    const raw = JSON.parse(localStorage.getItem(catalogStorageName) || "[]");
    catalog = raw
      .slice(0, 30)
      .filter(
        (route) =>
          Array.isArray(route) &&
          route.length > 0 &&
          route.length <= 100 &&
          route.every((id) => storedID(id) || pts.has(id)),
      );
  } catch {
    catalog = [];
  }
}
function saveRoute() {
  const route = enroute();
  if (duplicateTargets.has(route)) {
    ui.message("Copy Flight Plan", "Duplicate fix • direct only");
    return;
  }
  if (!validRoute(route)) {
    ui.message("Save plan", "Enter a route of 1 to 100 fixes");
    return;
  }
  copyPlan(route, "");
}
function returnToPlan(i) {
  show("FPL");
  cursor = true;
  sel = Math.min(i, entries().length - 1);
  draw();
}
let vectorsFrom = false,
  intercept = null,
  chosenAirport = null;
let approach = null,
  draft = null,
  airport = "",
  phase = "",
  legs = [],
  base = null,
  holdPath = [],
  holdIndex = 0,
  altitude = 0;
const procPages = ["PROC", "APPROACH", "TRANS", "HOLD_CONFIRM", "PREVIEW"];
const labelProc = (p) =>
  (p.radio
    ? p.radio.service + " "
    : p.name.startsWith("I")
      ? "ILS "
      : "RNAV ") +
  p.name
    .replace(/^(?:LBC-|LDA-|SDF-|.)/, "")
    .replace("-", " ")
    .trim() +
  (p.vertical?.service === "LPV" ? " LPV" : p.lateral === "LP" ? " LP" : "");
const point = (l) => [l.lat, l.lon, "FIX", l.id, ""];
const flying = () => !!phase;
const activeLeg = () => legs[index];
const available = () => procedures?.airports[airport] || [];
const procTitle = () =>
  approach
    ? approach.airport + " " + labelProc(approach) + " • " + approach.transition
    : "";
function procItems() {
  if (page === "PROC")
    return [
      ...(approach ? ["Activate Vectors-To-Final?", "Activate Approach?"] : []),
      "Select Approach?",
      "Select Arrival?",
      "Select Departure?",
      ...(kingState === "Prompt" ? [enableOutputs] : []),
      ...removalActions().map((r) => r.label),
    ];
  if (page === "APPROACH")
    return available().length
      ? available().map(labelProc)
      : ["No supported approach • CLR"];
  if (page === "TRANS") return ["VECTORS", ...Object.keys(draft.transitions)];
  if (page === "HOLD_CONFIRM") return ["Yes?", "No?"];
  if (page === "PREVIEW") return ["Load?", "Activate?"];
}
// The exercise can offer a straight-in clearance at a directly selected
// RNAV holding fix. The import cannot determine a real clearance or NoPT.
function initialHold(p) {
  const rev = p?.reversals?.[p.transition];
  return p?.name.startsWith("R") &&
    rev?.type === "HF" &&
    p.transitions[p.transition]?.length === 0 &&
    p.final[rev.join]?.id === p.transition &&
    p.final[rev.join].role === "I"
    ? rev
    : null;
}
function askInitialHold(p) {
  const hf = initialHold(p);
  if (!hf) return false;
  const [distance, reciprocal] = vector(point(p.final[hf.join]), pos);
  return offerHold(
    distance < 0.05 ? track : mod(reciprocal + 180, 360),
    hf.inbound,
  );
}
// WPT has its own transition picker and load commands. Ask the same
// question there without making the pilot open the PROC preview again.
function loadFromWpt(candidate, activateNow) {
  if (!askInitialHold(candidate)) return loadApproach(candidate, activateNow);
  draft = { ...candidate, wptAction: activateNow };
  airport = draft.airport;
  show("HOLD_CONFIRM");
}
function sequence(p, vtf = false) {
  const vectors = vtf || p.transition === "VECTORS";
  const final = vectors
    ? p.final.slice(p.final.findIndex((l) => l.role === "F"))
    : p.final;
  const reversal = !vectors && p.reversals?.[p.transition];
  if (reversal) {
    const join = final[reversal.join];
    if (p.skipHold && initialHold(p))
      return [{ ...join, role: "A" }, ...final.slice(reversal.join + 1)];
    return [
      ...p.transitions[p.transition],
      { ...join, role: "A", alt: reversal.alt, reversal },
      ...final.slice(reversal.join),
    ];
  }
  if (vectors) return final;
  const arc = p.entryArcs?.[p.transition];
  const prefix = p.transitions[p.transition];
  return arc
    ? [...prefix, { ...final[0], arc }, ...final.slice(1)]
    : [...prefix, ...final];
}
function restore() {
  if (base) {
    ({ plan, index, origin } = base);
    base = null;
  }
  phase = "";
  manualClimb = false;
  if (verticalAuto) vs = 0;
  maneuver = null;
  goAround = false;
  holdEntry = "";
  intercept = null;
  legs = [];
  holdPath = [];
  obs = arrived = false;
}
function removeApproach() {
  releaseOutputs();
  serviceOverride = integrityExercise = approachIntegrity = "";
  advisoryLost = false;
  restore();
  approach = null;
  notice = "Approach removed";
  if (auto) track = leg()[1];
}
function fly(vtf = false) {
  if (!base) base = { plan, index, origin };
  legs = sequence(approach, vtf);
  const vectors = vtf || approach.transition === "VECTORS";
  phase = vectors ? "VTF" : "APR";
  intercept = null;
  if (vectors) {
    // Fly an instructor-provided intercept outside the FAF, then track inbound.
    const faf = point(legs[0]),
      runway = point(legs.at(-1));
    const [lat, lon] = advance(faf, vector(faf, runway)[1] + 180, 4);
    intercept = [lat, lon];
    const axis = vector(faf, runway)[1];
    vectorsFrom =
      Math.cos((vector(faf, pos)[1] - axis) * rad) > 0 &&
      vector(pos, faf)[0] > 0.05;
  }
  plan = legs.map((l) => l.id);
  setupApproach();
  gps = true;
  zoom = Math.min(zoom, 12);
  activate(0, intercept || pos);
  if (intercept && auto) track = vector(pos, intercept)[1];
  notice = "Approach active";
}
function procedureEnter() {
  if (page === "PROC") {
    const action = procItems()[sel];
    if (action === enableOutputs) {
      if (!kingReady(guidance())) {
        announce("Check course to FAF");
        return;
      }
      kingState = "Enabled";
      show("MAP");
      notice = "A/P APR outputs enabled";
      return;
    }
    if (!action) return;
    if (action === "Select Arrival?" || action === "Select Departure?") {
      terminalSelect(action === "Select Arrival?" ? "arrival" : "departure");
      return;
    }
    if (action.startsWith("Remove ")) {
      removalActions()
        .find((r) => r.label === action)
        ?.run();
      return;
    }
    if (action === "Select Approach?") {
      airport =
        chosenAirport ||
        approach?.airport ||
        [...plan].reverse().find((k) => pts.get(k)?.[2] === "APT") ||
        nearest()[0][0];
      show("APPROACH");
    } else {
      fly(sel === 0);
    }
  } else if (page === "APPROACH") {
    if (!available().length) {
      show("PROC");
      return;
    }
    draft = { ...available()[sel], airport };
    show("TRANS");
  } else if (page === "TRANS") {
    draft.transition = procItems()[sel];
    draft.skipHold = false;
    show(askInitialHold(draft) ? "HOLD_CONFIRM" : "PREVIEW");
  } else if (page === "HOLD_CONFIRM") {
    draft.skipHold = sel === 1;
    if (draft.wptAction != null) {
      const { wptAction, ...candidate } = draft;
      return loadApproach(candidate, wptAction);
    }
    show("PREVIEW");
  } else if (page === "PREVIEW") {
    loadApproach(draft, sel === 1);
  }
}
function loadApproach(candidate, activateNow) {
  if (approach) removeApproach();
  approach = candidate;
  if (requiredRadio() && !tuned() && !radioUnavailable(1))
    freq[1][1] = channelOf(approach).frequency;
  if (activateNow) {
    fly();
    if (phase === "APR") {
      cueLeg();
      show("FPL");
    }
  } else {
    show("FPL");
    sel = planRows().findIndex((row) => row.procedure === "approach");
    draw();
  }
}
function procedureDisplay(L, B) {
  box(L, 0, 640 - L, B, blue);
  const choices = procItems();
  if (page === "PROC") {
    const part = (kind) => {
      const segment = routeInfo()?.[kind];
      return segment ? segment.airport + " - " + segment.name : "";
    };
    procedureList(lcd, displayInk(), choices, sel, [
      procTitle(),
      part("arrival"),
      part("departure"),
    ]);
    return;
  }
  const pick = page === "APPROACH" ? available()[sel] : draft;
  // Highlighting a transition in the list does not commit it to the
  // green field behind the list. ENT fills the field and opens the preview.
  const transition = pick?.transition || "VECTORS";
  approachPage(lcd, displayInk(), {
    airport,
    pick: pick ? labelProc(pick) : "____",
    transition,
    transitionFocus: compact && page === "TRANS",
    page: page === "HOLD_CONFIRM" ? "PREVIEW" : page,
    frequency: pick?.vertical?.frequency
      ? (pick.vertical.frequency / 1000).toFixed(2)
      : "",
    selected: page === "HOLD_CONFIRM" ? -1 : sel,
    choices: choices.map((label) => {
      const rev = page === "TRANS" && draft.reversals?.[label];
      return {
        label: label + (rev ? (rev.type === "PI" ? " PT" : " HILPT") : ""),
        tag:
          page === "TRANS" &&
          !rev &&
          draft.transitions[label]?.[0]?.role === "A"
            ? "IA"
            : "",
      };
    }),
    preview: pick
      ? (x, y, w, h) => sketch(x, y, w, h, { ...pick, transition })
      : null,
  });
  if (page === "HOLD_CONFIRM") {
    fplPrompt(lcd, displayInk(), {
      title: "Holding pattern",
      message: "Hold at " + transition + "?",
      choice: sel,
    });
    canvas.ariaLabel += " Hold at " + transition + "?";
  }
}
function sketch(x, y, w, h, preview = draft) {
  const path = [];
  for (const l of sequence(preview)) {
    const prev = path.at(-1);
    if (l.arc && prev) {
      for (const [lat, lon] of arcPath(
        l.arc,
        point(prev),
        point(l),
        vector,
        advance,
      ).slice(1, -1))
        path.push({ lat, lon });
    }
    path.push(l);
    if (l.reversal) {
      const spec = { ...l.reversal };
      if (spec.type === "PI")
        spec.inbound = vector(point(l), point(preview.final.at(-1)))[1];
      const arrival = vector(prev ? point(prev) : pos, point(l))[1];
      for (const { x: east, y: north } of pattern(spec, arrival, speed)
        .points) {
        const [lat, lon] = advance(
          point(l),
          Math.atan2(east, north) / rad,
          Math.hypot(east, north),
        );
        path.push({ lat, lon });
      }
    }
  }
  const points = [...path, ...preview.missed];
  if (!points.length) return;
  const lon = points.map((l) => l.lon),
    lat = points.map((l) => l.lat);
  const west = Math.min(...lon),
    north = Math.max(...lat),
    dx = Math.max(0.001, Math.max(...lon) - west),
    dy = Math.max(0.001, north - Math.min(...lat));
  const ratio = Math.cos(north * rad),
    scale = Math.min((w - 105) / dx / ratio, (h - 48) / dy);
  const coords = points.map((l) => [
    x +
      26 +
      (w - 105 - dx * ratio * scale) / 2 +
      (l.lon - west) * scale * ratio,
    y + 25 + (h - 48 - dy * scale) / 2 + (north - l.lat) * scale,
  ]);
  line(coords.slice(0, path.length), pink, 3);
  c.setLineDash([5, 5]);
  line(coords.slice(path.length - 1), cyan);
  c.setLineDash([]);
  const used = [];
  if (preview.waas) {
    box(x + 1, y + 1, 58, 21, black);
    text(preview.waas.ident, x + 5, y + 11, 17, white);
    used.push([x + 5, y + 11]);
  }
  coords.forEach(([a, b], i) => {
    if (!points[i].id || points[i].reversal) return;
    circle(a, b, 5, white);
    const tx = a > x + w / 2 ? a - 62 : a + 9;
    const ty = [0, -18, 18, -36, 36]
      .map((offset) => b + offset)
      .find(
        (v) =>
          v > y + 8 &&
          v < y + h - 8 &&
          used.every(([u, t]) => Math.abs(u - tx) > 58 || Math.abs(t - v) > 16),
      );
    if (ty !== undefined) {
      used.push([tx, ty]);
      text(points[i].id, tx, ty, 16, white);
    }
  });
}
let baroConnected = true,
  manualClimb = false,
  legCue = null,
  mapService = "";
function missed() {
  const { climb } = approach;
  manualClimb = false;
  goAround = false;
  legs = [...approach.missed];
  if (climb && (climb.alt > altitude || climb.after)) {
    const [lat, lon] = advance(
      climb.after ? point(legs[climb.after - 1]) : pos,
      climb.course,
      Math.max(0.1, ((climb.alt - altitude) * speed) / 36000),
    );
    legs.splice(climb.after || 0, 0, { id: "CLIMB", alt: climb.alt, lat, lon });
    manualClimb = !climb.after && !hasBaro();
  }
  for (let i = legs.length - 1; i >= 0; i--) {
    const l = legs[i];
    if (l.course == null) continue;
    const from = i ? point(legs[i - 1]) : pos,
      d = vector(from, point(l))[0];
    const [lat, lon] = advance(point(l), l.course + 180, Math.min(d * 0.52, 4));
    legs.splice(i, 0, { id: "INTCP", lat, lon, turn: l.turn });
  }
  if (!verticalAuto && vs <= 0) vs = 600;
  phase = "MA";
  intercept = null;
  plan = legs.map((l) => l.id);
  const arrival = track;
  activate(0);
  if (activeLeg().turn) track = arrival;
  cueLeg();
  notice = "Missed approach • " + plan[0];
  zoom = 10;
}
function cueLeg() {
  legCue = manualClimb
    ? null
    : { plan, index, until: performance.now() + 5000 };
}
let maneuver = null,
  holdEntry = "",
  verticalAuto = true,
  vs = 0,
  goAround = false,
  sourceOverride = false,
  locTransition = 0,
  pathCaptured = false,
  approachIntegrity = "",
  minimum = 0;
const isFinal = () => phase === "APR" || phase === "VTF";
const tuned = () =>
  !radioUnavailable(1) &&
  receiverState !== "VLOC lost" &&
  channelOf(approach)?.frequency === freq[1][0];
const ils = () => approach?.vertical?.service === "ILS";
// Instructor service substitutions use the loaded coded glidepath only.
// They never imply published LP or LNAV/VNAV minima for this runway.
let serviceOverride = "",
  integrityExercise = "",
  advisoryLost = false,
  kingInstalled = false,
  kingState = "";
const enableOutputs = "Enable A/P APR Outputs?";
const simulatedService = () =>
  approach?.vertical?.service === "LPV"
    ? serviceOverride || "LPV"
    : approach?.lateral === "LP"
      ? "LP"
      : "LNAV";
function rnavService() {
  if (noWaas() || approachIntegrity) return "LNAV";
  const level = simulatedService();
  return advisoryLost ? level.replace("+V", "") : level;
}
const advisoryPath = () => rnavService().endsWith("+V");
const verticalPath = () =>
  ils()
    ? approach.vertical
    : ["LPV", "L/VNAV", "LP+V", "LNAV+V"].includes(rnavService())
      ? approach?.vertical
      : null;
function dropMinimum() {
  minimum = 0;
  $("#minimum").value = "";
}
function loseService(abort) {
  approachIntegrity = abort ? "Abort" : "LNAV";
  dropMinimum();
  if (abort) {
    running = false;
    vs = 0;
  }
  releaseOutputs();
  announce(
    abort
      ? "Abort Approach - Loss of Navigation"
      : "Approach downgraded - Use LNAV minima",
  );
}
function releaseOutputs() {
  if (kingState === "APR" && isFinal() && !goAround) {
    verticalAuto = false;
    vs = 0;
  }
  kingState = "";
}
function kingReady(g) {
  return (
    kingInstalled &&
    g?.ready &&
    g.correct &&
    !requiredRadio() &&
    !goAround &&
    approachIntegrity !== "Abort" &&
    Math.abs(mod(track - g.axis + 180, 360) - 180) <= 10
  );
}
function syncOutputs() {
  if (!kingInstalled) return;
  if (gadFailed()) return releaseOutputs();
  const g = guidance();
  if (
    !power ||
    boot ||
    !g ||
    !g.correct ||
    requiredRadio() ||
    goAround ||
    approachIntegrity === "Abort"
  )
    return releaseOutputs();
  if (!kingState && index === g.faf && kingReady(g)) {
    kingState = "Prompt";
    announce("APR Guidance Available - Use PROC before A/P APR");
  }
}
function serviceMenu() {
  if (
    !isFinal() ||
    approach?.vertical?.service !== "LPV" ||
    index > guidance().faf ||
    approachIntegrity ||
    noWaas()
  ) {
    ui.message("RNAV exercise", "Activate LPV before FAF");
    return;
  }
  ui.menu(
    "Simulated service",
    ["LPV", "L/VNAV", "LNAV+V", "LP+V", "LP", "LNAV"].map((name) =>
      action(name, () => {
        if (
          !isFinal() ||
          index > guidance().faf ||
          approachIntegrity ||
          noWaas()
        )
          return ui.close();
        releaseOutputs();
        serviceOverride = name;
        integrityExercise = "";
        advisoryLost = false;
        dropMinimum();
        ui.close();
      }),
    ),
    { hint: "SIM ONLY • NO CHART MINIMA" },
  );
}
function limitMenu() {
  if (!isFinal() || requiredRadio() || approachIntegrity || noWaas())
    return ui.message("Integrity exercise", "Activate GPS approach");
  ui.menu(
    "Simulated integrity",
    [
      action("Normal", () => {
        integrityExercise = "";
        ui.close();
      }),
      ...["Vertical limit", "LP horizontal limit", "No lateral integrity"].map(
        (label, i) =>
          action(label, () => {
            if (
              (i === 0 && !verticalPath()) ||
              (i === 1 && !rnavService().startsWith("LP"))
            ) {
              ui.active.error = "LEVEL NOT APPLICABLE";
              return;
            }
            integrityExercise = ["VAL", "HAL", "Abort"][i];
            ui.close();
            checkIntegrity(guidance());
          }),
      ),
    ],
    { hint: "CHECK AT 60 SEC TO FAF" },
  );
}
function checkIntegrity(g) {
  if (
    !integrityExercise ||
    !g?.inbound ||
    requiredRadio() ||
    approachIntegrity ||
    goAround ||
    (index === g.faf && g.along - g.length > speed / 60)
  )
    return;
  const fault = integrityExercise;
  integrityExercise = "";
  if (fault === "VAL" && advisoryPath()) {
    advisoryLost = true;
    return;
  }
  loseService(fault === "Abort" || index > g.faf);
}
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
function setupApproach() {
  maneuver = null;
  pathCaptured = false;
  goAround = false;
  sourceOverride = false;
  locTransition = 0;
  approachIntegrity = "";
  kingState = serviceOverride = integrityExercise = "";
  advisoryLost = false;
  holdEntry = "";
  const faf = legs.find((l) => l.role === "F");
  const reversal = legs.find((l) => l.reversal);
  if (verticalAuto)
    altitude = reversal?.alt || legs.find((l) => l.alt)?.alt || faf.alt;
  vs = 0;
  // Cycle-specific tutorial defaults, never infer minima from a crossing height.
  minimum =
    procedures.date === "2026-11-26" && approach.airport === "KUGN"
      ? { I23: 923, R05: 976, R23: 980 }[approach.name] || 0
      : 0;
  if ((!requiredRadio() && noWaas()) || (ils() && gsFailed())) minimum = 0;
  $("#minimum").value = minimum || "";
}
function guidance() {
  if (!isFinal()) return null;
  const faf = legs.findIndex((l) => l.role === "F"),
    rw = point(legs.at(-1)),
    f = point(legs[faf]);
  const [range, bearing] = vector(pos, rw),
    [length, axis] = vector(f, rw);
  const cross = range * Math.sin((bearing - axis) * rad),
    along = range * Math.cos((bearing - axis) * rad);
  const toFaf = index === faf;
  const inbound =
    !maneuver &&
    (!intercept || (!auto && !vectorSuspend() && Math.abs(cross) <= 1.2)) &&
    index >= faf &&
    along >= -0.05 &&
    Math.abs(mod(track - axis + 180, 360) - 180) < 90;
  const aligned = inbound && Math.abs(mod(track - axis + 180, 360) - 180) < 45;
  const ready = inbound && Math.abs(cross) <= 1.2 && along - length <= 15;
  const correct = requiredRadio() ? tuned() && !gps : gps && !gpsLost();
  const path = verticalPath();
  const altitudeAt = path
    ? legs.at(-1).alt +
      Math.max(along, 0) * 6076.12 * Math.tan(path.angle * rad)
    : 0;
  const valid =
    !!path &&
    !(ils() && gsFailed()) &&
    ready &&
    (ils() || aligned) &&
    correct &&
    !goAround &&
    along <= Math.max(10, length + 3);
  return {
    toFaf,
    faf,
    axis,
    inbound,
    ready,
    correct,
    aligned,
    valid,
    along,
    cross,
    length,
    altitudeAt,
    delta: altitudeAt - altitude,
  };
}
// Track each condition independently. A switch to VLOC can resolve the
// source alert while the radio is still tuned to the wrong station.
let lastFaf = null,
  fafFrequency = false,
  fafSource = false;
function finalAlerts(g) {
  const range = g?.toFaf ? vector(pos, point(legs[g.faf]))[0] : Infinity;
  const near =
    g?.inbound && requiredRadio() && !goAround && index === g.faf && range <= 3;
  if (!near || lastFaf !== approach) {
    fafFrequency = fafSource = false;
    lastFaf = approach;
  }
  if (!near) return;
  // Rev K message lists describe the 3 NM region. The manual ILS
  // selection examples give the more specific 2 NM source reminder.
  const manual = prefs.ils === "Manual" || kingInstalled;
  const sourceDue = gps && !(manual && ils() && range > 2);
  if (sourceDue && !fafSource) announce("Select VLOC on CDI for approach");
  if (!tuned() && !fafFrequency)
    announce("Select appropriate frequency for approach");
  fafFrequency = !tuned();
  fafSource = sourceDue;
}
function canFollow(g) {
  return (
    verticalAuto &&
    !gadFailed() &&
    g?.valid &&
    !advisoryPath() &&
    (!kingInstalled || requiredRadio() || kingState === "APR")
  );
}
function localizerAuto() {
  return (
    (ils() || ["LOC", "LDA", "SDF"].includes(approach?.radio?.service)) &&
    gps &&
    tuned() &&
    prefs.ils === "Auto" &&
    !cdiDisabled &&
    !kingInstalled &&
    !sourceOverride &&
    !goAround
  );
}
function manageFlight(dt) {
  checkIntegrity(guidance());
  if (approachIntegrity === "Abort" && !running) return false;
  let g = guidance();
  locTransition = vlocBlend(locTransition, dt, g, localizerAuto());
  if (locTransition >= 1) {
    gps = false;
    notice = "CDI switched to VLOC";
    sourceOverride = true;
    locTransition = 0;
    g = guidance();
  }
  finalAlerts(g);
  if (
    g &&
    auto &&
    g.inbound &&
    !g.correct &&
    !locTransition &&
    g.along - g.length <= 1.9
  ) {
    running = false;
    notice =
      requiredRadio() && !tuned()
        ? "Select appropriate frequency for approach"
        : requiredRadio()
          ? "Select VLOC on CDI for approach"
          : "Select GPS with CDI";
    return false;
  }
  pathCaptured = capturePath(
    pathCaptured,
    canFollow(g),
    g,
    g &&
      (gps
        ? g.cross / sensitivity()
        : radioDeflection(g, approach.radio?.service)),
  );
  if (verticalAuto) {
    let goal = altitude;
    if (phase === "MA" || phase === "HOLD" || goAround)
      goal = approach.hold.alt;
    else if (g) {
      const fix = legs[g.faf];
      const next = legs.slice(index).find((l) => l.alt);
      if (maneuver?.kind === "reversal") goal = maneuver.alt;
      else if (index < g.faf) goal = next?.alt || fix.alt;
      else if (pathCaptured) goal = g.altitudeAt;
      else if (g.toFaf && (!g.inbound || g.along - g.length > 2) && !g.valid)
        goal = fix.alt;
      else if (!approach.vertical) goal = altitude;
    }
    vs = clamp(((goal - altitude) * 60) / dt, -Math.max(1000, speed * 9), 600);
  }
  altitude = Math.max(-1500, altitude + (vs * dt) / 60);
  return true;
}
let externalOBS = false,
  externalCourse = 0,
  stuckKey = "";
function connectCourseSelector() {
  externalCourse =
    Math.round(gps ? course() : (guidance()?.axis ?? vorCourse)) % 360;
  externalOBS = true;
}
function changeExternal(delta) {
  if (!externalOBS || equipment.has("429-1")) return;
  externalCourse =
    delta == null
      ? Math.round(course()) % 360
      : mod(externalCourse + delta, 360);
  if (!phase && gps && obs) {
    obsCourse = externalCourse;
    obsOrigin();
  }
  if (!gps) vorCourse = externalCourse;
  checkCourse();
  draw();
}
$("#courseLeft").onclick = () => changeExternal(-1);
$("#courseRight").onclick = () => changeExternal(1);
$("#courseSync").onclick = () => changeExternal(null);
function turnCourseDial(step) {
  if (equipment.has("429-1")) return;
  if (!externalOBS) connectCourseSelector();
  changeExternal(step);
}
$("#courseDial").onkeydown = (e) => {
  if (
    !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Enter", " "].includes(
      e.key,
    )
  )
    return;
  e.stopPropagation();
  e.preventDefault();
  turnCourseDial(["ArrowDown", "ArrowLeft"].includes(e.key) ? -1 : 1);
};
let cdiDisabled = false;
const failedRadios = [false, false];
function faultMenu() {
  const messages = {
    CDI: "CDI key stuck",
    OBS: "OBS key stuck",
    com: "COM transfer key stuck",
    vloc: "VLOC transfer key stuck",
  };
  ui.menu("Simulated faults", [
    ...Object.entries(messages).map(([key, label]) =>
      action(label, () => {
        stuckKey = key;
        ui.close();
        announce(label);
      }),
    ),
    action(
      equipment.has("gdl") ? "Restore GDL 88" : "GDL 88 Traffic Failure",
      () => {
        ui.close();
        equipment.toggleGdl();
      },
    ),
    action("Clear key fault", () => {
      stuckKey = "";
      ui.close();
    }),
    ...["COM", "VLOC"].map((name, i) =>
      action(failedRadios[i] ? "Restore " + name : name + " has failed", () => {
        failedRadios[i] = !failedRadios[i];
        if (!i) stopTransmit();
        ui.close();
        announce(name + (failedRadios[i] ? " has failed" : " restored"));
      }),
    ),
    action(cdiDisabled ? "Enable CDI key" : "CDI key disabled", () => {
      cdiDisabled = !cdiDisabled;
      if (cdiDisabled) gps = true;
      ui.close();
      announce(cdiDisabled ? "CDI key disabled" : "CDI key enabled");
    }),
  ]);
}
let showPanel = load("showInstruments", true) !== false,
  vorCourse = 0;
$("#panel").onclick = () => {
  showPanel = !showPanel;
  save("showInstruments", showPanel);
  draw();
  const panel = $("#instruments");
  if (
    (boot || ui.active?.selfTest || acquiring) &&
    !panel.hidden &&
    panel.getBoundingClientRect().top >= innerHeight
  )
    panel.scrollIntoView({ block: "start" });
};
function selfTestCourse() {
  const selected = externalOBS ? externalCourse : (obsCourse ?? course());
  return mod(selected - bearingVariation(), 360);
}
function instrument() {
  const panel = $("#instruments");
  panel.hidden = !power || !showPanel;
  $("#panel").classList.toggle("on", !panel.hidden);
  $("#panel").setAttribute("aria-pressed", String(!panel.hidden));
  if (panel.hidden) return;
  $("#courseControls").hidden = !externalOBS;
  // Keep the simulated geometry in true degrees. The card and its readout
  // must use the same AUX reference even when the pilot takes over the OBS.
  const variation = bearingVariation();
  const courseLabel = (v) =>
    deg(v - variation) + (prefs.bearing === "True" ? " T" : " M");
  $("#courseSync").textContent = "CRS " + courseLabel(externalCourse);
  $("#go").hidden = $("#minimum").closest("label").hidden = !flying();
  const dial = $("#needles");
  const coupled = $("#pathState");
  const offline = gadFailed();
  const heading = mod(track - variation, 360);
  const bug = mod(selectedHeading - variation, 360);
  $("#headingReadout").textContent = courseLabel(track);
  $("#headingTarget").textContent = courseLabel(selectedHeading);
  drawHeadingIndicator($("#headingIndicator"), heading, bug);
  $("#headingIndicator").setAttribute(
    "aria-label",
    "Heading " +
      courseLabel(track) +
      " • Selected " +
      courseLabel(selectedHeading),
  );
  $("#steer").setAttribute("aria-pressed", String(auto));
  $("#headingMode").setAttribute("aria-pressed", String(!auto));
  $("#alt").textContent = altText(altitude).toLowerCase();
  $("#verticalSpeed").textContent = verticalText(vs).toLowerCase();
  $("#vsMode").textContent = !verticalAuto && vs ? "ACTIVE" : "";
  $("#altHold").setAttribute("aria-pressed", String(!verticalAuto && !vs));
  $("#couple").setAttribute("aria-pressed", String(verticalAuto));
  $("#autopilot-panel").inert = !!boot;
  $("#headingDial").disabled = !!boot;
  $("#courseDial").disabled = !!boot;
  if (boot) {
    $("#destination").textContent = "";
    $("#mode").textContent = "STARTUP";
    $("#advisory").textContent = "";
    $("#kingApr").hidden = true;
    $("#courseControls").hidden = true;
    $("#go").hidden = $("#minimum").closest("label").hidden = true;
    coupled.hidden = true;
    drawIndicator(dial, {
      course: selfTestCourse(),
      source: "GPS",
      lateral: null,
      vertical: null,
      offline: true,
    });
    dial.setAttribute("aria-label", "Startup • NAV and GS flags in view");
    return;
  }
  // During the panel check the receiver sends fixed test outputs. Only the
  // OBS card follows the pilot's course selector. Never feed these to guidance.
  if (ui.active?.selfTest && !offline) {
    const card = selfTestCourse();
    $("#destination").textContent = "GPS • TO";
    $("#mode").textContent = "SELF-TEST";
    $("#advisory").textContent = "½ LEFT · ½ UP";
    coupled.hidden = true;
    coupled.dataset.tracking = "false";
    $("#kingApr").hidden = true;
    drawIndicator(dial, {
      course: card,
      source: "GPS",
      sense: "TO",
      lateral: -0.5,
      vertical: 0.5,
      offline: false,
    });
    dial.setAttribute(
      "aria-label",
      "Self-test • GPS CRS " +
        deg(card) +
        " TO • Half left, half up • NAV and GS flags out of view",
    );
    return;
  }
  const g = guidance(),
    v = verticalPath();
  const source = requiredRadio() ? "VLOC" : "GPS";
  let mode = phase;
  if (g) {
    mode = !v
      ? approach.radio
        ? g.correct
          ? approach.radio.service
          : !tuned()
            ? "TRANSFER VLOC"
            : "SELECT VLOC"
        : rnavService()
      : !g.correct && requiredRadio() && !tuned()
        ? "TRANSFER VLOC"
        : !g.correct
          ? "SELECT " + source
          : g.valid
            ? ils()
              ? "LOC / GS"
              : advisoryPath()
                ? rnavService() + " ADV"
                : rnavService() + " / GP"
            : "ARMED";
    if (ils() && tuned() && gps && !g.inbound) mode = "LOC ARMED";
    if (ils() && g.correct && gsFailed()) mode = "LOC • G/S FLAG";
    if (locTransition > 0 && gps && !sourceOverride) mode = "GPS → VLOC";
    if (approachIntegrity === "Abort") mode = "ABORT";
    if (goAround) mode = "GO AROUND";
  }
  $("#mode").textContent = mode;
  $("#go").disabled = !g?.inbound || goAround;
  $("#destination").textContent = !flying()
    ? plan[index]
    : approach.radio
      ? approach.radio.ident + " " + displayFreq(approach.radio.frequency)
      : ils()
        ? v.ident + " " + (v.frequency / 1000).toFixed(2)
        : rnavService() + (v ? " " + v.angle.toFixed(2) + "°" : "");
  $("#minimumType").textContent =
    ils() || ["LPV", "L/VNAV"].includes(rnavService()) ? "DA" : "MDA";
  const apr = $("#kingApr");
  apr.hidden = !kingInstalled || !flying() || requiredRadio();
  apr.disabled = !["Enabled", "APR"].includes(kingState);
  apr.textContent =
    kingState === "APR"
      ? "APR • Coupled"
      : kingState === "Enabled"
        ? "APR • Ready"
        : "APR • KAP 140 / KFC 225";
  apr.setAttribute("aria-pressed", String(kingState === "APR"));
  $("#advisory").textContent =
    g && minimum && altitude <= minimum && !goAround && g.inbound
      ? "MINIMUMS"
      : g?.valid
        ? g.delta > 15
          ? "LOW"
          : g.delta < -15
            ? "HIGH"
            : "ON PATH"
        : "";
  let offset = null,
    sense = "";
  const arc = activeArc();
  if (arc) {
    const { range, course } = arcGuidance(arc, pos, vector);
    $("#advisory").textContent =
      arc.station + " " + range.toFixed(1) + " DME • DTK " + compass(course);
  }
  if (!canFollow(g)) pathCaptured = false;
  if (!localizerAuto()) locTransition = 0;
  coupled.hidden = !g?.valid || advisoryPath();
  coupled.dataset.tracking = String(pathCaptured);
  const axisName = ils() ? "GS" : "GP";
  coupled.textContent = coupled.hidden
    ? ""
    : axisName +
      (pathCaptured
        ? " CAPTURED"
        : canFollow(g)
          ? g.delta < -15
            ? " BELOW"
            : " ARMED"
          : " RAW");
  if (gps && gpsCdiAvailable()) {
    offset = deviation() / sensitivity();
    sense = fromFix() ? "FROM" : "TO";
    if (locTransition && g?.ready)
      offset = mixDeflection(
        offset,
        radioDeflection(g, approach.radio?.service),
        locTransition,
      );
  }
  if (!flying()) {
    if (gps) {
      $("#mode").textContent = gpsLost()
        ? "GPS FLAG"
        : stopAtGap
          ? "SUSP"
          : obs
            ? "OBS"
            : "GPS";
      $("#advisory").textContent = gpsLost()
        ? ""
        : (obs
            ? Math.cos((leg()[1] - course()) * rad) < 0
              ? "FROM "
              : "TO "
            : "") +
          compass(course()) +
          "   " +
          lengthText(leg()[0]);
    } else {
      const station = tunedStation();
      $("#mode").textContent = station?.v ? "VOR " + station.id : "VLOC FLAG";
      $("#advisory").textContent = "OBS " + courseLabel(vorCourse);
      if (station?.v) {
        const delta = (station.v[1] - vorCourse) * rad;
        sense = Math.cos(delta) < 0 ? "TO" : "FROM";
        $("#destination").textContent = sense;
        offset = -Math.asin(Math.sin(delta)) / rad / 10;
      }
    }
  }
  if (!gps && g?.ready && g.correct && requiredRadio()) {
    offset = radioDeflection(g, approach.radio?.service);
  }
  if (offline) {
    $("#mode").textContent = "NAV FLAG";
    $("#advisory").textContent = "INDICATOR OFFLINE";
    coupled.hidden = true;
    offset = null;
    sense = "";
  }
  const full = g?.valid
    ? Math.max(35, g.along * 6076.12 * Math.tan(0.7 * rad))
    : 1;
  const vertical = !offline && g?.valid ? g.delta / full : null;
  const selected = externalOBS
    ? externalCourse
    : gps
      ? course()
      : (g?.axis ?? vorCourse);
  const card = mod(selected - variation, 360);
  drawIndicator(dial, {
    course: card,
    source: gps ? "GPS" : "VLOC",
    sense,
    lateral: offset,
    vertical,
    offline,
  });
  dial.setAttribute(
    "aria-label",
    offline
      ? "External indicator unavailable"
      : (vertical !== null
          ? "Vertical deviation " + Math.round(g.delta) + " ft"
          : "Vertical guidance flagged") +
          " • " +
          (gps ? "GPS" : "VLOC") +
          " CRS " +
          deg(card) +
          " " +
          (offset === null
            ? "NAV flag"
            : sense + " lateral " + offset.toFixed(3)) +
          (locTransition
            ? " VLOC transfer " + Math.round(locTransition * 100) + "%"
            : "") +
          (coupled.hidden ? "" : " " + coupled.textContent),
  );
}
function gpsCdiAvailable() {
  return !(
    gpsLost() ||
    dr ||
    stopAtGap ||
    plan[index] === "PPOS" ||
    (currentHold() && holdStage !== "Inbound") ||
    approachIntegrity === "Abort"
  );
}
function fromFix() {
  return (
    phase === "SUSP" ||
    vectorSuspend() ||
    (arrived && index === plan.length - 1) ||
    (obs && !currentHold() && Math.cos((leg()[1] - course()) * rad) < 0)
  );
}
$("#minimum").oninput = (e) =>
  (minimum = clamp(Number(e.target.value), 0, 30000));
$("#kingApr").onclick = () => {
  if (kingState === "APR") {
    kingState = "Enabled";
    verticalAuto = false;
    vs = 0;
  } else if (kingState === "Enabled" && kingReady(guidance())) {
    kingState = "APR";
    auto = true;
    verticalAuto = true;
  }
  draw();
};
$("#couple").onclick = () => {
  if (kingState === "APR") kingState = "Enabled";
  verticalAuto = !verticalAuto;
  vs = 0;
  draw();
};
$("#altHold").onclick = () => {
  if (kingState === "APR") kingState = "Enabled";
  verticalAuto = false;
  vs = 0;
  draw();
};
for (const b of document.querySelectorAll("[data-vs]"))
  b.onclick = () => {
    verticalAuto = false;
    if (kingState === "APR") kingState = "Enabled";
    vs = Number(b.dataset.vs)
      ? clamp(Math.round(vs / 100) * 100 + Number(b.dataset.vs), -2500, 2500)
      : 0;
    draw();
  };
$("#steer").onclick = () => {
  if (kingState === "APR") kingState = "Enabled";
  auto = true;
  draw();
};
$("#headingMode").onclick = () => {
  engageHeading();
  draw();
};
function engageHeading() {
  if (kingState === "APR") kingState = "Enabled";
  if (auto && !headingPreselected) selectedHeading = track;
  headingPreselected = false;
  auto = false;
}
function turnHeadingDial(step) {
  if (auto) headingPreselected = true;
  selectedHeading = mod(Math.round(selectedHeading) + step, 360);
  draw();
}
$("#headingDial").onkeydown = (e) => {
  if (e.key === "Enter" || e.key === " ") {
    e.stopPropagation();
    return;
  }
  if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key))
    return;
  e.preventDefault();
  e.stopPropagation();
  turnHeadingDial(["ArrowUp", "ArrowRight"].includes(e.key) ? 1 : -1);
};
for (const b of document.querySelectorAll("[data-turn]"))
  b.onclick = () => {
    engageHeading();
    selectedHeading = mod(
      Math.round(selectedHeading) + Number(b.dataset.turn),
      360,
    );
    // While paused, heading controls also let the instructor set up an intercept.
    if (!running) track = selectedHeading;
    draw();
  };
$("#go").onclick = () => {
  if (isFinal()) {
    goAround = true;
    vs = 600;
    notice = "Go around • continue to MAP";
    draw();
  }
};
function buildPattern(spec, fix, repeat = false) {
  const p = pattern(spec, track, speed, repeat);
  return {
    entry: p.entry,
    path: p.points.map(({ x, y }) =>
      advance(fix, Math.atan2(x, y) / rad, Math.hypot(x, y)),
    ),
    stages: p.points.map((q) => q.stage),
  };
}
function startReversal(l, repeat = false) {
  const spec = { ...l.reversal };
  if (spec.type === "PI")
    spec.inbound = vector(target(), point(legs.at(-1)))[1];
  const p = buildPattern(spec, target(), repeat);
  startHoldClock(p.stages[0]);
  maneuver = { ...p, kind: "reversal", idx: 0, alt: l.alt };
  notice = spec.type === "PI" ? "Start procedure turn" : "Hold " + p.entry;
  zoom = 10;
}
function maneuverTick(nm) {
  if (!auto) {
    pos = advance(pos, track, nm);
    if (activeLeg().reversal.type === "PI") {
      if (leg()[0] > 0.25) maneuver.departed = true;
      if (!maneuver.departed) return;
      const axis = vector(target(), point(legs.at(-1)))[1];
      const [range, bearing] = vector(pos, target());
      const error = mod(bearing - axis + 180, 360) - 180;
      if (
        Math.abs(error) > 45 ||
        Math.abs(range * Math.sin(error * rad)) > 0.3 ||
        Math.abs(mod(track - axis + 180, 360) - 180) > 30
      )
        return;
    } else if (!manualHoldCrossing()) return;
  } else {
    while (nm > 0 && maneuver.idx < maneuver.path.length) {
      const next = maneuver.path[maneuver.idx],
        [d, b] = vector(pos, next);
      track = b;
      if (d > nm) {
        pos = advance(pos, b, nm);
        return;
      }
      pos = next;
      nm -= d;
      maneuver.idx++;
      const stage = maneuver.stages[maneuver.idx];
      if (stage && !inHILPT() && stage !== holdStage) {
        holdStage = stage;
        if (
          stage === "Outbound" ||
          stage === "Inbound" ||
          stage === "One minute"
        )
          holdStarted = elapsed;
      }
    }
    if (maneuver.idx < maneuver.path.length) return;
  }
  const was = activeLeg();
  if (obs && was.reversal.type === "HF") {
    startReversal(was, true);
    return;
  }
  maneuver = null;
  origin = pos;
  index++;
  if (was.reversal.type === "HF" && index < legs.length - 1) index++;
  if (auto) track = leg()[1];
  notice = "Inbound • " + plan[index];
}
let holdStage = "",
  holdStarted = 0,
  holdDeparted = false,
  holdStages = [];
function startHoldClock(stage) {
  holdStage = stage;
  holdStarted = elapsed;
  holdDeparted = false;
}
// The hold timer and inbound guidance follow the aircraft even when the
// pilot is flying manually. A pass over the fix on entry is not an exit.
function updateHoldStage(segment) {
  const [distance, bearing] = leg();
  if (distance > 0.25) holdDeparted = true;
  const inbound = currentHold().inbound;
  const angle = Math.abs(mod(track - inbound + 180, 360) - 180);
  const inboundSide = Math.cos((bearing - inbound) * rad) > 0;
  let stage = segment;
  if (!auto) {
    stage = holdStage;
    if (angle >= 145 && inboundSide) stage = "Outbound";
    else if (holdStage === "Outbound" && angle < 145) stage = "Inbound turn";
  }
  // Start inbound timing within about 30 degrees of the inbound course.
  if (holdDeparted && inboundSide && angle <= 30) stage = "Inbound";
  if (stage === holdStage) return;
  holdStage = stage;
  if (stage === "Inbound" || stage === "Outbound") holdStarted = elapsed;
}
function manualHoldCrossing() {
  updateHoldStage();
  return holdDeparted && holdStage === "Inbound" && leg()[0] < 0.2;
}
function setHoldCircuit(repeat) {
  const fix = target(),
    p = buildPattern(approach.hold, fix, repeat);
  holdStages = p.stages;
  startHoldClock(p.stages[0]);
  holdEntry = p.entry;
  holdPath = p.path;
  holdIndex = 0;
  origin = holdPath.at(-2);
}
function beginHold() {
  setHoldCircuit(false);
  phase = "HOLD";
  obs = true;
  notice = "Hold " + holdEntry + " • " + plan[index];
  zoom = 10;
}
function finishHold() {
  phase = "END";
  running = false;
  arrived = true;
  notice = "End of missed approach";
  pos = target();
}
function holdTick(nm) {
  if (!auto) {
    pos = advance(pos, track, nm);
    if (manualHoldCrossing()) {
      if (obs) setHoldCircuit(true);
      else finishHold();
    }
    return;
  }
  while (nm > 0) {
    const next = holdPath[holdIndex],
      [d, b] = vector(pos, next);
    track = b;
    if (d > nm) {
      pos = advance(pos, b, nm);
      break;
    }
    pos = next;
    nm -= d;
    holdIndex = (holdIndex + 1) % holdPath.length;
    if (!holdIndex) {
      if (!obs) return finishHold();
      if (holdEntry !== "Circuit") setHoldCircuit(true);
      else startHoldClock(holdStages[0]);
    }
  }
  updateHoldStage(holdStages[holdIndex]);
}
function lesson() {
  if (!approach) return "";
  const prefix =
    (phase === "VTF"
      ? approach.airport + " " + labelProc(approach)
      : procTitle()) + "   ·   ";
  if (!phase) return prefix + "Loaded   ·   PROC to activate";
  if (maneuver)
    return (
      prefix +
      maneuver.entry +
      " • " +
      (auto ? maneuver.stages[maneuver.idx] : "Manual track")
    );
  if (
    isFinal() &&
    ils() &&
    tuned() &&
    gps &&
    guidance().inbound &&
    guidance().along - guidance().length < 2
  )
    return prefix + "Select VLOC with CDI, then Run";
  if (phase === "MA" && manualClimb)
    return prefix + "SUSP • No baro input • OBS to sequence climb";
  if (phase === "MA" && !gps)
    return prefix + "Press CDI to restore GPS guidance";
  if (isFinal() && requiredRadio() && !tuned())
    return (
      prefix +
      "Transfer " +
      (channelOf(approach).frequency / 1000).toFixed(2) +
      " with V ↔"
    );
  if (phase === "VTF" && index === 0)
    return (
      prefix +
      "Vectors to final   ·   " +
      (intercept && auto ? "Simulated intercept" : "Track inbound") +
      " to " +
      plan[0]
    );
  if (phase === "SUSP")
    return (
      prefix +
      (running
        ? "MAP • Sequencing suspended"
        : gps
          ? "MAP   ·   Press OBS for missed approach, then Run"
          : "MAP   ·   CDI to GPS, then OBS and Run")
    );
  if (phase === "END")
    return prefix + "Missed approach complete at " + plan[index];
  if (phase === "HOLD")
    return (
      prefix +
      (obs ? holdEntry + " • Hold " : "Exit at ") +
      plan[index] +
      "   ·   " +
      approach.hold.turn +
      " turns   ·   " +
      (approach.hold.distance
        ? approach.hold.distance + " NM"
        : approach.hold.minutes + " min") +
      "   ·   " +
      approach.hold.alt +
      " ft"
    );
  const l = activeLeg();
  return (
    prefix +
    phase +
    "   ·   " +
    l.id +
    " " +
    ({ A: "IAF", F: "FAF", M: "MAP", I: "IF" }[l.role] || "") +
    (l.alt
      ? "   ·   " + (l.constraint === "+" ? "≥ " : "") + l.alt + " ft"
      : "") +
    (phase === "MA" ? "   ·   Sim " + Math.round(altitude) + " ft" : "")
  );
}

const activeArc = () =>
  isFinal() && !directFromHere ? activeLeg()?.arc : null;
let lastArcCourse;
// Keep a selected duplicate local to its diversion. Changing pts would also
// silently move other catalog and procedure references to the primary fix.
const duplicateTargets = new WeakMap();
let duplicateChoice = null;
const routePoint = (k) => duplicateTargets.get(plan)?.get(k) || pts.get(k);
const target = () => {
    if (flying()) return point(activeLeg());
    const p = routePoint(plan[index]);
    return parallel ? parallel.path[offsetIndex() + 1] : p;
  },
  leg = () => vector(pos, target()),
  course = () =>
    currentHold()?.inbound ??
    (activeArc()
      ? arcGuidance(activeArc(), pos, vector).course
      : (obsCourse ?? vector(trackOrigin(), target())[1]));
let highlight = true,
  cursorChanged = 0;
function resetBlink() {
  highlight = true;
  cursorChanged = performance.now();
}
const facilities = db.facilities?.airports || {};
const nearby = nearestIndex(db, pts, vector);
const auxItems = () =>
  auxLists(compact)[page]?.map((v) =>
    gtnInstalled && v === "Crossfill" ? "Manual GTN Crossfill" : v,
  );
const traffic = new Traffic(advance, vector);
const equipment = new Equipment((key, message) => {
  traffic.faults(equipment);
  if (["cooling", "backlight", "all"].includes(key)) setBrightness();
  if (key === "232-1" || key === "all") syncBaro();
  if (equipment.has("gsLink") && ils()) dropMinimum();
  if (equipment.has("processor")) {
    running = false;
    releaseOutputs();
    stopTransmit();
  }
  // An unrelated instructor input must not clear a latched terrain threat.
  if (equipment.any("terrainData", "proximity", "processor")) resetHazard();
  else if (hazard && ["obstacles", "airportTerrain", "all"].includes(key))
    checkTerrain();
  for (let i = reminders.length - 1; i >= 0; i--)
    if (reminders[i].equipment && !equipment.has(reminders[i].equipment))
      reminders.splice(i, 1);
  if (page === "MSG") sel = 0;
  announce(message);
  if (equipment.has(key)) reminders[0].equipment = key;
  draw();
});
const hasBaro = () => baroConnected && !equipment.has("232-1");
function syncBaro() {
  if (phase === "MA" && activeLeg()?.id === "CLIMB") manualClimb = !hasBaro();
}
const gadFailed = () => equipment.any("gad", "429-2", "processor");
const gsFailed = () =>
  receiverState === "G/S failed" || equipment.has("gsLink");
const terrainUnavailable = () => terrainFailed || equipment.has("terrainData");
const radioUnavailable = (i) =>
  failedRadios[i] || equipment.has(i ? "vlocLink" : "comLink");
function restoreEquipment() {
  remoteStuck.clear();
  equipment.reset();
  traffic.faults(equipment);
  setBrightness();
  syncBaro();
}
const ownship = () => ({
  pos,
  track,
  alt: altitude,
  speed,
  vs,
  elapsed,
  approach: flying(),
  hazard: !!hazard,
  invalid:
    !power ||
    !!boot ||
    !!ui.active?.selfTest ||
    equipment.has("processor") ||
    gpsLost() ||
    !!dr,
});
const displayInk = () => ({
  c,
  box,
  line,
  text,
  circle,
  cyan,
  white,
  black,
  blue,
  yellow,
  green,
  pink,
});
const trafficFields = () =>
  traffic.installed && page === "MAP" && (!compact || sel < 3)
    ? [...options, "TRFC  Traffic"]
    : options;
const trafficPages = () => {
  const pages = stack(compact, traffic.installed);
  if (hasTransfer()) pages.FPL = [...pages.FPL, "TRANSFER"];
  return pages;
};
const receiverGroup = (name) =>
  name === "TRANSFER" ? "FPL" : groupOf(name, compact, traffic.installed);
let priorRate;
function useTraffic(source, exercise, key = "", budget = 1) {
  if (hosted && !["sim", "off"].includes(source)) return;
  const live = source === "live" || providers.has(source);
  if (live && !traffic.live) {
    priorRate = $("#rate").selectedIndex;
    $("#rate").selectedIndex = 0;
  }
  if (!live && traffic.live) $("#rate").selectedIndex = priorRate;
  $("#rate").disabled = live;
  traffic.configure(source, exercise, ownship(), key, budget);
  $("#traffic").classList.toggle("on", traffic.installed);
  $("#traffic").setAttribute("aria-pressed", String(traffic.installed));
  $("#trafficStrip").hidden = !traffic.installed;
  $("#credit").hidden = source !== "live";
  $("#trafficDisconnect").hidden = !traffic.provider;
  if (!traffic.installed) {
    if (prefs.vlocBox === "Traffic") prefs.vlocBox = "VOR / LOC";
    if (positions.NAV === "TRAFFIC") positions.NAV = "MAP";
    if (positions.AUX === "ADSB") positions.AUX = "AUX";
    if (["TRAFFIC", "ADSB"].includes(lastMain)) lastMain = "MAP";
  }
}
async function getTraffic(explicit = false) {
  if (hosted) return;
  if (
    traffic.provider &&
    !explicit &&
    (!running || !traffic.automatic || $("#trafficDialog").open)
  )
    return;
  if (!traffic.live || document.hidden || !traffic.operating) return;
  const request = traffic.poll(ownship(), explicit);
  draw();
  await request;
  if (traffic.live) draw();
}
const keyInput = $("#trafficKey");
const trafficBudget = $("#trafficBudget");
function clearKeyInput() {
  if (!keyInput) return;
  keyInput.value = "";
  keyInput.setCustomValidity("");
}
function trafficControls() {
  const source = $("#trafficSource").value;
  const provider = !hosted && providers.get(source);
  const reuse = !!provider && source === traffic.source && !traffic.needsKey;
  if (!hosted) {
    $("#keyedChoices").hidden = !provider;
    $("#liveChoices").hidden = source !== "live";
    keyInput.disabled = !provider;
    keyInput.required = !!provider && !reuse;
  }
  if (provider) {
    $("#keyLabel").textContent = provider.label;
    $("#keyHelp").href = provider.url;
    $("#keyHint").textContent = provider.hint;
    keyInput.placeholder = reuse
      ? "Keep current key or paste a replacement"
      : "Paste " + provider.label;
    $("#trafficCost").textContent =
      provider.cost +
      " " +
      (trafficBudget.value === "1"
        ? "Refresh manually for another snapshot."
        : "Includes the first snapshot. Updates run at 1× while flying in a visible tab.");
  }
  $("#simChoices").hidden = source !== "sim";
  $("#noTraffic").hidden = source !== "off";
  $("#trafficApply").textContent = provider
    ? trafficBudget.value === "1"
      ? "Fetch one snapshot"
      : "Start · " + trafficBudget.value + " requests max"
    : source === "off"
      ? "Turn traffic off"
      : source === "live"
        ? "Connect and show traffic"
        : "Show simulated traffic";
  $("#preview").textContent =
    $("#encounter").value === "area"
      ? "Watch nearby traffic climb, descend and pass. New aircraft enter as the exercise continues."
      : "The encounter starts at your present position. Hold your current track and altitude for a close pass in about 48 simulated seconds.";
}
for (const [value, label] of Object.entries(exercises))
  $("#encounter").add(new Option(label, value));
$("#traffic").onclick = () => {
  clearKeyInput();
  if (trafficBudget) trafficBudget.value = "1";
  $("#trafficSource").value = traffic.installed ? traffic.source : "sim";
  $("#encounter").value = traffic.exercise;
  trafficControls();
  $("#trafficDialog").showModal();
};
$("#trafficSource").onchange = () => {
  clearKeyInput();
  if (trafficBudget) trafficBudget.value = "1";
  trafficControls();
};
$("#trafficDialog").addEventListener("close", clearKeyInput);
if (keyInput) keyInput.oninput = () => keyInput.setCustomValidity("");
if (trafficBudget) trafficBudget.onchange = trafficControls;
$("#encounter").onchange = trafficControls;
$("#trafficForm").onsubmit = (e) => {
  e.preventDefault();
  const source = $("#trafficSource").value;
  if (hosted && !["sim", "off"].includes(source)) return;
  const key = !keyInput || keyInput.disabled ? "" : keyInput.value.trim();
  if ((keyInput?.required || key) && !/^[!-~]{1,2048}$/.test(key)) {
    keyInput.setCustomValidity(
      "Paste the API key alone, without spaces or a Bearer prefix.",
    );
    keyInput.reportValidity();
    return;
  }
  clearKeyInput();
  $("#trafficDialog").close();
  useTraffic(
    source,
    $("#encounter").value,
    key,
    Number(trafficBudget?.value ?? 1),
  );
  if (traffic.installed) {
    if (traffic.source === "sim") running = false;
    show("TRAFFIC");
    getTraffic(true);
  } else show("MAP");
};
function disconnectProvider() {
  clearKeyInput();
  if (!traffic.provider) return;
  const onTraffic = ["TRAFFIC", "ADSB"].includes(page);
  useTraffic("off", "crossing");
  if (onTraffic) show("MAP");
  else draw();
}
$("#trafficDisconnect").onclick = disconnectProvider;
window.addEventListener("pagehide", disconnectProvider);
$("#trafficAgain").onclick = () => {
  if (traffic.needsKey) {
    $("#traffic").click();
    return;
  }
  if (traffic.live) {
    getTraffic(true);
    return;
  }
  traffic.clear();
  traffic.seed(ownship());
  running = false;
  draw();
};
function updateTrafficStrip() {
  const status = traffic.status;
  const live = traffic.live;
  const note = traffic.offline
    ? "Receiver failure"
    : traffic.noAlerts
      ? "Alerting unavailable"
      : traffic.noAltitude
        ? "Altitude invalid"
        : traffic.invalid
          ? "Unavailable"
          : traffic.testing
            ? "Self-test"
            : !traffic.operating
              ? "Standby"
              : live
                ? traffic.feedNote
                : running
                  ? "Running"
                  : "Press Run to fly";
  const quota = traffic.snapshot?.remaining;
  const wait = Math.max(0, Math.ceil((traffic.next - Date.now()) / 1000));
  const visible = traffic.inView.filter(
    (t) => t.distance <= traffic.range[1],
  ).length;
  const count =
    page !== "TRAFFIC"
      ? traffic.inView.length + " in filter"
      : visible +
        " within " +
        traffic.range[1] +
        " NM" +
        (traffic.inView.length > visible
          ? " · " +
            (traffic.inView.length - visible) +
            " farther out" +
            (!visible ? " · RNG to zoom out" : "")
          : "");
  $("#trafficName").textContent = live
    ? (traffic.provider?.name || "Live ADS-B") + " · delayed · " + note
    : "Simulated · " + exercises[traffic.exercise];
  $("#trafficInfo").textContent = live
    ? (status === "ADS INC"
        ? count + " · "
        : !traffic.snapshot && wait
          ? "Retry in " + wait + "s · "
          : "") +
      (quota != null ? quota + " requests left · " : "") +
      "No conflict alerts" +
      (!running ? " · Paused" : "")
    : note + " · " + count + (flying() ? " · Approach pop-ups inhibited" : "");
  if (traffic.provider) {
    const mode = traffic.needsKey
      ? "Enter a valid key"
      : traffic.automatic
        ? traffic.budget - traffic.calls + " auto requests left"
        : traffic.autoStopped && traffic.budget > 1
          ? "Auto updates stopped"
          : traffic.budget > 1 && traffic.calls >= traffic.budget
            ? "Limit reached · manual refresh"
            : "Manual refresh";
    const coverage = traffic.snapshot
      ? traffic.snapshot.range +
        " NM search" +
        (traffic.snapshot.partial ? " · Limited results" : "") +
        " · "
      : "";
    $("#trafficInfo").textContent =
      coverage +
      (status === "ADS INC" ? count + " · " : "") +
      mode +
      (!running && traffic.automatic ? " · Paused" : "") +
      " · No conflict alerts";
  }
  const again = $("#trafficAgain");
  if (traffic.needsKey) {
    again.disabled = false;
    again.textContent = "Edit key";
    return;
  }
  again.disabled =
    !power ||
    !traffic.operating ||
    traffic.invalid ||
    (live && (!!traffic.request || wait > 0));
  again.textContent = live
    ? traffic.request
      ? "Connecting…"
      : wait
        ? "Refresh in " + wait + "s"
        : traffic.provider
          ? "Fetch once"
          : "Refresh"
    : "Restart encounter";
}
setInterval(() => {
  if (traffic.testing || traffic.testUntil) {
    if (!traffic.testing) traffic.testUntil = 0;
    draw();
    return;
  }
  if (!traffic.live || document.hidden) return;
  if (
    running &&
    traffic.automatic &&
    traffic.operating &&
    !traffic.request &&
    Date.now() >= traffic.next
  )
    getTraffic();
  else draw();
}, 1000);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && traffic.live) {
    draw();
    if (running) getTraffic();
  }
});
function statusPage(L, B) {
  const status = traffic.status,
    caption =
      traffic.provider?.name ||
      (traffic.live ? "adsb.lol   •   ODbL" : "TRNG   •   SIM");
  const fault = traffic.offline
    ? "TRAFFIC FAILED"
    : traffic.noAlerts
      ? "NO ALERTING"
      : traffic.noAltitude
        ? "ALT INVALID"
        : equipment.has("transmit")
          ? "TX FAILED"
          : equipment.has("position")
            ? "NO POSITION"
            : equipment.has("trafficService")
              ? "SERVICE REQD"
              : "";
  const rows = [
    ["RECEIVER", status],
    ["SOURCE", caption],
    ["PALT RPT", traffic.reporting ? "ON" : "OFF"],
    ["ANON MODE", traffic.anonymous ? "ARMED" : "OFF"],
    [
      "OUTPUT",
      equipment.has("transmit")
        ? "TX FAILED"
        : equipment.has("position")
          ? "NO POSITION"
          : "SIM ONLY",
    ],
    [
      "STATUS",
      fault ||
        (traffic.invalid
          ? "POSITION INVALID"
          : traffic.live && traffic.operating
            ? traffic.feedNote.toUpperCase()
            : "NO FAULTS"),
    ],
  ];
  text("ADS-B STATUS", (L + 640) / 2, 22, 23, white, "center");
  box(L + 4, 45, 632 - L, B - 49, black);
  rows.forEach(([label, value], i) => {
    const y = 47 + ((B - 52) * (i + 0.5)) / rows.length;
    text(label, L + 18, y, 20, cyan);
    text(
      value,
      619,
      y,
      22,
      i === 5 && (fault || traffic.invalid || traffic.error) ? yellow : green,
      "right",
      255,
    );
  });
  canvas.ariaLabel += "  " + rows.flat().join(" ");
}

const memberGroup = () => receiverGroup(page);
const mainGroup = () => groups.includes(memberGroup());
const positions = {};
let mic = "Idle",
  micTimer,
  terrainFailed = false,
  coldStart = false,
  skyTimer,
  searchingSky = false;
function stopTransmit() {
  clearTimeout(micTimer);
  mic = "Idle";
}
function simulateMic() {
  ui.close();
  if (failedRadios[0]) return announce("COM has failed");
  if (mic !== "Idle") {
    stopTransmit();
    return;
  }
  mic = "TX";
  // This is an annunciator exercise. No microphone or transmitter is accessed.
  micTimer = setTimeout(() => {
    if (!power || mic !== "TX") return;
    mic = "Stuck";
    announce("COM push-to-talk key stuck");
    draw();
  }, 35000);
}
let messageResume,
  acquiring = false,
  fixTimer;
let lastMain = "MAP",
  mapPointer = [0, 0],
  pointerFix = null;
let squelch = true,
  levels = [6, 6],
  volTimer,
  volumeLabel = "",
  radioTimer;
let fieldMode = false,
  fieldList = false,
  fieldChoice = 0;
const defaults = {
  small: [0, 1, 2, 3, 4, 5],
  big: [1, 0, 3, 5],
  map: [6, 1, 0, 3],
};
const fields = structuredClone(defaults),
  sidebar = [false, true];
const fieldKey = () => (page === "MAP" ? "map" : compact ? "small" : "big");

function safeField(points) {
  const value = gridAltitude(procedures?.mora, points, vector, advance);
  return value == null ? "---" : altText(value);
}
function remainingGrid() {
  if (
    stopAtGap ||
    routeInfo()?.gaps.size ||
    maneuver ||
    activeArc() ||
    parallel ||
    customHold ||
    phase === "HOLD"
  )
    return "---";
  const points = flying()
    ? legs.slice(index).map(point)
    : plan.slice(index).map(routePoint);
  return safeField([pos, ...points]);
}
const options = [
  "DIS  Distance",
  "DTK  Desired Track",
  "BRG  Bearing",
  "GS   Ground Speed",
  "TRK  Track",
  "ETE  Est Time Enr",
  "WPT  Active Wpt",
  "ALT  GPS Altitude",
  "XTK  Cross Track",
  "TKE  Track Error",
  "VSR  Vertical Speed Req",
  "MSA  Minimum Safe Alt",
  "ESA  Enroute Safe Alt",
];
const centerAirport = () =>
  chosenAirport ||
  approach?.airport ||
  [...plan].reverse().find((k) => facilities[k]) ||
  nearest()[0][0];
let lookup = {},
  searching = false,
  lookupError = "",
  runwayZoom = 5,
  navcom = "",
  subpage = "",
  priorPick = 0,
  pick = 0;
let vnav = {
  alt: 1500,
  above: false,
  offset: 0,
  after: false,
  reference: null,
  rate: 400,
};
// VNAV targets are stored in feet, NM, and feet per minute. Dialed
// values are digit strings in the currently selected display units.
function profileNumber(index) {
  const metres = prefs.altitude !== "Feet",
    seconds = prefs.altitude === "Metres / sec";
  return {
    0: {
      key: "alt",
      digits: 5,
      min: 0,
      max: 30000,
      scale: metres ? 0.3048 : 1,
    },
    2: {
      key: "offset",
      digits: 4,
      min: 0,
      max: 200,
      scale: distanceRatio() * 10,
      decimal: true,
    },
    5: {
      key: "rate",
      digits: 4,
      min: 50,
      max: 5000,
      scale: seconds ? 0.3048 / 6 : metres ? 0.3048 : 1,
      decimal: seconds,
    },
  }[index];
}
let profileDraft = null,
  descentLock = null;
function resetDescent() {
  descentLock = null;
  vnavMessage = "";
}
function verticalProfile() {
  const refIndex = plan.indexOf(vnav.reference, index);
  const last = refIndex < index ? plan.length - 1 : refIndex;
  const dest = plan[last],
    airport = pts.get(dest)?.[2] === "APT";
  const agl = airport && vnav.above;
  const after = last < plan.length - 1 && vnav.after;
  const offset = vnav.offset * (after ? 1 : -1);
  const distance = routeData(last).distance + offset;
  const drop = altitude - vnav.alt - (agl ? +pts.get(dest)[4] : 0);
  const minutes = (distance * 60) / speed;
  const inhibited =
    speed < 35 ||
    dest === "PPOS" ||
    gpsLost() ||
    !gps ||
    obs ||
    ["SUSP", "VTF", "MA", "HOLD", "END"].includes(phase) ||
    (isFinal() && index > legs.findIndex((l) => l.role === "F"));
  const vsr = minutes > 0 && drop > 0 ? Math.round(-drop / minutes) : NaN;
  // One minute before descent the indicated angle freezes. Retain the
  // slope in feet per NM even when the pilot changes groundspeed.
  const locked = descentLock?.plan === plan && descentLock.dest === dest;
  const slope = locked ? descentLock.slope : (vnav.rate * 60) / speed;
  const start = ((distance - drop / slope) * 3600) / speed;
  const display =
    inhibited || !Number.isFinite(vsr) || vsr < -6000 ? "---" : String(vsr);
  return {
    last,
    dest,
    airport,
    agl,
    after,
    display,
    slope,
    lockDue: !inhibited && drop > 0 && minutes > 0 && start <= 60,
    nearAltitude: !inhibited && drop > 0 && drop <= 500 && minutes > 0,
    timer: inhibited
      ? "INHIBITED"
      : drop <= 0 || minutes <= 0
        ? "---"
        : start <= 0
          ? "NOW"
          : duration(start),
  };
}
function editProfile(inner, step) {
  const profile = verticalProfile();
  const spec = profileNumber(sel);
  if (!inner && !profileDraft) {
    sel = boundedIndex(sel + step, 6);
    return;
  }
  if (spec) {
    const draft = (profileDraft ??= {
      value: String(Math.round(vnav[spec.key] * spec.scale)).padStart(
        spec.digits,
        "0",
      ),
      caret: 0,
    });
    draft.error = "";
    if (!inner) draft.caret = mod(draft.caret + step, spec.digits);
    else {
      const i = draft.caret;
      draft.value =
        draft.value.slice(0, i) +
        mod(Number(draft.value[i]) + step, 10) +
        draft.value.slice(i + 1);
    }
    return;
  }
  resetDescent();
  switch (sel) {
    case 1:
      if (profile.airport) vnav.above = !vnav.above;
      break;
    case 3:
      if (profile.last !== plan.length - 1) vnav.after = !vnav.after;
      break;
    case 4:
      vnav.reference =
        plan[
          index + boundedIndex(profile.last - index + step, plan.length - index)
        ];
      if (vnav.reference === plan.at(-1)) vnav.after = false;
      if (pts.get(vnav.reference)?.[2] !== "APT") vnav.above = false;
      break;
  }
}
function acceptProfileField() {
  if (profileDraft) {
    const { min, max, key, scale, decimal } = profileNumber(sel);
    const value = Number(profileDraft.value);
    const low = Math.ceil(min * scale),
      high = Math.floor(max * scale);
    if (value < low || value > high) {
      const factor = decimal ? 10 : 1;
      profileDraft.error = "ENTER " + low / factor + " TO " + high / factor;
      return;
    }
    if (value !== Math.round(vnav[key] * scale)) vnav[key] = value / scale;
    profileDraft = null;
    resetDescent();
  }
  sel = mod(sel + 1, 6);
}

let terrainZoom = 4,
  hazard = null,
  terrainPopup = false,
  repaintTerrain = 0;
const relief = new TerrainStore(terrainIndex, () => {
  if (page === "TERRAIN" && !repaintTerrain) {
    repaintTerrain = requestAnimationFrame(() => {
      repaintTerrain = 0;
      if (page === "TERRAIN") draw();
    });
  }
});
// The initial import and scheduled refresh can finish while the panel is open.
async function syncTerrainIndex() {
  if (hosted) return;
  const index = await json("terrain/index").catch(() => null);
  if (!index) return;
  relief.refresh(index);
  if ($("#details").open) terrainDetails();
  if (page === "TERRAIN") draw();
}
if (!hosted) setInterval(syncTerrainIndex, 60000);
function changeRange(d) {
  if (page === "RUNWAY") {
    runwayZoom = clamp(runwayZoom + d, 0, runwayScales.length - 1);
    return;
  }
  if (page === "TRAFFIC") {
    traffic.zoom = clamp(traffic.zoom + d, 0, rings.length - 1);
    return;
  }
  if (page === "TERRAIN")
    terrainZoom = clamp(terrainZoom + d, 0, terrainRanges.length - 1);
  else if (!compact && page === "NAV") navZoom = clamp(navZoom + d, 9, 17);
  else if (page === "MAP") zoom = clamp(zoom + d, 0, ranges.length - 1);
}
function terrainRoute() {
  const result = [];
  let previous = origin;
  for (let i = index; i < Math.min(plan.length, index + 25); i++) {
    const to = flying() ? point(legs[i]) : routePoint(plan[i]);
    const gap = i === index ? stopAtGap : routeParts.get(plan)?.gaps.has(i);
    if (to) result.push({ id: plan[i], from: gap ? null : previous, to });
    previous = to;
  }
  return result;
}
function drawTerrain(L, B) {
  if (
    rightSlot !== "Terrain" ||
    terrainUnavailable() ||
    gpsLost() ||
    acquiring
  ) {
    box(L, 0, 640 - L, B, black);
    text(
      terrainUnavailable() ? "TERRAIN FAILED" : "TERRAIN NOT AVAILABLE",
      (640 + L) / 2,
      B / 2,
      24,
      yellow,
      "center",
    );
    canvas.ariaLabel += terrainUnavailable()
      ? "  Terrain failed"
      : "  Terrain unavailable";
    return;
  }
  const nm = terrainRanges[terrainZoom],
    sector = prefs.terrainView === "120";
  const view = viewport(pos, track, nm, sector, L, B);
  const terrainStatus = renderTerrain({
    c,
    db: relief,
    view,
    track,
    nm,
    alt: altitude,
    metric: prefs.altitude !== "Feet",
    route: terrainRoute(),
    navaids: prefs.terrainAviation === "On" ? symbols : null,
    obstacles: equipment.has("obstacles") ? null : obstacles,
    pos,
    hazard,
    inhibited: prefs.terrain === "Inhibited",
    ink: { text, box, circle, line, cyan, white, black, green, yellow },
  });
  if (equipment.has("proximity")) {
    box(L + 2, 31, 163, 24, black);
    text("PROXIMITY", L + 5, 43, 18, yellow);
  }
  if (equipment.has("airportTerrain"))
    canvas.ariaLabel += " Airport terrain unavailable";
  const source = relief.source(pos);
  canvas.ariaLabel +=
    "  " +
    terrainStatus +
    " " +
    source +
    " " +
    nm +
    " NM " +
    (sector ? 120 : 360) +
    "° TRK " +
    deg(track) +
    " Aviation " +
    prefs.terrainAviation;
}
function toggleTerrainAviation() {
  prefs.terrainAviation = prefs.terrainAviation === "On" ? "Off" : "On";
  persist();
}
function resetHazard() {
  hazard = null;
  terrainPopup = false;
}
function checkTerrain() {
  if (
    rightSlot !== "Terrain" ||
    terrainUnavailable() ||
    equipment.has("proximity") ||
    acquiring ||
    gpsLost() ||
    !power ||
    prefs.terrain === "Inhibited" ||
    phase === "END"
  ) {
    resetHazard();
    return;
  }
  relief.prepare(pos, speed / 60 + 0.5);
  const mode =
    phase === "SUSP" || (isFinal() && guidance()?.aligned)
      ? "approach"
      : phase === "MA" || routeInfo()?.roles.get(index) === "DP"
        ? "departure"
        : automaticScale() < 2
          ? "terminal"
          : "enroute";
  const runway =
    mode === "approach" && !equipment.has("airportTerrain")
      ? approach?.threshold
      : null;
  const previous = hazard;
  hazard = lookAhead({
    pos,
    track,
    altitude,
    speed,
    vs,
    mode,
    runway,
    inbound: !!runway && !!guidance()?.aligned && !goAround,
    obstacles: equipment.has("obstacles") ? null : obstacles,
    grid: relief,
    advance,
    vector,
  });
  if (!hazard) {
    terrainPopup = false;
    return;
  }
  if (
    previous?.type === hazard.type &&
    previous.caption === hazard.caption &&
    (!hazard.warning || previous.warning)
  )
    return;
  if (hazard.warning) {
    const distance = vector(pos, hazard.location)[0];
    const i = terrainRanges.findIndex((r) => r >= distance * 1.3);
    if (i >= 0) terrainZoom = Math.min(terrainZoom, i);
  }
  announce(
    (hazard.warning ? "WARNING • " : "CAUTION • ") +
      terrainCaption() +
      " • SIM",
  );
  terrainPopup = page !== "TERRAIN";
}
function terrainCaption() {
  return (
    hazard.caption || hazard.type + (hazard.warning ? " AHEAD" : " ADVISORY")
  );
}
const flashTerrain = () =>
  hazard?.warning && !steady.matches && Math.floor(performance.now() / 500) % 2;
function drawTerrainPopup() {
  const center = compact ? 395 : 385,
    top = (canvas.height - 155) / 2;
  const caption = terrainCaption();
  const color = hazard.warning ? "#ff3732" : yellow;
  box(center - 202, top - 2, 404, 134, white);
  box(center - 200, top, 400, 130, blue);
  text("TERRAIN ALERT  •  SIM", center, top + 20, 20, cyan, "center");
  const blink = flashTerrain();
  box(center - 195, top + 38, 390, 40, blink ? black : color);
  text(caption, center, top + 59, 27, blink ? color : black, "center");
  text("ENT  •  Terrain page", center, top + 93, 18, white, "center");
  text("CLR  •  Previous page", center, top + 115, 18, white, "center");
  canvas.ariaLabel += "  Alert " + caption;
}
function terrainAnnunciation(L, B, row) {
  let label = "",
    color = white;
  if (terrainUnavailable()) label = "TER FAIL";
  else if (prefs.terrain === "Inhibited") label = "TER INHB";
  else if (
    gpsLost() ||
    (!relief.index.base && !relief.index.details[tileName(pos)])
  )
    label = "TER N/A";
  else if (hazard) {
    label = hazard.type;
    color = hazard.warning ? "#ff3732" : yellow;
  }
  if (!label) return false;
  const blink = flashTerrain();
  box(1, B - 3 * row + 2, L - 4, row - 3, blink ? black : color);
  text(
    label,
    L / 2,
    B - row * 2.5,
    19,
    blink ? color : black,
    "center",
    L - 10,
  );
  return true;
}
let downloadCode = "",
  busy = false;
function terrainDetails() {
  const select = $("#terrainArea"),
    code = select.value || tileName(pos),
    date = relief.index.details[code];
  const available = select.selectedOptions[0]?.dataset.coverage === "yes";
  select.disabled = busy;
  $("#terrainBase").textContent = relief.index.base
    ? "GMTED2010 • 30 arc-sec maximum grid" + (hosted ? " • web" : " • offline")
    : "GMTED2010 unavailable";
  $("#terrainDetail").textContent =
    code.toUpperCase() +
    " • " +
    (date
      ? "3DEP • 3 arc-sec grid downloaded " + date
      : hosted
        ? "Base grid only"
        : available
          ? "Detail available to request"
          : "Outside the detail download area");
  const btn = $("#terrainInstall");
  if (!busy) {
    downloadCode = code;
    btn.hidden = hosted || !!date || !available;
    btn.textContent = "Download " + code.toUpperCase() + " detail";
  }
  $("#terrainCount").textContent =
    Object.keys(relief.index.details).length + " detailed grids stored";
}
function gridChoices() {
  const select = $("#terrainArea"),
    rows = new Map();
  function area(p, label) {
    if (!p) return;
    const code = tileName(p);
    if (rows.has(code)) return;
    const option = new Option(label + "  ·  " + code.toUpperCase(), code);
    option.dataset.coverage = allowsDetail(p) ? "yes" : "no";
    rows.set(code, option);
  }
  area(pos, "Aircraft");
  for (const id of enroute()) area(pts.get(id), "Flight plan " + id);
  for (const [name, dy, dx] of [
    ["North", 1, 0],
    ["Northeast", 1, 1],
    ["East", 0, 1],
    ["Southeast", -1, 1],
    ["South", -1, 0],
    ["Southwest", -1, -1],
    ["West", 0, -1],
    ["Northwest", 1, -1],
  ])
    area([pos[0] + dy, mod(pos[1] + dx + 180, 360) - 180], name);
  select.replaceChildren(...rows.values());
}
$("#terrainArea").onchange = () => {
  $("#terrainResult").textContent = "";
  terrainDetails();
};
$("#data").onclick = async () => {
  if (!busy) gridChoices();
  if (!busy) $("#terrainResult").textContent = "";
  terrainDetails();
  $("#details").showModal();
  await syncTerrainIndex();
};
$("#terrainInstall").onclick = async () => {
  if (hosted || busy || !downloadCode) return;
  const code = downloadCode;
  busy = true;
  $("#terrainInstall").disabled = true;
  $("#terrainArea").disabled = true;
  $("#terrainResult").textContent =
    "Downloading " + code.toUpperCase() + " from USGS…";
  try {
    const r = await fetch("/terrain/detail/" + code, {
      method: "POST",
      headers: { "X-Trainer-Action": "install-terrain" },
    });
    if (!r.ok) throw Error("USGS grid unavailable");
    relief.refresh(await r.json());
    relief.prepare(pos, 5);
    $("#terrainResult").textContent =
      code.toUpperCase() +
      " installed. The Terrain page will use the new grid.";
  } catch {
    $("#terrainResult").textContent =
      "Detail unavailable. Existing terrain is unchanged.";
  } finally {
    busy = false;
    $("#terrainInstall").disabled = false;
    terrainDetails();
    draw();
  }
};
const wptType = () =>
  ({ VOR: "NAV", NDB: "NDB", INT: "FIX", USER: "USER" })[page] || "APT";
const wayptID = () => lookup[wptType()] || "";
const wptRecord = (key) =>
  page === "NDB" ? db.facilities?.ndb?.[key] : pts.get(key);
const wptPages = {
  NAV: "VOR",
  NDB: "NDB",
  FIX: "INT",
  APT: "WPT",
  USER: "USER",
};
const airportChoices = () => {
  const choices = [
    ...new Set(
      [...(base?.plan || plan), approach?.airport].filter((k) => facilities[k]),
    ),
  ];
  return choices.length ? choices : [nearest()[0][0]];
};
const aptRows = (id) => {
  const a = facilities[id];
  if (!a) return [];
  const locs = (procedures?.airports[id] || [])
    .filter((p) => channelOf(p)?.frequency)
    .map((p) => [labelProc(p), channelOf(p).frequency]);
  return [...a.radio, ...locs];
};
let remoteChannel = 0,
  frequencyInfo = false;
function changeFrequencyRow(id, step) {
  const rows = aptRows(id);
  const stops = [...(returnNearest ? [-1] : []), 0];
  for (const [i, r] of rows.entries()) {
    if (r[2]?.length) stops.push(i + 1.5);
    stops.push(i + 1);
  }
  const value =
    stops[
      boundedIndex(
        stops.indexOf(sel + (frequencyInfo ? 0.5 : 0)) + step,
        stops.length,
      )
    ];
  frequencyInfo = !Number.isInteger(value);
  sel = Math.floor(value);
}
function selectFrequency(row) {
  if (!row) return;
  const [name, f, notes] = row;
  if (frequencyInfo && notes?.length) {
    ui.open("Frequency Information", [
      action("Done?", () => ui.back()),
      { ...info(name, displayFreq(f)), disabled: true },
      ...notes.map((note) => info(note, "")),
    ]);
  } else tune(f);
}
let freqFocus = false,
  returnNearest;
const airspaceKey = (type) =>
  type.startsWith("S") && !["SR", "SMOA"].includes(type) ? "Other" : type;
function airspaceList() {
  return nearby("AIRSPACE", pos)
    .filter((r) => r.bounds)
    .map((r) =>
      airspaceStatus(
        r,
        pos,
        track,
        speed,
        altitude,
        prefs.buffer,
        relief.sample(...(r.within ? pos : r.p)),
      ),
    )
    .filter((r) => r.priority < 4)
    .sort(
      (a, b) =>
        a.priority - b.priority ||
        (a.minutes ?? Infinity) - (b.minutes ?? Infinity) ||
        a.d - b.d,
    )
    .slice(0, 9);
}
const nearestRows = () =>
  page === "AIRSPACE"
    ? airspaceList()
    : nearby(page, pos, prefs.runway, prefs.surface).slice(
        0,
        ["CENTER", "FSS"].includes(page) ? 5 : 25,
      );
function nearFrequency(row) {
  if (!row) return;
  if (page === "N_VOR") return Math.round(Number(row.p[4]) * 1000);
  if (page === "NRST") return airportRadio(facilities[row.id])[1];
  if (["CENTER", "FSS"].includes(page))
    return row.p[6]?.[remoteChannel]?.[0] ?? row.p[4];
}
function returnToNrst() {
  const target = returnNearest;
  show(target.page);
  cursor = true;
  const list = nearestRows(),
    same = list.findIndex((row) => row.id === target.id);
  sel = same >= 0 ? same : clamp(target.sel, 0, Math.max(0, list.length - 1));
  draw();
}
function wptRows() {
  const k = wayptID(),
    a = facilities[k];
  switch (page) {
    case "RUNWAY":
      return a?.runways || [];
    case "FREQUENCY":
      return aptRows(k);
    case "APT_APR":
      return procedures?.airports[k] || [];
    case "ARRIVAL":
      return Object.keys(procedures?.terminal?.[k]?.arrival || {});
    case "DEPARTURE":
      return Object.keys(procedures?.terminal?.[k]?.departure || {});
    default:
      return [];
  }
}
// WPT selections are previews. Only a page-menu load changes the active flight plan.
const procedurePages = ["APT_APR", "ARRIVAL", "DEPARTURE"];
const procedurePicks = new Map();
const procedurePage = () => procedurePages.includes(page);
function procedureFields() {
  const id = wayptID();
  const kind = page.toLowerCase();
  const names = wptRows();
  if (!names.length) return [];
  const key = page + "/" + id;
  let state = procedurePicks.get(key);
  if (!state) {
    state = {};
    procedurePicks.set(key, state);
  }
  const field = (key, title, items) => {
    if (!items.includes(state[key])) state[key] = items[0];
    return {
      key,
      title,
      items,
      selected: items.indexOf(state[key]),
      value: state[key],
      state,
    };
  };
  if (page === "APT_APR") {
    const first = field("name", "Approach", names.map(labelProc));
    const item = names[first.selected];
    return [
      first,
      field("transition", "Trans", [
        "VECTORS",
        ...Object.keys(item.transitions),
      ]),
    ];
  }
  const first = field("name", kind.toUpperCase(), names);
  const data = procedures.terminal[id][kind][first.value];
  const routes = Object.keys(data.transition || {}),
    runways = Object.keys(data.runway || {});
  const trans = field("transition", "Trans", routes.length ? routes : ["NONE"]);
  const rw = field("rw", "Runway", runways.length ? runways : ["ALL"]);
  return page === "ARRIVAL" ? [first, trans, rw] : [first, rw, trans];
}
function procedurePreview() {
  const fields = procedureFields();
  if (!fields.length) return null;
  const { name, transition, rw } = fields[0].state;
  const airport = wayptID();
  if (page === "APT_APR")
    return { ...wptRows()[fields[0].selected], airport, transition };
  const kind = page.toLowerCase();
  return {
    ...terminalPath(
      branches(procedures.terminal[airport][kind], name, kind, rw, transition),
      pts,
    ),
    airport,
    name,
    transition,
    rw,
  };
}
function selectApproachChannel() {
  ui.close();
  const airport = wayptID();
  const choices = wptRows().filter((proc) => proc.waas);
  const form = { channel: "" };
  const matches = (v) => choices.filter((proc) => proc.waas.channel === v);
  const accept = (proc) => {
    ui.close();
    procedurePicks.set("APT_APR/" + airport, { name: labelProc(proc) });
    cursor = true;
    sel = 2;
    pickProcedureField();
  };
  const field = entry(
    "CHANNEL",
    form,
    "channel",
    5,
    (v) =>
      !/^\d{5}$/.test(v)
        ? "ENTER FIVE DIGITS"
        : !matches(v).length
          ? "CHANNEL NOT FOUND"
          : null,
    "0123456789",
  );
  field.accepted = () => {
    const options = matches(form.channel);
    if (options.length === 1) return accept(options[0]);
    ui.menu(
      "Select Approach",
      options.map((proc) =>
        action(proc.waas.ident + " " + labelProc(proc), () => accept(proc)),
      ),
    );
  };
  const preview = () => matches(ui.active.draft?.value || form.channel)[0];
  const detail = (label) => ({ label, disabled: true });
  ui.menu("Approach", [
    field,
    detail(
      () =>
        ui.active.error || airport + "   " + (preview()?.waas.ident || "____"),
    ),
    detail(() => (preview() ? labelProc(preview()) : "_____")),
    detail("PRESS ENT TO ACCEPT"),
  ]);
}
function pickProcedureField() {
  const fields = procedureFields(),
    field = fields[sel - 1];
  if (!field) return;
  ui.menu(
    field.title,
    field.items.map((value) =>
      action(value, () => {
        ui.back();
        if (field.key === "name" && value !== field.value) {
          delete field.state.transition;
          delete field.state.rw;
        }
        field.state[field.key] = value;
        if (sel < fields.length) sel++;
        resetBlink();
      }),
    ),
    { sel: field.selected },
  );
}
function reviewProcedure(kind) {
  const data = kind === "approach" ? approach : routeInfo()?.[kind];
  if (!data) return;
  const target = kind === "approach" ? "APT_APR" : kind.toUpperCase();
  procedurePicks.set(target + "/" + data.airport, {
    name: kind === "approach" ? labelProc(data) : data.name,
    transition: data.transition,
    rw: data.rw,
  });
  lookup.APT = data.airport;
  const row = sel;
  show(target);
  reviewReturn = () => returnToPlan(row);
}
let reviewReturn;
function openWpt(k, type = pts.get(k)?.[2]) {
  if (wptPages[type]) {
    lookup[type] = k;
    show(wptPages[type]);
  }
}
function preparePage() {
  const group = memberGroup();
  if (mainGroup()) {
    positions[group] = page;
    lastMain = page;
  }
  if (group === "WPT" && !wayptID()) {
    const kind = wptType();
    lookup[kind] =
      kind === "APT"
        ? centerAirport()
        : nearby(
            { NAV: "N_VOR", NDB: "N_NDB", USER: "N_USER", FIX: "N_INT" }[kind],
            pos,
          )[0]?.id;
  }
  if (page === "RUNWAY" && pts.has(wayptID()))
    runwayZoom = defaultRunwayScale(wptRows(), pts.get(wayptID()));
  if (page === "NAVCOM" && !airportChoices().includes(navcom))
    navcom = airportChoices().at(-1);
  subpage = "";
  pick = 0;
  searching = fieldMode = fieldList = false;
  lookupError = "";
  mapPointer = [0, 0];
  pointerFix = null;
  remoteChannel = 0;
  frequencyInfo = false;
  freqFocus = false;
  returnNearest = null;
}
function pageTurn(inner, step) {
  const group = memberGroup(),
    list = trafficPages()[group];
  if (!list) return;
  if (inner) {
    const source = returnNearest,
      fromReview = reviewReturn;
    const next = list[boundedIndex(list.indexOf(page) + step, list.length)];
    if (next === page) return false;
    const retain =
      source &&
      group === "WPT" &&
      list.indexOf(next) < 6 &&
      wptType() === "APT";
    show(next);
    if (retain) returnNearest = source;
    if (group === "WPT") reviewReturn = fromReview;
  } else if (mainGroup()) {
    const next =
      groups[boundedIndex(groups.indexOf(group) + step, groups.length)];
    if (next === group) return false;
    show(positions[next] || next);
  }
}
function tune(f) {
  if (!f) return;
  const i = f < 118000 ? 1 : 0;
  if (radioUnavailable(i)) return;
  freq[i][1] = f;
  radio = i;
  radioActivity();
}
function radioActivity() {
  clearTimeout(radioTimer);
  if (radio)
    radioTimer = setTimeout(() => {
      radio = 0;
      draw();
    }, 30000);
}
function volume(i, step) {
  if (!step) {
    if (!power) return;
    sound.enable();
    if (i) ident = !ident;
    else squelch = !squelch;
  } else {
    levels[i] = clamp(levels[i] + step, 0, 10);
    if (!i) {
      const prior = power;
      power = levels[0] > 0;
      if (!power) {
        equipment.reset();
        stopTransmit();
        clearTimeout(skyTimer);
        clearTimeout(fixTimer);
        running = false;
        boot = 0;
        ui.close();
      } else if (!prior) bootStart();
    }
    volumeLabel = (i ? "VLOC" : "COM") + " VOL " + levels[i];
    clearTimeout(volTimer);
    volTimer = setTimeout(() => {
      volumeLabel = "";
      draw();
    }, 1300);
  }
  draw();
}

function show(name) {
  profileDraft = null;
  reviewReturn = null;
  messageResume = null;
  fplField = -1;
  legDialog = null;
  ui.close();
  measure = null;
  panLocation = null;
  resetBlink();
  page = name;
  traffic.pending = false;
  if (name === "TERRAIN") terrainPopup = false;
  preparePage();
  sel =
    name === "PROC" && kingState === "Prompt"
      ? procItems().indexOf(enableOutputs)
      : 0;
  cursor = name === "TRANSFER";
  if (name === "MSG") unread = false;
  confirming = false;
  draw();
}
function reset() {
  restoreEquipment();
  lastFaf = courseRequest = steepLeg = null;
  failedRadios.fill(false);
  cdiDisabled = false;
  stuckKey = "";
  externalOBS = false;
  externalCourse = 0;
  windInput = null;
  gtnInstalled = gtnLink = false;
  gtnUsers = [];
  faultPRN = 0;
  clearTimeout(restartTimer);
  navCard = true;
  invalidNavCard = false;
  rightSlot = "Terrain";
  files = [];
  kingInstalled = advisoryLost = false;
  serviceOverride = integrityExercise = kingState = approachIntegrity = "";
  stopTransmit();
  baroConnected = true;
  detail = 0;
  terrainFailed = searchingSky = coldStart = false;
  clearTimeout(skyTimer);
  clearTimeout(fixTimer);
  acquiring = false;
  boot = 0;
  dr = null;
  airspaceWarning = "";
  resetHazard();
  terrainZoom = 4;
  reminders.length = 0;
  aux.reset();
  parallel = customHold = obsCourse = directCourse = measure = null;
  stopAtGap = arrivalKey = "";
  resetDescent();
  trackHistory = [];
  lastSample = 0;
  receiverState = "Normal";
  lookup = {};
  procedurePicks.clear();
  navcom = "";
  for (const g of groups) positions[g] = g;
  restore();
  directFromHere = false;
  unread = false;
  directLeg = null;
  chosenAirport = null;
  approach = null;
  draft = null;
  verticalAuto = true;
  vs = 0;
  altitude = 3000;
  zoom = navZoom = 14;
  savedRoute = null;
  plan = ["KARR", "KPWK", "KUGN"];
  index = 1;
  origin = pts.get(plan[0]);
  pos = advance(origin, course(), 8);
  track = leg()[1];
  selectedHeading = track;
  headingPreselected = false;
  speed = 125;
  auto = gps = true;
  elapsed = 0;
  running = obs = arrived = false;
  notice = "No new messages";
  catalogWarnings();
  useTraffic("off", "crossing");
  relief.prepare(pos, 6);
  show("MAP");
}
function activate(i, from = pos) {
  if (dr && flying()) endProjection();
  parallel = customHold = obsCourse = null;
  stopAtGap = "";
  arrivalKey = "";
  steepLeg = null;
  index = i;
  directFromHere = from === pos;
  notice = "No new messages";
  origin = from;
  arrived = false;
  obs = false;
  if (auto) track = leg()[1];
  show("MAP");
}
function tick(dt) {
  if ((stopAtGap && auto) || (gpsLost() && gps && auto && !dr)) {
    running = false;
    return;
  }
  aux.tick(dt);
  if (!auto) {
    const error = mod(selectedHeading - track + 180, 360) - 180;
    track = mod(track + clamp(error, -3 * dt, 3 * dt), 360);
  }
  if (!flying() && !verticalAuto)
    altitude = clamp(altitude + (vs * dt) / 60, -1500, 30000);
  if (dr && flying()) {
    endProjection();
    running = false;
    return;
  }
  if (dr) {
    elapsed += dt;
    dr.actual = advance(dr.actual, track, (speed * dt) / 3600);
    pos = advance(pos, dr.track, (dr.speed * dt) / 3600);
    if (flying() || automaticScale() < 2) {
      endProjection();
      running = false;
      announce("No GPS Position");
    }
    return;
  }
  if (stopAtGap) {
    elapsed += dt;
    pos = advance(pos, track, (speed * dt) / 3600);
    return;
  }
  if (customHold?.path) {
    elapsed += dt;
    flyCircuit((speed * dt) / 3600);
    return;
  }
  if (phase === "SUSP") {
    // The receiver suspends sequencing at the MAP. Continuing the exercise
    // still moves the airplane, with FROM sensing on the extended course.
    elapsed += dt;
    if (auto) track = course();
    pos = advance(pos, track, (speed * dt) / 3600);
    altitude = clamp(altitude + (vs * dt) / 60, -1500, 30000);
    return;
  }
  if (phase === "END") {
    running = false;
    return;
  }
  if (phase === "MA" && !gps && auto) {
    running = false;
    notice = "Select GPS with CDI";
    return;
  }
  if (flying() && !manageFlight(dt)) return;
  elapsed += dt;
  if (maneuver) {
    maneuverTick((speed * dt) / 3600);
    if (auto && inHILPT()) updateHoldStage(maneuver.stages[maneuver.idx]);
    return;
  }
  if (phase === "HOLD") {
    holdTick((speed * dt) / 3600);
    return;
  }
  if (intercept && auto) {
    const [nm, b] = vector(pos, intercept);
    track = b;
    const step = (speed * dt) / 3600;
    if (step < nm) {
      pos = advance(pos, b, step);
      return;
    }
    pos = intercept;
    intercept = null;
    track = leg()[1];
    return;
  }
  if (parallel && index === plan.length - 1 && leg()[0] <= parallel.distance) {
    parallel = null;
    announce("PTK end • Rejoin course");
  }
  const [distance, bearing] = leg();
  if (auto) {
    const turn = phase === "MA" && activeLeg().turn;
    if (activeArc()) {
      track = arcTrack(activeArc(), pos, vector, speed, dt);
    } else if (turn) {
      const diff = mod(bearing - track + 180, 360) - 180;
      const sign = turn === "L" ? -1 : 1;
      const limit =
        Math.min(3, (9.80665 * Math.tan(25 * rad)) / (speed * 0.514444 * rad)) *
        dt;
      track =
        Math.abs(diff) <= limit ? bearing : mod(track + sign * limit, 360);
    } else if (parallel && distance > 0.35) {
      track = mod(
        course() +
          clamp(
            Math.atan2(
              deviation(),
              Math.min(distance * 0.5, Math.max(0.15, speed / 120)),
            ) / rad,
            -45,
            45,
          ),
        360,
      );
    } else if (obsCourse != null) {
      const correction =
        Math.atan2(deviation(), Math.max(0.4, speed / 50)) / rad;
      track = mod(obsCourse + clamp(correction, -45, 45), 360);
    } else track = bearing;
  }
  const step = (speed * dt) / 3600;
  if (
    intercept &&
    !auto &&
    ((!vectorsFrom && distance < 0.2) ||
      (Math.abs(deviation()) < 0.3 &&
        Math.abs(mod(track - course() + 180, 360) - 180) < 45 &&
        Math.abs(mod(bearing - course() + 180, 360) - 180) < 45))
  )
    intercept = null;
  pos = advance(pos, track, step);
  if (vectorSuspend()) return;
  const climbLeg = phase === "MA" && activeLeg().id === "CLIMB";
  if (climbLeg && (manualClimb || altitude < activeLeg().alt)) {
    // Keep the published climb course until the simulated aircraft reaches altitude.
    if (auto) track = approach.climb.course;
    const remaining =
      ((activeLeg().alt - altitude) * speed) / Math.max(600, vs) / 60;
    const [lat, lon] = advance(
      pos,
      approach.climb.course,
      manualClimb ? Math.max(remaining, 2) : remaining,
    );
    Object.assign(activeLeg(), { lat, lon });
    return;
  }
  const arc = activeArc();
  const arcEnd =
    arc && distance < 0.2 && !arcDistance(arc, pos, target(), vector);
  if (
    climbLeg ||
    arcEnd ||
    (auto && distance <= step) ||
    (!auto && leg()[0] < 0.2)
  ) {
    if (customHold) {
      pos = target();
      startCircuit(false);
      return;
    }
    if (isFinal() && activeLeg().reversal) {
      pos = target();
      startReversal(activeLeg());
      return;
    }
    if (flying() && index === plan.length - 1) {
      pos = target();
      if (phase === "MA") {
        beginHold();
        return;
      }
      mapService = approachAnnunciation();
      phase = "SUSP";
      obs = true;
      if (verticalAuto && !goAround) vs = 0;
      running = false;
      notice = "MAP • PRESS OBS FOR MISSED";
      return;
    }
    if (auto && !climbLeg) pos = target();
    if (!obs && index < plan.length - 1) {
      origin = climbLeg ? pos : parallel ? pts.get(plan[index]) : target();
      if (savedRoute?.plan === plan) savedRoute = null;
      index++;
      if (phase === "MA" && activeLeg().id === "CLIMB") {
        manualClimb = !hasBaro();
        if (auto) track = approach.climb.course;
      }
      obsCourse = null;
      arrivalKey = "";
      checkGap();
      directFromHere = false;
      if (auto && !(phase === "MA" && activeLeg().turn))
        track = activeArc() ? course() : leg()[1];
    } else if (auto) {
      pos = target();
      running = false;
      arrived = true;
      notice = obs ? "OBS • sequencing suspended" : "Arrived at " + plan[index];
    }
  }
}
const black = "#000000",
  white = "#fff",
  cyan = "#1cd1ec",
  green = "#10db85",
  pink = "#fa53a2",
  blue = "#3450a2",
  yellow = "#ffdf25";
const box = (x, y, w, h, color) => {
  c.fillStyle = color;
  c.fillRect(x, y, w, h);
};
function text(s, x, y, size = 20, color = white, align = "left", max = 640) {
  lcd.text(s, x, y, size, color, align, max);
}
function line(points, color, width = 2, fill = false) {
  c.beginPath();
  for (let [x, y] of points) c.lineTo(x, y);
  c.strokeStyle = c.fillStyle = color;
  c.lineWidth = width;
  fill ? c.fill() : c.stroke();
}
function circle(x, y, r, color) {
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.strokeStyle = color;
  c.lineWidth = 2;
  c.stroke();
}
const bounded = (ring) => {
  const xs = ring.map((p) => p[0]),
    ys = ring.map((p) => p[1]);
  return [
    Math.min(...xs),
    Math.min(...ys),
    Math.max(...xs),
    Math.max(...ys),
    ring,
  ];
};
const roadShapes = land.roads.map(([minor, ring, name]) => [
  minor,
  ...bounded(ring),
  name,
]);
const landShapes = (land.lines || []).map(([kind, name, ring]) => [
  kind,
  name,
  ...bounded(ring),
]);
let pointerFeature = "",
  windInput = null;
function windMenu() {
  const draft = windInput ? { ...windInput } : { from: 270, speed: 15 };
  ui.open(
    "Simulated air data",
    [
      number("WIND FROM", draft, "from", 0, 359, 1, "° T"),
      number("SPEED", draft, "speed", 0, 250, 1, " KT"),
      action("Connect?", () => {
        windInput = draft;
        ui.close();
      }),
      action("Disconnect?", () => {
        windInput = null;
        ui.close();
      }),
    ],
    { hint: "DISPLAY INPUT ONLY" },
  );
}
const shapes = [
  ...water.map((r) => ["lake", ...bounded(r)]),
  ...db.areas.map(([t, r]) => [t, ...bounded(r)]),
  ...(db.special?.areas || []).flatMap(([t, r, , holes]) =>
    [r, ...holes].map((edge) => [t, ...bounded(edge)]),
  ),
];
const airportLayers = new Map(
  Object.entries(facilities).map(([id, f]) => {
    const longest = Math.max(0, ...f.runways.map((r) => r[1]));
    return [
      id,
      longest > 8100
        ? "largeApt"
        : longest > 5000 || f.radio.some((r) => r[0] === "Tower")
          ? "mediumApt"
          : "smallApt",
    ];
  }),
);
const labelPixels = (key) =>
  ({ Small: 14, Medium: 17, Large: 20, None: 0 })[prefs[key + "Text"]] ?? 17;
function map(x, y, w, h, look = false, zoomIndex = zoom) {
  const scaleIndex = look ? navZoom : zoomIndex;
  const levelVisible = (key) =>
    prefs[key + "Limit"] !== "Off" &&
    ranges[scaleIndex] <= Number.parseFloat(prefs[key + "Limit"]);
  if (look) canvas.ariaLabel += " Look ahead " + rangeLabel(scaleIndex);
  if (gpsLost() && !dr) {
    box(x, y, w, h, black);
    text("No GPS Position", x + w / 2, y + h / 2, 27, yellow, "center");
    return;
  }
  c.save();
  c.beginPath();
  c.rect(x, y, w, h);
  c.clip();
  const mx = x + w / 2,
    my = y + h * (look ? 0.86 : 0.57),
    scale = (h * (look ? 0.73 : 1)) / ranges[scaleIndex],
    sy = scale * 60,
    sx = sy * Math.cos(pos[0] * rad);
  const basemap = scaleIndex > 1 && !equipment.has("basemap");
  const chartMode = sectional && !look,
    pan = page === "MAP" && cursor && !fieldMode;
  const px = pan ? mapPointer[0] * 17 : 0,
    py = pan ? -mapPointer[1] * 17 : 0;
  const ox = clamp(px, -w * 0.4, w * 0.4) - px,
    oy = clamp(py, -h * 0.34, h * 0.34) - py;
  const angle =
    rad *
    (look
      ? track
      : chartMode
        ? 0
        : prefs.orientation === "Track up"
          ? track
          : prefs.orientation === "DTK up"
            ? course()
            : 0);
  const project = ([lat, lon]) => {
    const dx = (lon - pos[1]) * sx,
      dy = (pos[0] - lat) * sy;
    return [
      mx + ox + dx * Math.cos(angle) + dy * Math.sin(angle),
      my + oy + dy * Math.cos(angle) - dx * Math.sin(angle),
    ];
  };
  const inspect = pan && (px || py) && !measure;
  let nearestLabel = 6;
  if (pan) pointerFeature = "";
  function identify(name, path) {
    if (!inspect || !name) return;
    const tx = mx + ox + px,
      ty = my + oy + py;
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1][0] - tx,
        b = path[i - 1][1] - ty,
        c = path[i][0] - tx - a,
        d = path[i][1] - ty - b;
      const f = clamp(-(a * c + b * d) / (c * c + d * d || 1), 0, 1);
      const dist = Math.hypot(a + c * f, b + d * f);
      if (dist < nearestLabel) {
        nearestLabel = dist;
        pointerFeature = name.toUpperCase();
      }
    }
  }
  box(x, y, w, h, black);
  if (chartMode) {
    text("Outside chart coverage", mx, y + 40, 21, yellow, "center");
    if (chart && image.naturalWidth) {
      let [west, south, east, north] = chart.bounds;
      c.drawImage(
        image,
        ...project([north, west]),
        (east - west) * sx,
        (north - south) * sy,
      );
    } else text("Chart unavailable", mx, my - 50, 20, yellow, "center");
  } else {
    for (const [type, a, b, d, e, ring] of shapes) {
      if (
        a > pos[1] + (w + Math.abs(ox)) / sx ||
        d < pos[1] - (w + Math.abs(ox)) / sx ||
        b > pos[0] + (Math.max(h, w) + Math.abs(oy)) / sy ||
        e < pos[0] - (Math.max(h, w) + Math.abs(oy)) / sy
      )
        continue;
      if (
        look ||
        (type === "lake"
          ? !basemap || prefs.land === "Off" || !levelVisible("water")
          : prefs["class" + airspaceKey(type)] === "Off" ||
            prefs.aviation === "Off" ||
            (detail >= 2 && type !== "SP" && (detail === 3 || type !== "SR")))
      )
        continue;
      c.setLineDash(
        type === "D" ? [6, 4] : type.startsWith("S") ? [9, 3, 2, 3] : [],
      );
      line(
        ring.map(([lon, lat]) => project([lat, lon])),
        {
          lake: "#002e88",
          B: "#3b8fff",
          C: "#ce55ff",
          D: "#5484ff",
          SP: "#ff7a71",
          SR: "#ff7a71",
          SMOA: "#cd75ff",
        }[type] || "#f5ae48",
        type === "D" ? 1.4 : 1.7,
        type === "lake",
      );
    }
    c.setLineDash([]);
    if (!look && levelVisible("grid") && detail === 0) {
      const step = 10 ** Math.floor(Math.log10(ranges[scaleIndex] / 60));
      const span = Math.min(
        30 * step,
        Math.hypot(w, h) / Math.max(0.1, Math.min(sx, sy)),
      );
      for (let axis = 0; axis < 2; axis++) {
        const v = pos[axis] + (axis ? -ox / sx : oy / sy);
        for (
          let g = Math.floor((v - span) / step) * step;
          g <= v + span;
          g += step
        ) {
          line(
            [-1, 1].map((sign) =>
              project(
                axis ? [pos[0] + sign * span, g] : [g, pos[1] + sign * span],
              ),
            ),
            "#293248",
            1,
          );
        }
      }
    }
    if (basemap && !look && prefs.land === "On") {
      for (const [kind, name, a, b, d, e, ring] of landShapes) {
        if (
          (detail && kind !== "lake" && kind !== "river") ||
          !levelVisible(kind === "lake" || kind === "river" ? "water" : kind) ||
          a > pos[1] + (w + h + Math.abs(ox)) / sx ||
          d < pos[1] - (w + h + Math.abs(ox)) / sx ||
          b > pos[0] + (w + h + Math.abs(oy)) / sy ||
          e < pos[0] - (w + h + Math.abs(oy)) / sy
        )
          continue;
        if (kind === "lake") {
          if (
            inspect &&
            !pointerFeature &&
            inside(ring, [
              pos[0] - (py * Math.cos(angle) + px * Math.sin(angle)) / sy,
              pos[1] + (px * Math.cos(angle) - py * Math.sin(angle)) / sx,
            ])
          )
            pointerFeature = name.toUpperCase();
          continue;
        }
        const path = ring.map(([lon, lat]) => project([lat, lon]));
        identify(name || (kind === "rail" ? "RAILROAD" : "STATE LINE"), path);
        c.setLineDash(
          kind === "state" ? [9, 4] : kind === "rail" ? [3, 3] : [],
        );
        line(
          path,
          kind === "river"
            ? "#225abb"
            : kind === "rail"
              ? "#695c6d"
              : "#766f98",
          kind === "rail" ? 1 : 1.45,
        );
      }
      c.setLineDash([]);
      if (!detail && prefs.roads !== "Off") {
        for (const [minor, a, b, d, e, ring, name] of roadShapes) {
          if (
            (minor && prefs.roads !== "All") ||
            !levelVisible(minor ? "minorRoad" : "majorRoad")
          )
            continue;
          if (
            a > pos[1] + (w + h + Math.abs(ox)) / sx ||
            d < pos[1] - (w + h + Math.abs(ox)) / sx ||
            b > pos[0] + (w + h + Math.abs(oy)) / sy ||
            e < pos[0] - (w + h + Math.abs(oy)) / sy
          )
            continue;
          const path = ring.map(([lon, lat]) => project([lat, lon]));
          identify(name ? "HWY " + name : "ROAD", path);
          line(path, minor ? "#5b492b" : "#8f6936", minor ? 1 : 1.45);
        }
      }
      if (!detail && prefs.cities === "On") {
        const drawn = [];
        for (const [a, b, id, pop] of land.towns) {
          const city =
            pop > 200000
              ? "largeCity"
              : pop > 50000
                ? "mediumCity"
                : "smallCity";
          if (!levelVisible(city)) continue;
          const [xx, yy] = project([a, b]);
          if (
            xx < x + 3 ||
            xx > x + w - 52 ||
            yy < y + 24 ||
            yy > y + h - 16 ||
            drawn.some(
              ([u, v]) => Math.abs(xx - u) < 89 && Math.abs(yy - v) < 30,
            )
          )
            continue;
          if (inspect && Math.hypot(mx + ox + px - xx, my + oy + py - yy) < 7)
            pointerFeature = id.toUpperCase();
          drawn.push([xx, yy]);
          box(xx, yy, 4, 4, "#c1ae89");
          if (labelPixels(city))
            text(id, xx + 6, yy + 2, labelPixels(city), "#cbb487", "left", 80);
        }
      }
    }
  }
  if (detail < 3 && prefs.trackLine === "On" && trackHistory.length > 1)
    line(trackHistory.map(project), cyan, 1.5);
  if (customHold?.path)
    line([target(), ...customHold.path].map(project), pink, 3);
  if (isFinal() && !maneuver && activeLeg().reversal?.type === "HF") {
    const fix = target();
    const racetrack = buildPattern(activeLeg().reversal, fix, true);
    line([fix, ...racetrack.path].map(project), white, 2);
  }
  if (measure && pan)
    line([project(measure.start), [mx + ox + px, my + oy + py]], yellow, 2);
  if (maneuver) line([target(), ...maneuver.path].map(project), pink, 3);
  if (phase === "HOLD") line([target(), ...holdPath].map(project), pink, 3);
  if (isFinal() || phase === "SUSP") {
    const faf = legs.find((l) => l.role === "F"),
      map = point(legs.at(-1));
    if (faf) {
      c.setLineDash([7, 5]);
      line(
        [
          map,
          advance(
            map,
            vector(point(faf), map)[1],
            Math.max(5, ranges[scaleIndex]),
          ),
        ].map(project),
        pink,
        2,
      );
      c.setLineDash([]);
    }
  }
  if (phase === "VTF" && index === 0) {
    const [faf, next] = legs.map(point);
    line(
      [advance(faf, vector(faf, next)[1] + 180, 80), faf].map(project),
      pink,
      3,
    );
  }
  const route = [
    origin,
    ...(flying()
      ? legs.slice(index).map(point)
      : plan.slice(index).map(routePoint)),
  ].map(project);
  if (
    levelVisible("route") &&
    phase !== "HOLD" &&
    !maneuver &&
    !customHold?.path &&
    !gpsLost()
  ) {
    const gaps = routeParts.get(plan)?.gaps;
    for (let i = route.length - 2; i >= 0; i--) {
      if (gaps?.has(index + i) && (i || stopAtGap)) continue;
      const arc = flying() && (i ? legs[index + i].arc : activeArc());
      const pair = arc
        ? arcPath(
            arc,
            i ? point(legs[index + i - 1]) : origin,
            point(legs[index + i]),
            vector,
            advance,
          ).map(project)
        : route.slice(i, i + 2);
      line(pair, black, 5);
      line(pair, !i && !parallel ? pink : white, i ? 2 : 3);
    }
    if (parallel) {
      const offset = parallel.path.slice(offsetIndex());
      line(offset.map(project), pink, 3);
    }
  }
  const labels = [],
    legLabels = [];
  function symbol(k, p, active) {
    const layer = active
      ? "fpl"
      : p[2] === "APT"
        ? airportLayers.get(k) || "smallApt"
        : { NAV: "vor", NDB: "ndb", FIX: "fix", USER: "user" }[p[2]];
    if (!levelVisible(layer) || (!active && prefs.aviation === "Off")) return;
    const [u, v] = project(p);
    if (u < x - 8 || u > x + w + 8 || v < y - 10 || v > y + h + 10) return;
    const color = active ? pink : p[2] === "NAV" ? cyan : "#f2effa";
    if (
      !active &&
      labels.some(([a, b]) => Math.abs(u - a) < 62 && Math.abs(v - b) < 27)
    )
      return;
    labels.push([u, v]);
    if (p[2] === "APT") {
      circle(u, v, 6, color);
      const primary = facilities[k]?.runways.find((r) =>
        /ASPH|CONC|BIT|PAVED/.test(r[3]),
      );
      if (primary) {
        const ends = primary[5];
        const axis =
          ends?.length === 2 ? vector(...ends)[1] * rad - angle : Math.PI / 4;
        const dx = Math.sin(axis) * 6,
          dy = -Math.cos(axis) * 6;
        line(
          [
            [u - dx, v - dy],
            [u + dx, v + dy],
          ],
          color,
          2,
        );
      }
    } else if (p[2] === "NAV") {
      line(
        Array.from({ length: 7 }, (_, i) => [
          u + 8 * Math.cos((i * Math.PI) / 3),
          v + 8 * Math.sin((i * Math.PI) / 3),
        ]),
        color,
        2,
      );
      box(u - 2, v - 2, 4, 4, color);
    } else if (p[2] === "NDB") {
      for (let i = 0; i < 12; i++)
        box(
          u - 1 + 7 * Math.cos((i * Math.PI) / 6),
          v - 1 + 7 * Math.sin((i * Math.PI) / 6),
          2,
          2,
          color,
        );
      circle(u, v, 3, color);
    } else
      line(
        [
          [u, v - 7],
          [u + 7, v + 6],
          [u - 7, v + 6],
          [u, v - 7],
        ],
        color,
        2,
      );
    const ownship = Math.hypot(u - mx - ox, v - my - oy) < 28;
    let dx = u + 10 + k.length * 12 > x + w ? u - 10 - k.length * 12 : u + 9,
      dy = clamp(
        ownship ? v + (v > my + oy ? 29 : -29) : v < y + 24 ? v + 15 : v - 12,
        y + 10,
        y + h - 11,
      );
    const size = labelPixels(layer);
    if (!size) return;
    const width = k.length * (size * 0.72);
    if (active) {
      if (legLabels.some((a) => a.id === k)) return;
      // Try the opposite side or a second baseline before dropping a label
      // on a crowded approach. Keep waypoint symbols and the active fix.
      const other = dx > u ? u - width - 10 : u + 10;
      const placement = [
        [dx, dy],
        [other, dy],
        [dx, dy - size * 1.5],
        [other, dy - size * 1.5],
        [dx, dy + size * 1.5],
      ].find(
        ([left, base]) =>
          left >= x + 2 &&
          left + width <= x + w - 2 &&
          base > y + size * 0.6 &&
          base < y + h - size * 0.6 &&
          !legLabels.some(
            (a) =>
              Math.abs(a.base - base) < size * 1.4 &&
              left < a.left + a.width + 4 &&
              left + width + 4 > a.left,
          ),
      );
      if (!placement) return;
      [dx, dy] = placement;
      legLabels.push({ left: dx, base: dy, width, id: k });
    }
    box(dx - 2, dy - size * 0.6, width + 2, size * 1.2, black);
    text(k, dx, dy, size, color, "left", width);
  }
  if (flying()) for (const l of legs.slice(index)) symbol(l.id, point(l), true);
  else for (const k of plan.slice(index)) symbol(k, routePoint(k), true);
  if (!look && detail < 3 && !chartMode)
    for (const [k, p] of symbols)
      if (
        Math.abs(p[0] - pos[0]) < (Math.max(h, w) + Math.abs(oy)) / sy &&
        (detail < 2 || p[2] === "APT" || p[2] === "NAV")
      )
        symbol(k, p, false);
  if (!look && !chartMode && detail < 2) {
    if (levelVisible("user"))
      for (const [id, p] of userPoints) symbol(id, p, false);
    if (levelVisible("fix"))
      for (const [id, p] of fixPoints)
        if (Math.abs(p[0] - pos[0]) < (h + w + Math.abs(oy)) / sy)
          symbol(id, p, false);
  }
  if (manualSequence(stopAtGap) && !pan)
    text("man seq", mx + ox + 32, my + oy - 24, 19, pink);
  const planes = dr
    ? []
    : mapTraffic(
        displayInk(),
        traffic,
        prefs,
        angle / rad,
        ranges[scaleIndex],
        scale,
        mx + ox,
        my + oy,
        [x, y, w, h],
      );
  if (planes.length) canvas.ariaLabel += "  Map traffic " + planes.length;
  if (!dr && traffic.advisories.size)
    canvas.ariaLabel += planes.some((p) => p.t.kind === "TA")
      ? "  Traffic banner"
      : "  TA OFF SCALE";
  c.translate(mx + ox, my + oy);
  c.rotate(track * rad - angle);
  c.scale(0.78, 0.78);
  let plane = [
    [0, -22],
    [3, -17],
    [4, -5],
    [21, 3],
    [21, 7],
    [4, 4],
    [3, 15],
    [10, 20],
    [10, 23],
    [0, 21],
    [-10, 23],
    [-10, 20],
    [-3, 15],
    [-4, 4],
    [-21, 7],
    [-21, 3],
    [-4, -5],
    [-3, -17],
    [0, -22],
  ];
  line(plane, black, 4);
  line(plane, dr ? yellow : white, 1, true);
  c.restore();
  if (
    detail < 3 &&
    !pan &&
    !look &&
    prefs.windVector === "On" &&
    windInput &&
    !equipment.has("232-3")
  ) {
    const dir = (windInput.from + 180) * rad - angle;
    const dx = Math.sin(dir),
      dy = -Math.cos(dir),
      xx = x + 21,
      yy = y + 25;
    line(
      [
        [xx - 13 * dx, yy - 13 * dy],
        [xx + 13 * dx, yy + 13 * dy],
      ],
      cyan,
      2,
    );
    line(
      [
        [xx + 5 * dx - 5 * dy, yy + 5 * dy + 5 * dx],
        [xx + 13 * dx, yy + 13 * dy],
        [xx + 5 * dx + 5 * dy, yy + 5 * dy - 5 * dx],
      ],
      cyan,
      2,
    );
    text(windInput.speed + " KT", xx + 21, yy, 18, cyan);
    canvas.ariaLabel +=
      " Wind " + windInput.from + " / " + windInput.speed + " kt";
  }
  if (pan) {
    const tx = mx + ox + px,
      ty = my + oy + py;
    const here = [
      pos[0] - (py * Math.cos(angle) + px * Math.sin(angle)) / sy,
      pos[1] + (px * Math.cos(angle) - py * Math.sin(angle)) / sx,
    ];
    panLocation = here;
    pointerFix = null;
    let best = px || py ? 12 : 0;
    for (const [k, p] of pts) {
      if (Math.abs(p[0] - here[0]) > 17 / sy) continue;
      if (
        !chartMode &&
        !plan.includes(k) &&
        (detail === 3 || (detail === 2 && !["APT", "NAV"].includes(p[2])))
      )
        continue;
      const d = Math.hypot((p[0] - here[0]) * sy, (p[1] - here[1]) * sx);
      if (
        d < best &&
        (p[2] !== "FIX" || levelVisible("fix") || plan.includes(k))
      ) {
        best = d;
        pointerFix = k;
      }
    }
    const selectedTraffic =
      !measure && planes.find((p) => Math.hypot(tx - p.x, ty - p.y) <= 16)?.t;
    if (selectedTraffic) pointerFix = null;
    if (pointerFix || selectedTraffic) pointerFeature = "";
    const [d, b] = vector(measure?.start || pos, here);
    const showLocation = !selectedTraffic && !measure;
    const where = coordinates(here).join("  ");
    box(x, 0, w, showLocation ? 52 : 28, blue);
    if (showLocation) {
      text(where, x + w / 2, 39, 18, green, "center", w - 8);
      canvas.ariaLabel +=
        " Pointer " + (pointerFix || pointerFeature || "MAP PNT") + " " + where;
    }
    text(
      selectedTraffic
        ? selectedTraffic.kind +
            "   " +
            selectedTraffic.distance.toFixed(1) +
            " NM   " +
            (selectedTraffic.delta >= 0 ? "+" : "") +
            Math.round(selectedTraffic.delta / 100) * 100 +
            " FT"
        : (measure
            ? measure.fixed
              ? "TO"
              : "FROM"
            : pointerFix || pointerFeature || "MAP PNT") +
            "   " +
            compass(b) +
            "   " +
            lengthText(d),
      x + w / 2,
      15,
      20,
      white,
      "center",
      w - 8,
    );
    if (highlight || measure)
      line(
        [
          [tx, ty],
          [tx + 5, ty + 23],
          [tx + 11, ty + 14],
          [tx + 23, ty + 11],
          [tx, ty],
        ],
        white,
        2,
        true,
      );
  } else if (!look) {
    c.save();
    c.translate(x + w - 21, y + 24);
    c.rotate(-angle);
    box(-16, -21, 32, 42, black);
    text("N", 0, -12, 16, white, "center");
    line(
      [
        [-8, 15],
        [0, 1],
        [8, 15],
        [0, 10],
      ],
      white,
      1,
      true,
    );
    c.restore();
  }
  if (!look)
    canvas.ariaLabel +=
      " Range " + rangeLabel(scaleIndex) + " Declutter " + detail;
  const overzoom =
    !look && !chartMode && (scaleIndex < 5 || !basemap) && prefs.land === "On";
  const rangeY = y + h - (overzoom ? 22 : 0);
  if (overzoom) {
    const msg = basemap ? "OVERZOOM" : "NO MAP";
    canvas.ariaLabel += " " + msg;
    box(x + 3, y + h - 49, 114, 47, black);
    text(msg, x + 7, y + h - 14, 16, yellow);
  }
  box(x + 3, rangeY - 28, 114, 26, black);
  text(
    rangeLabel(scaleIndex) +
      (detail && !look && !chartMode ? " -" + detail : ""),
    x + 7,
    rangeY - 14,
    17,
    white,
  );
  box(x + 5, rangeY - 4, 54, 2, white);
}
function nearest() {
  return airports
    .map(([k, p]) => [k, ...vector(pos, p)])
    .sort((a, b) => a[1] - b[1])
    .slice(0, 12);
}
// FM and VM terminate on manual sequencing. Keep the real waypoint
// index of the next leg independent of the extra row on the FPL page.
const manualSequence = (reason) =>
  !!reason && /(?:^| \/ )(?:FM|VM)(?: |$)/.test(reason);
function planRows() {
  const rows = [];
  function markHold(row, spec) {
    Object.assign(row, {
      holdLeg: true,
      role: "",
      direct: false,
      DTK: compass(spec.inbound),
    });
    // During the hold, DIS on the flight plan follows the range to the
    // fix. Default NAV keeps the published length alongside the hold icon.
    if (!row.active)
      Object.assign(row, {
        DIS: spec.distance
          ? (spec.distance * distanceRatio()).toFixed(1)
          : "---",
        // The filed leg length isn't a distance to add to the route. The
        // actual time and mileage depend on entry and repeat circuits.
        CUM: "---",
        ETE: "---",
        ETA: "---",
      });
  }
  function add(id, from, to, active = false, role = "", arc = null) {
    const [nm, dtk] = from ? vector(from, to) : [0, 0];
    const start = active ? pos : from;
    const legDistance =
      arc && start
        ? arcDistance(arc, start, to, vector)
        : from
          ? active
            ? leg()[0]
            : nm
          : 0;
    const time = (legDistance / speed) * 3600;
    const i = rows.length;
    const gap =
      !flying() && routeInfo()?.gaps.has(i) && (i !== index || stopAtGap);
    const cum = active ? legDistance : (rows.at(-1)?.cum || 0) + legDistance;
    const distanceText = (nm) =>
      (nm * distanceRatio()).toFixed(nm * distanceRatio() >= 100 ? 0 : 1);
    if (!flying() && i < plan.length) {
      const meta = routeInfo();
      role = meta?.gaps.has(i) ? "VECT" : meta?.roles.get(i) || role;
    }
    rows.push({
      id,
      role,
      active,
      cum,
      direct: active && (directFromHere || index === 0 || !rows.at(-1)?.id),
      DTK:
        from && !gap
          ? compass(arc ? arcGuidance(arc, start, vector).course : dtk)
          : "---",
      DIS: from && !gap ? distanceText(legDistance) : "---",
      CUM: from && !gap ? distanceText(cum) : "---",
      ETE: from && !gap ? duration(time).slice(0, 5) : "---",
      ETA:
        !from || gap
          ? "---"
          : clock(Date.now() + (cum / speed) * 3600000).slice(0, 5),
    });
  }
  if (!flying()) {
    plan.forEach((id, i) =>
      add(
        id,
        i === index ? origin : i ? pts.get(plan[i - 1]) : null,
        routePoint(id),
        i === index,
      ),
    );
    const meta = routeInfo();
    rows.forEach((row, i) => (row.routeIndex = i));
    for (const kind of ["arrival", "departure"]) {
      if (!meta?.[kind]) continue;
      const role = kind === "arrival" ? "STAR" : "DP";
      const first = rows.findIndex(
        (r) => meta.roles.get(r.routeIndex) === role,
      );
      if (first !== -1) {
        rows.splice(first, 0, {
          label:
            (kind === "arrival" ? "Arrival " : "Departure ") + meta[kind].name,
          procedure: kind,
        });
        if (rows[first + 1]?.active) rows[first + 1].direct = true;
      }
    }
    if (meta)
      for (let n = rows.length - 1; n >= 0; n--) {
        const row = rows[n],
          i = row.routeIndex;
        if (i == null || !manualSequence(meta.gaps.get(i))) continue;
        const active = !!row.active && !!stopAtGap;
        if (active) row.active = false;
        row.role = meta.roles.get(i) || "";
        rows.splice(n, 0, {
          label: "man seq",
          manual: true,
          active,
          direct: true,
        });
      }
  }
  if (!approach)
    rows.push({
      label:
        routeInfo()?.arrival || routeInfo()?.departure
          ? "MENU • Procedures"
          : "+ Add waypoint",
      blank: true,
    });
  else {
    const path = flying() ? legs : sequence(approach);
    rows.push({
      label: procTitle(),
      display:
        (["MA", "HOLD", "END"].includes(phase) ? "Missed " : "Approach ") +
        labelProc(approach).replace(" LPV", ""),
      procedure: "approach",
    });
    path.forEach((l, i) => {
      const hold =
        path[i - 1]?.reversal?.type === "HF" ? path[i - 1].reversal : null;
      const role = l.reversal
        ? l.reversal.type === "PI"
          ? "PT"
          : "IAF"
        : { F: "FAF", A: "IAF", I: "IF", M: "MAP" }[l.role] || "";
      const active =
        flying() && phase !== "HOLD" && i === index + (inHILPT() ? 1 : 0);
      add(
        l.id,
        active ? origin : i ? point(path[i - 1]) : null,
        point(l),
        active,
        role,
        active ? activeArc() : l.arc,
      );
      if (hold) markHold(rows.at(-1), hold);
    });
    if (!["HOLD", "MA", "END"].includes(phase)) {
      rows.push({ label: "– MISSED APPROACH –" });
      approach.missed.forEach((l, i) => {
        if (approach.climb && (approach.climb.after || 0) === i)
          rows.push({ label: "Climb to " + approach.climb.alt + " FT" });
        rows.push({ label: l.id, missedIndex: i });
      });
    }
    const fix = approach.missed.at(-1).id;
    if (phase === "HOLD") add(fix, origin, target(), true);
    else rows.push({ id: fix });
    markHold(rows.at(-1), approach.hold);
    Object.assign(rows.at(-1), {
      missedIndex: approach.missed.length - 1,
      holding: true,
    });
  }
  return rows;
}
let fplField = -1,
  legDialog = null;
const planColumns = () =>
  compact ? ["fpl1", "fpl2"] : ["fpl1", "fpl2", "fpl3"];
const roleTag = (r) =>
  ({ IAF: "IA", FAF: "FA", MAP: "MA", HILPT: "HM" })[r.role] ||
  r.role ||
  (parallel ? "–P" : "");
function drawFpl() {
  const rows = planRows(),
    cols = planColumns().map((k) => prefs[k]);
  const active = rows.findIndex((r) => r.active);
  const selection = page === "REMOVE" ? pendingRemoval : sel;
  const route = base?.plan || plan;
  const saved = catalog.findIndex((ids) => ids.join() === route.join());
  const customName = names()[saved];
  const single = route.length === 1;
  const comment =
    (isFinal() && plan[0] + " / " + approach.airport) ||
    customName ||
    (single
      ? route[0]
      : route[0] + " / " + (approach?.airport || route.at(-1)));
  const focus =
    approach && !flying() && rows[sel]?.procedure === "approach"
      ? sel
      : Math.max(0, active);
  flightPlan(
    lcd,
    { black, white, green, cyan, blue, pink },
    {
      rows,
      comment,
      directHeader:
        !isFinal() &&
        single &&
        route[0] !== "PPOS" &&
        !customName &&
        !!rows[0]?.direct,
      cols,
      sel: selection,
      cursor: (cursor || page === "REMOVE") && fplField < 0,
      highlight: highlight || !!ui.active || page === "REMOVE" || !!legDialog,
      focus,
      unit: distUnit(),
      reference: prefs.bearing === "True" ? "T" : "M",
      field: fplField,
      roleTag,
    },
  );
  canvas.ariaLabel +=
    "  " +
    cols.join(" ") +
    " " +
    (active < 0
      ? ""
      : rows[active].manual
        ? "man seq"
        : rows[active].holdLeg
          ? "Active hold " + rows[active].id
          : (rows[active].direct
              ? "Direct to "
              : "Active leg " + rows[active - 1].id + " to ") +
            rows[active].id);
  if (fplField >= 0) canvas.ariaLabel += "  Edit " + cols[fplField];
  if (legDialog) {
    fplPrompt(lcd, displayInk(), legDialog);
    canvas.ariaLabel += legDialog.to
      ? "  Activate Leg " +
        legDialog.from +
        " to " +
        legDialog.to +
        " Activate?"
      : "  " + legDialog.message + (legDialog.choice ? " No?" : " Yes?");
  }
  if (page === "REMOVE")
    fplPrompt(lcd, displayInk(), {
      title: "Remove waypoint",
      message: "Remove " + plan[pendingRemoval] + "?",
      choice: sel,
    });
}
function entries() {
  if (procPages.includes(page)) return procItems();
  if (page === "REMOVE") return ["Yes", "No"];
  if (page === "MSG") return reminders.map((r) => r.text);
  if (page === "CATALOG")
    return catalog.length
      ? catalogOrder().map(
          (i) =>
            i +
            1 +
            "  " +
            catalogLabel(i) +
            "   " +
            catalog[i].length +
            " wpts",
        )
      : ["No saved plans"];

  if (page === "FPL")
    return planRows().map(
      (r) =>
        r.label ||
        (r.holding
          ? "Hold " + r.id
          : (r.holdLeg ? "hold " : "") + r.id + " " + r.role + " " + r.DIS),
    );
  return [];
}
function sensitivity() {
  return Math.min(Number(prefs.cdi) || 2, automaticScale());
}
function terminalScale() {
  const dest = pts.get(approach?.airport);
  return dest ? clamp(vector(pos, dest)[0] - 29, 1, 2) : 1;
}
function approachAnnunciation() {
  if (phase === "SUSP") return mapService;
  const g = guidance();
  if (isFinal() && approachIntegrity === "Abort") return "TERM";
  if (!g) return "APR";
  // The displayed approach service and a usable vertical needle are distinct.
  // A vectors intercept can show LPV and SUSP together with the GP flagged.
  if (vectorSuspend() && !requiredRadio() && terminalScale() < 2)
    return rnavService();
  if (index < g.faf || !g.aligned) return terminalScale() < 2 ? "TERM" : "ENR";
  if (approach.radio) return "APR";
  // The GPS monitor keeps its own scale even with an external VLOC CDI.
  if (ils()) return "LNAV";
  return rnavService();
}
function missedTerm() {
  return legs[0]?.id !== "CLIMB" && !!approach.missed[0]?.turn;
}
function automaticScale() {
  if (isFinal() && approachIntegrity === "Abort") return 1;
  if (!phase) {
    // Terminal scaling keys off the departure and destination airports, not each enroute fix.
    const endpoints = [plan[0], approach?.airport || plan.at(-1)].filter(
      (id) => facilities[id] && pts.has(id),
    );
    const nm = Math.min(...endpoints.map((id) => vector(pos, pts.get(id))[0]));
    return clamp(nm - 29, 1, 2);
  }
  if (phase === "SUSP")
    return rnavService().startsWith("LP") && !requiredRadio()
      ? 350 / 6076.12
      : 0.3;
  if (phase === "MA") return missedTerm() ? 1 : 0.3;
  if (phase === "HOLD") return 1;
  const faf = legs.findIndex((l) => l.role === "F");
  if (faf < 0) return 1;
  const g = guidance();
  if (g && (index < faf || !g.aligned)) return terminalScale();
  if (!g) return 1;
  return approachScale(
    g.along,
    g.length,
    phase === "VTF",
    !requiredRadio() && rnavService().startsWith("LP"),
  );
}
function vectorSuspend() {
  return phase === "VTF" && !!intercept && vectorsFrom;
}
function procedureTurnCue() {
  const r = activeLeg().reversal;
  const stage = maneuver.stages[maneuver.idx];
  const dest = maneuver.path[maneuver.idx];
  if (!dest || !["Outbound", "One minute", "Intercept"].includes(stage))
    return "";
  const t = Math.ceil((vector(pos, dest)[0] * 3600) / speed);
  if (t > 10) return "";
  const heading =
    stage === "Outbound"
      ? r.away
      : stage === "One minute"
        ? mod(r.away + 180, 360)
        : vector(target(), point(legs.at(-1)))[1];
  return turnCue(heading, t);
}
function nextTurn() {
  if (
    (phase === "MA" || phase === "APR") &&
    !gpsLost() &&
    !maneuver &&
    legCue?.plan === plan &&
    legCue.index === index &&
    performance.now() < legCue.until
  )
    return (
      (compact ? "DTK " : "Next DTK ") +
      compass(course()) +
      (phase === "APR" ? (compact ? " NOW" : " now") : "")
    );
  if (inHILPT() && !obs && !gpsLost() && holdStage === "Inbound") {
    const remaining = Math.ceil((leg()[0] * 3600) / speed);
    const next = legs[index + 2];
    if (next && remaining <= 10)
      return turnCue(vector(target(), point(next))[1], remaining);
  }
  if (!gpsLost() && maneuver && activeLeg()?.reversal?.type === "PI")
    return procedureTurnCue();
  if (
    phase === "HOLD" &&
    !gpsLost() &&
    holdStage === "Inbound" &&
    leg()[0] * 3600 <= 10 * speed
  )
    return compact ? "ARRIVING WPT" : "Arriving at waypoint";
  if (vectorSuspend()) return "";
  if (
    gpsLost() ||
    obs ||
    maneuver ||
    customHold ||
    arrived ||
    phase === "HOLD" ||
    phase === "SUSP"
  )
    return "";
  const t = Math.ceil(
    (Math.max(
      0,
      leg()[0] -
        (parallel && index === plan.length - 1 ? parallel.distance : 0),
    ) *
      3600) /
      speed,
  );
  const hold =
    phase === "MA" && index === plan.length - 1
      ? approach.hold
      : isFinal() && activeLeg()?.reversal?.type === "HF"
        ? activeLeg().reversal
        : customHold;
  if (hold && t <= 30) {
    const entry = entryType(track, hold.inbound, hold.turn);
    return compact
      ? "HOLD " + entry.toUpperCase()
      : "Hold " + entry.toLowerCase();
  }
  if (t > 10) return "";
  if (index === plan.length - 1)
    return compact
      ? parallel
        ? "PTK END " + t + " S"
        : "ARRIVING WPT"
      : parallel
        ? "PTK end in " + t + " sec"
        : "Arriving at waypoint";
  if (routeParts.get(plan)?.gaps.has(index + 1)) return "SUSP AHEAD";
  const next = flying() ? point(legs[index + 1]) : pts.get(plan[index + 1]);
  const arc = flying() && legs[index + 1].arc;
  const nextCourse = arc
    ? arcGuidance(arc, target(), vector).course
    : vector(target(), next)[1];
  if (isFinal() && activeLeg().reversal?.type === "PI")
    return turnCue(mod(vector(target(), point(legs.at(-1)))[1] + 180, 360), t);
  return turnCue(nextCourse, t);
}
function turnCue(nextCourse, t) {
  const dir = mod(nextCourse - track + 180, 360) - 180;
  if (!compact)
    return (
      (Math.abs(dir) < 4 ? "Next DTK " : dir < 0 ? "Left to " : "Right to ") +
      compass(nextCourse) +
      (t > 1 ? " in " + t + " sec" : " now")
    );
  return (
    (Math.abs(dir) < 4 ? "DTK " : dir < 0 ? "LT TO " : "RT TO ") +
    compass(nextCourse) +
    " " +
    (t > 1 ? t + " S" : "NOW")
  );
}
function annunciator(L, B) {
  const underlying =
    !compact && page === "MSG" ? messageResume?.page || lastMain : page;
  const shown =
    underlying === "DIRECT" ? (compact ? "DRCT" : lastMain) : underlying;
  const group =
    receiverGroup(shown) ||
    (["APPROACH", "PREVIEW", "TRANS", "HOLD_CONFIRM"].includes(shown)
      ? "WPT"
      : shown === "REMOVE"
        ? "FPL"
        : shown);
  const list = trafficPages()[group] || [shown];
  const marker =
    group === "WPT" && procPages.includes(shown)
      ? "APT_APR"
      : group === "FPL" && shown !== "CATALOG" && shown !== "TRANSFER"
        ? "FPL"
        : shown;
  const h = canvas.height - B,
    base = B + h / 2 + 1,
    slot = compact ? 16 : 15;
  const source = gps ? "GPS" : "VLOC";
  const phaseText = dr
    ? "DR"
    : gpsLost()
      ? "INTEG"
      : customHold
        ? "HOLD"
        : phase === "MA"
          ? missedTerm()
            ? "TERM"
            : "MAPR"
          : phase === "HOLD"
            ? "HOLD"
            : phase
              ? approachAnnunciation()
              : arrived
                ? "ARR"
                : automaticScale() < 2
                  ? "TERM"
                  : "ENR";
  const suspend =
    phase === "SUSP" ||
    vectorSuspend() ||
    (phase === "MA" && manualClimb) ||
    stopAtGap ||
    ((phase === "HOLD" || customHold?.path || inHILPT()) && obs)
      ? "SUSP"
      : obs
        ? "OBS"
        : parallel
          ? "PTK"
          : "";
  box(0, B, 640, h, black);
  box(0, B, 640, 2, cyan);
  text(source, L / 2, base, compact ? 25 : 22, gps ? green : white, "center");
  const start = 640 - list.length * slot - 14;
  box(start - 84, B + 2, 724 - start, h - 2, blue);
  text(group, start - 10, base, 22, white, "right", 68);
  for (let i = 0; i < list.length; i++) {
    const x = start + i * slot;
    box(x, B + 6, slot - 3, h - 10, white);
    if (list[i] !== marker) box(x + 2, B + 8, slot - 7, h - 14, blue);
  }
  const advisory = nextTurn();
  if (isFinal())
    canvas.ariaLabel +=
      " Service " +
      phaseText +
      " CDI " +
      sensitivity().toFixed(2) +
      " NM" +
      (kingState ? " King " + kingState : "");
  if (!phase && obs && gps)
    canvas.ariaLabel +=
      " OBS " +
      deg(course()) +
      (Math.cos((leg()[1] - course()) * rad) < 0 ? " FROM" : " TO");
  if (parallel) canvas.ariaLabel += " PTK XTK " + deviation().toFixed(2);
  if (manualSequence(stopAtGap)) canvas.ariaLabel += " man seq SUSP";
  if (vectorSuspend()) canvas.ariaLabel += " VTF FROM SUSP";
  if (advisory) canvas.ariaLabel += " Advisory " + advisory;
  if (maneuver)
    canvas.ariaLabel +=
      " Maneuver " +
      maneuver.entry +
      " " +
      holdStage +
      (obs ? " Sequencing suspended" : "");
  if (phase === "SUSP")
    canvas.ariaLabel +=
      " FROM MAP " + leg()[0].toFixed(2) + " NM Service " + phaseText;
  if (phase === "MA" && activeLeg()?.id === "CLIMB")
    canvas.ariaLabel += " Climb to " + activeLeg().alt + " FT";
  if (phase === "MA" && manualClimb) canvas.ariaLabel += " SUSP • No baro";
  if (phase === "MA")
    canvas.ariaLabel +=
      " " + phaseText + " " + sensitivity().toFixed(2) + " NM";
  const msgVisible = unread || (!compact && page === "MSG");
  // Project the center of each bezel MSG key onto the 640-wide canvas.
  const msgX = compact ? 315 : 265;
  const obsX = compact ? 211 : 173;
  if (suspend) text(suspend, obsX, base, 21, green, "center", 74);
  if (advisory) {
    const x = Math.max(348, msgVisible ? msgX + 30 : 0);
    box(x, B + 3, 640 - x, h - 3, white);
    text(advisory, (640 + x) / 2, base, 21, black, "center", 628 - x);
  } else if (!suspend) {
    text(
      volumeLabel ||
        (sectional && page === "MAP" ? "FAA SEC" : auto ? "SIM" : "MAN"),
      L + 9,
      base,
      19,
      cyan,
      "left",
      msgVisible ? msgX - L - 44 : start - L - 105,
    );
  }
  if (msgVisible) {
    const lit =
      !unread ||
      steady.matches ||
      Math.floor(performance.now() / 610) % 2 === 0;
    box(msgX - 29, B + 3, 58, h - 4, lit ? yellow : black);
    text("MSG", msgX, base, 20, lit ? black : yellow, "center");
    if (unread) canvas.ariaLabel += " Unread MSG";
  }
  const row = compact ? 29 : 30;
  box(0, B - 3 * row, L - 2, 3 * row, black);
  for (let i = 1; i <= 3; i++) box(0, B - i * row, L, 1.5, cyan);
  const inverse = /^(LPV|LP|LP\+V|LNAV|LNAV\+V|L\/VNAV)$/.test(phaseText);
  if (inverse) box(0, B - 2 * row + 2, L - 2, row - 2, green);
  text(
    phaseText,
    L / 2,
    B - 1.5 * row + 1,
    22,
    gpsLost() ? yellow : inverse ? black : green,
    "center",
    L - 5,
  );
  if (terrainAnnunciation(L, B, row)) return;
  if (maneuver && !inHILPT())
    text(
      maneuver.entry.toUpperCase(),
      L / 2,
      B - row * 2.5,
      17,
      white,
      "center",
      L - 8,
    );
}
const vorsByChannel = new Map();
for (const [id, p] of symbols) {
  if (p[2] !== "NAV") continue;
  const channel = Math.round(Number(p[4]) * 1000);
  if (!vorsByChannel.has(channel)) vorsByChannel.set(channel, []);
  vorsByChannel.get(channel).push([id, p]);
}
const localizersByChannel = new Map();
for (const [airport, procs] of Object.entries(procedures?.airports || {})) {
  if (!pts.has(airport)) continue;
  for (const p of procs) {
    const station = p.radio || p.vertical;
    if (!["ILS", "LOC", "LDA", "SDF", "LOC BC"].includes(station?.service))
      continue;
    const list = localizersByChannel.get(station.frequency) || [];
    if (!list.some((r) => r.id === station.ident && r.airport === airport))
      list.push({
        airport,
        id: station.ident,
        runway: p.final.at(-1).id.startsWith("RW")
          ? p.final.at(-1).id
          : p.name.slice(1),
      });
    localizersByChannel.set(station.frequency, list);
  }
}
function tunedStation() {
  if (receiverState === "VLOC lost" || radioUnavailable(1)) return;
  const ch = freq[1][0];
  const local = (localizersByChannel.get(ch) || [])
    .map((s) => ({ ...s, d: vector(pts.get(s.airport), pos)[0] }))
    .sort((a, b) => a.d - b.d)[0];
  if (local?.d <= 35) return local;
  const vor = (vorsByChannel.get(ch) || [])
    .map(([id, p]) => ({ id, v: vector(p, pos) }))
    .sort((a, b) => a.v[0] - b.v[0])[0];
  if (vor?.v[0] < 130) return vor;
}
function drawRadios(L, B, data, station) {
  box(0, 0, 640, B, blue);
  const step = compact ? (B - 87) / 2 : 109;
  for (let i = 0; i < 2; i++) {
    const y = i * step;
    text(i ? "VLOC" : "COM", 6, y + 14, 21, cyan);
    if (failedRadios[i] || (i && equipment.has("vlocLink"))) {
      text("FAIL", L / 2, y + step * 0.55, 28, yellow, "center");
      box(0, y + step - 2, L, 2, cyan);
      continue;
    }
    if (i ? ident : !squelch || mic === "TX")
      text(
        i ? "ID" : mic === "TX" ? "TX" : "RX",
        L - 8,
        y + 14,
        19,
        white,
        "right",
      );
    for (let j = 0; j < 2; j++) {
      const hi = j && radio === i;
      const mid = y + (j ? 0.78 : 0.414) * step;
      if (hi) box(4, mid - step * 0.172, L - 10, step * 0.344, cyan);
      text(
        (freq[i][j] / 1000).toFixed(i ? 2 : 3),
        L - 7,
        mid + 1,
        compact ? 39 : 34,
        hi ? blue : j ? cyan : white,
        "right",
        L - 14,
      );
    }
    box(0, y + step - 2, L, 2, cyan);
  }
  if (!compact) {
    const y = step * 2;
    if (traffic.installed && prefs.vlocBox === "Traffic") {
      scope(displayInk(), traffic, track, [0, y, L - 2, B - 90 - y], "field");
      canvas.ariaLabel += " VLOC Traffic watch";
    } else if (prefs.vlocBox === "Nav Data") {
      const [label, value, unit] =
        data.find(([k]) => k === prefs.vlocField) || data[3];
      text(label, 7, y + 21, 22, cyan);
      text(value, L / 2, y + 60, 32, white, "center", L - 10);
      text(unit, L / 2, y + 97, 23, cyan, "center", L - 10);
    } else {
      const local = station?.airport,
        vor = station?.v ? station : null;
      text(local ? "LOC" : "VOR", 5, y + 18, 18, cyan);
      text(
        local ? station.id : vor?.id || "___",
        L - 6,
        y + 19,
        23,
        white,
        "right",
        L - 53,
      );
      text(
        local ? station.airport : vor ? compass(vor.v[1]) : "___°",
        L / 2,
        y + 57,
        29,
        white,
        "center",
        L - 10,
      );
      text(
        local
          ? station.runway
          : vor
            ? lengthText(vor.v[0])
            : "__._ " + distUnit(),
        L / 2,
        y + 94,
        25,
        white,
        "center",
        L - 8,
      );
    }
  }
  annunciator(L, B);
  box(L - 2, 0, 2, B, cyan);
}
function deviation() {
  if (activeArc()) return arcGuidance(activeArc(), pos, vector).deviation;
  if (currentHold()) {
    const [range, bearing] = leg();
    return range * Math.sin((bearing - course()) * rad);
  }
  const [range, bearing] = vector(trackOrigin(), pos);
  return (
    Math.asin(
      Math.sin(range / 3440.065) * Math.sin((course() - bearing) * rad),
    ) * 3440.065
  );
}
function inHILPT() {
  return !!maneuver && activeLeg()?.reversal?.type === "HF";
}
function currentHold() {
  return phase === "HOLD"
    ? approach.hold
    : inHILPT()
      ? activeLeg().reversal
      : null;
}
function drawCDI(x, y, w, h, full) {
  box(x, y, w, h, cyan);
  box(x + 2, y + 2, w - 4, h - 4, black);
  const middle = x + w / 2,
    space = w / (full ? 11 : 5.4),
    n = full ? 5 : 2;
  for (let i = -n; i <= n; i++)
    if (i) box(middle + space * i - 4, y + h / 2 - 4, 8, 8, white);
  if (dr) {
    text("DR", middle, y + h / 2, 18, yellow, "center");
    return;
  }
  const usable = gpsCdiAvailable();
  if (!usable && (!currentHold() || gpsLost())) {
    canvas.ariaLabel += " GPS CDI flagged";
    return;
  }
  const from = fromFix();
  if (usable) {
    const offset = deviation() / sensitivity();
    const a = middle + clamp(offset, -1.06, 1.06) * n * space;
    box(a - 3, y + 3, 6, h - 6, green);
    canvas.ariaLabel +=
      " GPS CDI " + (from ? "FROM " : "TO ") + offset.toFixed(3);
  }
  const base = y + h / 2 + (from ? -1 : 1) * (full ? 10 : 7);
  line(
    [
      [middle - 17, base],
      [middle, y + h / 2 + (from ? 1 : -1) * (full ? 14 : 11)],
      [middle + 17, base],
    ],
    green,
    1,
    true,
  );
  if (full)
    for (const edge of [x + 26, x + w - 26])
      text(sensitivity().toFixed(1), edge, y + h - 14, 19, white, "center");
}
function drawLeg(x, y) {
  if (plan[index] === "PPOS" && !flying()) return;
  const hx = Math.round(x / lcd.k),
    hy = Math.round(y / lcd.sy);
  const icon = (kind, turn) => {
    legSymbol(lcd, hx, hy, pink, kind, turn);
    canvas.ariaLabel += " Leg icon " + kind + " " + (turn || "");
  };
  const hold = currentHold();
  if (hold) {
    icon("Hold", hold.turn);
    const cue = hold.distance
      ? (hold.distance * distanceRatio()).toFixed(1) + " " + distUnit()
      : duration(elapsed - holdStarted).slice(3);
    text(cue, x - 40, y, 25, green, "right", compact ? 136 : 101);
    text(plan[index], x + 40, y, 30, green, "left", compact ? 141 : 100);
    canvas.ariaLabel += " " + holdStage + " " + cue;
    return;
  }
  const arc = activeArc();
  const pi = isFinal() && (maneuver ? activeLeg() : legs[index - 1])?.reversal;
  const vectors = phase === "VTF" && !index;
  const from =
    vectors || pi?.type === "PI" || directFromHere ? "" : plan[index - 1] || "";
  const tags = { F: "FA", M: "MA", A: "IA", I: "IF" };
  const fromTag = from && flying() && tags[legs[index - 1]?.role];
  const toTag = flying() && tags[activeLeg().role];
  const room = compact ? 135 : 96;
  text(from, x - (fromTag ? 72 : 41), y, 34, green, "right", room);
  if (fromTag) text(fromTag, x - 37, y + 7, 17, pink, "right", 30);
  if (vectors) icon("VTF");
  else if (arc) icon("Arc", arc.turn);
  else if (pi?.type === "PI") icon("Procedure", pi.turn);
  else direction(lcd, hx - 10, hy, 20, pink, !from);
  text(
    manualSequence(stopAtGap) ? "man seq" : plan[index],
    x + 41,
    y,
    34,
    green,
    "left",
    room,
  );
  if (toTag)
    text(
      toTag,
      x + 45 + Math.min(room, plan[index].length * 22),
      y + 7,
      17,
      pink,
      "left",
      30,
    );
}
function drawValue(data, i, x, y, w, h, below = false) {
  const key = fieldKey(),
    field = fields[key][i];
  if (field === options.length && traffic.installed && key === "map") {
    scope(displayInk(), traffic, track, [x, y, w, h], "field");
    if (fieldMode && sel === i && highlight) {
      c.strokeStyle = cyan;
      c.lineWidth = 3;
      c.strokeRect(x + 2, y + 2, w - 4, h - 4);
    }
    canvas.ariaLabel += " TRFC thumbnail";
    return;
  }
  const [name, val, unit] = data[field] || data[defaults[key][i]];
  const hi = fieldMode && sel === i && highlight;
  box(x, y, w, h, hi ? cyan : black);
  const tag =
    name === "WPT" &&
    flying() &&
    { F: "FA", M: "MA", A: "IA", I: "IF" }[activeLeg()?.role];
  if (tag) text(tag, x + w - 6, y + 15, 17, hi ? blue : pink, "right", 32);
  text(
    name,
    x + w / 2 - (tag ? 19 : 0),
    below ? y + h - 14 : y + 15,
    21,
    hi ? blue : cyan,
    "center",
  );
  text(
    val,
    x + w / 2 - (unit ? 8 : 0),
    below ? y + h * 0.34 : y + h * 0.66,
    compact ? 35 : 33,
    hi ? black : green,
    "center",
    w - (unit ? 29 : 7),
  );
  if (unit)
    text(
      unit.toUpperCase(),
      x + w - 4,
      below ? y + h * 0.42 : y + h * 0.72,
      14,
      hi ? blue : green,
      "right",
      23,
    );
}
function drawNav(L, B, data) {
  const w = 640 - L,
    cx = L + w / 2;
  if (page === "MAP") {
    const side = sidebar[+compact] ? (compact ? 128 : 117) : 0;
    map(L, 0, w - side, B);
    if (side)
      for (let i = 0; i < 4; i++)
        drawValue(
          data,
          i,
          640 - side + 3,
          2 + (B * i) / 4,
          side - 5,
          B / 4 - 3,
        );
  } else if (compact) {
    drawCDI(L + 3, 4, w - 6, 76, true);
    box(L + 3, 89, w - 6, 48, black);
    drawLeg(cx, 114);
    const height = (B - 146) / 2;
    for (let i = 0; i < 6; i++)
      drawValue(
        data,
        i,
        L + 3 + ((i % 3) * w) / 3,
        143 + Math.floor(i / 3) * height,
        w / 3 - 4,
        height - 3,
        i >= 3,
      );
  } else {
    box(L, 0, w, B, black);
    map(L, 55, w, B - 145, true);
    const tr = track * rad;
    for (let a = Math.floor(track / 5) * 5 - 65; a <= track + 65; a += 5) {
      let t = a * rad - tr;
      const pt = (r) => [cx + r * Math.sin(t), 316 - r * Math.cos(t)];
      line([pt(247), pt(a % 30 ? 237 : 228)], cyan, 2);
      if (a % 30 === 0)
        text(
          { 0: "N", 90: "E", 180: "S", 270: "W" }[mod(a, 360)] ||
            String(mod(a, 360) / 10).padStart(2, "0"),
          ...pt(210),
          20,
          cyan,
          "center",
        );
    }
    c.beginPath();
    c.arc(cx, 316, 238, -Math.PI * 0.87, -Math.PI * 0.13);
    c.strokeStyle = cyan;
    c.lineWidth = 2;
    c.stroke();
    line(
      [
        [cx - 12, 68],
        [cx, 80],
        [cx + 12, 68],
      ],
      green,
      2,
      true,
    );
    text("TRK", cx - 62, 19, 19, cyan, "right");
    box(cx - 54, 2, 108, 44, cyan);
    box(cx - 52, 4, 104, 40, black);
    text(deg(track), cx, 25, 35, green, "center");
    // Keep the 530W leg strip readable over the moving map labels.
    box(cx - 150, B - 103, 300, 38, black);
    drawLeg(cx, B - 84);
    drawCDI(cx - 108, B - 45, 216, 41, false);
    for (let i = 0; i < 4; i++)
      drawValue(data, i, i % 2 ? 503 : L + 2, i < 2 ? 0 : B - 65, 134, 65);
  }
  if (fieldList) popup(L, B, "SELECT FIELD TYPE", trafficFields(), fieldChoice);
}
function popup(L, B, title, list, selected) {
  menuWindow(
    lcd,
    displayInk(),
    title,
    list.map((label) => ({ label })),
    selected,
  );
}

function routeData(end = plan.length - 1) {
  const dest = plan[end];
  const distance =
    (activeArc() ? arcDistance(activeArc(), pos, target(), vector) : leg()[0]) +
    plan.slice(index + 1, end + 1).reduce((n, k, i) => {
      const path = flying()
        ? legs.slice(index + i, index + i + 2).map(point)
        : [pts.get(plan[index + i]), pts.get(k)];
      const arc = flying() && legs[index + i + 1].arc;
      return n + (arc ? arcDistance(arc, ...path, vector) : vector(...path)[0]);
    }, 0);
  return { dest, distance };
}
const displayFreq = (f) => (f / 1000).toFixed(f < 118000 ? 2 : 3);
const duration = (n) =>
  new Date(Math.max(0, n) * 1000).toISOString().slice(11, 19);
// Associate a surface area only with its named airport, never with an overlying shelf.
const airportClasses = new Map();
for (const [type, , bounds] of db.areas) {
  if (bounds?.[3] === "SFC" && bounds[0]) airportClasses.set(bounds[0], type);
}
function dimension(feet) {
  if (!feet) return "____";
  return prefs.altitude === "Feet"
    ? Math.round(feet) + "ft"
    : Math.round(feet * 0.3048) + "m";
}
function airportDisplay(name, selected) {
  const editing = searching ? edit : null;
  const id = editing ?? selected,
    airport = facilities[id],
    record = airport ? pts.get(id) : null;
  const state = {
    name,
    id,
    airport,
    record,
    editing,
    caret: letter,
    error: lookupError,
    done: !!returnNearest,
    focus: cursor && (highlight || !!subpage) ? sel : null,
    sel,
    pick,
    pop: !!subpage,
  };
  if (returnNearest && sel === -1 && cursor) canvas.ariaLabel += " Done?";
  if (editing != null)
    canvas.ariaLabel += " Ident " + editing + " " + lookupError;
  if (page === "WPT") {
    if (cursor && sel > 0)
      canvas.ariaLabel += sel === 1 ? " Facility Name" : " City";
    locationPage(lcd, displayInk(), {
      ...state,
      position: record ? coordinates(record) : null,
      elevation: record ? dimension(+record[4]) : "",
      airspace:
        airportClasses.get(id) || airportClasses.get(id.replace(/^K/, "")),
      apr: bestApproach(procedures?.airports[id]),
    });
  } else if (page === "RUNWAY") {
    const scale = runwayScales[runwayZoom],
      range = Number((scale * distanceRatio()).toFixed(2)) + " " + distUnit();
    const rows = airport?.runways || [];
    runwayPage(lcd, displayInk(), { ...state, rows, dimension, scale, range });
    canvas.ariaLabel +=
      " Runway " + (rows[pick]?.[0] || "___") + " Range " + range;
  } else {
    const rows = aptRows(id).map(([name, f, notes]) => [
      name,
      displayFreq(f),
      notes,
    ]);
    frequencyPage(lcd, displayInk(), {
      ...state,
      rows,
      frequencyInfo,
      choices: airportChoices(),
    });
    if (cursor && rows[sel - 1])
      canvas.ariaLabel +=
        (frequencyInfo ? " Info? " : " Frequency ") + rows[sel - 1][1];
  }
  return true;
}
const positionFields = [
  "position1",
  "position2",
  "position3",
  "refType",
  "refDir",
  "refId",
];
const refSources = {
  APT: "NRST",
  INT: "N_INT",
  NDB: "N_NDB",
  VOR: "N_VOR",
  USR: "N_USER",
};
function positionChoice() {
  const key = positionFields[sel];
  if (key === "refId") {
    if (prefs.refType !== "WPT") return;
    const q = { id: prefs.refId };
    const field = entry("IDENT", q, "id", 5, (k) =>
      !validFix(k) ? "NOT FOUND" : null,
    );
    field.accepted = () => {
      prefs.refId = q.id;
      persist();
      ui.back();
    };
    ui.open("Reference Waypoint", [field]);
    return;
  }
  const items =
    key === "refType"
      ? [...Object.keys(refSources), "WPT"]
      : key === "refDir"
        ? ["FROM", "TO"]
        : ["ALT", "GS", "MSA", "TRK"];
  ui.menu(
    key === "refType"
      ? "Category"
      : key === "refDir"
        ? "Bearing"
        : "Select Field Type",
    items.map((value) =>
      action(value, () => {
        prefs[key] = value;
        persist();
        ui.back();
        resetBlink();
        if (sel < 4 || prefs.refType === "WPT") sel = mod(sel + 1, 6);
      }),
    ),
    { sel: Math.max(0, items.indexOf(prefs[key])) },
  );
}
function drawPosition(L, B) {
  const W = 640 - L;
  const { id, p: reference } =
    prefs.refType === "WPT"
      ? { id: prefs.refId, p: pts.get(prefs.refId) }
      : nearby(refSources[prefs.refType] || "NRST", pos)[0] || {};
  const [d, b] = reference
    ? prefs.refDir === "TO"
      ? vector(pos, reference)
      : vector(reference, pos)
    : [0, 0];
  const values = {
    TRK: speed ? compass(track) : "---",
    GS:
      Math.round(speed * distanceRatio()) +
      " " +
      prefs.distance.split(" / ")[1],
    ALT: altText(altitude),
    MSA: safeField([pos]),
    DIS: lengthText(leg()[0]),
    BRG: compass(leg()[1]),
    TIME: clock(),
  };
  const chip = (i, v, x, y, w, size = 21) => {
    const on = cursor && sel === i && (highlight || ui.active);
    box(x, y - 16, w, 32, on ? green : black);
    text(v, x + w / 2, y, size, on ? black : green, "center", w - 4);
  };
  box(L + 3, 2, W - 6, 54, black);
  for (let i = -9; i <= 9; i++) {
    const n = mod(Math.round(track / 5) * 5 + i * 5, 360),
      x = L + W / 2 + (i + (Math.round(track / 5) - track / 5)) * 24;
    if (n % 30 === 0)
      text(
        { 0: "N", 90: "E", 180: "S", 270: "W" }[n] ||
          String(n).padStart(3, "0"),
        x,
        16,
        18,
        green,
        "center",
      );
    box(x, n % 10 ? 45 : 36, 2, n % 10 ? 8 : 17, green);
  }
  text("▲", L + W / 2, 49, 23, white, "center");
  positionFields.slice(0, 3).forEach((k, i) => {
    const x = L + (i * W) / 3;
    chip(i, prefs[k], x + 5, 78, W / 3 - 10, 19);
    text(
      values[prefs[k]] || "---",
      x + W / 6,
      111,
      24,
      green,
      "center",
      W / 3 - 8,
    );
  });
  box(L + 4, 130, W - 8, 100, black);
  text("POSITION", L + 12, 147, 19, cyan);
  coordinates(pos).forEach((s, i) => text(s, L + 14, 176 + i * 31, 24, green));
  text(prefs.time, L + W - 14, 148, 19, cyan, "right");
  text(clock(), L + W - 13, 188, 22, green, "right", 188);
  chip(3, prefs.refType, L + 5, B - 51, 77);
  chip(5, id || "_____", L + 89, B - 51, 105);
  chip(4, prefs.refDir, L + 201, B - 51, 81);
  text(
    reference ? compass(b) + " " + lengthText(d) : "---°   ---",
    635,
    B - 51,
    21,
    green,
    "right",
    191,
  );
  if (
    values.MSA === "---" &&
    [prefs.position1, prefs.position2, prefs.position3].includes("MSA")
  )
    text("MSA UNAVAILABLE", L + W / 2, B - 14, 17, yellow, "center");
  canvas.ariaLabel +=
    " " +
    positionFields
      .slice(0, 3)
      .map((k) => prefs[k])
      .join(" ") +
    " " +
    prefs.refType +
    " " +
    (id || "____") +
    " " +
    prefs.refDir;
}
function drawOther(L, B) {
  const W = 640 - L,
    cx = L + W / 2,
    group = memberGroup();
  const heading = (s) =>
    text(s.toUpperCase(), cx, 19, 22, white, "center", W - 18);
  const value = (s, x, y, w, hi = false, align = "left", font = 24) => {
    hi = hi && highlight;
    if (hi) box(x, y - 15, w, 30, green);
    text(
      s,
      align === "right" ? x + w - 5 : x + 5,
      y + 1,
      font,
      hi ? black : green,
      align,
      w - 10,
    );
  };
  const rows = (items, first = 0, top = 40, step = 36, offset = 0) => {
    const n = Math.floor((B - top - 4) / step);
    const start = clamp(first - n + 2, 0, Math.max(0, items.length - n));
    box(L + 4, top, W - 8, B - 3 - top, black);
    if (!items.length) text("NONE", L + 17, top + 22, 23, green);
    items.slice(start, start + n).forEach((r, i) => {
      const active = cursor && first === i + start;
      const y = top + step * (i + 0.5);
      if (typeof r === "string") value(r, L + 10, y, W - 26, active);
      else if (r.length === 2) {
        const split = r[1].toString().length > 9 ? 0.45 : 0.6;
        text(
          r[0],
          L + 14,
          y + 1,
          22,
          offset ? green : cyan,
          "left",
          W * split - 14,
        );
        value(
          r[1],
          L + W * split,
          y,
          W * (1 - split) - 14,
          active,
          "right",
          24,
        );
      } else {
        let xx = L + 9;
        r.forEach(([s, fraction], j) => {
          const width = (W - 22) * fraction;
          value(s, xx, y, width, active && j === offset, "left", 22);
          xx += width;
        });
      }
    });
    if (items.length > n)
      box(
        630,
        top + ((B - top - 4) * start) / items.length,
        5,
        ((B - top - 4) * n) / items.length,
        cyan,
      );
  };
  if (page === "TRAFFIC") {
    scope(
      displayInk(),
      traffic,
      track,
      [L, 0, W, B],
      "page",
      cursor && highlight ? sel : -1,
    );
    canvas.ariaLabel +=
      "  " +
      traffic.source +
      " " +
      traffic.mode +
      " " +
      traffic.status +
      " " +
      traffic.range[1] +
      " NM " +
      traffic.inView.length +
      " targets " +
      (traffic.noAlerts ? "No traffic alerts " : "") +
      (traffic.noAltitude ? "Relative altitude invalid " : "") +
      traffic.inView.map((t) => t.kind).join(" ") +
      (traffic.pending ? (traffic.operating ? " ADS OFF?" : " ADS ON?") : "");
    return true;
  }
  if (page === "ADSB") {
    statusPage(L, B);
    return true;
  }
  if (page === "TERRAIN") {
    drawTerrain(L, B);
    return true;
  }
  if (page === "POSITION") {
    drawPosition(L, B);
    return true;
  }
  if (page === "SAT") {
    const pending = acquiring && !gpsLost();
    canvas.ariaLabel += pending
      ? searchingSky
        ? " Searching Sky"
        : " Acquiring"
      : gpsLost()
        ? " INTEG"
        : noWaas()
          ? " 3D NAV"
          : " 3D DIFF NAV";
    const q = L + W * 0.26,
      y = B * (compact ? 0.32 : 0.24),
      r = Math.min(W * 0.2, y - 7);
    const top = 2 * y,
      floor = compact ? B : B - 90;
    box(L + 3, 1, W / 2 - 5, top, black);
    box(L + 3, top + 6, W - 6, floor - top - 9, black);
    for (let i = 1; i <= 3; i++)
      box(L + 3, top + ((floor - top - 27) * i) / 4, W - 6, 1, cyan);
    circle(q, y, r, cyan);
    circle(q, y, r * 0.55, cyan);
    for (const [i, letter] of ["N", "E", "S", "W"].entries())
      text(
        letter,
        q + (r + 12) * Math.sin((i * Math.PI) / 2),
        y - (r - 10) * Math.cos((i * Math.PI) / 2),
        16,
        cyan,
        "center",
      );
    const satellites =
      gpsLost() || (pending && searchingSky)
        ? []
        : sky(pos, Date.now()).slice(0, 12);
    const used = satellites.filter((s) => s.el >= 8 || s.id === faultPRN);
    const fix = solveSky(used, new Map([[faultPRN, 500]]));
    if (fix.excluded) canvas.ariaLabel += " FDE Excluded PRN " + fix.excluded;
    if (pending && satellites.length) canvas.ariaLabel += " Hollow bars";
    else if (satellites.length)
      canvas.ariaLabel += " Tracking " + satellites.length;
    satellites.forEach(({ id, az, el }, i) => {
      const v = r * (1 - el / 90),
        excluded = id === fix.excluded,
        unused = !pending && el < 8 && !excluded;
      text(
        String(id).padStart(2, "0"),
        q + Math.sin(az) * v,
        y - Math.cos(az) * v,
        compact ? 14 : 17,
        excluded || unused ? cyan : green,
        "center",
      );
      const x = L + 10 + (i * (W - 18)) / 12,
        width = (W - 18) / 12 - 5,
        h = (floor - top - 39) * (0.35 + (0.65 * el) / 90),
        base = floor - 26;
      box(x, base - h, width, h, pending || excluded || unused ? cyan : green);
      if (pending || excluded)
        box(x + 2, base - h + 2, width - 4, h - 4, black);
      if (excluded) {
        for (let j = 2; j < h - 3; j += 5)
          for (let k = 2; k < width - 3; k += 5)
            box(x + k, base - h + j, 2.5, 2.5, cyan);
      } else if (!pending && !unused && !noWaas() && h >= 18)
        text("D", x + width / 2, base - 10, 16, black, "center");
      text(
        String(id).padStart(2, "0"),
        x + width / 2,
        floor - 14,
        16,
        white,
        "center",
      );
    });
    const key = compact ? "ALT" : prefs.satField;
    const field = {
      ALT: altText(altitude),
      GS:
        Math.round(speed * distanceRatio()) +
        " " +
        prefs.distance.split(" / ")[1],
      MSA: safeField([pos]),
      TRK: compass(track),
    }[key];
    const active = cursor && !compact && (highlight || ui.active),
      valid = !pending && !gpsLost() && !!fix.horizontal;
    const status = pending
      ? searchingSky
        ? "SEARCHING SKY"
        : "ACQUIRING SAT"
      : gpsLost()
        ? "INTEG • SIM"
        : noWaas()
          ? "3D NAV"
          : "3D DIFF NAV";
    const unitError = noWaas() ? 25 : 9;
    const merit = (n) => (valid ? altText(n * unitError) : "---");
    const measures = [
      ["HFOM", merit(fix.horizontal)],
      ["VFOM", merit(fix.vertical)],
      [
        "EPU",
        valid
          ? (
              ((fix.horizontal * unitError * 2) / 6076.12) *
              distanceRatio()
            ).toFixed(2) + distUnit()
          : "---",
      ],
    ];
    text("STATUS", cx + 8, 12, 17, cyan);
    box(cx + 7, 22, W / 2 - 12, top * 0.23, black);
    text(status, cx + 11, 22 + top * 0.115, 21, green, "left", W / 2 - 19);
    box(cx + W * 0.19, 26 + top * 0.23, W * 0.31 - 6, top * 0.77 - 26, black);
    measures.forEach(([label, v], i) => {
      const h = 26 + top * 0.23 + ((i + 0.5) * (top * 0.77 - 26)) / 3;
      text(label, cx + W * 0.175, h, 17, cyan, "right");
      text(v, 627, h, 19, green, "right", W * 0.31 - 16);
    });
    if (!compact) {
      canvas.ariaLabel += " Field " + key;
      const columns = [
        [
          "POSITION",
          ...(!pending && !gpsLost() ? coordinates(pos) : ["---", "---"]),
        ],
        ["TIME", pending ? "---" : clock()],
        [key, field],
      ];
      columns.forEach(([title, ...vals], i) => {
        const x = L + 6 + W * [0, 0.43, 0.75][i],
          width = W * [0.42, 0.31, 0.23][i];
        text(title, x + 3, floor + 12, 17, cyan);
        box(x, floor + 23, width, B - floor - 26, black);
        if (i === 2 && active) box(x, floor + 23, width, B - floor - 26, green);
        vals.forEach((v, j) =>
          text(
            v,
            x + 3,
            floor + (vals.length === 1 ? 53 : 39 + j * 27),
            21,
            i === 2 && active ? black : green,
            "left",
            width - 6,
          ),
        );
      });
    }
    return true;
  }
  if (page === "VNAV") {
    const profile = verticalProfile();
    heading("Vertical Navigation");
    canvas.ariaLabel +=
      " Target " +
      vnav.alt +
      " " +
      (profile.agl ? "AGL" : "MSL") +
      " " +
      vnav.offset +
      (profile.after ? " After " : " Before ") +
      profile.dest +
      " Rate " +
      vnav.rate +
      " VSR " +
      profile.display +
      " Descent " +
      profile.timer +
      (profileDraft
        ? " Digit " + profileDraft.caret + " " + profileDraft.value
        : "");
    const step = (B - 42) / 4;
    function vfield(i, val, left, width, y) {
      const x = L + left * W + 4;
      box(x, y - 18, width * W - 7, 37, black);
      if (profileDraft && i === sel) {
        const { caret, value: digits } = profileDraft;
        const decimal = profileNumber(i).decimal;
        const s = decimal
          ? digits.slice(0, -1) + "." + digits.slice(-1)
          : digits;
        const col = caret + (decimal && caret === 3 ? 1 : 0);
        const label = s + " " + val.split(" ").at(-1);
        const cw = Math.min(16, (width * W - 16) / label.length);
        for (let j = 0; j < label.length; j++) {
          const hi = j === col && highlight;
          if (hi) box(x + 4 + j * cw, y - 15, cw, 30, green);
          text(
            label[j],
            x + 4 + (j + 0.5) * cw,
            y,
            23,
            hi ? black : green,
            "center",
            cw,
          );
        }
      } else
        value(val, x + 2, y, width * W - 10, cursor && i === sel, "left", 23);
    }
    const y = (i) => 40 + step * (i + 0.63);
    text("TARGET ALTITUDE", cx, y(0) - 32, 20, cyan, "center");
    vfield(0, altText(vnav.alt), 0.12, 0.37, y(0));
    vfield(1, profile.agl ? "Above Wpt" : "MSL", 0.49, 0.39, y(0));
    text("TARGET POSITION", cx, y(1) - 32, 20, cyan, "center");
    vfield(2, lengthText(vnav.offset), 0.05, 0.3, y(1));
    vfield(3, profile.after ? "After" : "Before", 0.35, 0.3, y(1));
    vfield(4, profile.dest, 0.65, 0.3, y(1));
    text("VS PROFILE", L + W * 0.26, y(2) - 32, 20, cyan, "center");
    text("VSR", L + W * 0.75, y(2) - 32, 20, cyan, "center");
    vfield(5, verticalText(vnav.rate), 0.05, 0.43, y(2));
    vfield(-1, verticalText(profile.display), 0.52, 0.43, y(2));
    text(
      profileDraft?.error ||
        (profile.timer === "INHIBITED"
          ? "VNAV INHIBITED"
          : "BEGIN DESCENT  " + profile.timer),
      cx,
      y(3) - 10,
      23,
      white,
      "center",
      W - 25,
    );
    return true;
  }
  if (group === "AUX") {
    heading(titles[page]);
    rows(auxItems(), sel, 40, compact ? 42 : 48);
    return true;
  }
  if (group === "NRST") {
    if (page !== "NRST") heading(titles[page]);
    const list = nearestRows(),
      remote = ["CENTER", "FSS"].includes(page);
    const count =
      page === "NRST" || page === "AIRSPACE"
        ? compact
          ? 3
          : 4
        : compact
          ? 5
          : 8;
    if (remote) {
      const row = list[sel];
      if (!row) {
        rows([], 0);
        return true;
      }
      const { id, p, d, b } = row;
      box(L + 4, 40, W - 8, B - 44, black);
      value((sel + 1).toString(), L + 14, 68, 33, cursor && !freqFocus);
      value(id + "  " + p[3], L + 60, 68, W - 82);
      text("BRG", L + 21, 122, 21, cyan);
      value(deg(b), L + 85, 122, 100);
      text("DIS", cx, 122, 21, cyan);
      value(d.toFixed(1) + " NM", cx + 54, 122, W / 2 - 70);
      const channels = p[6] || [[p[4], p[5]]];
      const n = compact ? 2 : 5;
      const start = Math.max(
        0,
        Math.min(remoteChannel - n + 1, channels.length - n),
      );
      channels.slice(start, start + n).forEach(([f, note], i) => {
        const y = 166 + i * 42;
        text(note || "FREQ", L + 18, y, 19, cyan, "left", W - 215);
        value(
          displayFreq(f),
          640 - 190,
          y,
          173,
          cursor && freqFocus && start + i === remoteChannel,
        );
      });
      canvas.ariaLabel +=
        " Site " +
        id +
        " " +
        p[3] +
        " " +
        channels.length +
        " channels " +
        (freqFocus ? "Frequency " : "") +
        displayFreq(nearFrequency(row)) +
        " " +
        (channels[remoteChannel]?.[1] || "");
      return true;
    }
    if (page === "NRST") {
      const rows = list.map((row) => {
        const { id, d, b } = row,
          a = facilities[id];
        const [radio, f] = airportRadio(a);
        return {
          id,
          radio,
          frequency: f ? displayFreq(f) : "___.___",
          bearing: compass(b),
          distance: (d * distanceRatio()).toFixed(1),
          apr: bestApproach(procedures?.airports[id]),
          length: dimension(a?.runways[0]?.[1]),
        };
      });
      nearestAirports(lcd, displayInk(), {
        rows,
        sel,
        focus: cursor && highlight,
        onRadio: freqFocus,
        unit: distUnit(),
      });
      if (cursor && rows[sel])
        canvas.ariaLabel +=
          " " +
          (freqFocus
            ? "Frequency " + rows[sel].frequency
            : "Airport " + rows[sel].id);
      return true;
    }
    if (page === "AIRSPACE") {
      if (list[sel])
        canvas.ariaLabel +=
          " Airspace " + list[sel].bounds[0] + " " + list[sel].status;
      const step = (B - 50) / count,
        start = clamp(sel - count + 1, 0, Math.max(0, list.length - count));
      box(L + 4, 36, W - 8, B - 44, cyan);
      box(L + 6, 38, W - 12, B - 48, black);
      if (list.length > count) {
        const height = B - 54;
        box(
          631,
          40 + (height * start) / list.length,
          5,
          (height * count) / list.length,
          cyan,
        );
      }
      list.slice(start, start + count).forEach((a, i) => {
        const [id, name] = a.bounds;
        const y = 39 + step * i;
        const title = (name || id).replace(/ CLASS [BCD].*$/, "");
        value(
          title,
          L + 10,
          y + step * 0.27,
          W - 30,
          cursor && sel === start + i,
        );
        text(a.status, L + 23, y + step * 0.72, 21, green, "left", W - 134);
        if (a.minutes != null)
          text(
            duration(a.minutes * 60).slice(3),
            620,
            y + step * 0.72,
            21,
            green,
            "right",
          );
        if (i < count - 1) box(L + 9, y + step - 1, W - 22, 2, cyan);
      });
      if (!list.length) text("NO AIRSPACE ALERTS", cx, 94, 22, green, "center");
      else
        for (let i = list.length; i < count; i++)
          text(
            "----------------------",
            L + 15,
            39 + step * (i + 0.3),
            23,
            green,
            "left",
            W - 30,
          );
      return true;
    }
    const format = ({ id, p, d, b }) => {
      const end =
        page === "N_VOR"
          ? displayFreq(Number(p[4]) * 1000)
          : page === "N_NDB"
            ? p[4] + " kHz"
            : page === "AIRSPACE"
              ? "EDGE"
              : "";
      return [
        [id, 0.27],
        [deg(b), 0.2],
        [d.toFixed(1), 0.21],
        [end, 0.32],
      ];
    };
    [
      "IDENT",
      "BRG",
      "DIS NM",
      ["N_NDB", "N_VOR"].includes(page) ? "FREQ" : "",
    ].forEach((s, i) =>
      text(s, L + 14 + [0, 0.27, 0.47, 0.68][i] * (W - 22), 52, 17, cyan),
    );
    rows(
      list.map(format),
      sel,
      68,
      Math.floor((B - 72) / count),
      freqFocus ? 3 : 0,
    );
    if (!list.length) text("WITHIN 200 NM", L + 116, 90, 20, cyan);
    return true;
  }
  if (group !== "WPT" && page !== "NAVCOM") return false;
  const isCom = page === "NAVCOM",
    id = isCom ? navcom : wayptID(),
    p = isCom ? pts.get(id) : wptRecord(id);
  const name = isCom
    ? id === airportChoices().at(-1)
      ? "ARRIVAL"
      : id === airportChoices()[0]
        ? "DEPART"
        : "ENROUTE"
    : wptType() === "APT"
      ? "APT"
      : page === "USER"
        ? "USR"
        : page;
  if (page === "USER") {
    if (!ui.active?.userEditor) userDisplay(L, B, id, p);
    return true;
  }
  if (["WPT", "RUNWAY", "FREQUENCY", "NAVCOM"].includes(page))
    return airportDisplay(name, id);
  const offset = 66;
  text(name, L + 6, 23, 21, white, "left", offset - 11);
  box(L + offset, 4, W - offset - 4, 37, black);
  if (searching) {
    text(
      edit.padEnd(5, "_").split("").join(" "),
      L + offset + 8,
      23,
      24,
      green,
    );

    box(L + offset + 8 + letter * 24.48, 36, 14, 3, cyan);
  } else value(id || "_____", L + offset + 4, 22, 107, cursor && !sel);
  if (lookupError)
    text(lookupError, 632, 23, 18, yellow, "right", W - offset - 137);
  else if (returnNearest) {
    const active = cursor && sel === -1 && highlight;
    if (cursor && sel === -1) canvas.ariaLabel += " Done?";
    if (active) box(532, 6, 101, 33, white);
    text("Done?", 624, 23, 22, active ? blue : white, "right");
  } else if (wptType() === "APT")
    text("⊙  Public", 624, 23, 22, green, "right");
  const a = facilities[id];
  if (procedurePage()) {
    const fields = procedureFields(),
      item = procedurePreview();
    const isApproach = page === "APT_APR";
    const preview = !item
      ? null
      : isApproach
        ? item
        : {
            final: item.fixes.map((id) => ({
              id,
              lat: pts.get(id)[0],
              lon: pts.get(id)[1],
            })),
            transitions: { PREVIEW: [] },
            transition: "PREVIEW",
            missed: [],
          };
    const focus = cursor && (highlight || !!ui.active) ? sel : -1;
    approachPage(lcd, displayInk(), {
      airport: id,
      pick: fields[0]?.value || "____",
      transition: fields[1]?.value || "____",
      frequency:
        isApproach && channelOf(item)?.frequency
          ? displayFreq(channelOf(item).frequency)
          : "",
      page: "WPT",
      selected: -1,
      choices: [],
      approachFocus: focus === 1,
      transitionFocus: focus === 2,
      terminal: isApproach
        ? null
        : {
            name: page,
            second: fields[1]?.title,
            third: fields[2]?.title,
            value: fields[2]?.value,
            focus: focus === 3,
          },
      preview: preview ? (x, y, w, h) => sketch(x, y, w, h, preview) : null,
    });
    canvas.ariaLabel +=
      " " +
      fields.map((f) => f.title + " " + f.value).join(" ") +
      (item?.waas ? " WAAS " + item.waas.ident : "") +
      (cursor && sel > 0 ? " Edit " + fields[sel - 1]?.title : "");
  } else if (p) {
    box(L + 4, 52, W - 8, B - 56, black);
    const loc = coordinates(p);
    const [d, b] = vector(pos, p);
    const info = a
      ? [
          ["NAME", p[3]],
          ["CITY", a.city],
          ["ELEV", Math.round(+p[4]) + " FT"],
          ["FUEL", a.fuel || "---"],
          ["POSITION", loc.join("  ")],
          ["ARTCC / FSS", a.center + " / " + a.fss],
        ]
      : [
          ["NAME", p[3] || id],
          ["TYPE", page === "INT" ? "INTERSECTION" : page],
          ...(p[4]
            ? [["FREQ", p[4] + (page === "NDB" ? " kHz" : " MHz")]]
            : []),
          ["LAT", loc[0]],
          ["LON", loc[1]],
          ["FROM P.POS", compass(b) + "  " + lengthText(d)],
        ];
    if (page === "INT") {
      const refs = nearby("N_VOR", p).slice(0, 1);
      info.splice(
        0,
        2,
        ...refs.map((r) => {
          const [d, b] = vector(r.p, p);
          return ["REF " + r.id, compass(b) + "   " + lengthText(d)];
        }),
      );
      info[info.length - 1] = ["FROM P.POS", compass(b) + "  " + lengthText(d)];
    }
    if (p[5]) {
      info.splice(page === "INT" ? 1 : 2, 0, ["REGION", p[5]]);
      canvas.ariaLabel += " Region " + p[5];
    }
    info.forEach(([key, s], i) => {
      const y = 52 + ((i + 0.5) * (B - 60)) / info.length;
      text(key, L + 11, y, 18, cyan, "left", 121);
      value(
        s,
        L + 137,
        y,
        W - 147,
        cursor &&
          ((sel === 1 && key === "FREQ") || (nameField() && key === "NAME")),
        "left",
        23,
      );
    });
  } else {
    box(L + 4, 48, W - 8, B - 52, black);
    text("NO WAYPOINT", cx, 88, 23, cyan, "center");
  }
  return true;
}

function draw() {
  autoTransfer();
  lcd.begin(compact);
  drawFrame();
  // Provide the LCD text to clients that cannot read a bitmap canvas.
  const words = lcd.words.join(" ");
  if (canvas.textContent !== words) canvas.textContent = words;
}
let headingReference = prefs.bearing;
function drawFrame() {
  if (power && !boot && headingReference !== prefs.bearing) {
    headingReference = prefs.bearing;
    if (headingReference === "User Mag")
      announce("User Magnetic Variation is active");
  }
  updateAvailability();
  syncOutputs();
  if (traffic.installed) {
    traffic.update(ownship(), page);
    updateTrafficStrip();
  }
  if (power) captureMessage();
  drawBody();
  if (!power) return;
  if (boot) {
    canvas.ariaLabel = drawBoot(canvas.height);
    return;
  }
  if (ui.active) {
    if (ui.active.userEditor)
      userDisplay(compact ? 151 : 130, canvas.height - 28, "", null, {
        ...ui.active.userEditor,
        sel: ui.active.sel,
        draft: ui.active.draft,
        error: ui.active.error,
      });
    else if (ui.active.selfTest) drawSelfTest(canvas.height);
    else if (ui.active.area)
      airspacePage(lcd, displayInk(), ui.active, highlight);
    else if (ui.active.waypoint)
      fplPrompt(lcd, displayInk(), {
        title: "Remove Waypoint",
        message: "Remove " + ui.active.waypoint + "?",
        choice: ui.active.sel,
      });
    else if (!ui.active.stored)
      ui.paint({
        lcd,
        L: compact ? 151 : 130,
        B: canvas.height - 28,
        box,
        text,
        blue,
        cyan,
        white,
        green,
        black,
        yellow,
      });
    canvas.ariaLabel += "  " + ui.code();
  }
  if (terrainPopup && hazard && page !== "TERRAIN") drawTerrainPopup();
  else if (traffic.popup) {
    alertWindow(
      displayInk(),
      traffic,
      track,
      compact ? 151 : 130,
      canvas.height - 28,
    );
    canvas.ariaLabel += "  Traffic Alert ENT TRFC PAGE CLR PREV PAGE";
  }
}
function drawBody() {
  const H = canvas.height,
    L = compact ? 151 : 130,
    B = H - 28,
    W = 640 - L;
  box(0, 0, 640, H, black);
  $("#lesson").textContent = flightLegend();
  instrument();
  $("#play").textContent = running ? "Ⅱ　Pause" : "▶　Run";
  $("time").textContent = new Date(elapsed * 1000).toISOString().slice(11, 19);
  canvas.setAttribute(
    "aria-label",
    power
      ? page +
          " to " +
          plan[index] +
          " " +
          (confirming ? "Confirm " : "") +
          (page === "DIRECT" ? edit : "") +
          " COM " +
          (failedRadios[0] ? "FAIL" : freq[0].join(" ")) +
          " " +
          phase +
          " " +
          (entries()[sel] || "") +
          " " +
          (titles[page] || "") +
          " " +
          (cursor ? "cursor " + sel : "") +
          " " +
          (memberGroup() === "WPT"
            ? wayptID()
            : page === "NAVCOM"
              ? navcom
              : "") +
          " VLOC " +
          (radioUnavailable(1) ? "FAIL" : freq[1].join(" ")) +
          (ident ? " ID" : "") +
          (squelch ? "" : " RX") +
          " " +
          (subpage || "")
      : "Power off",
  );
  const station = power && !boot ? tunedStation() : null;
  if (duplicateTargets.has(plan))
    canvas.ariaLabel +=
      " Selected " +
      routePoint(plan[index])[2] +
      " " +
      routePoint(plan[index])[4];
  if (mic !== "Idle") canvas.ariaLabel += " MIC " + mic;
  if (equipment.has("comLink")) canvas.ariaLabel += " COM board 121.500";
  if (equipment.has("lowPower")) canvas.ariaLabel += " COM reduced power";
  sound.update(
    power && !boot && !failedRadios[0] && !squelch && mic !== "TX",
    ident && station?.id,
    levels,
  );
  if (!power) return;
  let [distance, bearing] = leg();
  if (activeArc()) {
    const arc = activeArc();
    const state = arcGuidance(arc, pos, vector);
    distance = arcDistance(arc, pos, target(), vector);
    canvas.ariaLabel +=
      " ARC " +
      arc.station +
      " " +
      arc.turn +
      " DME " +
      state.range.toFixed(2) +
      " DTK " +
      Math.round(state.course);
  }
  let data = [
    ["DIS", (distance * distanceRatio()).toFixed(1), distUnit()],
    ["DTK", compass(course()), ""],
    ["BRG", compass(bearing), ""],
    ["GS", Math.round(speed * distanceRatio()), prefs.distance.split(" / ")[1]],
    ["TRK", compass(track), ""],
    [
      "ETE",
      Math.floor((distance / speed) * 60) +
        ":" +
        String(Math.floor((distance / speed) * 3600) % 60).padStart(2, "0"),
      "",
    ],
  ];
  data.push(
    ["WPT", plan[index], ""],
    ["ALT", ...altText(altitude).split(" ")],
    ["XTK", (Math.abs(deviation()) * distanceRatio()).toFixed(2), distUnit()],
    ["TKE", deg(track - course()), ""],
  );
  if (fields[fieldKey()].some((n) => n >= 10) || prefs.vlocField === "VSR") {
    const profile = verticalProfile();
    data.push([
      "VSR",
      profile.nearAltitude
        ? "---"
        : verticalText(profile.display).split(" ")[0],
      "",
    ]);
    const visible = fields[fieldKey()];
    for (const [id, reading] of [
      ["MSA", visible.includes(11) ? safeField([pos]) : "---"],
      ["ESA", visible.includes(12) ? remainingGrid() : "---"],
    ]) {
      const [v, u = ""] = reading.split(" ");
      data.push([id, v, u]);
    }
  }
  if (gpsLost() && !dr)
    data.forEach((row) => {
      if (row[0] !== "WPT") row[1] = "---";
    });
  if (stopAtGap)
    for (const row of data) {
      if (row[0] === "WPT" && manualSequence(stopAtGap)) row[1] = "man seq";
      if (["DIS", "BRG", "DTK", "ETE", "XTK", "TKE", "VSR"].includes(row[0]))
        row[1] = "---";
    }
  drawRadios(L, B, data, station);
  if (page === "MSG" && !equipment.has("processor")) {
    const under = messageResume?.under;
    if (under && !compact) c.drawImage(under, L, 0, W, B, L, 0, W, B);
    const visible = messagePage(lcd, displayInk(), reminders, sel);
    canvas.ariaLabel +=
      " Messages " +
      (sel + 1) +
      " of " +
      Math.max(reminders.length, 1) +
      " " +
      visible.join(" • ");
    return;
  }
  if (equipment.has("processor")) {
    box(0, 0, 640, H, black);
    text("MAIN processor requires service", 320, H / 2, 27, yellow, "center");
    canvas.ariaLabel = "MAIN processor requires service";
    return;
  }
  if (page === "MAP" || page === "NAV") {
    drawNav(L, B, data);
    return;
  }
  if (page === "TRANSFER") {
    transferPage(L, B);
    return;
  }
  if (page === "CATALOG") {
    const editor = ui.stack.find((dialog) => dialog.stored);
    if (editor) {
      drawStoredPlan(editor);
      return;
    }
    catalogDisplay(
      lcd,
      displayInk(),
      catalogOrder().map((i) => ({
        number: i + 1,
        name: catalogLabel(i),
      })),
      sel,
      cursor,
      highlight,
      catalogCapacity,
    );
    return;
  }
  if (page === "FPL" || page === "REMOVE") {
    drawFpl();
    return;
  }
  if ((mainGroup() || page === "VNAV") && drawOther(L, B)) return;
  if (procPages.includes(page)) {
    procedureDisplay(L, B);
    return;
  }
  if (page === "DIRECT" && !adding) {
    directDisplay();
    return;
  }
  const title = {
    DIRECT: "Add Waypoint",
  }[page];
  text(title.toUpperCase(), L + W / 2, 21, 23, white, "center");
  box(L + 4, 42, W - 8, B - 44, black);
  const row = (s, i, col = green) =>
    text(s, L + 18, 72 + i * 37, 24, col, "left", W - 32);
  let list = entries();
  if (list.length) {
    let n = Math.floor((B - 46) / 37),
      start = Math.max(0, sel - n + 1);
    list.slice(start, start + n).forEach((s, i) => {
      let hi =
        i + start === sel && (!["FPL", "CATALOG"].includes(page) || cursor);
      if (hi) box(L + 9, 55 + 37 * i, W - 18, 34, cyan);
      row(s, i, hi ? black : green);
    });
  } else if (page === "DIRECT") {
    let id = edit,
      p =
        page === "DIRECT" && directLeg?.id === id && directLeg.waypoints
          ? point(directLeg.waypoints[directLeg.idx])
          : pts.get(id);
    for (let j = 0; j < 5; j++) {
      const x = L + 18 + j * 25,
        hi = !confirming && j === letter;
      if (hi) box(x, 55, 24, 32, green);
      text(id[j] || "_", x + 12, 72, 26, hi ? black : green, "center");
    }
    if (p) {
      row(p[3] || p[2], 1);
      row(coordinates(p).join("  "), 2);
      row(
        p[2] +
          "  " +
          (p[4] || "") +
          (p[2] === "APT" ? " ft" : p[2] === "NAV" ? " MHz" : ""),
        3,
      );
    } else row(edit ? "Waypoint not found" : "Enter identifier", 1, yellow);

    row(
      confirming ? (adding ? "Add?  ENT" : "Activate?  ENT") : "ENT to review",
      4,
      cyan,
    );
  }
}
// The large knob selects a field until a character edit has started.
let directField = 0,
  directTyping = false,
  queryText = "",
  candidates = [];
const directFields = ["IDENT", "NAME", "CITY", "FPL", "NRST", "CRS"];
function matchingRecords(id) {
  const main = pts.get(id),
    ndb = db.facilities.ndb?.[id];
  return [
    ...new Set([main, ...(db.duplicates?.[id] || []), ndb].filter(Boolean)),
  ].sort((a, b) => vector(pos, a)[0] - vector(pos, b)[0]);
}
function directRecord() {
  if (duplicateChoice?.id === edit) return duplicateChoice.record;
  if (directLeg?.id === edit && directLeg.waypoints)
    return point(directLeg.waypoints[directLeg.idx]);
  return pts.get(edit);
}
function matchFacility() {
  const q = queryText.trimStart();
  candidates = q
    ? airports
        .filter(([id, p]) => {
          const value = directField === 1 ? p[3] : facilities[id]?.city;
          return value?.split("/").some((part) => part.startsWith(q));
        })
        .sort((a, b) => vector(pos, a[1])[0] - vector(pos, b[1])[0])
    : [];
  edit = candidates[0]?.[0] || "";
}
function directList() {
  const fpl = directField === 3;
  const list = fpl
    ? plan.map((id, idx) => ({ id, idx, waypoints: flying() ? legs : null }))
    : nearby("NRST", pos, prefs.runway, prefs.surface);
  if (!list.length) {
    ui.message("Nearest airports", "No airports match criteria");
    return;
  }
  ui.menu(
    fpl ? "Active Flight Plan" : "Nearest Airports",
    list.map((r) =>
      action(
        r.id,
        () => {
          ui.close();
          edit = r.id;
          directLeg = fpl ? r : null;
          directTyping = false;
          directField = 0;
          confirming = true;
          directCourse = null;
        },
        fpl ? pts.get(r.id)?.[3] || "" : lengthText(r.d),
      ),
    ),
    {
      sel: fpl ? index : 0,
      caption: fpl ? "FPL" : "NEAREST",
      window: {
        dim: false,
        minWidth: compact ? 66 : 80,
        maxRows: compact ? 5 : 9,
        right: fpl ? (compact ? 148 : 205) : compact ? 238 : 300,
        offset: compact ? 12 : 48,
      },
    },
  );
}
function directTurn(inner, step) {
  if (adding) {
    confirming = false;
    editKnob(inner, step);
    return;
  }
  if (!inner && !directTyping) {
    directField = confirming
      ? 5
      : boundedIndex(directField + step, directFields.length);
    confirming = false;
    queryText = "";
    candidates = [];
    return;
  }
  if (directField === 3 || directField === 4) {
    directList();
    return;
  }
  if (directField === 5) {
    if (validFix(edit)) courseMenu(true);
    return;
  }
  if (!directTyping) {
    duplicateChoice = null;
    directTyping = true;
    letter = 0;
    queryText = "";
    edit = "";
    directLeg = null;
    directCourse = null;
  }
  confirming = false;
  if (!directField) {
    editKnob(inner, step);
    return;
  }
  if (!inner) letter = mod(letter + step, 20);
  else {
    const chars = " ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
    queryText = (
      queryText.padEnd(20).slice(0, letter) +
      chars[mod(chars.indexOf(queryText[letter] || " ") + step, chars.length)] +
      queryText.slice(letter + 1)
    ).trimEnd();
    matchFacility();
  }
}
function directKey(k) {
  resetBlink();
  duplicateChoice = null;
  if (directField > 2 || confirming) directField = 0;
  if (!directTyping) {
    edit = queryText = "";
    letter = 0;
  }
  confirming = false;
  directTyping = true;
  directLeg = null;
  directCourse = null;
  const max = directField ? 20 : 5;
  let q = directField ? queryText : edit;
  if (k === "Backspace") {
    q = q.slice(0, -1);
    letter = Math.min(q.length, max - 1);
  } else {
    // Discard a suggested suffix when switching from the ring to typing.
    q =
      q.padEnd(letter).slice(0, letter) +
      k.toUpperCase() +
      (directField ? q.slice(letter + 1) : "");
    letter = Math.min(max - 1, letter + 1);
  }
  if (directField) {
    queryText = q;
    matchFacility();
  } else edit = q;
}
function directDisplay() {
  const p = directRecord();
  const details = p
    ? p[2] === "APT"
      ? p[5] || ""
      : p[2] === "NAV"
        ? p[4] + " MHz"
        : p[2] === "NDB"
          ? p[4] + " kHz"
          : p[2]
    : "";
  const status =
    !p && directTyping && (directField || edit.length === 5)
      ? "No match"
      : candidates.length > 1
        ? candidates.length + " matches"
        : directCourse != null
          ? "CRS TRUE"
          : "";
  directPage(lcd, displayInk(), {
    id: edit,
    record: p,
    details,
    field: directField,
    typing: directTyping,
    caret: letter,
    highlight: highlight || !!ui.active,
    name: directField === 1 && directTyping ? queryText : p?.[3],
    city:
      directField === 2 && directTyping
        ? queryText
        : facilities[edit]?.city?.split(",")[0],
    position: p ? coordinates(p) : null,
    route: plan[index],
    nearest: nearby("NRST", pos, prefs.runway, prefs.surface)[0]?.id,
    course:
      directCourse != null
        ? deg(directCourse) + "T"
        : p
          ? compass(vector(pos, p)[1])
          : "",
    confirming,
    status,
  });
  canvas.ariaLabel += " " + directFields[directField] + " " + status;
}
function direct(add = false, id = "", selected = null) {
  duplicateChoice = null;
  directField = 0;
  directTyping = false;
  queryText = "";
  candidates = [];
  directCourse = null;
  directLeg = selected;
  insertAt = sel;
  adding = add;
  edit = id;
  letter = 0;
  show("DIRECT");
  if (id) {
    confirming = selected !== null;
    draw();
  }
}
function selectedLeg() {
  const row = planRows()[sel];
  if (row?.missedIndex != null) {
    const i = row.missedIndex;
    return {
      id: approach.missed[i].id,
      idx: i,
      waypoints: approach.missed,
      missed: true,
      holding: !!row.holding,
    };
  }
  if (!row?.id) return null;
  if (row.routeIndex != null) return { id: row.id, idx: row.routeIndex };
  if (["MA", "SUSP", "HOLD", "END"].includes(phase)) return null;
  const idx =
    sel -
    planRows().findIndex((r) => r.procedure === "approach") -
    1 -
    (row.holdLeg ? 1 : 0);
  const waypoints = flying() ? legs : sequence(approach);
  return waypoints[idx] ? { id: waypoints[idx].id, idx, waypoints } : null;
}
function activateSelected(selected, fromHere = false) {
  const { idx, waypoints } = selected;
  if (selected.missed) {
    if (!base) base = { plan, index, origin };
    maneuver = goAround = intercept = null;
    if (!fromHere && !idx) {
      missed();
      return;
    }
    legs = [...approach.missed];
    plan = legs.map((l) => l.id);
    phase = "MA";
    activate(idx, fromHere || !idx ? pos : point(legs[idx - 1]));
    notice = "Missed approach • " + selected.id;
    return;
  }
  if (fromHere && !waypoints && !flying())
    savedRoute ??= { plan, index, origin };
  if (!fromHere && savedRoute?.plan === plan) savedRoute = null;
  if (waypoints) {
    if (!base) base = { plan, index, origin };
    legs = waypoints;
    plan = legs.map((l) => l.id);
    phase = "APR";
    setupApproach();
    intercept = null;
    gps = true;
  }
  activate(
    idx,
    fromHere || !idx
      ? pos
      : waypoints
        ? point(legs[idx - 1])
        : pts.get(plan[idx - 1]),
  );
}
// Spell from the cursor out. A detent replaces the suffix, never the prefix.
// Keep keyboard entry literal, including partial identifiers and Backspace.
const identChars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
function completeIdent(prefix, kind) {
  if (!prefix || prefix.length === 5 || kind === "USER") return prefix;
  const ndb = kind === "NDB";
  const ids = ndb ? Object.keys(db.facilities.ndb || {}) : pts.keys();
  let best;
  for (const id of ids) {
    if (!id.startsWith(prefix) || id.length > 5) continue;
    const type = ndb ? "NDB" : pts.get(id)[2];
    if (type === "TEMP" || (kind && type !== kind)) continue;
    if (id === prefix) return id;
    // The rotary alphabet puts digits after Z. A shorter exact match wins.
    if (!best) best = id;
    else {
      for (let i = prefix.length; i < 5; i++) {
        if (id[i] === best[i]) continue;
        if (
          identChars.indexOf(id[i] || " ") < identChars.indexOf(best[i] || " ")
        )
          best = id;
        break;
      }
    }
  }
  return best || prefix;
}
function editKnob(inner, step) {
  if (!inner) {
    letter = mod(letter + step, 5);
    return;
  }
  const kind = searching ? wptType() : null;
  // Use the continental US initial detent observed on both Portland units.
  const initialK = !letter && !edit && step > 0 && (!kind || kind === "APT");
  const chars = kind === "USER" ? " " + identChars : identChars;
  const current = chars.indexOf(edit[letter] || " ");
  const start = current === -1 && step < 0 ? 0 : current;
  const next = initialK ? "K" : chars[mod(start + step, chars.length)];
  const prefix = edit.padEnd(5).slice(0, letter);
  edit = next === " " ? prefix.trimEnd() : completeIdent(prefix + next, kind);
}
function nameField() {
  if (page === "WPT" && sel === 2) return "City";
  if (
    ((page === "WPT" || page === "NDB") && sel === 1) ||
    (page === "VOR" && sel === 2)
  )
    return "Facility Name";
}
function editFacility() {
  const kind = wptType(),
    label = nameField();
  const source =
    kind === "APT"
      ? airports
      : kind === "NDB"
        ? Object.entries(db.facilities.ndb)
        : symbols.filter(([, v]) => v[2] === "NAV");
  const query = { value: "" };
  let matches = [];
  const row = entry(label, query, "value", 24, (q) => {
    if (!q) return "ENTER NAME";
    matches = source
      .filter(([id, p]) =>
        (label === "City" ? facilities[id]?.city : p[3])
          ?.split("/")
          .some((v) => v.trim().startsWith(q)),
      )
      .sort((a, b) => vector(pos, a[1])[0] - vector(pos, b[1])[0]);
    if (!matches.length) return "NO MATCH";
  });
  const select = (id) => {
    lookup[kind] = id;
    show(page);
  };
  row.accepted = () => {
    if (matches.length === 1) return select(matches[0][0]);
    ui.menu(
      "Select Waypoint",
      matches.slice(0, 75).map(([id, p]) => action(id, () => select(id), p[3])),
    );
  };
  ui.open("Find Waypoint", [row]);
}
function beginLookup() {
  searching = true;
  letter = 0;
  edit = "";
  lookupError = "";
}
function chooseLookup() {
  const kind = wptType();
  const p = wptRecord(edit);
  if (
    kind === "USER" &&
    edit !== "PPOS" &&
    !pts.has(edit) &&
    !p &&
    /^[A-Z0-9]{1,5}$/.test(edit)
  ) {
    if (userPoints.size >= 1000) {
      lookupError = "USER DATABASE FULL";
      draw();
      return;
    }
    searching = false;
    markPoint(pos, "", edit);
    return;
  }
  if (wptRecord(edit)?.[2] !== kind) {
    lookupError = "NOT FOUND";
    draw();
    return;
  }
  lookup[kind] = edit;
  show(page);
  if (kind === "USER") cursor = true;
}
function enterPage() {
  if (page === "POSITION" && cursor) {
    positionChoice();
    return;
  }
  if (page === "TRAFFIC") {
    if (cursor && sel === 1 && traffic.pending) {
      traffic.setMode(!traffic.operating);
      if (traffic.live && traffic.operating) getTraffic();
    }
    return;
  }
  if (returnNearest && cursor && sel === -1 && !searching) {
    returnToNrst();
    return;
  }
  if (fieldMode) {
    const list = fields[fieldKey()];
    if (fieldList) {
      list[sel] = fieldChoice;
      rememberFields();
      fieldList = false;
      sel = mod(sel + 1, list.length);
    } else {
      fieldList = true;
      fieldChoice =
        list[sel] < trafficFields().length
          ? list[sel]
          : defaults[fieldKey()][sel];
    }
  } else if (page === "MAP" && cursor) {
    if (measure) {
      if (measure.fixed) {
        measure = null;
        cursor = false;
      } else {
        measure.start = panLocation || pos;
        measure.fixed = true;
      }
      return;
    }
    if (pointerFix) {
      const offset = [...mapPointer];
      openWpt(pointerFix);
      reviewReturn = () => {
        show("MAP");
        cursor = true;
        mapPointer = offset;
        draw();
      };
    } else mapPointOptions();
  } else if (page === "NAVCOM" && cursor) {
    if (!sel) {
      if (subpage) navcom = airportChoices()[pick];
      subpage = "";
      if (aptRows(navcom).length) sel = 1;
    } else selectFrequency(aptRows(navcom)[sel - 1]);
  } else if (memberGroup() === "WPT" && cursor) {
    if (searching) chooseLookup();
    else if (!sel) {
      if (page === "USER" && !wayptID()) {
        beginLookup();
        return;
      }
      if (wptRows().length || page === "VOR") sel = 1;
      else cursor = false;
    } else if (page === "FREQUENCY") selectFrequency(wptRows()[sel - 1]);
    else if (nameField()) editFacility();
    else if (page === "VOR")
      tune(Math.round(Number(wptRecord(wayptID())?.[4]) * 1000));
    else if (subpage) subpage = "";
    else if (procedurePage()) {
      if (sel < procedureFields().length) sel++;
      else cursor = false;
    } else cursor = false;
  } else if (memberGroup() === "NRST" && cursor) {
    const row = nearestRows()[sel];
    if (!row) return;
    if (page === "AIRSPACE") {
      airspaceDetails(row);
      return;
    }
    if (freqFocus) tune(nearFrequency(row));
    else if (["CENTER", "FSS"].includes(page)) {
      freqFocus = true;
      remoteChannel = 0;
    } else if (page !== "AIRSPACE") {
      const source = { page, sel, id: row.id };
      openWpt(row.id, row.p[2]);
      returnNearest = source;
      cursor = true;
      sel = -1;
    }
  } else if (memberGroup() === "AUX" && cursor) {
    aux.open(auxItems()[sel]);
  } else if (page === "VNAV" && cursor) acceptProfileField();
}
function turnCursor(inner, step) {
  if (page === "SAT" && !compact) {
    if (inner) {
      const choices = ["ALT", "GS", "MSA", "TRK"];
      ui.menu(
        "Select Field Type",
        choices.map((key) =>
          action(key, () => {
            prefs.satField = key;
            persist();
            ui.back();
          }),
        ),
        { sel: Math.max(0, choices.indexOf(prefs.satField)) },
      );
    }
    return;
  }
  if (page === "POSITION") {
    if (inner) positionChoice();
    else sel = boundedIndex(sel + step, prefs.refType === "WPT" ? 6 : 5);
    return;
  }
  if (page === "TRAFFIC") {
    if (inner) traffic.turn(sel, step);
    else {
      const next = boundedIndex(sel + step, 2);
      if (next !== sel) traffic.pending = false;
      sel = next;
    }
    return;
  }
  if (fieldMode) {
    const list = fields[fieldKey()];
    if (inner || fieldList) {
      const opening = !fieldList;
      if (opening) {
        fieldList = true;
        fieldChoice =
          list[sel] < trafficFields().length
            ? list[sel]
            : defaults[fieldKey()][sel];
      }
      const next = boundedIndex(fieldChoice + step, trafficFields().length);
      if (!opening && next === fieldChoice) return false;
      fieldChoice = next;
    } else {
      const next = boundedIndex(sel + step, list.length);
      if (next === sel) return false;
      sel = next;
    }
  } else if (page === "MAP") {
    const i = inner ? 1 : 0;
    const next = clamp(mapPointer[i] + step, -240, 240);
    if (next === mapPointer[i]) return false;
    mapPointer[i] = next;
  } else if (page === "VNAV") {
    editProfile(inner, step);
  } else if (page === "NAVCOM") {
    if (subpage || (!sel && inner)) {
      const list = airportChoices();
      pick = boundedIndex(
        (subpage ? pick : list.indexOf(navcom)) + step,
        list.length,
      );
      subpage = "com";
    } else changeFrequencyRow(navcom, step);
  } else if (memberGroup() === "WPT") {
    const list = wptRows(),
      picker = page === "RUNWAY";
    if (returnNearest && sel === -1 && inner) return;
    if (searching || (!sel && inner)) {
      if (!searching) beginLookup();
      lookupError = "";
      editKnob(inner, step);
    } else if (page === "USER" && isUser(wayptID()) && sel !== -1) {
      if (step > 0) markPoint(pts.get(wayptID()), wayptID(), "", false, 1);
      else if (returnNearest) sel = -1;
    } else if (page === "FREQUENCY") {
      changeFrequencyRow(wayptID(), step);
    } else if (inner && nameField()) {
      editFacility();
      ui.turn(true, step);
    } else if (inner && procedurePage()) {
      pickProcedureField();
    } else if ((subpage || inner) && picker && list.length) {
      if (subpage === "pick") pick = boundedIndex(pick + step, list.length);
      else priorPick = pick;
      subpage = "pick";
    } else {
      const extra = returnNearest ? 1 : 0;
      const fields = procedurePage()
        ? procedureFields().length
        : picker
          ? Math.min(list.length, 1)
          : ["VOR", "WPT"].includes(page)
            ? 2
            : page === "NDB"
              ? 1
              : list.length;
      sel = boundedIndex(sel + step + extra, 1 + fields + extra) - extra;
    }
  } else if (memberGroup() === "NRST") {
    const list = nearestRows();
    if (!list.length) return;
    if (["CENTER", "FSS"].includes(page)) {
      if (inner && !freqFocus) {
        sel = boundedIndex(sel + step, list.length);
        remoteChannel = 0;
      } else {
        const next = boundedIndex(
          (freqFocus ? remoteChannel + 1 : 0) + step,
          (list[sel].p[6]?.length || 1) + 1,
        );
        freqFocus = next > 0;
        remoteChannel = Math.max(0, next - 1);
      }
    } else if (!inner) {
      if (
        (step > 0 && !freqFocus && nearFrequency(list[sel])) ||
        (step < 0 && freqFocus)
      )
        freqFocus = !freqFocus;
      else {
        const next = boundedIndex(sel + step, list.length);
        if (next === sel) return;
        sel = next;
        freqFocus = step < 0 && !!nearFrequency(list[sel]);
      }
    }
  } else if (memberGroup() === "AUX") {
    sel = boundedIndex(sel + step, auxItems().length);
  }
}
function pageDirect() {
  if (page === "MAP" && cursor) return pointerFix;
  if (
    memberGroup() === "NRST" &&
    !["CENTER", "FSS", "AIRSPACE"].includes(page)
  ) {
    const row = nearestRows()[sel];
    if (row && pts.get(row.id)?.[2] === row.p[2]) return row.id;
  }
  if (memberGroup() === "WPT" && pts.get(wayptID())?.[2] === wptType())
    return wayptID();
  if (page === "NAVCOM") return navcom;
  return "";
}
function enter() {
  if (traffic.popup) {
    traffic.popup = false;
    show("TRAFFIC");
    return;
  }
  if (terrainPopup && hazard) {
    terrainPopup = false;
    show("TERRAIN");
    return;
  }
  resetBlink();
  if (boot) {
    bootStep();
    return;
  }
  if (ui.active) {
    ui.enter();
    draw();
    return;
  }
  if (mainGroup() || page === "VNAV") {
    enterPage();
    draw();
    return;
  }
  if (page === "FPL" && legDialog) {
    const d = legDialog;
    legDialog = null;
    if (!d.choice) d.commit();
    draw();
    return;
  }
  if (fplField >= 0) {
    selectFplColumn();
    draw();
    return;
  }
  if (page === "TRANSFER") {
    if (!cursor) cursor = true;
    else if (sel < 2) sel = files[fileNo].legs?.length === 0 ? 2 : sel + 1;
    else doTransfer();
    draw();
    return;
  }
  if (page === "CATALOG") {
    if (!catalog.length) {
      catalogEdit(0);
      draw();
      return;
    }
    if (!cursor) {
      cursor = true;
      draw();
      return;
    }
    catalogEdit(catalogOrder()[sel]);
    draw();
    return;
  }
  if (page === "REMOVE") {
    if (!sel) {
      plan.splice(pendingRemoval, 1);
      if (pendingRemoval < index) {
        index--;
        if (pendingRemoval === index)
          origin = index ? pts.get(plan[index - 1]) : pos;
      } else if (pendingRemoval === index) {
        index = Math.min(index, plan.length - 1);
        origin = pos;
        arrived = false;
        directFromHere = true;
      }
      if (auto) track = leg()[1];
    }
    returnToPlan(pendingRemoval);
    return;
  }
  if (procPages.includes(page)) {
    procedureEnter();
    return;
  }
  if (page === "FPL" && cursor && planRows()[sel]?.manual) return;
  if (page === "FPL" && cursor && planRows()[sel]?.procedure) {
    reviewProcedure(planRows()[sel].procedure);
    return;
  }
  if (page === "FPL" && cursor && selectedLeg()?.idx) {
    confirmLeg(selectedLeg());
    draw();
    return;
  }
  if (page === "FPL" && approach) {
    chosenAirport = null;
    show("PROC");
    return;
  }
  if (page === "DIRECT") {
    if (!adding && !confirming) {
      if (directField === 3 || directField === 4) {
        directList();
        draw();
        return;
      }
      if (directField === 5 && validFix(edit)) {
        courseMenu(true);
        draw();
        return;
      }
      if (directField && candidates.length > 1) {
        ui.menu(
          "Select Waypoint",
          candidates.slice(0, 50).map(([id, p]) =>
            action(
              id,
              () => {
                ui.close();
                edit = id;
                directTyping = false;
                directField = 0;
                confirming = true;
                candidates = [];
              },
              p[3],
            ),
          ),
        );
        draw();
        return;
      }
      const matches = matchingRecords(edit);
      if (
        !directField &&
        !directLeg &&
        !duplicateChoice &&
        matches.length > 1
      ) {
        ui.open(
          "Duplicate Waypoints",
          matches.map((record) =>
            action(
              (record[2] === "NAV" ? "VOR" : record[2]) + " " + edit,
              () => {
                duplicateChoice = { id: edit, record };
                ui.back();
                confirming = true;
                directTyping = false;
              },
              record[3] +
                " " +
                (record[4] || "") +
                (record[5] ? " • " + record[5] : ""),
            ),
          ),
        );
        draw();
        return;
      }
      if (directRecord()) {
        confirming = true;
        directTyping = false;
        directField = 0;
        draw();
      }
      return;
    }
    if (confirming && directLeg?.id === edit) {
      if (phase === "SUSP" && !directLeg.fromPlan && !directLeg.missed) {
        const fix = point(activeLeg());
        const name = edit;
        removeApproach();
        if (!pts.has(name))
          pts.set(name, [...fix.slice(0, 2), "TEMP", "MAP", ""]);
        divert(name);
        return;
      }
      activateSelected(directLeg, true);
      return;
    }
    if (!pts.has(edit)) return;
    if (!confirming) {
      confirming = true;
      draw();
      return;
    }
    if (adding) {
      if (plan.length === 1 && pts.get(plan[0])?.[2] === "TEMP") {
        plan = [edit];
        activate(0);
        returnToPlan(0);
        return;
      }
      insertWaypoint(edit, insertAt);
    } else {
      divert(
        edit,
        duplicateChoice?.id === edit ? duplicateChoice.record : null,
      );
    }
  } else if (page === "FPL") {
    if (
      cursor &&
      planRows()[sel]?.blank &&
      (routeInfo()?.arrival || routeInfo()?.departure)
    ) {
      ui.message("Flight plan", "Remove terminal procedures first");
      draw();
      return;
    }
    if (sel === plan.length && (routeInfo()?.arrival || routeInfo()?.departure))
      ui.message("Flight plan", "Remove terminal procedures first");
    else if (sel === plan.length) direct(true);
    else if (cursor) activate(sel, sel ? pts.get(plan[sel - 1]) : pos);
  } else show(lastMain);
}
function clear() {
  if (boot) return;
  if (page === "VNAV" && profileDraft && !ui.active) {
    profileDraft = null;
    draw();
    return;
  }
  if (page === "MSG" && !ui.active) return toggleMessages();
  if (traffic.popup) {
    traffic.popup = false;
    draw();
    return;
  }
  if (terrainPopup && hazard) {
    terrainPopup = false;
    draw();
    return;
  }
  if (ui.active) {
    if (ui.active.clear && !ui.active.draft) ui.active.clear();
    else if (ui.active.stored && !ui.active.draft && ui.active.sel > 0)
      clearStoredWaypoint(ui.active);
    else ui.cancel();
    draw();
    return;
  }
  if (legDialog) {
    legDialog = null;
    draw();
    return;
  }
  if (fplField >= 0) {
    cursor = false;
    fplField = -1;
    draw();
    return;
  }
  if (page === "FPL" && cursor && planRows()[sel]?.holdLeg) {
    if (planRows()[sel].holding)
      ui.message("Holding pattern", "Cannot remove this hold");
    else removeInitialHold();
    draw();
    return;
  }
  if (page === "FPL" && cursor && planRows()[sel]?.procedure) {
    removeProcedure(planRows()[sel].procedure);
    draw();
    return;
  }
  if (page === "TRAFFIC" && cursor) {
    if (traffic.pending) traffic.pending = false;
    else cursor = false;
    draw();
    return;
  }
  if (page === "TERRAIN") {
    toggleTerrainAviation();
    draw();
    return;
  }
  if (reviewReturn && !searching && !subpage && !cursor) {
    reviewReturn();
    return;
  }
  if (returnNearest && !searching && !subpage) {
    returnToNrst();
    return;
  }
  if (fieldList) {
    fieldList = false;
    draw();
    return;
  }
  if (searching) {
    searching = false;
    lookupError = "";
    draw();
    return;
  }
  if (subpage) {
    if (subpage === "pick") pick = priorPick;
    if (memberGroup() === "AUX") sel = pick;
    subpage = "";
    draw();
    return;
  }
  if (!["FPL", "CATALOG"].includes(page) && cursor) {
    show(page);
    return;
  }
  if (
    page === "VNAV" ||
    page === "MSG" ||
    (page === "DIRECT" && !confirming && !adding)
  ) {
    show(lastMain);
    return;
  }
  if (page === "REMOVE") {
    returnToPlan(pendingRemoval);
    return;
  }
  if (page === "DIRECT" && adding && !confirming) {
    returnToPlan(insertAt);
    return;
  }
  if (page === "CATALOG") {
    show("FPL");
    return;
  }
  if (procPages.includes(page)) {
    if (page === "HOLD_CONFIRM" && draft.wptAction != null) {
      show("APT_APR");
      return;
    }
    const resume =
      page === "HOLD_CONFIRM" || page === "PREVIEW" ? draft.transition : null;
    show(
      {
        PROC: lastMain,
        APPROACH: "PROC",
        TRANS: "APPROACH",
        HOLD_CONFIRM: "TRANS",
        PREVIEW: "TRANS",
      }[page],
    );
    if (resume) {
      sel = Math.max(0, procItems().indexOf(resume));
      draw();
    }
    return;
  }
  if (page === "FPL" && approach) {
    show(lastMain);
    return;
  }
  if (
    page === "FPL" &&
    cursor &&
    routeInfo() &&
    (routeInfo().arrival || routeInfo().departure)
  ) {
    ui.message("Flight plan", "Remove terminal procedures first");
    draw();
    return;
  }
  if (page === "MAP") detail = (detail + 1) % 4;
  else if (page === "DIRECT" && confirming && directLeg?.fromPlan)
    return returnToPlan(insertAt);
  else if (page === "DIRECT" && confirming) {
    confirming = false;
    directField = 0;
    directTyping = false;
  } else if (page === "FPL" && cursor && sel < plan.length && plan.length > 1) {
    pendingRemoval = sel;
    show("REMOVE");
  } else show(lastMain);
  draw();
}
function rotate(left, inner, step) {
  if (equipment.has("processor") && (left || !ui.active)) return;
  if (boot === 4 && !left && userPoints.size) {
    userNo = boundedIndex(userNo + step, userPoints.size);
    draw();
    return;
  }
  if (boot) return;
  if (!left && ui.active) {
    const moved = ui.turn(inner, step);
    draw();
    return moved;
  }
  if (!left && legDialog) {
    if (!legDialog.to)
      legDialog.choice = boundedIndex(legDialog.choice + step, 2);
    draw();
    return;
  }
  if (!left && fplField >= 0) {
    resetBlink();
    if (inner) selectFplColumn();
    else fplField = boundedIndex(fplField + step, planColumns().length);
    draw();
    return;
  }
  if (!left && page === "MSG") {
    sel = boundedIndex(sel + step, Math.max(reminders.length, 1));
    draw();
    return;
  }
  resetBlink();
  if (!power) return;
  if (left) {
    if (radioUnavailable(radio)) return;
    radioActivity();
    let increment = radio ? 50 : 25,
      low = radio ? 108 : 118,
      count = radio ? 10 : 19;
    let f = freq[radio][1],
      mhz = Math.floor(f / 1000);
    if (!radio && inner && prefs.spacing === "8.33 kHz") {
      const channels = Array.from({ length: 200 }, (_, i) => 5 * i).filter(
        (n) => n % 25 !== 20,
      );
      freq[radio][1] =
        mhz * 1000 +
        channels[mod(channels.indexOf(f % 1000) + step, channels.length)];
      draw();
      return;
    }
    freq[radio][1] = inner
      ? mhz * 1000 + mod((f % 1000) + step * increment, 1000)
      : (low + mod(mhz - low + step, count)) * 1000 + (f % 1000);
  } else if (trafficPages().FPL.includes(page) && inner && !cursor) {
    const pages = trafficPages().FPL;
    const next = pages[boundedIndex(pages.indexOf(page) + step, pages.length)];
    if (next === page) return false;
    show(next);
    cursor = false;
  } else if (page === "TRANSFER" && cursor) {
    if (!inner) sel = boundedIndex(sel + step, 3);
    else if (!sel) fileNo = boundedIndex(fileNo + step, files.length);
    else if (sel === 1)
      slotNo =
        1 +
        boundedIndex(
          slotNo - 1 + step,
          Math.min(catalogCapacity, catalog.length + 1),
        );
  } else if (page === "FPL" && cursor && inner && !approach) {
    if (routeInfo()?.arrival || routeInfo()?.departure)
      ui.message("Flight plan", "Remove terminal procedures first");
    else {
      direct(true);
      editKnob(inner, step);
    }
  } else if (page === "DIRECT") {
    directTurn(inner, step);
  } else if (["FPL", "CATALOG"].includes(page) && !cursor) {
    return;
  } else if (["FPL", "REMOVE", "CATALOG", "MSG", ...procPages].includes(page)) {
    const next = boundedIndex(sel + step, entries().length);
    if (next === sel) return false;
    sel = next;
  } else if (cursor) {
    if (turnCursor(inner, step) === false) return false;
  } else if (pageTurn(inner, step) === false) return false;
  draw();
}
function push(left) {
  if (equipment.has("processor") && (left || !ui.active)) return;
  if (boot) return;
  if (!left && ui.active) {
    if (ui.active.userEditor) {
      ui.close();
      cursor = false;
    } else ui.cancel();
    draw();
    return;
  }
  if (!left && legDialog) {
    legDialog = null;
    draw();
    return;
  }
  if (!left && fplField >= 0) {
    cursor = false;
    fplField = -1;
    draw();
    return;
  }
  if (!left && measure) {
    measure = null;
    cursor = false;
    draw();
    return;
  }
  resetBlink();
  if (!power) return;
  if (left) {
    radio = 1 - radio;
    radioActivity();
  } else if (page === "TRANSFER") {
    cursor = !cursor;
    sel = 0;
  } else if (page === "POSITION" && !cursor && prefs.refType === "WPT") {
    cursor = true;
    sel = 5;
  } else if (page === "DIRECT") show(lastMain);
  else if (cursor) {
    profileDraft = null;
    traffic.pending = false;
    if (subpage && memberGroup() === "AUX") sel = pick;
    if (subpage === "pick") pick = priorPick;
    frequencyInfo = false;
    remoteChannel = 0;
    freqFocus = false;
    cursor = searching = fieldMode = fieldList = false;
    subpage = lookupError = "";
    pointerFix = null;
    mapPointer = [0, 0];
  } else if (
    !["NAV", "POSITION", "TERRAIN", "SAT", "ADSB"].includes(page) &&
    (memberGroup() || page === "VNAV")
  ) {
    cursor = true;
    sel = returnNearest ? -1 : 0;
  }
  draw();
}
bindDials({
  rotate,
  push,
  volume,
  course: turnCourseDial,
  heading: turnHeadingDial,
});
// MSG is an interruption. Preserve the active row, drafts and nested menus.
function toggleMessages() {
  if (page === "MSG") {
    if (!messageResume) return show(lastMain);
    ({
      page,
      sel,
      cursor,
      confirming,
      fplField,
      legDialog,
      stack: ui.stack,
    } = messageResume);
    messageResume = null;
    resetBlink();
    draw();
    return;
  }
  let under;
  if (!compact) {
    under = document.createElement("canvas");
    under.width = canvas.width;
    under.height = canvas.height;
    under.getContext("2d").drawImage(canvas, 0, 0);
  }
  messageResume = {
    under,
    page,
    sel,
    cursor,
    confirming,
    fplField,
    legDialog,
    stack: ui.stack,
  };
  page = "MSG";
  sel = 0;
  cursor = confirming = false;
  legDialog = null;
  fplField = -1;
  ui.close();
  unread = false;
  draw();
}
const keys = {
  com: () => !radioUnavailable(0) && freq[0].reverse(),
  vloc: () => !radioUnavailable(1) && freq[1].reverse(),
  direct: () => {
    if (
      page === "DIRECT" &&
      confirming &&
      directLeg?.fromPlan &&
      (directLeg.idx || directLeg.missed)
    ) {
      const leg = directLeg;
      returnToPlan(insertAt);
      confirmLeg(leg);
      return;
    }
    if (page === "NDB" || page === "N_NDB") {
      const ndb = page === "NDB" ? wayptID() : nearestRows()[sel]?.id;
      if (ndb && db.facilities.ndb[ndb]) {
        direct(false, ndb);
        duplicateChoice = { id: ndb, record: db.facilities.ndb[ndb] };
        draw();
        return;
      }
    }
    const selected = page === "FPL" && cursor ? selectedLeg() : null;
    if (page === "MAP" && cursor && !fieldMode && !pointerFix && panLocation) {
      let key = "+MAP";
      for (let n = 1; pts.has(key) && pts.get(key)[2] !== "TEMP"; n++)
        key = "M" + String(n).padStart(4, "0");
      pts.set(key, [...panLocation.slice(0, 2), "TEMP", "Map pointer", ""]);
      direct(false, key);
      return;
    }
    const id = selected?.id || pageDirect();
    const fallback = id
      ? null
      : { id: plan[index], idx: index, waypoints: flying() ? legs : null };
    direct(
      false,
      id || plan[index],
      selected ? { ...selected, fromPlan: true } : null,
    );
    if (fallback) directLeg = fallback;
  },
  FPL: () => show(trafficPages().FPL.includes(page) ? lastMain : "FPL"),
  MSG: toggleMessages,
  VNAV: () => show(page === "VNAV" ? lastMain : "VNAV"),
  menu: channelMenu,
  enter,
  clear,
  out: () => changeRange(1),
  in: () => changeRange(-1),
  CDI: () => {
    if (cdiDisabled) return announce("CDI key disabled");
    gps = !gps;
    locTransition = 0;
    sourceOverride = true;
  },
  PROC: () => {
    const id = page === "FPL" && cursor ? selectedLeg()?.id : pageDirect();
    chosenAirport = pts.get(id)?.[2] === "APT" ? id : null;
    show(procPages.includes(page) ? lastMain : "PROC");
  },
  OBS: () => {
    if (!obs && gps && (gpsLost() || plan[index] === "PPOS" || !plan[index])) {
      announce("OBS not available");
      return;
    }
    if (stopAtGap) {
      stopAtGap = "";
      obs = false;
      origin = pos;
      directFromHere = true;
      if (auto) track = leg()[1];
      announce("Sequencing resumed");
      return;
    }
    if (customHold?.path) {
      obs = !obs;
      announce(obs ? "Hold resumed" : "Exit armed");
      return;
    }
    if (!phase && !gps && externalOBS) {
      announce("Use external course selector");
      return;
    }
    if (!phase && !gps) {
      const vor = { crs: vorCourse };
      ui.open("VOR Course", [
        number("CRS TRUE", vor, "crs", 0, 359, 1, "°"),
        action("Accept?", () => {
          vorCourse = vor.crs;
          ui.close();
        }),
      ]);
      return;
    }
    if (!phase && obs) {
      obsCourse = null;
      origin = index && !directFromHere ? pts.get(plan[index - 1]) : pos;
    } else if (!phase && !obs) {
      if (parallel) {
        announce("OBS not available");
        return;
      }
      obsCourse = externalOBS ? externalCourse : course();
      obsOrigin();
    }

    if (vectorSuspend()) {
      announce("Vectors to final • intercept course");
      return;
    }
    if (phase === "SUSP") {
      missed();
      return;
    }
    if (phase === "MA" && manualClimb && activeLeg()?.id === "CLIMB") {
      manualClimb = false;
      activate(index + 1, pos);
      cueLeg();
      announce("Climb leg sequenced • DTK " + compass(course()));
      return;
    }
    if (phase === "HOLD") {
      obs = !obs;
      notice = obs ? "Hold resumed" : "Exit hold at " + plan[index];
      return;
    }
    if (phase === "END") return;
    if (inHILPT()) {
      obs = !obs;
      announce(
        obs
          ? "Hold suspended • additional circuit"
          : "Exit hold at " + plan[index],
      );
      return;
    }
    if (isFinal() && index >= guidance().faf) {
      announce("OBS not available");
      return;
    }
    obs = !obs;
    if (!phase && obs && !externalOBS) courseMenu(false);
    if (!obs && arrived && index < plan.length - 1) {
      activate(index + 1, target());
      checkGap();
    }
  },
};
document
  .querySelectorAll("article button:not(.knob button):not(.dial):not(.card)")
  .forEach((b) => {
    const k = b.id || b.textContent;
    const hold =
      k === "clear"
        ? () => {
            if (power) show("NAV");
          }
        : k === "com"
          ? () => {
              if (power && !radioUnavailable(0)) {
                freq[0][0] = 121500;
                radio = 0;
                draw();
              }
            }
          : null;
    bindKey(
      b,
      () => {
        if (!power) return;
        if (
          equipment.has("processor") &&
          (!ui.active || !["enter", "clear"].includes(k))
        )
          return;
        if (boot) {
          if (k === "enter") bootStep();
          return;
        }
        if (ui.active?.selfTest && !["enter", "clear"].includes(k)) return;
        if (k === "menu" && ui.active) {
          if (ui.active.menu) ui.active.menu();
          else ui.cancel();
          draw();
          return;
        }
        if (stuckKey && k === stuckKey) {
          stuckKey = "";
          announce("Key released");
          draw();
          return;
        }
        if (k === "com" || k === "vloc") radioActivity();
        keys[k]();
        draw();
      },
      hold,
      k === "com" ? 2000 : 900,
    );
  });
window.onkeydown = (e) => {
  if (
    !power ||
    $("dialog[open]") ||
    e.ctrlKey ||
    e.metaKey ||
    e.altKey ||
    e.target.closest?.(".instrument-jumps") ||
    ["SELECT", "INPUT"].includes(e.target.tagName)
  )
    return;
  if (
    equipment.has("processor") &&
    (!ui.active ||
      ![
        "Enter",
        "Escape",
        "ArrowRight",
        "ArrowLeft",
        "ArrowUp",
        "ArrowDown",
      ].includes(e.key))
  )
    return;
  if (boot && e.key !== "Enter" && boot !== 4) return;
  let k = e.key;
  if (k.startsWith("Arrow"))
    rotate(
      false,
      ["ArrowUp", "ArrowDown"].includes(k),
      ["ArrowUp", "ArrowRight"].includes(k) ? 1 : -1,
    );
  else if (k === "Enter") enter();
  else if (k === "Escape") clear();
  else if (k === "/") push(false);
  else if (ui.active) ui.type(k);
  else if (cursor && nameField() && /^[A-Za-z0-9]$/.test(k)) {
    editFacility();
    ui.type(k);
  } else if (
    memberGroup() === "WPT" &&
    cursor &&
    !sel &&
    /^[a-z0-9]$/i.test(k)
  ) {
    if (!searching) {
      beginLookup();
      edit = "";
    }
    lookupError = "";
    edit = edit.slice(0, letter) + k.toUpperCase();
    letter = Math.min(4, letter + 1);
  } else if (
    page === "DIRECT" &&
    (k === "Backspace" ||
      /^[a-z0-9]$/i.test(k) ||
      (k === " " && directField > 0))
  ) {
    directKey(k);
  } else if (searching && k === "Backspace") {
    edit = edit.slice(0, -1);
    letter = edit.length;
  } else return;
  e.preventDefault();
  draw();
};
function model(small) {
  const restartIntro = compact !== small && (boot === 1 || boot === 2);
  if (page === "MSG" && messageResume) toggleMessages();
  const startup = ui.active?.selfTest;
  if (!startup) ui.close();
  if (compact !== small) automaticCrossfill = false;
  if (small) equipment.disconnectFifthPort();
  compact = small;
  save("compact", small);
  $("#help").hash = small ? "gns-430w" : "gns-530w";
  applyDisplay();
  if (fplField >= 0) fplField = Math.min(fplField, planColumns().length - 1);
  if (auxItems()) sel = Math.min(sel, auxItems().length - 1);
  if (!trafficPages().NAV.includes(positions.NAV)) positions.NAV = "NAV";
  if (!receiverGroup(lastMain)) lastMain = "NAV";
  if (!compact && page === "POSITION") {
    page = "NAV";
    preparePage();
    cursor = false;
  }
  if (page === "VNAV" && compact) preparePage();
  if (fieldMode) {
    fieldMode = cursor = fieldList = false;
    sel = 0;
  }
  canvas.height = small ? 341 : 468;
  $("article").classList.toggle("compact", small);
  $("strong").textContent = small ? "GNS 430W" : "GNS 530W";
  $("#big").classList.toggle("on", !small);
  $("#small").classList.toggle("on", small);
  if (restartIntro) bootStart();
  else draw();
}
$("#big").onclick = () => model(false);
$("#small").onclick = () => model(true);
$("#layer").onclick = () => {
  sectional = !sectional;
  $("#layer").classList.toggle("on", sectional);
  if (sectional && zoom > 11) zoom = 11;
  show("MAP");
};
image.onload = () => draw();
if (chart && /^chicago-\d{4}-\d{2}-\d{2}\.webp$/.test(chart.file))
  image.src = "./" + chart.file;
$("#reset").onclick = reset;
$("#play").onclick = () => {
  if (equipment.has("processor") || hasTransfer() || !navDataUsable()) return;
  if (
    boot ||
    ui.active?.selfTest ||
    (stopAtGap && auto) ||
    (gpsLost() && auto && gps && !dr)
  )
    return;
  if (!power) return;

  if ((arrived && auto) || phase === "END") {
    if (page !== "MSG") toggleMessages();
    return;
  }
  running = !running;
  draw();
};
const form = $("#setup").elements;
const tripStatus = $("#tripStatus");
const tripIsReady = () => power && !boot && !acquiring && !ui.active?.selfTest;
function savedTrip() {
  const trip = load("trip", null);
  const coordinates = (p) =>
    Array.isArray(p) &&
    p.length === 2 &&
    p.every(Number.isFinite) &&
    Math.abs(p[0]) <= 90 &&
    Math.abs(p[1]) <= 180;
  const valid =
    trip?.version === 1 &&
    validRoute(trip.route) &&
    Number.isInteger(trip.index) &&
    trip.index >= 0 &&
    trip.index < trip.route.length &&
    coordinates(trip.position) &&
    coordinates(trip.origin) &&
    [trip.altitude, trip.elapsed, trip.speed, trip.track].every(Number.isFinite) &&
    trip.speed >= 1 &&
    trip.speed <= 600 &&
    trip.track >= 0 &&
    trip.track < 360 &&
    trip.elapsed >= 0 &&
    typeof trip.auto === "boolean";
  return valid ? trip : null;
}
$("#saveTrip").onclick = () => {
  if (!tripIsReady()) return;
  const route = enroute();
  if (!validRoute(route)) {
    tripStatus.textContent = "Add a permanent waypoint before saving your trip.";
    return;
  }
  const active = currentRoute();
  const keepLeg = active === route;
  const trip = {
    version: 1,
    route,
    index: keepLeg ? base?.index ?? index : 0,
    origin: (keepLeg ? base?.origin ?? origin : pos).slice(0, 2),
    position: pos.slice(0, 2),
    altitude,
    speed,
    track: mod(track, 360),
    auto,
    elapsed,
  };
  if (!save("trip", trip)) {
    tripStatus.textContent = "Browser storage is unavailable. The trip could not be saved.";
    return;
  }
  $("#restoreTrip").disabled = false;
  tripStatus.textContent = "Trip saved in this browser.";
};
$("#restoreTrip").onclick = () => {
  const trip = savedTrip();
  if (!tripIsReady() || !trip) return;
  $("#settings").close();
  reset();
  plan = trip.route;
  index = trip.index;
  pos = trip.position;
  origin = trip.origin;
  ({ altitude, speed, track, auto, elapsed } = trip);
  selectedHeading = track;
  headingPreselected = false;
  relief.prepare(pos, 6);
  show("MAP");
};
let terrainExercise = false;
$("#aspen").onclick = () => {
  terrainExercise = true;
  form.start.value = "KASE";
  form.start.setCustomValidity("");
  form.altitude.value = 11200;
  form.speed.value = 125;
  form.track.value = 335;
  form.mode.selectedIndex = 1;
  $("#setup button").textContent = "Apply and show Terrain";
};
$("#flight").onclick = () => {
  const trip = savedTrip();
  const ready = tripIsReady();
  $("#saveTrip").disabled = !ready;
  $("#restoreTrip").disabled = !ready || !trip;
  tripStatus.textContent = !ready
    ? "Finish the power-on checks to save or restore a trip."
    : trip
      ? "Saved trip available. Restores paused."
      : "";
  terrainExercise = false;
  form.start.setCustomValidity("");
  $("#setup button").textContent = "Apply";
  form.altitude.value = Math.round(altitude);
  form.speed.value = speed;
  form.start.value = "";
  form.track.value = mod(Math.round(track), 360);
  form.mode.selectedIndex = auto ? 0 : 1;
  $("#settings").showModal();
};
form.start.oninput = () => form.start.setCustomValidity("");
$("#setup").onsubmit = (e) => {
  e.preventDefault();
  let start = form.start.value.toUpperCase();
  if (start && !pts.has(start)) {
    form.start.setCustomValidity("Waypoint not found");
    form.start.reportValidity();
    return;
  }
  if (start) {
    endProjection();
    resetDescent();
    parallel = obsCourse = customHold = null;
    obs = false;
    stopAtGap = "";
    if (flying()) restore();
    pos = origin = pts.get(start);
    arrived = false;
  }
  resetHazard();
  relief.prepare(pos, 6);
  if (Math.round(altitude) !== +form.altitude.value) pathCaptured = false;
  altitude = +form.altitude.value;
  speed = +form.speed.value;
  auto = !form.mode.selectedIndex;
  track = auto ? leg()[1] : +form.track.value;
  selectedHeading = track;
  headingPreselected = false;
  if (!auto) arrived = false;
  $("#settings").close();
  if (traffic.installed && start) {
    traffic.clear();
    if (traffic.live) {
      traffic.setMode(traffic.operating);
      getTraffic();
    } else traffic.seed(ownship());
  }
  if (terrainExercise) {
    running = false;
    vs = 0;
    verticalAuto = true;
    terrainZoom = 3;
    prefs.terrainView = "360";
    receiverState = "Normal";
    show("TERRAIN");
  } else show("MAP");
};
// Receiver state, independent of browser focus and the external trainer controls.
const routeParts = new WeakMap();
const currentRoute = () => base?.plan || plan;
const routeInfo = () => routeParts.get(currentRoute());
const enroute = () => routeInfo()?.core || currentRoute();
const reminders = [];
let boot = 0,
  bootTimer,
  bootStarted = 0,
  measure = null,
  panLocation = null,
  obsCourse = null,
  directCourse = null,
  stopAtGap = "",
  dr = null;
let arrivalKey = "",
  airspaceWarning = "",
  vnavMessage = "",
  receiverState = "Normal",
  trackHistory = [],
  lastSample = 0;
const userPoints = new Map(),
  fixPoints = [...pts].filter(([, p]) => p[2] === "FIX");
const userList = () => [...userPoints];
function refreshUsers() {
  userPoints.clear();
  for (const [id, p] of pts) if (p[2] === "USER") userPoints.set(id, p);
}

const saveUsers = () => {
  refreshUsers();
  return save(
    "users",
    userList().map(([id, p]) => [id, p[0], p[1], p[5] || ""]),
  );
};
const validFix = (k) =>
  typeof k === "string" && /^[A-Z0-9]{1,5}$/.test(k) && pts.has(k);
const validRoute = (r) =>
  Array.isArray(r) &&
  r.length > 0 &&
  r.length <= 100 &&
  r.every((id) => validFix(id) && pts.get(id)[2] !== "TEMP");
const isUser = (k) => pts.get(k)?.[2] === "USER";
function inUse(k) {
  return [currentRoute(), savedRoute?.plan || [], ...catalog].some((r) =>
    r.includes(k),
  );
}
function announce(s) {
  if (!s || s === "No new messages") return;
  if (reminders[0]?.text !== s) {
    if (page === "MSG" && sel > 0) sel = Math.min(39, sel + 1);
    reminders.unshift({ text: s });
    if (reminders.length > 40) {
      const last = reminders.findLastIndex((item) => !item.equipment);
      reminders.splice(last, 1);
    }
  }
  notice = s;
  unread = page !== "MSG";
}
function coordinates(p) {
  if (["UTM/UPS", "MGRS"].includes(prefs.position))
    return gridReference(p, prefs.position);
  if (prefs.position === "Degrees Min") return coordDmm(p);
  return p.slice(0, 2).map((v, i) => {
    const d = Math.abs(v),
      dir = i ? (v < 0 ? "W" : "E") : v < 0 ? "S" : "N";
    if (prefs.position === "Decimal") return dir + d.toFixed(5) + "°";
    const seconds = Math.round(d * 36000);
    return (
      dir +
      String(Math.floor(seconds / 36000)).padStart(i ? 3 : 2, "0") +
      "°" +
      String(Math.floor(seconds / 600) % 60).padStart(2, "0") +
      "'" +
      ((seconds % 600) / 10).toFixed(1).padStart(4, "0") +
      '"'
    );
  });
}
const distUnit = () => prefs.distance.split(" / ")[0];
const lengthText = (d) => (d * distanceRatio()).toFixed(1) + " " + distUnit();
function verticalText(rate) {
  if (rate === "---") return "---";
  return prefs.altitude === "Feet"
    ? Math.round(rate) + " FPM"
    : prefs.altitude === "Metres / sec"
      ? ((rate * 0.3048) / 60).toFixed(1) + " M/S"
      : Math.round(rate * 0.3048) + " M/MIN";
}
const altText = (d) =>
  prefs.altitude === "Feet"
    ? Math.round(d) + " FT"
    : Math.round(d * 0.3048) + " M";
function bearingVariation() {
  return prefs.bearing === "True"
    ? 0
    : prefs.bearing === "User Mag"
      ? prefs.variation
      : procedures?.variation?.[nearby("NRST", pos)[0]?.id] || 0;
}
function compass(d) {
  return deg(d - bearingVariation()) + (prefs.bearing === "True" ? "" : "M");
}
function applyDisplay() {
  setBrightness();
  persist();
}
function setBrightness() {
  const fraction = equipment.has("backlight")
    ? 0.25
    : equipment.has("cooling")
      ? 0.55
      : 1;
  canvas.style.filter =
    "brightness(" +
    Math.round(
      fraction *
        (prefs.lightMode === "Auto" ? 100 : clamp(prefs.brightness, 25, 100)),
    ) +
    "%)" +
    (compact
      ? " contrast(" +
        clamp(
          prefs.contrastMode === "Auto"
            ? 100 + prefs.autoContrast
            : prefs.contrast,
          60,
          140,
        ) +
        "%)"
      : "");
}
function resetOptions(keys) {
  for (const k of keys) prefs[k] = factory[k];
  applyDisplay();
  ui.close();
}
const aux = utilities({
  small: () => compact,
  hasTraffic: () => traffic.installed,
  ui,
  pts,
  vector,
  message: announce,
  transfer: crossfill,
  apply: applyDisplay,
  flight: () => ({
    pos,
    speed,
    track,
    alt: altitude,
    systemCdi: sensitivity(),
    safeField,
    distance: routeData().distance,
    bearing: leg()[1],
    route: currentRoute(),
    catalog,
    coordinates: coordinates(pos),
    format: compass,
  }),
  databases: () => [
    info("UNIT", compact ? "GNS 430W SIM" : "GNS 530W SIM"),
    info("NASR", db.date),
    info("CIFP", procedures?.date || "---"),
    info("EXPIRES", db.expires),
    info("SECTIONAL", chart?.date || "---"),
    info(
      "TERRAIN",
      rightSlot !== "Terrain"
        ? "NO CARD"
        : terrainUnavailable()
          ? "FAILED"
          : relief.index.base
            ? "USGS GMTED2010"
            : "NO BASE GRID",
    ),
    info("3DEP", relief.index.details[tileName(pos)] || "BASE GRID ONLY"),
    info(
      "OBSTACLES",
      rightSlot !== "Terrain"
        ? "NO CARD"
        : equipment.has("obstacles")
          ? "FAILED"
          : obstacles
            ? obstacleMeta.date
            : "NO DATA",
    ),
  ],
});
const bootStageMs = 700;
const startupPages = () => [
  "Welcome",
  "Software check",
  ...(compact
    ? ["Land, terrain and obstacles", "Aviation data", "Terrain advisory"]
    : ["Aviation data", "Land, terrain and obstacles"]),
];
function bootStart() {
  restoreEquipment();
  reminders.length = 0;
  notice = "No new messages";
  unread = false;
  faultPRN = 0;
  stuckKey = "";
  clearTimeout(restartTimer);
  clearTimeout(volTimer);
  volumeLabel = "";
  userNo = 0;
  stopTransmit();
  clearTimeout(skyTimer);
  searchingSky = false;
  aux.resetTimers();
  clearTimeout(fixTimer);
  acquiring = false;
  messageResume = null;
  resetHazard();
  ui.close();
  boot = 1;
  bootStarted = performance.now();
  applyDisplay();
  running = false;
  power = true;
  levels[0] = Math.max(1, levels[0]);
  clearInterval(bootTimer);
  bootTimer = setInterval(() => {
    if (boot !== 1 || !power) {
      clearInterval(bootTimer);
      return;
    }
    if (
      performance.now() - bootStarted >=
      startupPages().length * bootStageMs
    ) {
      boot = 2;
      clearInterval(bootTimer);
    }
    draw();
  }, bootStageMs);
  draw();
}
function bootStep() {
  if (boot === 3) return bootStart();
  if (boot === 4) {
    if (navDataUsable()) bootStart();
    return;
  }
  if (boot !== 2) return;
  boot = 0;
  terrainFailed = rightSlot !== "Terrain" || !obstacles || !relief.index.base;
  aux.selfTest(() => {
    if (!navDataUsable()) {
      boot = 4;
      draw();
      return;
    }
    catalogWarnings();
    if (prefs.bearing === "User Mag")
      announce("User Magnetic Variation is active");
    if (terrainFailed) announce("TERRAIN has failed");
    if (hasTransfer()) {
      show("TRANSFER");
      return;
    }
    acquiring = true;
    searchingSky = coldStart;
    coldStart = false;
    if (searchingSky) {
      announce("Searching the Sky");
      skyTimer = setTimeout(() => {
        searchingSky = false;
        draw();
      }, 5000);
    }
    show("SAT");
    fixTimer = setTimeout(
      () => {
        acquiring = false;
        if (
          messageResume?.page === "SAT" &&
          !messageResume.cursor &&
          !gpsLost()
        )
          messageResume.page = "MAP";
        if (
          page === "SAT" &&
          power &&
          !boot &&
          !ui.active &&
          !cursor &&
          !gpsLost()
        )
          show("MAP");
        else draw();
      },
      searchingSky ? 9500 : 4500,
    );
  });
  draw();
}
function drawSelfTest(H) {
  const [screen, rows] = ui.current();
  box(0, 0, 640, H, blue);
  text("INSTRUMENT PANEL SELF-TEST", 320, 23, 24, white, "center");
  const left = [
    ["LCDI", "Half Left"],
    ["LFLG", "Out of View"],
    ["VCDI", "Half Up"],
    ["VFLG", "Out of View"],
    ["TO/FR", "TO"],
    ["ANNUN", "On"],
    ["RMI", "135°"],
    ["OBS", deg(selfTestCourse())],
    ["DTK", "150°"],
  ];
  const step = (H - 54) / left.length;
  box(112, 43, 192, H - 52, black);
  left.forEach(([key, v], i) => {
    const y = 43 + step * (i + 0.5);
    text(key, 18, y, 21, cyan);
    text(v, 122, y, 23, green);
  });
  const delta = (H - 70) / 6;
  rows.forEach((row, i) => {
    const y = 44 + (i + 0.5) * delta;
    const active = i === screen.sel && (highlight || screen.draft);
    if (i < 3) {
      const v =
        i === screen.sel && screen.draft ? screen.draft.value : row.value();
      text(row.label, 332, y, 22, cyan);
      box(411, y - 16, 120, 32, active ? white : black);
      text(v, 523, y, 24, active ? blue : green, "right", 106);
      text(screen.unit + (i === 2 ? "/H" : ""), 540, y, 18, cyan, "left", 90);
      if (i === screen.sel && screen.draft)
        box(521 - 14 * (v.length - screen.draft.caret), y + 12, 13, 3, blue);
    } else {
      if (active) box(353, y - 17, 270, 34, white);
      text(row.label, 615, y, 24, active ? blue : white, "right", 253);
    }
  });
  if (screen.error) text(screen.error, 478, H - 12, 17, yellow, "center");
}
function drawBoot(H) {
  box(0, 0, 640, H, black);
  if (boot === 3 || boot === 4) {
    const user = userList()[userNo];
    const lines =
      boot === 3
        ? [
            "DATA CARD REMOVED",
            "Unit will restart in 30 seconds",
            "ENT • RESTART NOW",
          ]
        : [
            invalidNavCard
              ? "Aviation database integrity error"
              : "USER WAYPOINTS ONLY",
            "All data referenced to True North",
            user
              ? user[0] + "  " + coordinates(user[1]).join(" ")
              : "No user waypoints",
            user ? "RIGHT KNOB • REVIEW" : "INSERT NAVDATA",
          ];
    lines.forEach((line, i) =>
      text(
        line,
        320,
        H * ((i + 1) / (lines.length + 1)),
        26,
        i === 0 ? yellow : green,
        "center",
        601,
      ),
    );
    return boot === 3
      ? "Data card removed - Unit will restart in 30 seconds"
      : "User waypoints only" +
          (invalidNavCard ? " Aviation database integrity error" : "") +
          " All data referenced to True North";
  }
  if (boot === 1) {
    const screens = startupPages();
    const page =
      screens[
        Math.min(
          screens.length - 1,
          Math.floor((performance.now() - bootStarted) / bootStageMs),
        )
      ];
    const detail = {
      Welcome: compact ? "GNS 430W • TRAINING" : "GNS 530W • TRAINING",
      "Software check": "RECEIVER MODEL • GPS / WAAS",
      "Land, terrain and obstacles": "NATURAL EARTH • USGS • FAA",
      "Aviation data": navDataUsable()
        ? "FAA NASR AND CIFP"
        : "NAVDATA CARD UNAVAILABLE",
      "Terrain advisory": "TERRAIN FOR SIMULATED AWARENESS ONLY",
    }[page];
    text("WAYPOINT", 320, H * 0.31, 52, cyan, "center");
    text(page.toUpperCase(), 320, H * 0.57, 28, white, "center", 574);
    text(detail, 320, H * 0.77, 22, green, "center", 574);
    return page;
  }

  text(
    "WAYPOINT / DATABASE CONFIRMATION",
    320,
    H * 0.09,
    26,
    cyan,
    "center",
    590,
  );
  const navError = invalidNavCard
    ? "Aviation database integrity error"
    : "No Jeppesen Aviation Database";
  const rows = [
    ["FAA NASR", navDataUsable() ? db : null],
    [
      "CIFP " + (navDataUsable() && procedures?.cycle ? procedures.cycle : ""),
      navDataUsable() ? procedures : null,
    ],
    [
      "FAA OBSTACLES",
      rightSlot === "Terrain" && obstacles ? obstacleMeta : null,
    ],
  ];
  text("DATA SET", 26, H * 0.23, 23, cyan);
  text("EFFECTIVE", 345, H * 0.23, 23, cyan, "center");
  text("EXPIRES", 520, H * 0.23, 23, cyan, "center");
  const now = new Date().toISOString().slice(0, 10);
  rows.forEach(([name, layer], i) => {
    const y = H * (0.34 + i * 0.11);
    const inCycle = layer && layer.date <= now && now < layer.expires;
    text(name, 26, y, 23, white, "left", 221);
    text(
      layer?.date || "—",
      345,
      y,
      25,
      inCycle ? green : yellow,
      "center",
      165,
    );
    text(
      layer?.expires || "—",
      520,
      y,
      25,
      inCycle ? green : yellow,
      "center",
      165,
    );
  });
  const terrain = hasTransfer()
    ? "FLIGHT PLAN CARD"
    : rightSlot === "Terrain" && relief.index.base
      ? "USGS GMTED2010"
      : "UNAVAILABLE";
  text("TERRAIN / " + terrain, 26, H * 0.68, 22, white, "left", 574);
  text(
    navDataUsable()
      ? compact
        ? "TRAINING ONLY"
        : "TRAINING ONLY • TERRAIN AWARENESS"
      : navError,
    26,
    H * 0.8,
    21,
    yellow,
    "left",
    574,
  );
  if (!navDataUsable())
    text("Limited to user defined waypoints", 26, H * 0.89, 19, white);
  text("ENT · OK?", 611, H * 0.92, 22, cyan, "right");
  return (
    "Database Confirmation" +
    (navDataUsable() ? "" : " " + navError) +
    rows
      .filter(([, layer]) => layer)
      .map(
        ([name, layer]) =>
          " • " +
          name +
          " effective " +
          layer.date +
          " expires " +
          layer.expires,
      )
      .join("")
  );
}

function setupMap() {
  const group = (name, fields) =>
    action(name, () => ui.open(name, fields, { selectChoices: true }));
  const limit = (label, key) =>
    setting(label, key + "Limit", [
      "Off",
      ...ranges.slice(5).map((n) => n + " NM"),
    ]);
  const layer = (label, key) => [
    limit(label, key),
    setting("TEXT", key + "Text", ["None", "Small", "Medium", "Large"]),
  ];
  ui.open("Setup Map", [
    group("Map", [
      setting("ORIENTATION", "orientation", ["North up", "Track up", "DTK up"]),
      setting("AUTO ZOOM", "autoZoom"),
      setting("LAND DATA", "land"),
      setting("AVIATION DATA", "aviation"),
    ]),
    group("Airport", [
      ...layer("LARGE", "largeApt"),
      ...layer("MEDIUM", "mediumApt"),
      ...layer("SMALL", "smallApt"),
    ]),
    group("NAVAID", [
      ...layer("VOR", "vor"),
      ...layer("NDB", "ndb"),
      ...layer("INT", "fix"),
    ]),
    group("Waypoint", [
      ...layer("USER WPT", "user"),
      ...layer("FPL WPT", "fpl"),
    ]),
    group("Line", [
      limit("ACTIVE FPL", "route"),
      limit("LAT/LON GRID", "grid"),
      setting("TRACK LOG", "trackLine"),
    ]),
    group(
      "Control",
      ["B", "C", "D"].map((t) => setting("CLASS " + t, "class" + t)),
    ),
    group("Airspace", specialSettings("class", setting)),
    group("City", [
      ...layer("LARGE", "largeCity"),
      ...layer("MEDIUM", "mediumCity"),
      ...layer("SMALL", "smallCity"),
    ]),
    group("Road", [
      setting("ROADS", "roads", ["Off", "Major", "All"]),
      limit("HIGHWAY", "majorRoad"),
      limit("LOCAL", "minorRoad"),
    ]),
    group("Other", [
      limit("STATES/PROV", "state"),
      limit("RIVERS/LAKES", "water"),
      limit("RAILROADS", "rail"),
      setting("WIND VECTOR", "windVector"),
    ]),
    ...(traffic.installed
      ? [
          group("Traffic", [
            setting("TRFC MODE", "trafficMode", [
              "All traffic",
              "TA + PA",
              "TA only",
            ]),
            ...[
              ["TRFC SMBL", "trafficSymbols"],
              ["TRFC LBL", "trafficLabels"],
            ].map(([title, key]) =>
              setting(title, key, [
                "Off",
                "1 NM",
                "2 NM",
                "5 NM",
                "10 NM",
                "15 NM",
                "20 NM",
                "35 NM",
                "50 NM",
                "100 NM",
              ]),
            ),
          ]),
        ]
      : []),
    action("Restore map setup?", () =>
      ui.confirm("Reset Map Setup?", () =>
        resetOptions(
          Object.keys(factory).slice(
            0,
            Object.keys(factory).indexOf("surface"),
          ),
        ),
      ),
    ),
  ]);
}
function resetFields() {
  fields[fieldKey()] = defaults[fieldKey()].slice();
  if (page === "MAP") sidebar[+compact] = compact;
  fieldMode = fieldList = cursor = false;
  sel = 0;
  ui.close();
  rememberFields();
}
function rememberFields() {
  save("fields", { fields, sidebar, version: 2 });
}
function readFields() {
  const saved = load("fields", null);
  if (!saved) return;
  for (const k in fields) {
    const old = saved.fields?.[k];
    const f =
      k === "map" && !saved.version && Array.isArray(old)
        ? old.map((n) => (n === 11 ? options.length : n))
        : old;
    if (
      Array.isArray(f) &&
      f.length === fields[k].length &&
      f.every(
        (i, j) =>
          Number.isInteger(i) &&
          (options[i] || (k === "map" && i === options.length && j < 4)),
      )
    )
      fields[k] = f;
  }
  for (const i of [0, 1])
    if (typeof saved.sidebar?.[i] === "boolean") sidebar[i] = saved.sidebar[i];
}
function airspaceDetails(row) {
  const [
    id,
    name,
    lo,
    lc,
    hi,
    hc,
    agent,
    exclusions,
    exclusive,
    comm = "",
    schedule = "",
  ] = row.bounds || [];
  const format = (n, code) =>
    code === "SFC" || code === "UNL"
      ? code
      : code === "FL"
        ? "FL" + n / 100
        : n + " " + code;
  const key =
    !row.type?.startsWith("S") &&
    [id, "K" + id, "P" + id].find((k) => facilities[k]);
  // Only use published COM channels. Where the source has no sector
  // frequency, clearly identify airport radio lists as such.
  const station = comm.split("{")[0].trim();
  const radios = key
    ? aptRows(key).filter(
        ([label, f]) =>
          f >= 118000 &&
          f <= 136975 &&
          /Tower|Approach|Departure|Center/.test(label),
      )
    : [...comm.matchAll(/(1\d{2}\.\d{1,3})M/g)]
        .map((m) => [station, Math.round(+m[1] * 1000)])
        .filter(([, f]) => f >= 118000 && f <= 136975 && f % 25 === 0);
  const frequencies = () =>
    ui.open(
      (key || id) + " Frequencies",
      [
        ...radios.map(([label, f]) =>
          action(label, () => tune(f), displayFreq(f)),
        ),
        ...(!radios.length
          ? [{ ...info("NO FREQ DATA", ""), disabled: true }]
          : []),
        action("Done?", () => ui.back()),
      ],
      {
        sel: radios.length ? 0 : 1,
        hint: key ? "ASSOCIATED AIRPORT ONLY" : "SIM • FAA AIRSPACE",
      },
    );
  ui.open(
    row.id,
    [
      action("Done?", () => (page === "MAP" ? ui.close() : ui.back())),
      action(key ? key + " Airport Frequencies?" : "Frequencies?", frequencies),
      action("More?", () =>
        ui.open(
          id + " • FAA data",
          [
            action("Done?", () => ui.back()),
            { ...info(name || id || "Area", ""), disabled: true },
            info("BASE", format(lo, lc)),
            info("TOP", (exclusive ? "BELOW " : "") + format(hi, hc)),
            ...(agent ? [info("AGENCY", agent.replace(/^FAA, /, ""))] : []),
            ...(exclusions ? [info("EXCLUSIONS", "SEE CHART")] : []),
            ...(row.status
              ? [
                  info("STATUS", row.status),
                  ...(row.minutes != null
                    ? [
                        info(
                          "TIME TO ENTRY",
                          duration(row.minutes * 60).slice(3),
                        ),
                      ]
                    : []),
                ]
              : []),
            ...(schedule
              ? [
                  action("Published hours?", () =>
                    ui.open(
                      id + " • Schedule",
                      [
                        ...schedule
                          .match(/.{1,30}(?:\s|$)|.{1,30}/g)
                          .map((line) => info(line.trim(), "")),
                        action("Done?", () => ui.back()),
                      ],
                      { hint: "NO LIVE STATUS" },
                    ),
                  ),
                ]
              : []),
            info("EDGE", lengthText(row.d)),
            info("BRG", compass(row.b)),
            info("LATERAL", row.within ? "INSIDE" : "OUTSIDE"),
          ],
          { hint: "SIM • NO LIVE STATUS" },
        ),
      ),
    ],
    {
      area: {
        name: ((key ? key + "  " : "") + (name || id)).replace(
          / CLASS [BCD].*$/,
          "",
        ),
        agency: agent?.replace(/^FAA, /, "") || station || "NO DATA",
        status: (row.status || (row.within ? "INSIDE" : "OUTSIDE")).replace(
          " OF AIRSPACE",
          "",
        ),
        time: row.minutes != null ? duration(row.minutes * 60).slice(3) : "",
        upper: (exclusive ? "< " : "") + format(hi, hc),
        lower: lc === "SFC" ? "Surface" : format(lo, lc),
      },
    },
  );
}
function mapPointOptions() {
  const location = panLocation || pos;
  const areas = nearby("AIRSPACE", location).filter(
    (r) => r.within || r.d < 0.25,
  );
  const review = () =>
    areas.length === 1
      ? airspaceDetails(areas[0])
      : ui.menu(
          "Review Airspace",
          areas.map((r) =>
            action(
              r.id + " " + r.bounds[0],
              () => airspaceDetails(r),
              r.bounds[2] + " – " + r.bounds[4],
            ),
          ),
        );
  const savePointer = () => {
    if (pointerFeature) {
      const stem = pointerFeature.replace(/[^A-Z0-9]/g, "").slice(0, 5);
      let name = stem;
      for (let i = 0; i < 100 && pts.has(name); i++)
        name = stem.slice(0, 3) + String(i).padStart(2, "0");
      if (name && !pts.has(name)) return markPoint(location, "", name, true);
    }
    let num = 0;
    while (num < 10000 && pts.has(String(num).padStart(4, "0"))) num++;
    markPoint(location, "", String(num).padStart(4, "0"), true);
  };
  if (!areas.length || (!mapPointer[0] && !mapPointer[1])) return savePointer();
  ui.menu("Map Pointer", [
    ...(areas.length ? [action("Review Airspace?", review)] : []),
    action("Create User Wpt?", savePointer),
    action("Measure from here?", () => {
      ui.close();
      measure = { start: location, fixed: true };
    }),
  ]);
}
function startMeasure() {
  ui.close();
  cursor = true;
  fieldMode = false;
  mapPointer = [0, 0];
  measure = { start: pos.slice(0, 2), fixed: false };
}
function waypointRefs(p) {
  const vor = nearby("N_VOR", p);
  const first =
    p[5] && (validFix(p[5]) || p[5] === "PPOS") ? p[5] : vor[0]?.id || "PPOS";
  return [first, vor.find((v) => v.id !== first)?.id || "PPOS"];
}
function radialLabel(n) {
  return (
    ((Math.round(mod(n, 360) * 10) % 3600) / 10).toFixed(1).padStart(5, "0") +
    "°" +
    (prefs.bearing === "True" ? "T" : "M")
  );
}
function userDisplay(L, B, id, p, editor) {
  const w = 640 - L,
    focus = editor ? editor.sel : cursor ? sel : -1;
  const draft = editor?.draft;
  const point = editor?.point || p;
  const [first, second] = editor
    ? [editor.reference, editor.temporary]
    : point
      ? waypointRefs(point)
      : ["", ""];
  const variation = bearingVariation();
  const [distance, brg] = point
    ? vector(first === "PPOS" ? pos : pts.get(first) || pos, point)
    : [0, 0];
  const bearing2 = point
    ? vector(second === "PPOS" ? pos : pts.get(second) || pos, point)[1]
    : 0;
  const input = editor?.id ?? (searching ? edit : id);
  const top = compact ? 103 : 114,
    x = L + 11;
  const display = (i, s, x, y, width, button = false) => {
    const active = focus === i && (highlight || draft || editor);
    const editing = focus === i && (draft || (!i && searching));
    if (editing) s = draft ? draft.value : edit;
    if (editing && (i === 0 || i === 1 || i === 4)) s = s.padEnd(5, "_");
    if (!button) {
      box(x - 2, y - 22, width + 4, 44, cyan);
      box(x, y - 20, width, 40, black);
    }
    if (active && !editing)
      box(x + 3, y - 17, width - 6, 34, button ? white : green);
    const color = button ? white : green;
    if (editing) {
      const step = Math.min(23, (width - 10) / Math.max(1, s.length + 1));
      const caret = Math.min(draft?.caret ?? letter, Math.max(0, s.length - 1));
      box(x + 4 + caret * step, y - 16, step, 32, green);
      for (let j = 0; j < s.length; j++)
        text(
          s[j],
          x + 4 + step * (j + 0.5),
          y,
          25,
          j === caret ? black : green,
          "center",
          step - 1,
        );
    } else
      text(
        s,
        x + (button ? width / 2 : 8),
        y,
        25,
        active ? (button ? blue : black) : color,
        button ? "center" : "left",
        width - 14,
      );
  };
  box(L + 1, 0, w - 1, B - 1, blue);
  text("USR", L + 8, 22, 22, white);
  display(0, input || "_____", L + 70, 22, compact ? 302 : 241);
  for (const [label, offset] of [
    ["REF WPT", 0],
    ["RAD", 143],
    ["DIS", 307],
  ])
    text(label, x + offset, top - 41, 19, cyan);
  display(1, first === "PPOS" ? "P.POS" : first || "_____", x, top, 136);
  display(
    2,
    point ? radialLabel((editor?.radial ?? brg) - variation) : "___._°",
    x + 138,
    top,
    155,
  );
  display(
    3,
    point
      ? (distance * distanceRatio()).toFixed(1) + " " + distUnit()
      : "___._",
    x + 295,
    top,
    153,
  );
  display(4, second === "PPOS" ? "P.POS" : second || "_____", x, top + 43, 136);
  display(
    -2,
    point ? radialLabel(bearing2 - variation) : "___._°",
    x + 138,
    top + 43,
    155,
  );
  const y = compact ? 238 : 257;
  const position = point ? coordinates(point) : ["___°__.___’", "____°__.___’"];
  const grid = ["MGRS", "UTM/UPS"].includes(prefs.position);
  if (grid && editor && (focus === 5 || focus === 6))
    position.splice(0, 2, ...coordDmm(point));
  text("POSITION", x, y - 41, 19, cyan);
  display(5, position[0], x, y, 285);
  display(6, position[1], x, y + 42, 285);
  if (editor)
    display(
      7,
      editor.creating ? "Create?" : "Modify?",
      x + 292,
      y + 21,
      164,
      true,
    );
  const problem = editor?.error || lookupError;
  if (problem) {
    box(L + 4, B - 38, w - 8, 38, black);
    text(problem, L + w / 2, B - 19, 20, yellow, "center", w - 16);
  }
  canvas.ariaLabel +=
    " USR IDENT " +
    input +
    " REF " +
    first +
    " " +
    second +
    " " +
    position.join(" ");
}
function markPoint(p, id = "", preset = "", captured = false, focus = 0) {
  const base = p || pos;
  const [reference, temporary] = waypointRefs(base);
  const data = {
    id: id || preset,
    creating: !id,
    reference,
    temporary,
    point: base.slice(0, 2),
    stored: (id && p[5]) || "",
  };
  const toAction = () => {
    ui.active.sel = 7;
  };
  const referenceField = (key) => {
    const r = entry("REF WPT", data, key, 5, (k) =>
      k === "PPOS" || (validFix(k) && k !== data.id && pts.get(k)[2] !== "TEMP")
        ? null
        : "UNKNOWN REFERENCE",
    );
    r.run = () => {
      ui.active.sel = key === "reference" ? 2 : 5;
    };
    if (key === "temporary") r.accepted = toAction;
    return r;
  };
  const origin = () =>
    data.reference === "PPOS" ? pos : pts.get(data.reference) || pos;
  const fromRef = () => vector(origin(), data.point);
  const radial = waypointField(
    "RAD",
    () =>
      (Math.round(
        mod((data.radial ?? fromRef()[1]) - bearingVariation(), 360) * 10,
      ) %
        3600) /
      10,
    (n) => {
      if (n < 0 || n >= 360) return "000.0 TO 359.9";
      data.radial = n + bearingVariation();
      data.point = advance(origin(), data.radial, fromRef()[0]);
      data.stored = data.reference;
    },
  );
  const distance = waypointField(
    "DIS",
    () => fromRef()[0] * distanceRatio(),
    (n) => {
      if (n < 0 || n > 999.9) return "0 TO 999.9";
      data.point = advance(
        origin(),
        data.radial ?? fromRef()[1],
        n / distanceRatio(),
      );
      data.stored = data.reference;
    },
  );
  const coordinate = (i) =>
    waypointField(
      i ? "LON" : "LAT",
      () => data.point[i],
      (n) => {
        data.point[i] = n;
        data.stored = "";
        delete data.radial;
      },
      i ? "lon" : "lat",
      prefs.position,
    );
  const ident = entry("IDENT", data, "id", 5, (k) =>
    !/^[A-Z0-9]{1,5}$/.test(k) || k === "PPOS" || pts.has(k)
      ? "ENTER UNUSED IDENT"
      : null,
  );
  ident.accepted = ident.run = () => {
    ui.active.sel = captured ? 7 : 0;
  };
  const save = () => {
    if (!id && userPoints.size >= 1000)
      return (ui.active.error = "USER DATABASE FULL");
    if (
      data.id === "PPOS" ||
      !/^[A-Z0-9]{1,5}$/.test(data.id) ||
      (!id && pts.has(data.id))
    ) {
      announce(
        pts.has(data.id) ? "Waypoint already exists" : "Invalid waypoint ident",
      );
      return (ui.active.error = "ENTER UNUSED IDENT");
    }
    if (id && inUse(id)) {
      if (currentRoute().includes(id))
        announce("Can't change an active waypoint");
      return (ui.active.error = currentRoute().includes(id)
        ? "CAN’T CHANGE AN ACTIVE WAYPOINT"
        : "WAYPOINT IN USE");
    }
    if (
      !data.point.every(Number.isFinite) ||
      Math.abs(data.point[0]) > 90 ||
      Math.abs(data.point[1]) > 180
    )
      return (ui.active.error = "INVALID POSITION");
    pts.set(data.id, [...data.point, "USER", data.id, "", data.stored]);
    saveUsers();
    if (captured) show("MAP");
    else {
      openWpt(data.id);
      cursor = true;
    }
  };
  const ref = referenceField("reference");
  ref.accepted = () => {
    delete data.radial;
    ui.active.sel = 2;
  };
  if (id) distance.accepted = distance.run = toAction;
  const rows = [
    id ? { ...info("IDENT", id), disabled: true } : ident,
    ref,
    radial,
    distance,
    referenceField("temporary"),
    coordinate(0),
    coordinate(1),
    action(id ? "Modify?" : "Create?", save),
  ];
  const clear = () => {
    const row = rows[ui.active.sel];
    if (row.label === "REF WPT") {
      row.apply("PPOS");
      delete data.radial;
      ui.active.error = "";
    } else ui.cancel();
  };
  ui.open(id ? "Modify User Waypoint" : "Create User Waypoint", rows, {
    userEditor: data,
    clear,
    sel: captured ? 7 : focus,
  });
}
function userMenu() {
  const rows = () => userList();
  const remove = (id, all = false) => {
    if (id && inUse(id)) {
      announce("Can't delete an active or FPL waypoint");
      return ui.message(
        "User Waypoint",
        currentRoute().includes(id)
          ? "Waypoint is active and can’t be deleted"
          : "Waypoint in use",
      );
    }
    ui.menu(all ? "Delete all unused?" : "Delete " + id + "?", [
      action("Yes?", () => {
        ui.back();
        for (const [k] of rows())
          if ((all || k === id) && !inUse(k)) {
            pts.delete(k);
            if (lookup.USER === k) lookup.USER = "";
            if (prefs.refId === k) prefs.refId = "";
          }
        saveUsers();
        persist();
      }),
      action("No?", () => ui.back()),
    ]);
  };
  function userRow([id, p]) {
    const q = { name: id };
    const field = entry("WPT", q, "name", 5, (next) => {
      if (inUse(id)) return "WAYPOINT IN USE";
      if (!/^[A-Z0-9]{1,5}$/.test(next) || next === "PPOS")
        return "INVALID IDENT";
      if (next !== id && pts.has(next)) {
        announce("Waypoint already exists");
        return "ALREADY EXISTS";
      }
    });
    field.label = id;
    field.display = lengthText(vector(pos, p)[0]);
    field.run = () => {
      openWpt(id);
      reviewReturn = () => {
        userMenu();
        ui.active.sel = Math.max(
          0,
          rows().findIndex(([k]) => k === id),
        );
        draw();
      };
    };
    field.accepted = () => {
      if (q.name === id) return;
      ui.menu("Rename " + id + " to " + q.name + "?", [
        action("Yes?", () => {
          pts.delete(id);
          pts.set(q.name, [p[0], p[1], "USER", q.name, "", p[5]]);
          if (lookup.USER === id) lookup.USER = q.name;
          if (prefs.refId === id) {
            prefs.refId = q.name;
            persist();
          }
          saveUsers();
          ui.back();
          ui.active.sel = rows().findIndex(([k]) => k === q.name);
        }),
        action("No?", () => ui.back()),
      ]);
    };
    return field;
  }
  ui.open(
    "User Waypoint List",
    () =>
      rows().length
        ? rows().map(userRow)
        : [action("Create new?", () => markPoint(pos))],
    {
      hint: () =>
        rows().length + " USED    " + (1000 - rows().length) + " AVAILABLE",
      clear: () => {
        const row = rows()[ui.active.sel];
        if (row) remove(row[0]);
        else ui.back();
      },
      menu: () =>
        ui.menu("Page Menu", [
          action("Delete All User Waypoints?", () => {
            ui.back();
            remove(null, true);
          }),
        ]),
    },
  );
}
function searchFacility() {
  const query = { text: "", type: "All" };
  ui.open("Find Waypoint", [
    choice("TYPE", query, "type", ["All", "APT", "NAV", "FIX", "NDB", "USER"]),
    entry("NAME / CITY", query, "text", 18),
    action("Search?", () => {
      if (!query.text) {
        ui.active.error = "ENTER SEARCH TEXT";
        return;
      }
      const q = query.text;
      const list = [...pts]
        .filter(
          ([k, p]) =>
            (query.type === "All" || query.type === p[2]) &&
            [k, p[3], facilities[k]?.city].some((s) =>
              s?.toUpperCase().includes(q),
            ),
        )
        .sort(
          ([a], [b]) =>
            Number(b === q) - Number(a === q) ||
            Number(b.startsWith(q)) - Number(a.startsWith(q)) ||
            a.localeCompare(b),
        )
        .slice(0, 60);
      if (!list.length) {
        ui.active.error = "NO MATCH";
        return;
      }
      ui.open(
        "Search Results",
        list.map(([k, p]) =>
          action(
            k,
            () => {
              if (page === "DIRECT") direct(false, k);
              else openWpt(k);
            },
            p[3] || p[2],
          ),
        ),
      );
    }),
  ]);
}
// One sending mode per open receiver tab. Only exchange accepted route
// changes with an opposite model on this origin. No secrets or radio settings.
// GTN mode represents a local trainer peer, mutually exclusive with dual GNS.
let gtnInstalled = false,
  gtnLink = false,
  gtnRoute = "",
  gtnUsers = [],
  gtnReceiving = false;
const signature = () =>
  JSON.stringify([currentRoute(), approach?.name, approach?.transition]);
function gtnMenu() {
  const state = { link: gtnLink ? "Enabled" : "Disabled" };
  ui.open(
    "Manual GTN Crossfill",
    () => {
      const link = choice("LINK", state, "link", ["Disabled", "Enabled"]);
      link.run = () => {
        gtnLink = state.link === "Enabled";
        gtnRoute = signature();
        ui.active.sel = 1;
      };
      return [
        link,
        action("Initiate Transfer?", () => {
          gtnUsers = userList().map(([id, p]) => [id, p[0], p[1]]);
          ui.message(
            "GTN • Simulation",
            gtnUsers.length + " user waypoints sent",
          );
        }),
        info("REMOTE WPTS", gtnUsers.length),
      ];
    },
    { hint: "SIMULATED GTN • LOCAL ONLY" },
  );
}
function gtnLesson() {
  const state = { slot: 0, leg: 1, mode: "Flight plan", suspend: "Off" };
  ui.open(
    "GTN • Simulation",
    () => {
      const route = state.slot
        ? catalog[state.slot - 1]
        : ["KORD", "KMDW", "KUGN"];
      return [
        action(
          "INSTALLATION",
          () => {
            gtnInstalled = !gtnInstalled;
            gtnLink = automaticCrossfill = false;
            lastTransfer = "";
          },
          gtnInstalled ? "GTN" : "Dual GNS",
        ),
        info("LINK", gtnLink ? "Enabled" : "Disabled"),
        number(
          "PLAN",
          state,
          "slot",
          0,
          catalog.length,
          1,
          "",
          0,
          () => (state.leg = 1),
        ),
        number("ACTIVE WPT", state, "leg", 1, route.length),
        choice("MODE", state, "mode", ["Flight plan", "Direct-To"]),
        choice("SUSPEND", state, "suspend", ["Off", "On"]),
        action("Send to GNS?", () => {
          if (blockTransfer(true)) return;
          if (!gtnInstalled || !gtnLink) {
            ui.active.error = "ENABLE GTN LINK";
            return;
          }
          if (!validRoute(route)) {
            ui.active.error = "CHECK PLAN";
            return;
          }
          gtnReceiving = true;
          try {
            if (state.mode === "Direct-To") divert(route[state.leg - 1]);
            else acceptTransfer(route.slice(), null, state.leg - 1);
            obs = state.suspend === "On";
            gtnRoute = signature();
            announce("Verify flight plan");
          } finally {
            gtnReceiving = false;
          }
        }),
      ];
    },
    { hint: "00 KORD KMDW KUGN • LOCAL ONLY" },
  );
}
function procedureDescriptor() {
  if (!approach) return null;
  const { airport, name, transition } = approach;
  return { airport, name, transition, skipHold: !!approach.skipHold };
}
function transferredApproach(record) {
  if (
    !record ||
    typeof record.airport !== "string" ||
    typeof record.transition !== "string"
  )
    return;
  const list = procedures?.airports[record.airport];
  if (!Array.isArray(list)) return;
  const p = list.find((p) => p.name === record.name);
  if (
    !p ||
    !(
      record.transition === "VECTORS" ||
      Object.hasOwn(p.transitions, record.transition)
    )
  )
    return;
  const candidate = {
    ...p,
    airport: record.airport,
    transition: record.transition,
  };
  if (record.skipHold === true && initialHold(candidate))
    candidate.skipHold = true;
  return candidate;
}
let automaticCrossfill = false,
  lastTransfer = "",
  receiving = false;
const crossChannel =
  typeof BroadcastChannel === "function"
    ? new BroadcastChannel("gns.local.active.v1")
    : null;
function validProfile(v) {
  return (
    v &&
    Number.isFinite(v.alt) &&
    v.alt >= 0 &&
    v.alt <= 30000 &&
    Number.isFinite(v.offset) &&
    v.offset >= 0 &&
    v.offset <= 200 &&
    Number.isFinite(v.rate) &&
    v.rate >= 50 &&
    v.rate <= 5000 &&
    typeof v.above === "boolean" &&
    typeof v.after === "boolean" &&
    (v.reference === null || validFix(v.reference))
  );
}
function acceptTransfer(d, profile, i, proc = null) {
  if (!validRoute(d) || (profile && !validProfile(profile))) return;
  const candidate = transferredApproach(proc);
  if (proc && !candidate) {
    announce("Data transfer error");
    return;
  }
  receiving = true;
  try {
    if (profile) {
      vnav = { ...profile };
      resetDescent();
    }
    replacePlan(d);
    if (Number.isInteger(i) && i > 0 && i < d.length) {
      activate(i, pts.get(d[i - 1]));
      show("FPL");
    }
    if (candidate) loadApproach(candidate, false);
    announce("Data transfer is complete");
  } finally {
    receiving = false;
  }
}
function autoTransfer() {
  if (equipment.crossfillError || equipment.any("232-4", "processor")) return;
  if (gtnInstalled) {
    if (gtnLink && !gtnReceiving && signature() !== gtnRoute) {
      gtnLink = false;
      announce("GTN crossfill disabled");
    }
    return;
  }
  if (hasTransfer()) return;
  if (!crossChannel || !automaticCrossfill || !power || boot || !plan) return;
  const data = enroute();
  if (!validRoute(data) || duplicateTargets.has(data)) return;
  const key = JSON.stringify([data, vnav, procedureDescriptor()]);
  if (lastTransfer === key) return;
  lastTransfer = key;
  if (!receiving)
    crossChannel.postMessage({
      from: compact ? "430W" : "530W",
      cycle: db.date,
      proc: procedureDescriptor(),
      data,
      profile: vnav,
      index: data === plan ? index : 0,
    });
}
if (crossChannel)
  crossChannel.onmessage = ({ data: p }) => {
    if (
      !power ||
      boot ||
      ui.active?.selfTest ||
      gtnInstalled ||
      hasTransfer() ||
      equipment.any("232-4", "processor") ||
      equipment.crossfillError ||
      p?.from !== (compact ? "530W" : "430W")
    )
      return;
    if (
      p.cycle !== db.date ||
      !validRoute(p.data) ||
      !validProfile(p.profile)
    ) {
      announce(
        p.cycle !== db.date
          ? "Data transfer cancelled (version mismatch)"
          : "Data transfer cancelled (data invalid)",
      );
      draw();
      return;
    }
    acceptTransfer(p.data, p.profile, p.index, p.proc);
    draw();
  };
function blockTransfer(gtn = false) {
  let error = equipment.crossfillError;
  if (gtn && equipment.has("version"))
    error = "GTN transfer canceled version mismatch";
  if (gtn && equipment.has("invalid")) error = "GTN flight plan not supported";
  if (equipment.has("232-4") || (gtn && !compact && equipment.has("232-5")))
    error = "Data transfer error, please re-transmit";
  if (!error) return false;
  ui.active.error = error;
  announce(error);
  return true;
}
function crossfill() {
  if (gtnInstalled) return gtnMenu();
  const selected = page === "CATALOG" ? catalogOrder()[sel] : null;
  const user = page === "USER" ? wayptID() : null;
  const target = compact ? "530W" : "430W",
    model = compact ? "430W" : "530W",
    type = {
      mode:
        selected != null
          ? "Flight Plan"
          : user
            ? "User Waypoint"
            : "Active plan",
      id: user || userList()[0]?.[0] || "",
      slot: (selected ?? 0) + 1,
      dir: "To",
      method: automaticCrossfill ? "Auto" : "Manual",
    };
  ui.open(
    "Crossfill • Local",
    () => [
      choice("METHOD", type, "method", ["Manual", "Auto"], (v) => {
        automaticCrossfill = v === "Auto";
        lastTransfer = "";
      }),
      choice("DATA", type, "mode", [
        "Active plan",
        "Flight Plan",
        "User Wpts",
        "User Waypoint",
        "Catalog",
      ]),
      ...(type.mode === "Flight Plan"
        ? [number("FPL", type, "slot", 1, catalogCapacity)]
        : type.mode === "User Waypoint"
          ? [entry("IDENT", type, "id")]
          : []),
      choice("CROSS-SIDE", type, "dir", ["To", "From"]),
      info("OTHER UNIT", target),
      action("Initiate transfer?", () => {
        if (blockTransfer()) return;
        const name = type.mode;
        const single = name === "Flight Plan" || name === "User Waypoint";
        const id = name === "Flight Plan" ? type.slot : type.id;
        const mailbox = (to) =>
          "cross." + to + "." + name + (single ? "." + id : "");
        if (type.dir === "To") {
          if (
            (name === "Catalog" && catalog.some(lockedRoute)) ||
            (name === "Flight Plan" &&
              catalog[type.slot - 1] &&
              lockedRoute(catalog[type.slot - 1]))
          ) {
            ui.active.error = "FPL WAYPOINT IS LOCKED";
            announce("Data transfer cancelled (data invalid)");
            return;
          }
          if (
            name === "Active plan" &&
            (!validRoute(enroute()) || duplicateTargets.has(enroute()))
          ) {
            ui.active.error = "UNSUPPORTED WAYPOINT";
            return;
          }
          if (
            (name === "Flight Plan" && !validRoute(catalog[type.slot - 1])) ||
            (name === "User Waypoint" && !isUser(type.id))
          ) {
            announce("Data transfer cancelled (data invalid)");
            ui.active.error = "NO SUCH RECORD";
            return;
          }
          const packet = {
            from: model,
            cycle: db.date,
            proc: name === "Active plan" ? procedureDescriptor() : null,
            label: name === "Flight Plan" ? names()[type.slot - 1] : null,
            profile: name === "Active plan" ? vnav : undefined,
            index: enroute() === plan ? index : 0,
            labels: name === "Catalog" ? names() : undefined,
            data:
              name === "Flight Plan"
                ? catalog[type.slot - 1]
                : name === "User Waypoint"
                  ? [[type.id, ...pts.get(type.id).slice(0, 2)]]
                  : name === "Catalog"
                    ? catalog
                    : name === "Active plan"
                      ? enroute()
                      : userList().map(([k, p]) => [k, p[0], p[1], p[5] || ""]),
          };
          const ok = save(mailbox(target), packet);
          announce(
            ok
              ? "Data transfer is complete"
              : "Data transfer error, please re-transmit",
          );
          ui.message(
            "Crossfill",
            ok ? "Sent to " + target + " • select From" : "Storage unavailable",
          );
          return;
        }
        const packet = load(mailbox(model), {}),
          d = packet.data;
        if (packet.from === target && packet.cycle !== db.date) {
          announce("Data transfer cancelled (version mismatch)");
          ui.active.error = "DATABASE MISMATCH";
          return;
        }
        if (packet.from !== target || !Array.isArray(d)) {
          ui.active.error = "NO TRANSFER FROM " + target;
          return;
        }
        if (
          name === "Active plan" &&
          validRoute(d) &&
          (!packet.profile || validProfile(packet.profile))
        )
          ui.confirm("Replace active plan?", () =>
            acceptTransfer(d, packet.profile, packet.index, packet.proc),
          );
        else if (name === "Flight Plan" && validRoute(d)) {
          ui.close();
          copyPlan(
            d,
            typeof packet.label === "string" ? packet.label.slice(0, 18) : "",
          );
        } else if (
          name === "User Waypoint" &&
          d.length === 1 &&
          validUser(d[0]) &&
          d[0][0] === type.id
        ) {
          const [k, a, b] = d[0];
          if (
            (pts.has(k) && !isUser(k)) ||
            inUse(k) ||
            (!pts.has(k) && userPoints.size >= 1000)
          ) {
            ui.active.error = "WAYPOINT UNAVAILABLE";
            return;
          }
          const merge = () => {
            const old = pts.get(k);
            pts.set(k, [a, b, "USER", k, "", ""]);
            if (!saveUsers()) {
              if (old) pts.set(k, old);
              else pts.delete(k);
              refreshUsers();
              ui.active.error = "STORAGE UNAVAILABLE";
              return;
            }
            if (old) announce("Waypoint(s) have been replaced");
            announce("Data transfer is complete");
            ui.message("Crossfill", k + " transferred");
          };
          if (pts.has(k)) ui.confirm("Replace " + k + "?", merge);
          else merge();
        } else if (
          name === "Catalog" &&
          d.length <= catalogCapacity &&
          d.every(validRoute)
        )
          ui.confirm("Replace catalog?", () =>
            writeCatalog(
              d,
              d.map((_, i) =>
                typeof packet.labels?.[i] === "string"
                  ? packet.labels[i].slice(0, 18)
                  : "",
              ),
            ),
          );
        else if (
          name === "User Wpts" &&
          d.length <= 1000 &&
          d.every(validUser) &&
          new Set([...userPoints.keys(), ...d.map((r) => r[0])]).size <= 1000
        ) {
          const additions = [];
          for (const [k, a, b, ref] of d)
            if (!pts.has(k)) {
              additions.push(k);
              pts.set(k, [
                a,
                b,
                "USER",
                k,
                "",
                typeof ref === "string" && /^[A-Z0-9]{1,5}$/.test(ref)
                  ? ref
                  : "",
              ]);
            }
          if (!saveUsers()) {
            for (const id of additions) pts.delete(id);
            refreshUsers();
            announce("Data transfer error, please re-transmit");
            ui.active.error = "STORAGE UNAVAILABLE";
            return;
          }
          announce("Data transfer is complete");
          ui.message("Crossfill", "User waypoints merged");
        } else {
          announce("Data transfer cancelled (data invalid)");
          ui.active.error = "INVALID OR MISSING WAYPOINTS";
        }
      }),
    ],
    { hint: "LOCAL BROWSER • " + model + " / " + target },
  );
}
let comments = load("comments", []);
if (!Array.isArray(comments)) comments = [];
const names = () =>
  catalog.map((_, i) => (typeof comments[i] === "string" ? comments[i] : ""));
function writeCatalog(next, labels, stay = false) {
  if (
    next.length > Math.max(catalogCapacity, catalog.length) ||
    !next.every(
      (route) =>
        validRoute(route) ||
        (Array.isArray(route) &&
          route.length > 0 &&
          route.length <= 100 &&
          route.every(
            (id) =>
              validFix(id) ||
              (storedID(id) && catalog.some((saved) => saved.includes(id))),
          )),
    )
  ) {
    ui.message("Catalog", "Limit 19 plans • 100 fixes");
    return;
  }
  try {
    localStorage.setItem(catalogStorageName, JSON.stringify(next));
  } catch {
    ui.message("Catalog", "Storage unavailable");
    return;
  }
  catalog = next;
  rememberPositions();
  comments = labels;
  save("comments", comments);
  if (!stay) show("CATALOG");
  return true;
}
function replacePlan(ids) {
  if (!validRoute(ids)) {
    announce("Cannot navigate locked FPL");
    ui.message("Flight Plan", "Cannot navigate locked FPL");
    return;
  }
  if (approach) removeApproach();
  savedRoute = null;
  running = false;
  plan = ids.slice();
  activate(0);
  show("FPL");
}
// A catalog edit never changes the active route. Commit only accepted entries.
function storeEdits(stored, route, comment) {
  const { i } = stored;
  if (route.length > 100) {
    announce("FPL is full");
    return "PLAN FULL";
  }
  if (route.length) {
    const records = catalog.slice(),
      labels = names();
    records[i] = route;
    labels[i] = comment;
    if (!writeCatalog(records, labels, true)) return "SAVE FAILED";
    sel = catalogOrder().indexOf(i);
  }
  stored.route = route;
  stored.comment = comment;
}
function clearStoredWaypoint(editor) {
  const { route, comment } = editor.stored,
    idx = editor.sel - 1;
  if (idx >= route.length) {
    ui.cancel();
    return;
  }
  if (route.length === 1) {
    editor.error = "DELETE PLAN VIA MENU";
    return;
  }
  ui.menu(
    "Remove Waypoint",
    [
      action("Yes?", () => {
        ui.back();
        storeEdits(
          editor.stored,
          route.filter((_, j) => j !== idx),
          comment,
        );
      }),
      action("No?", () => ui.back()),
    ],
    { waypoint: route[idx] },
  );
}
function catalogEdit(i) {
  ui.close();
  if (i === catalog.length && i >= catalogCapacity) {
    ui.message("Catalog", "Catalog full");
    return;
  }
  const stored = {
    i,
    route: catalog[i]?.slice() || [],
    comment: names()[i] || "",
  };
  const row = (id, j) => {
    const r = entry("Insert before " + (id || "end"), {}, "id", 5, (k) => {
      if (!validFix(k) || pts.get(k)[2] === "TEMP") return "UNKNOWN WAYPOINT";
      const route = stored.route.slice();
      route.splice(j, ui.active.replace ? 1 : 0, k);
      const error = storeEdits(stored, route, stored.comment);
      if (!error) ui.active.replace = false;
      return error;
    });
    // Turning or typing inserts. ENT on an existing fix pre-fills a replacement.
    r.run = () => {
      ui.active.replace = !!id;
      ui.edit(r);
      ui.active.draft.value = validFix(id) ? id : "";
    };
    return r;
  };
  ui.open(
    "Stored Flight Plan",
    () => [
      entry("COMMENT", stored, "comment", 18, (value) =>
        storeEdits(stored, stored.route, value),
      ),
      ...stored.route.map(row),
      row("", stored.route.length),
    ],
    { stored, sel: 1 },
  );
  cursor = true;
}
function drawStoredPlan(editor) {
  const { route, i, comment } = editor.stored;
  const selected = editor.sel - 1,
    draft = editor.draft;
  let cum = 0,
    gap = false;
  const rows = route.map((id, j) => {
    if (!pts.has(id)) {
      gap = true;
      return { id: "LOCKD", DTK: "---", DIS: "---", CUM: "---" };
    }
    if (!j || !pts.has(route[j - 1])) return { id };
    const [nm, dtk] = vector(pts.get(route[j - 1]), pts.get(id));
    cum += nm;
    const distance = (n) => {
      const v = n * distanceRatio();
      return v.toFixed(v >= 100 ? 0 : 1);
    };
    return {
      id,
      DTK: compass(dtk),
      DIS: distance(nm),
      CUM: gap ? "---" : distance(cum),
    };
  });
  rows.push({ blank: true });
  if (draft && selected >= 0)
    rows.splice(selected, editor.replace ? 1 : 0, { draft });
  const name = comment || (route.length ? route[0] + " / " + route.at(-1) : "");
  flightPlan(lcd, displayInk(), {
    number: i + 1,
    rows,
    comment: selected === -1 && draft ? draft.value.padEnd(18, "_") : name,
    edit: draft,
    sel: selected,
    highlight: true,
    cursor: true,
    cols: compact ? ["DTK", "DIS"] : ["DTK", "DIS", "CUM"],
    unit: distUnit(),
    reference: prefs.bearing === "True" ? "T" : "M",
  });
  if (editor.error) {
    const cx = compact ? 148 : 193,
      y = compact ? 57 : 110;
    lcd.frame(cx - 77, y - 12, 154, 24, cyan, blue);
    lcd.label(editor.error, cx, y, 10, yellow, "center", 148);
  }
}
let byComment = load("sortPlans", false) === true;
function catalogOrder() {
  const order = catalog.map((_, i) => i);
  if (byComment) {
    const labels = catalog.map(
      (route, i) => comments[i] || route[0] + " / " + route.at(-1),
    );
    order.sort((a, b) => String(labels[a]).localeCompare(String(labels[b])));
  }
  return order;
}
function copyPlan(route, comment) {
  // The local catalog is dense. Offer every occupied slot and the first free one.
  const q = { slot: Math.min(catalog.length + 1, catalogCapacity) };
  const copy = () => {
    const all = catalog.slice(),
      labels = names();
    all[q.slot - 1] = route.slice();
    labels[q.slot - 1] = comment;
    writeCatalog(all, labels);
  };
  ui.open(
    "Copy Flight Plan",
    [
      number("COPY TO", q, "slot", 1, q.slot, 1),
      action("Yes?", () => {
        if (catalog[q.slot - 1])
          ui.confirm("Overwrite plan " + q.slot + "?", copy);
        else copy();
      }),
      action("No?", () => ui.close()),
    ],
    { sel: 1 },
  );
}
function catalogMenu() {
  const i = catalogOrder()[sel],
    route = catalog[i],
    labels = names();
  const stored = (label, handler) => ({
    ...action(label, handler),
    disabled: !route,
  });
  ui.menu(
    "Catalog Options",
    [
      stored("Activate Flight Plan?", () => replacePlan(route)),
      stored("Invert & Activate FPL?", () =>
        replacePlan(route.slice().reverse()),
      ),
      action("Create New FPL?", () => catalogEdit(catalog.length)),
      action(gtnInstalled ? "GTN Crossfill?" : "Crossfill?", crossfill),
      stored("Copy Flight Plan?", () => copyPlan(route, labels[i])),
      stored("Delete Flight Plan?", () =>
        ui.confirm(
          "Delete plan " + (i + 1) + "?",
          () =>
            writeCatalog(
              catalog.filter((_, j) => j !== i),
              labels.filter((_, j) => j !== i),
            ),
          true,
        ),
      ),
      stored("Delete All Flt Plans?", () =>
        ui.confirm("Delete ALL plans?", () => writeCatalog([], []), true),
      ),
      stored(
        byComment ? "Sort List By Number?" : "Sort List By Comment?",
        () => {
          byComment = !byComment;
          save("sortPlans", byComment);
          ui.close();
          sel = catalogOrder().indexOf(i);
          cursor = true;
        },
      ),
      stored("Edit Flight Plan?", () => catalogEdit(i)),
      stored("Edit Comment?", () => {
        const p = { name: labels[i] };
        ui.open("Flight Plan Comment", [
          entry("COMMENT", p, "name", 18),
          action("Save?", () => {
            labels[i] = p.name;
            writeCatalog(catalog, labels);
          }),
        ]);
      }),
    ],
    { caption: "Page Menu", sel: route ? 0 : 2 },
  );
}
function changePlanPart(kind, segment) {
  const core = enroute().slice(),
    old = routeInfo();
  if (flying()) {
    ui.message("Procedure", "Remove active approach first");
    return;
  }
  if (
    segment &&
    core[kind === "arrival" ? core.length - 1 : 0] !== segment.airport
  ) {
    if (kind === "departure") core.unshift(segment.airport);
    else core.push(segment.airport);
  }
  const dep = kind === "departure" ? segment : old?.departure,
    arr = kind === "arrival" ? segment : old?.arrival;
  if (dep && arr && core.length < 2) {
    ui.message("Procedure", "Set origin and destination");
    return;
  }
  const next = assemble(core, dep, arr);
  if (!next.ids.every(validFix)) {
    ui.message("Procedure", "Missing fix in database");
    return;
  }
  const prev = plan[index];
  plan = next.ids;
  routeParts.set(plan, next);
  const idx =
    segment && kind === "departure"
      ? 1
      : segment && kind === "arrival" && prev === segment.airport
        ? Math.max(0, plan.length - segment.fixes.length - 1)
        : Math.max(0, plan.indexOf(prev));
  running = false;
  activate(Math.min(idx, plan.length - 1));
  checkGap();
  show("FPL");
}
function checkGap() {
  const reason = routeParts.get(plan)?.gaps.get(index);
  if (!reason) return;
  stopAtGap = reason;
  running = false;
  obs = true;
  announce("SUSP • " + reason);
}
function terminalSelect(kind, ident, initial) {
  const dep = kind === "departure";
  const airport =
    ident || chosenAirport || (dep ? enroute()[0] : enroute().at(-1));
  const title = dep ? "Departure" : "Arrival";
  const state = { id: airport };
  function choose(name) {
    const data = procedures?.terminal?.[state.id]?.[kind] || {};
    if (!name) {
      const list = Object.keys(data);
      if (!list.length) {
        ui.message(title, "No coded " + kind + " at " + state.id);
        return;
      }
      ui.menu(
        state.id + " " + title,
        list.map((n) => action(n, () => choose(n))),
      );
      return;
    }
    const branch = data[name];
    if (!branch) {
      ui.message(title, "Branch unavailable");
      return;
    }
    const runways = Object.keys(branch.runway || {}),
      trans = Object.keys(branch.transition || {});
    const values = { rw: runways[0] || "ALL", transition: trans[0] || "NONE" };
    function preview() {
      const code = branches(data, name, kind, values.rw, values.transition);
      const path = terminalPath(code, pts);
      ui.open(
        name + " • " + values.rw,
        [
          info("TRANS", values.transition),
          ...path.details.map(([l, v]) => info(l, v)),
          ...(path.fixes.length
            ? [
                action("Load?", () =>
                  changePlanPart(kind, {
                    ...path,
                    airport: state.id,
                    name,
                    ...values,
                  }),
                ),
              ]
            : [info("NO FIXES", "REVIEW ONLY")]),
        ],
        { hint: "MANUAL LEGS SUSPEND SEQUENCING" },
      );
    }
    ui.open(name + " • " + title, [
      ...(runways.length
        ? [choice("RUNWAY", values, "rw", runways)]
        : [info("RUNWAY", "ALL")]),
      ...(trans.length
        ? [choice("TRANS", values, "transition", trans)]
        : [info("TRANS", "NONE")]),
      action("Preview?", preview),
    ]);
  }
  if (initial) choose(initial);
  else
    ui.open(
      "Select " + title,
      [
        entry("APT", state, "id", 5, (k) =>
          !facilities[k] ? "UNKNOWN AIRPORT" : null,
        ),
        action("Select " + title + "?", () => choose()),
      ],
      { sel: 1 },
    );
}
function confirmLeg(selected) {
  if (!selected?.idx && !selected?.missed) return;
  const from =
    selected.missed && !selected.idx
      ? approach.final.at(-1).id
      : selected.waypoints
        ? selected.waypoints[selected.idx - 1].id
        : plan[selected.idx - 1];
  ui.close();
  legDialog = {
    title: "Activate Leg",
    from,
    to: selected.id,
    commit: () => activateSelected(selected),
  };
}
function removeInitialHold() {
  if (
    !initialHold(approach) ||
    (flying() && (!isFinal() || index !== 0 || maneuver))
  ) {
    ui.message("Holding pattern", "Cannot remove this hold");
    return;
  }
  const candidate = approach,
    row = sel;
  legDialog = {
    title: "Remove Holding Pattern",
    message: "Remove Holding Pattern",
    choice: 0,
    commit: () => {
      // The aircraft can cross the fix while the confirmation is open.
      if (
        approach !== candidate ||
        (flying() && (!isFinal() || index !== 0 || maneuver))
      )
        return;
      approach = { ...approach, skipHold: true };
      if (isFinal()) {
        legs = sequence(approach);
        plan = legs.map((l) => l.id);
      }
      returnToPlan(row);
    },
  };
}
function removeProcedure(kind) {
  const label =
    kind === "approach" ? labelProc(approach) : routeInfo()[kind].name;
  ui.close();
  legDialog = {
    title: "Remove " + kind,
    message: "Remove " + label + "?",
    choice: 0,
    commit: () => {
      if (kind === "approach") {
        removeApproach();
        show("FPL");
      } else changePlanPart(kind, null);
    },
  };
}
function selectFplColumn() {
  const key = planColumns()[fplField];
  const start = fplChoices.findIndex(([v]) => v === prefs[key]);
  ui.menu(
    "Select Field Type",
    fplChoices.map(([v, label]) =>
      action(v + " - " + label, () => {
        prefs[key] = v;
        persist();
        ui.close();
        resetBlink();
      }),
    ),
    { sel: Math.max(0, start) },
  );
}
function insertWaypoint(id, at) {
  if (plan.length >= 100) {
    announce("FPL is full");
    ui.message("Flight Plan", "FPL is full");
    return;
  }
  plan.splice(at, 0, id);
  if (at < index) index++;
  else if (at === index) {
    origin = pos;
    arrived = false;
    directFromHere = true;
    if (auto) track = leg()[1];
  } else if (arrived && !obs) activate(index + 1, target());
  returnToPlan(at);
}
function closestPoint() {
  ui.close();
  const route = currentRoute();
  if (route.length < 2) return ui.message("Flight plan", "No enroute segment");
  const data = { id: "" };
  const field = entry("REF WPT", data, "id", 5, (k) =>
    validFix(k) ? null : "NOT FOUND",
  );
  const result = () => {
    const reference = pts.get(data.id);
    const r = closestLeg(
      route,
      (k) => pts.get(k),
      reference,
      vector,
      advance,
      routeInfo()?.gaps,
    );
    if (!r) {
      announce("Invalid closest pt of FPL");
      return ui.message("Flight plan", "No connected segment");
    }
    const leg = route.slice(r.i - 1, r.i + 1);
    const loadPoint = () => {
      if (
        flying() ||
        route !== plan ||
        routeInfo()?.arrival ||
        routeInfo()?.departure
      ) {
        ui.active.error = "ENROUTE PLAN ONLY";
        return;
      }
      if (route.length >= 100 || userPoints.size >= 1000) {
        ui.active.error = "PLAN OR DATABASE FULL";
        return;
      }
      if (leg.some((k) => vector(pts.get(k), r.intercept)[0] < 0.001)) {
        ui.active.error = "ALREADY AT WAYPOINT";
        return;
      }
      // Keep the generated identifier within the five-character user field.
      for (let n = 1; n <= 99; n++) {
        const id = data.id.slice(0, 3) + String(n).padStart(2, "0");
        if (pts.has(id)) continue;
        pts.set(id, [...r.intercept, "USER", id, ""]);
        if (!saveUsers()) {
          pts.delete(id);
          refreshUsers();
          ui.active.error = "UNABLE TO SAVE";
          return;
        }
        insertWaypoint(id, r.i);
        return;
      }
      ui.active.error = "NO FREE IDENT";
    };
    ui.open(
      "Closest Point of FPL",
      [
        info("REF WPT", data.id),
        info("LEG", leg.join(" / ")),
        info(
          "BRG",
          r.distance < 0.001
            ? "---"
            : compass(vector(reference, r.intercept)[1]),
        ),
        info("DIST", lengthText(r.distance)),
        action("Load?", loadPoint),
      ],
      { sel: 4 },
    );
  };
  field.accepted = () => {
    if (!compact) return result();
    const ref = pts.get(data.id);
    ui.open(
      "Confirm " + data.id,
      [
        info(ref[3] || data.id, ""),
        ...coordinates(ref).map((v, i) => info(i ? "LON" : "LAT", v)),
        action("OK?", () => {
          ui.back();
          result();
        }),
      ],
      { sel: 3 },
    );
  };
  ui.open("Closest Point of FPL", [field]);
}
function planOptions() {
  if (legDialog) return;
  fplField = -1;
  const selected = cursor ? selectedLeg() : null;
  const canActivate = !!(selected?.idx || selected?.missed);
  ui.menu(
    "Page Menu",
    [
      {
        ...action("Activate Leg?", () => confirmLeg(selected)),
        disabled: !canActivate,
      },
      action(gtnInstalled ? "GTN Crossfill?" : "Crossfill?", crossfill),
      action("Copy Flight Plan?", saveRoute),
      action("Invert Flight Plan?", () =>
        ui.confirm("Reverse enroute plan?", () =>
          replacePlan(enroute().slice().reverse()),
        ),
      ),
      action("Delete Flight Plan?", () =>
        ui.confirm("Clear active plan?", clearPlan),
      ),
      action("Select Approach?", () => {
        chosenAirport = facilities[selected?.id] ? selected.id : null;
        show("PROC");
        sel = procItems().indexOf("Select Approach?");
        procedureEnter();
      }),
      action("Select Arrival?", () => terminalSelect("arrival")),
      action("Select Departure?", () => terminalSelect("departure")),
      ...["approach", "arrival", "departure"].map((kind) => ({
        ...action("Remove " + kind[0].toUpperCase() + kind.slice(1) + "?", () =>
          removeProcedure(kind),
        ),
        disabled:
          kind === "approach" ? !approach : !routeInfo()?.[kind] || flying(),
      })),
      action("Closest Point of FPL?", closestPoint),
      action(
        parallel ? "Cancel Parallel Track?" : "Parallel Track?",
        parallelTrack,
      ),
      action("Change Fields?", () => {
        ui.close();
        cursor = true;
        fplField = 0;
        resetBlink();
      }),
      action("Restore Defaults?", () => resetOptions(planColumns())),
      ...(savedRoute ? [action("Cancel Direct-To", cancelDirect)] : []),
    ],
    { sel: canActivate ? 0 : 1 },
  );
}
function removalActions() {
  return [
    ...["arrival", "departure"]
      .filter((k) => routeInfo()?.[k])
      .map((k) => action("Remove " + k + "?", () => changePlanPart(k, null))),
    ...(approach
      ? [
          action("Remove Approach?", () => {
            removeApproach();
            show("FPL");
          }),
        ]
      : []),
  ];
}
function clearPlan() {
  if (approach) removeApproach();
  plan = ["PPOS"];
  pts.set("PPOS", [...pos.slice(0, 2), "TEMP", "Present position", ""]);
  savedRoute = null;
  running = false;
  activate(0);
  arrived = true;
  show("FPL");
}
let parallel = null;
function parallelTrack() {
  if (parallel) {
    parallel = null;
    ui.close();
    announce("Parallel track cancelled");
    return;
  }
  if (
    flying() ||
    routeInfo()?.gaps.size ||
    routeInfo()?.roles.size ||
    savedRoute ||
    plan.length < 2 ||
    obs ||
    arrived ||
    customHold
  ) {
    ui.message("Parallel Track", "Requires continuous enroute legs");
    return;
  }
  const q = { side: "Right", distance: 1 };
  ui.open("Parallel Track", [
    number("OFFSET", q, "distance", 1, 99, 1, " NM"),
    choice("DIRECTION", q, "side", ["Right", "Left"]),
    action("Activate?", () => {
      parallel = offsetRoute(q) || null;
      if (!parallel) {
        ui.active.error = "OFFSET NOT AVAILABLE";
        return;
      }
      ui.close();
      show("MAP");
      announce("Parallel track • " + q.side + " " + q.distance + " NM");
    }),
  ]);
}
function channelMenu() {
  const id = wayptID(),
    picked = pageDirect();
  const setAirport = () => {
    const data = { id: chosenAirport || centerAirport() };
    ui.open("Select airport", [
      entry("IDENT", data, "id", 5, (k) =>
        !facilities[k] ? "UNKNOWN AIRPORT" : null,
      ),
      action("Select?", () => {
        chosenAirport = data.id;
        show("PROC");
        sel = procItems().indexOf("Select Approach?");
        procedureEnter();
      }),
    ]);
  };
  const close = (fn) => () => {
    ui.close();
    fn();
  };
  const act = (label, fn) => action(label, close(fn));
  const list = [];
  const add = (s, fn) => list.push(action(s, fn));
  if (page === "FPL") return planOptions();
  if (page === "CATALOG") return catalogMenu();
  if (page === "MAP" || page === "NAV") {
    if (page === "MAP") {
      add("Setup Map?", setupMap);
      add("Measure Dist?", startMeasure);
      add(
        sidebar[+compact] ? "Data Fields Off?" : "Data Fields On?",
        close(() => {
          sidebar[+compact] = !sidebar[+compact];
          rememberFields();
          show("MAP");
        }),
      );
    }
    if (page === "NAV" || sidebar[+compact])
      add(
        "Change Fields?",
        close(() => {
          show(page);
          cursor = true;
          fieldMode = true;
        }),
      );
    add("Restore Defaults?", resetFields);
    if (page === "MAP") {
      add("Create User Wpt?", () => markPoint(cursor ? panLocation : pos));
      add(
        "Clear Track Log?",
        close(() => (trackHistory = [])),
      );
    }
    if (page === "NAV")
      add(gtnInstalled ? "GTN Crossfill?" : "Crossfill?", crossfill);
    if (obs && !phase && !externalOBS)
      add("Select OBS course?", () => courseMenu(false));
  } else if (page === "POSITION") {
    add(
      "Change Fields?",
      close(() => {
        cursor = true;
        sel = 0;
        resetBlink();
      }),
    );
    add("Restore Defaults?", () => {
      resetOptions(positionFields);
      cursor = false;
      sel = 0;
    });
  } else if (page === "TRAFFIC") {
    if (!traffic.operating || traffic.status === "ADS FAIL")
      add(
        "Self Test?",
        close(() => traffic.startTest()),
      );
  } else if (page === "ADSB") {
    add(
      traffic.anonymous ? "Disarm ANON?" : "Arm ANON?",
      close(() => (traffic.anonymous = !traffic.anonymous)),
    );
    add(
      traffic.reporting ? "PALT RPT Off?" : "PALT RPT On?",
      close(() => (traffic.reporting = !traffic.reporting)),
    );
  } else if (page === "TERRAIN") {
    add(
      prefs.terrain === "Enabled" ? "Inhibit Terrain?" : "Enable Terrain?",
      close(() => {
        prefs.terrain = prefs.terrain === "Enabled" ? "Inhibited" : "Enabled";
        resetHazard();
        persist();
      }),
    );
    add(
      prefs.terrainView === "120" ? "View 360°?" : "View 120°?",
      close(() => {
        prefs.terrainView = prefs.terrainView === "120" ? "360" : "120";
        persist();
      }),
    );
    add(
      prefs.terrainAviation === "On"
        ? "Hide Aviation Data?"
        : "Show Aviation Data?",
      close(toggleTerrainAviation),
    );
  } else if (page === "VNAV") {
    add(
      prefs.vnavAlerts === "On" ? "VNAV Messages Off?" : "VNAV Messages On?",
      close(() => {
        prefs.vnavAlerts = prefs.vnavAlerts === "On" ? "Off" : "On";
        persist();
      }),
    );
    add(
      "Restore Defaults?",
      close(() => {
        profileDraft = null;
        resetDescent();
        vnav = {
          alt: 1500,
          above: false,
          offset: 0,
          after: false,
          reference: null,
          rate: 400,
        };
        prefs.vnavAlerts = "Off";
        persist();
      }),
    );
  } else if (page === "SAT") {
    if (!compact) {
      add(
        "Change Fields?",
        close(() => {
          cursor = true;
          sel = 0;
          resetBlink();
        }),
      );
      add("Restore Defaults?", () => {
        resetOptions(["satField"]);
        cursor = false;
      });
    }
    add("Satellite details?", () =>
      ui.open(
        "Simulated Satellites",
        sky(pos, Date.now()).map((s) =>
          info(
            "PRN " + s.id,
            deg(s.az / rad) + "   " + Math.round(s.el) + "° EL",
          ),
        ),
      ),
    );
    add("Receiver simulation?", receiverMenu);
  } else if (page === "DIRECT") {
    if (savedRoute) add("Cancel Direct-To NAV?", cancelDirect);
    add("Find by name or city?", searchFacility);
    add("Flight plan waypoint?", () =>
      ui.menu(
        "Active Flight Plan",
        plan.map((id, i) =>
          act(id, () =>
            direct(false, id, {
              id,
              idx: i,
              waypoints: flying() ? legs : null,
            }),
          ),
        ),
      ),
    );
    add("Nearest airport?", () => {
      directField = 4;
      directList();
    });
    if (validFix(edit)) {
      add("Select inbound course?", () => courseMenu(true));
      add("Hold at waypoint?", () => holdMenu(edit));
    }
  } else if (page === "MSG") {
    add(
      "Clear messages?",
      close(() => {
        const faults = reminders.filter((r) => r.equipment);
        reminders.splice(0, reminders.length, ...faults);
        sel = 0;
        unread = false;
        notice = "No new messages";
      }),
    );
  } else if (procPages.includes(page)) {
    add("Change Airport?", setAirport);
    add("Select Arrival?", () => terminalSelect("arrival"));
    add("Select Departure?", () => terminalSelect("departure"));
    list.push(...removalActions());
  } else if (memberGroup() === "WPT" || page === "NAVCOM") {
    const k = page === "NAVCOM" ? navcom : id;
    if (procedurePage()) {
      const proc = procedurePreview();
      if (proc) {
        if (page === "APT_APR") {
          add("Load into Active FPL?", () => loadFromWpt(proc, false));
          add("Load and Activate?", () => loadFromWpt(proc, true));
          list.push({
            ...action("Select Approach Chnl?", selectApproachChannel),
            disabled: !wptRows().some((item) => item.waas),
          });
        } else {
          add("Load into Active FPL?", () =>
            proc.fixes.length
              ? changePlanPart(page.toLowerCase(), proc)
              : ui.message("Procedure", "No coded fixes"),
          );
        }
      }
    }
    if (facilities[k] && memberGroup() === "WPT" && wptType() === "APT") {
      const browse = (destination) => () => {
        const choices = airportChoices();
        lookup.APT = destination
          ? choices.at(-1)
          : choices[(choices.indexOf(k) + 1) % choices.length];
        show(page);
        cursor = !destination;
      };
      add("Select Next FPL Apt?", browse(false));
      add("Select Destination Apt?", browse(true));
    }
    if (facilities[k]) {
      add(
        "Select Approach?",
        close(() => {
          chosenAirport = k;
          show("PROC");
          sel = procItems().indexOf("Select Approach?");
          procedureEnter();
        }),
      );
      add("Select Arrival?", () => terminalSelect("arrival", k));
      add("Select Departure?", () => terminalSelect("departure", k));
      for (const dest of [
        "WPT",
        "RUNWAY",
        "FREQUENCY",
        "APT_APR",
        "ARRIVAL",
        "DEPARTURE",
      ])
        if (dest !== page)
          add(
            titles[dest] + "?",
            close(() => {
              lookup.APT = k;
              show(dest);
            }),
          );
    }
    if (page === "USER") {
      add("User Waypoint List?", userMenu);
      add("Create User Wpt?", () => markPoint(pos));
      if (isUser(k))
        add("Modify Waypoint?", () => markPoint(pts.get(k), k, "", false, 1));
      add(gtnInstalled ? "GTN Crossfill?" : "Crossfill?", crossfill);
    }
    add("Find by name or city?", searchFacility);
    if (validFix(k))
      add(
        "Direct-To " + k + "?",
        close(() => direct(false, k)),
      );
  } else if (memberGroup() === "NRST") {
    if (page === "NRST")
      add("Airport Criteria?", () => aux.open("Nearest Airport Criteria"));
    if (page === "AIRSPACE")
      add("Airspace Alarms?", () => aux.open("Airspace Alarms"));
    if (picked) {
      add(
        "View " + picked + "?",
        close(() => openWpt(picked)),
      );
      add(
        "Direct-To " + picked + "?",
        close(() => direct(false, picked)),
      );
    }
    const row = nearestRows()[sel];
    if (nearFrequency(row))
      add(
        "Tune Standby?",
        close(() => tune(nearFrequency(row))),
      );
  } else if (memberGroup() === "AUX") {
    for (const n of auxItems()) add(n + "?", () => aux.open(n));
    if (page.startsWith("SETUP"))
      add("Restore Defaults?", () =>
        ui.confirm("Reset setup?", () =>
          resetOptions(auxItems().flatMap(aux.keys)),
        ),
      );
  }
  if (savedRoute && page !== "DIRECT") add("Cancel Direct-To", cancelDirect);
  if (!list.length) list.push(act("Return?", () => {}));
  ui.menu("Page Menu", list);
}
let customHold = null;
function courseMenu(isDirect) {
  const id = isDirect ? edit : plan[index],
    fix = isDirect ? directRecord() : target(),
    p = {
      course:
        Math.round(
          isDirect
            ? (directCourse ?? vector(pos, fix)[1])
            : (obsCourse ?? course()),
        ) % 360,
    };
  const accept = () => {
    if (isDirect) {
      directCourse = p.course;
      confirming = true;
      directField = 0;
      directTyping = false;
      directLeg = null;
    } else {
      obsCourse = p.course;
      obs = true;
      obsOrigin();
    }
    ui.close();
  };
  const field = number("CRS TRUE", p, "course", 0, 359, 1, "°");
  field.accepted = field.run = accept;
  ui.open(
    isDirect ? "Inbound Course" : "Select OBS Course",
    [{ ...info("TO", id), disabled: true }, field],
    {
      sel: 1,
    },
  );
}
function obsOrigin() {
  origin = advance(target(), obsCourse + 180, Math.max(leg()[0] + 10, 40));
}
function holdMenu(id) {
  const q = {
    inbound: Math.round(vector(pos, pts.get(id))[1]) % 360,
    turn: "R",
    minutes: 1,
  };
  ui.open("Hold at " + id, [
    number("INBOUND TRUE", q, "inbound", 0, 359, 1, "°"),
    choice("TURN", q, "turn", ["R", "L"]),
    number("LEG", q, "minutes", 0.5, 5, 0.5, " MIN", 1),
    action("Activate hold?", () => {
      divert(id);
      customHold = { ...q, stage: "Inbound" };
      announce("Hold armed • " + id);
    }),
  ]);
}
function divert(id, record = null) {
  if (approach) removeApproach();
  savedRoute ??= { plan, index, origin };
  plan = [id];
  if (record && record !== pts.get(id))
    duplicateTargets.set(plan, new Map([[id, record]]));
  activate(0);
  if (directCourse != null) {
    obsCourse = directCourse;
    obsOrigin();
    directCourse = null;
  }
}
function cancelDirect() {
  if (!savedRoute) return;
  if (approach) removeApproach();
  const old = savedRoute;
  plan = old.plan;
  savedRoute = null;
  const closest = closestLeg(
    plan,
    (id) => pts.get(id),
    pos,
    vector,
    advance,
    routeInfo()?.gaps,
  );
  if (closest) activate(closest.i, pts.get(plan[closest.i - 1]));
  else activate(old.index, old.origin);
}
function startCircuit(repeat) {
  const p = buildPattern(customHold, target(), repeat);
  customHold.path = p.path;
  customHold.stage = p.entry;
  customHold.i = 0;
  obs = true;
  announce("Hold " + p.entry);
  zoom = 10;
}
function flyCircuit(nm) {
  if (!auto) {
    pos = advance(pos, track, nm);
    if (leg()[0] > 0.3) customHold.out = true;
    if (!obs && customHold.out && leg()[0] < 0.2) endCircuit();
    return;
  }
  while (nm > 0) {
    const next = customHold.path[customHold.i],
      [d, b] = vector(pos, next);
    track = b;
    if (d > nm) {
      pos = advance(pos, b, nm);
      return;
    }
    nm -= d;
    pos = next;
    if (++customHold.i === customHold.path.length) {
      if (!obs) {
        endCircuit();
        return;
      }
      startCircuit(true);
    }
  }
}
function endCircuit() {
  customHold = null;
  running = false;
  arrived = true;
  announce("Hold complete");
}
// Intersect adjacent offset courses at their angle bisector. Reject a
// reversal, a corner that consumes a leg, or insufficient intercept room.
function offsetRoute(q) {
  const fixes = [origin, ...plan.slice(index).map(routePoint)];
  const side = q.side === "Right" ? 1 : -1,
    distance = q.distance;
  const path = fixes.map((pt, i) => {
    const inbound = i
      ? mod(vector(pt, fixes[i - 1])[1] + 180, 360)
      : vector(pt, fixes[1])[1];
    const outbound =
      i < fixes.length - 1 ? vector(pt, fixes[i + 1])[1] : inbound;
    const half = (mod(outbound - inbound + 180, 360) - 180) / 2;
    if (Math.abs(half) >= 85) return null;
    return advance(
      pt,
      inbound + side * 90 + half,
      distance / Math.cos(half * rad),
    );
  });
  if (path.some((p) => !p)) return;
  for (let i = 1; i < path.length; i++) {
    const [length, axis] = vector(path[i - 1], path[i]);
    const intercept = i === 1 ? distance : 0,
      rejoin = i === path.length - 1 ? distance : 0;
    if (
      length <= intercept + rejoin + 0.2 ||
      Math.abs(mod(axis - vector(fixes[i - 1], fixes[i])[1] + 180, 360) - 180) >
        45
    )
      return;
    if (i === 1) {
      const [d, b] = vector(pos, path[1]);
      if (d * Math.cos((b - axis) * rad) < intercept + rejoin + 0.2) return;
    }
  }
  return { ...q, path, first: index };
}
const offsetIndex = () => index - parallel.first;
const trackOrigin = () => (parallel ? parallel.path[offsetIndex()] : origin);
let faultPRN = 0;
function fdeRoute() {
  const points = currentRoute().map((k) => pts.get(k));
  if (!speed || !points.length || points.some((p) => !p)) {
    ui.message("FDE • Simulation", "Check route and speed");
    return;
  }
  let time = Date.now(),
    samples = 0,
    outages = 0,
    first = "";
  const here = points.length === 1 ? pos : points.shift();
  let from = here;
  for (const [i, to] of points.entries()) {
    const [dist, course] = vector(from, to),
      minutes = (dist / speed) * 60;
    if (samples + minutes > 3000) {
      ui.message("FDE • Simulation", "Route too long");
      return;
    }
    for (let j = 0; j <= Math.ceil(minutes); j++) {
      const at = Math.min(j, minutes),
        loc = advance(from, course, (speed * at) / 60);
      samples++;
      if (!exclusionAvailable(sky(loc, time + at * 60000))) {
        outages++;
        first ||= "LEG " + (i + 1) + " " + clock(time + at * 60000);
      }
    }
    time += minutes * 60000;
    from = to;
  }
  ui.open(
    "FDE • Simulation",
    [
      info("ENROUTE SAMPLES", samples),
      info("GAPS", outages),
      info("FIRST", first || "NONE"),
      action("Done?", () => ui.back()),
    ],
    { sel: 3, hint: "SYNTHETIC ONLY • NOT A PREDICTION" },
  );
}
function injectFault() {
  if (faultPRN) {
    faultPRN = 0;
    ui.close();
    show("SAT");
    return;
  }
  const visible = sky(pos, Date.now()).filter((s) => s.el >= 8);
  for (const sat of visible) {
    const fit = solveSky(visible, new Map([[sat.id, 500]]));
    if (fit.excluded === sat.id) {
      faultPRN = sat.id;
      ui.close();
      show("SAT");
      return;
    }
  }
  ui.message("FDE • Simulation", "Exclusion unavailable");
}
const remoteStuck = new Set();
function remoteMenu() {
  const names = ["COM", "VLOC"];
  ui.open(
    "Remote switches",
    [
      ...names.map((name, i) =>
        action(
          name + " transfer",
          () => {
            ui.close();
            if (remoteStuck.delete(i)) announce(name + " remote key released");
            else if (!radioUnavailable(i)) freq[i].reverse();
          },
          remoteStuck.has(i) ? "STUCK" : "READY",
        ),
      ),
      ...names.map((name, i) =>
        action("Stick " + name + " switch", () => {
          remoteStuck.add(i);
          ui.close();
          announce(name + " remote transfer key is stuck");
        }),
      ),
      action(
        "Remote NRST",
        () => {
          ui.close();
          if (remoteStuck.delete(2)) announce("NRST key released");
          else show("NRST");
        },
        remoteStuck.has(2) ? "STUCK" : "READY",
      ),
      action("Stick NRST switch", () => {
        remoteStuck.add(2);
        ui.close();
        announce("NRST key stuck");
      }),
    ],
    { hint: "ENT • CYCLE REMOTE SWITCH" },
  );
}
function receiverMenu() {
  const p = { state: receiverState };
  ui.open(
    "Receiver Simulation",
    [
      choice("SIGNAL", p, "state", [
        "Normal",
        "No WAAS",
        "GPS lost",
        "VLOC lost",
        "Integrity",
        "G/S failed",
      ]),
      action("Apply?", () => {
        endProjection();
        receiverState = p.state;
        resetHazard();
        ui.close();
        if (
          isFinal() &&
          !requiredRadio() &&
          (approach.vertical || approach.lateral === "LP") &&
          (receiverState === "No WAAS" || receiverState === "Integrity")
        ) {
          const abort =
            receiverState === "Integrity" ||
            index > guidance().faf ||
            approachIntegrity === "Abort";
          loseService(abort);
          return;
        }
        if (gpsLost()) {
          running = false;
          if (
            receiverState === "GPS lost" &&
            !flying() &&
            automaticScale() >= 2 &&
            plan[index] !== "PPOS" &&
            !arrived &&
            !stopAtGap
          )
            dr = { actual: pos, track, speed };
          const detail = dr
            ? "Dead Reckoning • DR"
            : receiverState === "Integrity"
              ? "Loss of Integrity"
              : "No GPS Position";
          ui.message("Loss of GPS Navigation", detail);
          announce(detail);
        } else if (receiverState === "G/S failed") {
          if (ils()) dropMinimum();
          announce("G/S has failed");
        } else announce("Receiver • " + receiverState);
      }),
      action("Remote COM recall", () => {
        const preset = aux.recall();
        if (!preset) {
          ui.active.error = "NO COM PRESETS";
          return;
        }
        tune(preset.frequency);
        ui.close();
        volumeLabel = "Preset " + preset.slot;
        clearTimeout(volTimer);
        volTimer = setTimeout(() => {
          volumeLabel = "";
          draw();
        }, 2500);
      }),
      action(
        mic === "Idle" ? "Key simulated COM mic" : "Release COM mic",
        simulateMic,
      ),
      action(terrainFailed ? "Restore TERRAIN" : "Fail TERRAIN", () => {
        if (rightSlot !== "Terrain") {
          ui.active.error = "INSERT TERRAIN CARD";
          return;
        }
        terrainFailed = !terrainFailed;
        resetHazard();
        ui.close();
        announce(terrainFailed ? "TERRAIN has failed" : "TERRAIN restored");
      }),
      action("Cold start exercise", () => {
        coldStart = true;
        bootStart();
      }),
      action(
        baroConnected ? "Disconnect baro input" : "Restore baro input",
        () => {
          baroConnected = !baroConnected;
          syncBaro();
          ui.close();
          announce(
            hasBaro()
              ? "Baro input restored"
              : "No altitude input is being received",
          );
        },
      ),
      action(
        "RNAV service exercise",
        serviceMenu,
        serviceOverride || "As loaded",
      ),
      action("Integrity at FAF", limitMenu, integrityExercise || "Normal"),
      action(
        "KAP140 / KFC225",
        () => {
          releaseOutputs();
          kingInstalled = !kingInstalled;
          ui.close();
        },
        kingInstalled ? "Prompt" : "Off",
      ),
      action(
        faultPRN ? "Clear satellite fault" : "Inject satellite fault",
        injectFault,
      ),
      action("FDE route exercise", fdeRoute),
      action("GTN exercise", gtnLesson, gtnInstalled ? "Installed" : "Off"),
      action("Wind input", windMenu, windInput ? "Connected" : "Off"),
      action(
        "External OBS",
        () => {
          courseRequest = null;
          if (externalOBS) externalOBS = false;
          else connectCourseSelector();
          ui.close();
        },
        externalOBS ? "Connected" : "Off",
      ),
      action("Key and traffic faults", faultMenu),
      action(
        "Equipment faults",
        () => equipment.menu(ui, compact),
        String(equipment.active.size + equipment.waiting.size),
      ),
      action("Remote switches", remoteMenu),
    ],
    { hint: "SIMULATED RECEIVER AND REMOTE SWITCH" },
  );
}
function endProjection() {
  if (!dr) return;
  pos = dr.actual;
  dr = null;
}
const gpsLost = () => ["GPS lost", "Integrity"].includes(receiverState);
const noWaas = () =>
  prefs.waas !== "On" || receiverState === "No WAAS" || gpsLost();
const channelOf = (p) => p?.radio || p?.vertical;
const requiredRadio = () => !!channelOf(approach)?.frequency;
let courseRequest = null,
  steepLeg = null;
function checkCourse() {
  if (
    !externalOBS ||
    !gps ||
    obs ||
    gpsLost() ||
    equipment.has("429-1") ||
    stopAtGap
  ) {
    courseRequest = null;
    return;
  }
  const desired = Math.round(course()) % 360;
  const difference = Math.abs(mod(desired - externalCourse + 180, 360) - 180);
  if (difference < 10) courseRequest = null;
  else if (
    courseRequest === null ||
    Math.abs(mod(desired - courseRequest + 180, 360) - 180) >= 10
  ) {
    announce("Set course to " + compass(desired));
    courseRequest = desired;
  }
}
function checkTurn(d) {
  if (
    !gps ||
    obs ||
    maneuver ||
    intercept ||
    customHold ||
    stopAtGap ||
    arrived ||
    parallel ||
    index >= plan.length - 1 ||
    routeParts.get(plan)?.gaps.has(index + 1) ||
    !(speed > 0) ||
    d > speed / 60 ||
    (steepLeg?.plan === plan && steepLeg.index === index)
  )
    return;
  const next = flying() ? point(legs[index + 1]) : routePoint(plan[index + 1]);
  if (!next) return;
  const [legLength, outbound] = vector(target(), next);
  const turn = Math.abs(mod(outbound - course() + 180, 360) - 180);
  // Fly-by turn tangent at 25 degrees of bank. This is a training
  // approximation for short legs and arc anticipation, not a flight director.
  const radius =
    (speed * 0.514444) ** 2 / (9.80665 * Math.tan(25 * rad)) / 1852;
  const lead = radius * Math.tan((turn * rad) / 2);
  if (
    turn > 175 ||
    (legLength > 0 && lead > legLength) ||
    (activeArc() && lead > speed / 40)
  ) {
    announce("Steep turn ahead");
    steepLeg = { plan, index };
  }
}
function updateAlerts() {
  if (!power || gpsLost()) return;
  const d = leg()[0];
  checkCourse();
  checkTurn(d);
  const destination = plan.at(-1);
  if (
    prefs.arrivalEnabled === "On" &&
    prefs.arrival > 0 &&
    destination !== "PPOS" &&
    index === plan.length - 1 &&
    d * distanceRatio() <= prefs.arrival &&
    arrivalKey !== destination
  ) {
    arrivalKey = destination;
    announce("Arrival at " + destination);
  }
  if (
    prefs.autoZoom === "On" &&
    (page === "MAP" || (!compact && page === "NAV")) &&
    !cursor &&
    !sectional
  ) {
    const i = ranges.findIndex((r) => r >= d * 2.2);
    if (page === "NAV") navZoom = clamp(i < 0 ? 17 : i, 9, 17);
    else zoom = clamp(i < 0 ? 17 : i, 5, 17);
  }
  // With no external HSI bus, compare the next course cue to the
  // previously announced course while flying the arc.
  const arc = activeArc();
  if (!arc || externalOBS) lastArcCourse = null;
  else if (lastArcCourse?.arc !== arc) lastArcCourse = { arc, track: course() };
  else if (
    Math.abs(mod(course() - lastArcCourse.track + 180, 360) - 180) >= 10
  ) {
    lastArcCourse.track = course();
    announce("Set course to " + compass(course()));
  }
  const prediction = verticalProfile();
  if (
    descentLock &&
    (descentLock.plan !== plan ||
      descentLock.dest !== prediction.dest ||
      prediction.timer === "---" ||
      prediction.timer === "INHIBITED")
  )
    resetDescent();
  if (!descentLock && prediction.lockDue)
    descentLock = { plan, dest: prediction.dest, slope: prediction.slope };
  if (prefs.vnavAlerts === "On") {
    if (prediction.nearAltitude) {
      if (vnavMessage !== prediction.dest + " ALT")
        announce("Approaching Target Altitude");
      vnavMessage = prediction.dest + " ALT";
    } else if (prediction.lockDue && vnavMessage !== prediction.dest) {
      announce("Approaching VNAV profile");
      vnavMessage = prediction.dest;
    }
  }
  const suppressAirspace =
    approach &&
    pts.has(approach.airport) &&
    vector(pos, pts.get(approach.airport))[0] <= 30;
  // Prohibited areas are outside the optional alarm categories.
  if (suppressAirspace) airspaceWarning = "";
  else if (elapsed - lastSample >= 3) {
    const match = airspaceList().filter(
      (r) =>
        r.message &&
        (r.type === "SP" || prefs["warn" + airspaceKey(r.type)] === "On"),
    );
    const ids = match.map((r) => r.bounds[0] + " " + r.id + " " + r.status);
    const previous = new Set(airspaceWarning.split("|"));
    for (let i = match.length - 1; i >= 0; i--)
      if (!previous.has(ids[i]))
        announce(match[i].message + " • " + match[i].bounds[0]);
    airspaceWarning = ids.join("|");
  }
  if (elapsed - lastSample >= 3) {
    lastSample = elapsed;
    trackHistory.push(pos.slice(0, 2));
    if (trackHistory.length > 900) trackHistory.shift();
    checkTerrain();
  }
}
function captureMessage() {
  if (notice && notice !== "No new messages" && notice !== reminders[0]?.text)
    announce(notice);
}
function flightLegend() {
  if (equipment.has("processor"))
    return "SIM • Unit unusable • Restore in Signals or Reset";
  if (equipment.any("comLink", "lowPower"))
    return (
      "SIM • COM " +
      (equipment.has("comLink")
        ? "board on 121.500 MHz • display frozen"
        : "") +
      (equipment.has("lowPower") ? " • reduced TX power" : "")
    );
  if (stopAtGap)
    return (
      "SUSP • " +
      stopAtGap +
      "  ·  Manual track available  ·  OBS to resume toward " +
      plan[index]
    );
  if (dr)
    return "DR  ·  Simulated dead reckoning from the last position, track and speed";
  if (gpsLost())
    return "SIM • " + receiverState + "  ·  GPS guidance unavailable";
  if (customHold)
    return (
      "HOLD " +
      plan[index] +
      "  ·  " +
      customHold.stage +
      "  ·  " +
      (customHold.path
        ? obs
          ? "OBS to arm exit"
          : "Exit at fix"
        : "Inbound to fix")
    );
  if (isFinal() && approachIntegrity === "Abort")
    return "SIM • Abort approach • navigation integrity lost";
  if (isFinal() && approachIntegrity === "LNAV")
    return "SIM • WAAS downgrade • LNAV only";
  if (parallel)
    return "PARALLEL  ·  " + parallel.side + " " + parallel.distance + " NM";
  if (obsCourse != null && !phase)
    return "INBOUND   " + deg(obsCourse) + " TRUE   ·   " + plan[index];
  if (
    (approach?.vertical?.service === "LPV" || approach?.lateral === "LP") &&
    noWaas()
  )
    return "SIM • WAAS unavailable  ·  Lateral only";
  if (isFinal() && serviceOverride)
    return (
      "SIM SERVICE • " +
      rnavService() +
      (advisoryPath() ? " • ADVISORY ONLY" : "") +
      " • NO CHART MINIMA"
    );
  return lesson();
}
function validUser(row) {
  return (
    Array.isArray(row) &&
    /^[A-Z0-9]{1,5}$/.test(row[0]) &&
    typeof row[0] === "string" &&
    Number.isFinite(row[1]) &&
    Number.isFinite(row[2]) &&
    Math.abs(row[1]) <= 90 &&
    Math.abs(row[2]) <= 180
  );
}
function initStorage() {
  const users = load("users", []);
  if (Array.isArray(users))
    for (const row of users.slice(0, 1000))
      if (validUser(row) && !pts.has(row[0]))
        pts.set(row[0], [
          row[1],
          row[2],
          "USER",
          row[0],
          "",
          typeof row[3] === "string" && /^[A-Z0-9]{1,5}$/.test(row[3])
            ? row[3]
            : "",
        ]);
  refreshUsers();
  loadCatalog();
  rememberPositions(true);
  readFields();
  applyDisplay();
}

$("#startup").onclick = bootStart;
$("#receiver").onclick = () => {
  if (!power || boot) return;
  ui.close();
  receiverMenu();
  draw();
};
const steady = window.matchMedia("(prefers-reduced-motion: reduce)");
initStorage();
reset();
if (load("compact", false) === true) model(true);
bootStart();
let last = performance.now();
setInterval(() => {
  const next =
    steady.matches ||
    (!cursor && !(page === "DIRECT" && directTyping)) ||
    performance.now() - cursorChanged < 650 ||
    !highlight;
  if (
    next !== highlight ||
    (!running && power && (hazard?.warning || unread) && !steady.matches)
  ) {
    highlight = next;
    draw();
  } else if (!running && ui.active) draw();
}, 610);
setInterval(() => {
  const now = performance.now();
  if (running) {
    let duration =
      Math.min(0.5, (now - last) / 1000) * parseInt($("#rate").value);
    while (duration > 1e-6 && running) {
      const dt = Math.min(duration, 0.5);
      tick(dt);
      duration -= dt;
    }
    updateAlerts();
    draw();
  }
  last = now;
}, 150);
