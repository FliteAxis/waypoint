// Expected sequences are independent of the trainer's menu definitions.
// Printed page pairs and limits are recorded in MANUAL.md.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import {
  gridReference,
  approachScale,
  gridAltitude,
  solveSky,
  sky,
} from "./public/planning.mjs";
import { airspaceStatus } from "./public/pages.mjs";
import { prepareTransfer } from "./public/routes.mjs";
// Nominal width at the FAF and linear transition from two miles out.
assert.equal(approachScale(7, 5, false, true), 1);
assert(Math.abs(approachScale(6, 5, false, true) - 0.61611) < 0.0001);
assert(Math.abs(approachScale(5, 5, false, true) - 0.23222) < 0.0001);
assert.equal(approachScale(10, 10, false, true), 0.3);
assert.equal(approachScale(27, 5, true, true), 1);
assert(Math.abs(approachScale(7, 5, true, true) - 0.30206) < 0.0001);
assert.equal(approachScale(0, 5, true, true), 350 / 6076.12);
assert.equal(approachScale(0, 5, false, false), 0.3);
// Independent fixtures from PROJ and the NGA MGRS implementation.
for (const [lat, lon, expected] of [
  [42.4, -87.9, "16TDM2593294581"],
  [-45, 170, "59GML2118416563"],
  [83, 22, "35XMN3205419403"],
  [87, 140, "ZCK1414155203"],
  [86, -140, "YXL1442940329"],
  [-84, 120, "BHJ7740366636"],
  [-87, -40, "AXQ8585855203"],
  [0, 0, "31NAA6602100000"],
  [60, 4, "32VKM2128861953"],
])
  assert.equal(
    gridReference([lat, lon], "MGRS").join("").replaceAll(" ", ""),
    expected,
  );
assert.deepEqual(gridReference([42.4, -87.9], "UTM/UPS"), [
  "16T 425932 E",
  "4694582 N",
]);
assert.equal(gridAltitude({ "41,-88": 3500 }, [[41.98, -87.5]]), null);
assert.equal(
  gridAltitude({ "41,-88": 3500, "42,-88": 3700 }, [[41.98, -87.5]]),
  3700,
);
const area = {
  bounds: ["R", "R", 1000, "AGL", 18000, "FL", "", false, true],
  within: true,
};
const sector = (alt, ground) =>
  airspaceStatus(area, [41, -87], 0, 0, alt, 0, ground).vertical;
assert(!sector(3000, null));
assert(!sector(1699, 700));
assert(sector(1700, 700));
assert(!sector(18000, 700));
const sats = sky([41.8, -88.3], Date.parse("2026-12-22T18:45:00Z"));
for (const sat of sats)
  assert.equal(solveSky(sats, new Map([[sat.id, 500]])).excluded, sat.id);
assert.equal(
  solveSky(sats.slice(0, 5), new Map([[sats[0].id, 500]])).status,
  "Integrity",
);
const airportPoints = new Map([["KUGN", [42, -88, "APT"]]]);
const packet = (legs) =>
  prepareTransfer({ users: new Map(), legs }, airportPoints, 0);
assert.throws(() => packet([{ id: "NONE" }]), /locked/);
const long = packet(Array(101).fill({ id: "KUGN", kind: "AIRPORT" }));
assert.equal(long.route.length, 100);
assert.deepEqual(long.warnings, ["FPL too long, truncated"]);
const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const model of [430, 530]) {
    const small = model === 430;
    const context = await browser.newContext({
      viewport: { width: 1360, height: 1080 },
    });
    const p = await context.newPage();
    p.setDefaultTimeout(5000);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.stack));
    await p.clock.install({ time: new Date("2026-12-22T18:45:00Z") });
    await p.goto("http://127.0.0.1:8430/");
    const display = p.locator("article canvas");
    await p.waitForSelector(
      'article canvas:is([aria-label="Welcome"], [aria-label^="Database Confirmation"])',
    );
    await p.click("#reset");
    const out = async () => display.getAttribute("aria-label");
    const buttons = {
      u: "ArrowUp",
      d: "ArrowDown",
      l: "ArrowLeft",
      r: "ArrowRight",
      e: "Enter",
      c: "Escape",
      "/": "/",
    };
    const snapshot = async (name) => {
      if (process.env.CAPTURE)
        await p.locator("article").screenshot({
          path: process.env.CAPTURE + "/" + model + "-" + name + ".png",
        });
    };
    let scenario = "",
      checks = 0;
    const step = async (seq, expected, lcd) => {
      for (const key of seq.trim().split(/ +/).filter(Boolean)) {
        if ("#.".includes(key[0])) await p.click(key);
        else if (key.startsWith(":")) await p.keyboard.type(key.slice(1));
        else if (buttons[key[0]]) {
          for (let n = 0; n < Number(key.slice(1) || 1); n++)
            await p.keyboard.press(buttons[key[0]]);
        } else
          await p.locator("footer").getByText(key, { exact: true }).click();
        assert.deepEqual(
          errors,
          [],
          scenario + " at " + key + ": " + errors.join("\n"),
        );
      }
      const label = await out();
      assert.match(
        label,
        expected,
        model + " " + scenario + " [" + seq + "] " + label,
      );
      if (lcd) assert.match(await display.textContent(), lcd);
      checks++;
    };
    await step(small ? "#small" : "#big", /^MAP /);
    const setFlight = async (speed, altitude, start = "") => {
      await p.click("#flight");
      await p.fill("#setup [name=start]", start);
      await p.fill("#setup [name=speed]", String(speed));
      await p.fill("#setup [name=altitude]", String(altitude));
      await p.click("#setup button");
    };
    await p.selectOption("#rate", { label: "30×" });
    const until = async (re, limit = 140) => {
      for (let i = 0; i < limit; i++) {
        if (re.test(await out())) return;
        await p.clock.fastForward(500);
      }
      assert.fail(scenario + " timed out " + (await out()));
    };
    const vertical = async (expected) =>
      assert.match(
        await p.getAttribute("#needles", "aria-label"),
        expected ? /Vertical deviation/ : /flagged/,
      );
    const vectors = "#reset PROC e e e u e";
    scenario = "King Prompt and RNAV training";
    await step(vectors + " #receiver r9 e #play", /VTF/);
    await until(/King Prompt/);
    await step("#play MSG", /APR Guidance Available/i);
    assert.equal(await p.isDisabled("#kingApr"), true);
    await step("MSG PROC", /Enable A\/P APR Outputs/);
    await snapshot("king");
    await step("e", /King Enabled/);
    await step("#kingApr", /King APR/);
    await step("CDI", /VTF(?!.*King)/);
    await vertical(false);
    await step("CDI #receiver r9 e", /Service LPV/);
    for (const [i, name] of [
      "LPV",
      "L/VNAV",
      "LNAV+V",
      "LP+V",
      "LP",
      "LNAV",
    ].entries()) {
      await step(
        "#receiver r7 e " + (i ? "r" + i : "") + " e",
        new RegExp("Service " + name.replace("+", "\\+")),
      );
      await vertical(i < 4);
      assert.equal(await p.inputValue("#minimum"), "");
      assert.equal(await p.textContent("#minimumType"), i < 2 ? "DA" : "MDA");
    }
    await step("#receiver r7 e r3 e #receiver r8 e r e #play", /Service LP\+V/);
    await until(/Service LP CDI/);
    await step("#play", /Service LP CDI/);
    await vertical(false);
    await step("#receiver r8 e r2 e", /Service LNAV/);
    await step("MSG", /Approach downgraded/i);
    await step(
      vectors + " #receiver r7 e r e #receiver r8 e r3 e #play",
      /VTF/,
    );
    await until(/Service L\/VNAV/);
    await until(/ABORT|Service TERM CDI 1.00 NM/);
    await step("MSG", /Abort Approach/i);
    scenario = "removable cards";
    const powerUp = async (commands, expected) => {
      await step(commands + " #cardPower", /^Welcome/);
      await p.clock.fastForward(4000);
      await step("e e", expected);
    };
    await powerUp(
      "#reset .card2 #cardPower #sampleCard",
      /^TRANSFER .*TRAINING.FPL/,
    );
    await snapshot("card");
    await step("e e e", /FPL imported successfully/);
    await step("e e e e", /Overwrite plan 1/);
    await step("e l2 u e e", /WPT import successful/);
    await step("e / d", /^CATALOG /);
    assert.equal(await p.isDisabled("#play"), true);
    await powerUp(".card1 #cardPower #terrainCard", /^SAT /);
    await p.clock.fastForward(4600);
    await step("FPL u", /^CATALOG .*KARR \/ KUGN/);
    await step("d", /^FPL /);
    await step(".card1 #leftSlot", /^Data card removed/);
    await p.clock.fastForward(29000);
    await step("", /^Data card removed/);
    await p.clock.fastForward(1100);
    await step("", /^Welcome/);
    await p.clock.fastForward(4000);
    await step(
      "",
      /No Jeppesen Aviation Database/,
      /Limited to user defined waypoints/,
    );
    await step("e e", /^User waypoints only/, /US001/);
    await powerUp(".card1 #cardPower #leftSlot", /^SAT /);
    await step(
      ".card1 #leftSlot .card1 #leftSlot #cards>.close",
      /Data card removed/,
    );
    await step("e", /^Welcome/);
    scenario = "XML validation and collisions";
    const loadFiles = async (texts) => {
      await step("#reset .card2 #cardPower", /Power off/);
      await p.setInputFiles(
        "#transferFiles",
        texts.map((xml, i) => ({
          name: "card" + i + ".fpl",
          mimeType: "application/xml",
          buffer: Buffer.from(xml),
        })),
      );
      await p.getByText(/Right FPL/).waitFor();
      await powerUp("", /TRANSFER .*CARD0.FPL/);
    };
    const xml =
      '<flight-plan xmlns="http://www8.garmin.com/xmlschemas/FlightPlan/v1"><waypoint-table><waypoint><identifier>US001</identifier><type>USER WAYPOINT</type><lat>43.21</lat><lon>-88.1</lon></waypoint></waypoint-table><route><route-point><waypoint-identifier>US001</waypoint-identifier><waypoint-type>USER WAYPOINT</waypoint-type></route-point></route></flight-plan>';
    await loadFiles([
      xml,
      "<!DOCTYPE flight-plan>" + xml,
      xml.replace("43.21", "91.1"),
    ]);
    await step(
      "e e e",
      /User waypoint\(s\) renamed|FPL import message/,
      /Verify FPL before use/,
    );
    const stored = () =>
      p.evaluate(() => JSON.parse(localStorage.getItem("waypoint.routes.v1")));
    const result = await stored();
    assert.deepEqual(result, [["KARR", "KPWK", "KUGN"], ["US000"]]);
    await step("e u e e e", /Flight plan import failed/);
    await step("e u e e e", /Flight plan import failed/);
    assert.deepEqual(await stored(), result);
    await powerUp(".card2 #cardPower #emptySlot", /^SAT /);
    await p.clock.fastForward(4800);
    await step("MSG", /TERRAIN has failed/i);
    scenario = "Synthetic exclusion and route geometry";
    await step(
      "#reset #receiver r10 e",
      /^SAT .*FDE Excluded PRN/,
      /HFOM .*VFOM .*EPU/,
    );
    await snapshot("excluded");
    await step("#receiver r10 e", /^SAT (?!.*Excluded).*3D DIFF NAV/);
    await step("#receiver r11 e", /FDE .*Simulation/, /ENROUTE SAMPLES/);
    scenario = "Prohibited alert with optional alarm categories off";
    await step("#reset", /^MAP /);
    await setFlight(120, 1500, "DALLA");
    await step("#play", /^MAP /);
    await p.clock.fastForward(500);
    await step("#play MSG", /Airspace .*P-56/i);
    await step("MSG", /^MAP /);
    scenario = "Special-use airspace";
    await step("#reset #menu e r6 e", /Airspace RESTRICTED On/);
    await step("u e", /MOA On/, /RESTRICTED Off/);
    await step(
      small ? "#reset r2 u2 / e r3" : "#reset r2 u2 / e r8",
      /RESTRICTED Off/,
    );
    await step("d e #reset", /^MAP /);
    await setFlight(120, 4500, "SHLTZ");
    await step("r3 u7 /", /Airspace R-6903 INSIDE/);
    await step("e", /RESTRICTED Done/, /FL450/);
    await snapshot("sua");
    await step("r e", /R-6903 Frequencies Done/, /NO FREQ DATA/);
    await step("c l e #play", /AIRSPACE/);
    await p.clock.fastForward(500);
    await step("#play MSG", /Inside Airspace .*R-6903/);
    scenario = "Declutter visible map layers";
    // Count the rendered boundary, river and road colors in the map
    // viewport. A red line at SHLTZ is restricted, while KDCA has P-56.
    const rendered = () =>
      display.evaluate((el) => {
        const g = el.getContext("2d"),
          data = g.getImageData(160, 0, 350, el.height - 30).data;
        let red = 0,
          water = 0,
          roads = 0;
        for (let i = 0; i < data.length; i += 4) {
          if (
            data[i] >= 215 &&
            data[i + 1] >= 90 &&
            data[i + 1] <= 122 &&
            data[i + 2] <= 113 &&
            data[i + 2] > 82
          )
            red++;
          if (data[i] === 34 && data[i + 1] === 90 && data[i + 2] === 187)
            water++;
          if (data[i] === 143 && data[i + 1] === 105 && data[i + 2] === 54)
            roads++;
        }
        return [red, water, roads];
      });
    await step("#reset #menu e r6 e d e #reset", /^MAP /);
    await setFlight(120, 4500, "SHLTZ");
    await step("c c", /Declutter 2/);
    assert((await rendered())[0] > 20);
    await step("c", /Declutter 3/);
    assert.equal((await rendered())[0], 0);
    await step("#reset", /^MAP /);
    await setFlight(120, 4500, "KDCA");
    assert((await rendered())[2] > 20);
    for (let level = 1; level <= 3; level++) {
      await step("c", new RegExp("Declutter " + level));
      const [boundary, river, road] = await rendered();
      assert(boundary > 10 && river > 10 && road === 0);
    }
    await step(
      "c " + Array(10).fill("#in").join(" "),
      /Range 3500 FT .*OVERZOOM/,
    );
    await step("#in #in #in", /Range 1000 FT .*NO MAP/);
    scenario = "Grid altitude, units and nearest airport criteria";
    await step(
      small
        ? "#reset d #menu e u11 e u11 e /"
        : "#reset d #menu e u10 e u12 e /",
      /^NAV /,
      /MSA 3200 FT ESA 3500 FT/,
    );
    await snapshot("grid");
    await step("#reset r u6 / :BILCO e", /Region IL K5/, /REGION IL K5/);
    await step(
      small ? "#reset r2 u3 / r e" : "#reset r2 u2 / r4 e",
      /SURFACE Any/,
    );
    await step("u3 e", /MIN LENGTH 0/, /Water/);
    await step(":1000 e #reset r3 /", /Airport IN7/);
    await step(
      small ? "#reset r2 u3 / r e #menu e" : "#reset r2 u2 / r4 e #menu e",
      /SURFACE Any/,
    );
    scenario = "Parallel track intercept and end";
    await step("#reset FPL #menu r8 e :99 e e e", /OFFSET NOT AVAILABLE/);
    await step("#reset FPL #menu r8 e :2 e e e", /PTK XTK -?2\.00/);
    await step("#play", /^MAP /);
    await until(/PTK XTK -?0\.0[0-5]/);
    await snapshot("offset");
    await until(/MAP to KUGN (?!.*PTK)/, 220);
    await step("MSG", /PTK end/i);
    scenario = "Crossfill by flight plan number and user waypoint";
    const xfill = small ? "r2 / r3 e" : "r2 / r4 e",
      other = small ? "#big" : "#small",
      back = small ? "#small" : "#big",
      peer = small ? "r2 / r4 e" : "r2 / r3 e";
    await step("#reset FPL u #menu r3 e r", /DATA Flight Plan/);
    await step("r", /FPL 1/);
    await step("r3 e", /Crossfill/, /Sent to/);
    await step(
      other + " #reset " + peer + " r u r2 u r2 e",
      /Copy Flight Plan Yes/,
    );
    await step(
      back + " #reset " + xfill + " r u3 r :US001 e r2 e",
      /Crossfill/,
      /Sent to/,
    );
    await step(
      other + " #reset " + peer + " r u3 r :US001 e u r2 e",
      /Replace US001/,
    );
    await step("u e", /Crossfill/, /US001 transferred/);
    await step(back + " #reset #receiver r12 e e", /INSTALLATION GTN/);
    await step("c c " + xfill + " u e", /Manual GTN Crossfill Initiate/);
    await step("e", /GTN/, /user waypoints sent/);
    await step("#receiver r12 e r3 u r3 e", /^FPL to KMDW/);
    await step("#direct :KORD e e #receiver r12 e r", /LINK Disabled/);
    scenario = "Scheduler local offset";
    await step(
      small ? "#reset r2 u2 / r4 e u e :90 e" : "#reset r2 u2 / r2 e u e :90 e",
      /TIME/,
    );
    await step(
      small ? "#reset r2 / r4 e :LOCAL e d e" : "#reset r2 / r3 e :LOCAL e d e",
      /LOCAL 24H/,
    );
    await step(":203501010100 e e", /Scheduler/);
    assert.equal(
      await p.evaluate(
        () => JSON.parse(localStorage.getItem("gns.scheduler"))[0].utc,
      ),
      Date.UTC(2034, 11, 31, 23, 30),
    );
    scenario = "Palmdale VOR 25 distance leg and course to altitude";
    await step("#reset #direct :KPMD e e", /MAP to KPMD/);
    await setFlight(150, 5200, "PMD");
    await step("PROC e u2 e u e u e", /FPL to PMD .*APR/);
    await step("FPL #vloc CDI #play", /^MAP /);
    await until(/MAP to D13\.5 /);
    await step("#play FPL", /^FPL /, /D13.5/);
    await snapshot("distance");
    await step("FPL #play", /^MAP /);
    await until(/MAP to INTCP /);
    await until(/MAP to CIVOK /);
    await until(/MAP to EKOTY .*SUSP/);
    await step("CDI OBS #play", /MAP to PMD .*MA/);
    await until(/MAP to CLIMB .*5000 FT/);
    await until(/MAP to PMD .*MA/);
    await until(/HOLD/);
    await step("#play", /HOLD/);
    scenario = "Map layers, feature pointer and wind";
    await step(
      "#reset #receiver r13 e r2 e #menu e r9 e r3",
      /WIND VECTOR Off/,
    );
    await step("d e c c c", /Wind 270 \/ 15 kt/);
    await step("/", /Pointer MAP PNT/);
    for (
      let i = 0;
      i < 12 && !/Pointer (HWY|RAILROAD|STATE LINE|.*RIVER)/.test(await out());
      i++
    )
      await p.keyboard.press("ArrowRight");
    await step("", /Pointer (HWY|RAILROAD|STATE LINE|.*RIVER)/);
    await snapshot("land");
    await step("e", /Map Pointer|Create User Waypoint/);
    if ((await out()).includes("Map Pointer"))
      await step("r e", /Create User Waypoint/);
    await step("", /Create User Waypoint/, /USR [A-Z]+/);
    scenario = "Inline user waypoint editing";
    await step(
      "#reset / e l7 :USR01 e",
      /Create User Waypoint Create/,
      /USR USR01/,
    );
    await step("e r u9 / :USR01 e r5", /Modify User Waypoint LAT N41/);
    await step("u r u", /LAT S51/);
    await step("c :42.5 e", /LON W088/);
    await step(":-181 e", /INVALID LON/);
    await step(
      "c :-87.5 e",
      /Modify Waypoint|Modify User Waypoint Modify/,
      /N42°30.000' W087°30.000'/,
    );
    const user = () =>
      p.evaluate(() =>
        JSON.parse(localStorage.getItem("gns.users")).find(
          (row) => row[0] === "USR01",
        ),
      );
    const original = await user();
    assert.notEqual(original[1], 42.5);
    await step("e /", /^USER .*USR01/);
    assert.deepEqual(await user(), ["USR01", 42.5, -87.5, ""]);
    await step(
      "/ r :OBK e :090 e :12 e",
      /Modify User Waypoint Modify/,
      /OBK 090.0°T 12.0 NM/,
    );
    await snapshot("user");
    await step("e /", /REF OBK/);
    const saved = await user();
    assert.equal(saved[3], "OBK");
    assert(
      Math.abs(saved[1] - 42.22106) < 0.00001 &&
        Math.abs(saved[2] + 87.68178) < 0.00001,
    );
    await step(
      "#reset #direct :USR01 e e r u9 / :USR01 e r c",
      /REF WPT PPOS/,
      /P.POS/,
    );
    await step("e :120 e :10 e e", /CHANGE AN ACTIVE WAYPOINT/);
    assert.deepEqual(await user(), saved);
    scenario = "External course installation and key cycling";
    await step("#reset OBS", /Select OBS Course/);
    await step(":240 e", /OBS 240° FROM/);
    await step("OBS #receiver r14 e", /^MAP /);
    const startCrs = Number(
      (await p.textContent("#courseSync")).match(/\d+/)[0],
    );
    await step("#courseRight", /^MAP (?!.* OBS )/);
    await step(
      "OBS",
      new RegExp(
        " OBS " + String((startCrs + 1) % 360).padStart(3, "0") + "° TO",
      ),
    );
    await step(
      "#courseLeft",
      new RegExp(" OBS " + String(startCrs).padStart(3, "0") + "° TO"),
    );
    await step("OBS #receiver r15 e e MSG", /CDI key stuck/);
    await step("MSG CDI MSG", /Key released/);
    await step("MSG #receiver r15 e r4 e MSG", /GDL 88 Traffic Failure/);
    scenario = "Independent radio failures";
    await step(
      "#reset #receiver r15 e r6 e #com MSG",
      /COM FAIL.*COM has failed/i,
      /COM FAIL/,
    );
    await step("MSG #receiver r15 e r6 e", /COM 121800 124750/);
    await step("#receiver r15 e r8 e CDI MSG", /CDI key disabled/i);
    await step("MSG OBS", /Select OBS Course/);
    scenario = "Coordinates, pressure and altitude";
    const units = small ? "#reset r2 u2 / r2 e" : "#reset r2 u2 / r e";
    const format = small ? "#reset r2 u2 / r3 e" : "#reset r2 u2 / r e r7";
    await step(
      format + " u2 e #reset /",
      /Pointer MAP PNT 16T [A-Z]{2} +\d{5} \d{5}/,
    );
    await step(format + " u e #reset /", /Pointer MAP PNT 16T \d+ E +\d+ N/);
    await step(format + " d2 e #reset /", /Pointer MAP PNT N41.*\.\d"/);
    await step(units + " r3 u2 e u e", /TEMP/);
    await step("#reset r2 / r2 e r", /BARO 1013 MB/);
    await step("#reset", /^MAP /);
    if (!(await p.isVisible("#alt"))) await p.click("#panel");
    assert.equal(await p.textContent("#alt"), "914 m");
    scenario = "Signed settings and conversion of stored quantities";
    await step("#reset r2 / e r3 :48 e l", /FOB 48.0 GAL/);
    const timeMenu = small ? "#reset r2 u2 / r4 e" : "#reset r2 u2 / r2 e";
    await step(timeMenu + " r u r2 u e", /TIME/);
    const settings = () =>
      p.evaluate(() => JSON.parse(localStorage.getItem("gns.settings")));
    assert.equal((await settings()).offset, -150);
    await step(units + " u2 e u r3 u2", /MAG VAR W002/);
    await step("e u2 e r2 u e u e", /IMP GAL|FORMAT/);
    assert.equal((await settings()).variation, -2);
    await step("#reset r2 / r2 e", /IND ALT 914 M/, /BARO 1013 MB .*TAT 59°F/);
    await step("r3", /CAS 232 KMH/);
    await step(":120 e r2 :100 e", /DENS ALT .* M/, /TAS [0-9]+ KMH/);
    await step("#reset r2 / e r3", /FOB 40.0 IMP GAL/);
    await step(units + " r6 u2 e #reset r2 / e r3", /FOB 130.6 KG AVGAS/);
    const vnav = small ? "#reset u5" : "#reset VNAV";
    await step(vnav, /^VNAV /, /457 M .*0.0 KM .*2.0 M\/S/);
    await step("/ u d r4 u e", /Target 1502/, /458 M/);
    await step(units + " #menu e #reset r2 / e r3", /FOB 48.0 GAL/);
    await step(vnav, /Target 1502/, /1503 FT .*0.0 NM .*400 FPM/);
    scenario = "Automatic LDA changeover and manual backcourse selection";
    for (const [airport, procedure, channel, mode] of [
      ["KCCR", /LDA 19R/, 108500, "LDA"],
      ["KOSH", /LOC BC 18/, 110500, "LOC BC"],
    ]) {
      await step(
        "#reset #direct :" + airport + " e e",
        new RegExp("MAP to " + airport),
      );
      await setFlight(150, 4000, airport);
      await step(airport === "KCCR" ? "PROC e u2" : "PROC e u6", procedure);
      await step("e e u e #vloc #play", new RegExp("VTF .*VLOC " + channel));
      await until(/Service APR/);
      for (let j = 0; j < 5; j++) await p.clock.fastForward(500);
      if (mode === "LOC BC") {
        assert.equal(await p.textContent("#mode"), "SELECT VLOC");
        await step("CDI", /Service APR/);
      }
      assert.equal(await p.textContent("#mode"), mode);
      await vertical(false);
      await step("#play", /Service APR/);
    }
    scenario = "King installation disables ILS auto-switch";
    await step("#reset #receiver r9 e PROC e u2 e e u e", /VTF/);
    if (!/VLOC 110700 /.test(await out())) await step("#vloc", /VLOC 110700/);
    await step("#play", /^MAP /);
    await until(/Service LNAV /);
    for (let j = 0; j < 7; j++) await p.clock.fastForward(500);
    assert.equal(await p.textContent("#mode"), "SELECT VLOC");
    await step("CDI", /Service LNAV/);
    await vertical(true);
    await step("#play #receiver u5 e e", /Service LNAV/);
    assert.match(await p.textContent("#mode"), /LOC .*G\/S FLAG/);
    await vertical(false);
    await step("MSG", /G\/S has failed/);
    await step("MSG #receiver d5 e e", /Service LNAV/);
    await vertical(true);
    await step("#receiver r15 e r7 e", /VLOC FAIL.*Service LNAV/);
    await vertical(false);
    await step("#receiver r15 e r7 e", /Service LNAV/);
    await vertical(true);
    await step("#vloc", /Service LNAV/);
    await vertical(false);
    await context.close();
    console.log(model + "W passed " + checks + " systems checks");
  }
} finally {
  await browser.close();
}
