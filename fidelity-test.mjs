// Expected sequences are independent of the trainer's menu definitions.
// Printed page pairs and limits are recorded in MANUAL.md.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import "./manual-index.mjs";
import { airspaceStatus } from "./public/pages.mjs";
// A synthetic rectangular sector due east. Check the prediction horizon,
// near-only state and vertical margins independently of the FAA dataset.
function sector(distance, track = 90, alt = 2000) {
  const x = distance / 60;
  const row = {
    bounds: ["X", "Test", 1000, "MSL", 3000, "MSL"],
    d: Math.abs(distance),
    within: distance < 0,
    ring: [
      [x, -1],
      [x, 1],
      [x + 1, 1],
      [x + 1, -1],
      [x, -1],
    ],
  };
  return airspaceStatus(row, [0, 0], track, 120, alt, 200);
}
assert.equal(sector(20).minutes, 10);
assert.equal(sector(20.01).message, "");
assert.equal(sector(2).message, "Airspace near and ahead");
assert.equal(sector(2, 270).status, "WITHIN 2 NM OF AIRSPACE");
assert.equal(sector(5).status, "AHEAD");
assert.equal(sector(-1).message, "Inside Airspace");
assert.equal(sector(-1, 90, 3201).message, "");
assert.equal(sector(-1, 90, 800).message, "Inside Airspace");
assert.equal(sector(-1, 90, 799).message, "");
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
    await p.clock.install();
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
        if (key[0] === "#") await p.click(key);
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
    scenario = "startup and radio protection";
    await step("#reset #receiver r5 e", /^Welcome/);
    await p.clock.fastForward(4000);
    await step("e e", /^SAT .*Searching Sky/, /SEARCHING SKY HFOM ---/);
    await p.clock.fastForward(5500);
    await step("", /^SAT .*Acquiring .*Hollow bars/, /ACQUIRING SAT HFOM ---/);
    await p.clock.fastForward(5000);
    await step("", /^MAP /);
    await step("#receiver r3 e", /MIC TX/);
    await p.clock.fastForward(34000);
    await step("", /MIC TX/);
    await p.clock.fastForward(1500);
    await step("MSG", /COM push-to-talk key stuck.*MIC Stuck/);
    await step("MSG #receiver r3 e", /^MAP (?!.*MIC)/);
    await step(
      "#receiver r4 e u",
      /^TERRAIN .*Terrain failed/,
      /TERRAIN FAILED/,
    );
    await step("#receiver r4 e", /^TERRAIN (?!.*Terrain failed)/);
    scenario = "declutter and user point";
    await step("#reset", /Range 50 NM Declutter 0/, /DPA/);
    await step("c", /Declutter 1/, /DPA/);
    await step("c", /Declutter 2/);
    await step("c", /Declutter 3/);
    await step("c /", /Pointer MAP PNT N41.*W088.*Declutter 0/);
    await step("e", /Create User Waypoint Create\?/, /USR 0000/);
    await snapshot("capture");
    await step("c e", /Create User Waypoint Create\?/, /USR 0000/);
    await step("e", /^MAP /);
    await step("r u9", /^USER .*0000/);
    await step("/ :DRAFT e", /Create User Waypoint IDENT/);
    await step("c #reset r u9", /^USER .*0000/);
    await step(
      "/ :ARAD e r :OBK e :090 e :11 e :JOT e",
      /Create User Waypoint/,
      /JOT/,
    );
    await step("e", /^USER .*ARAD .*REF OBK/);
    await p.reload();
    await p.waitForSelector(
      'article canvas:is([aria-label="Welcome"], [aria-label^="Database Confirmation"])',
    );
    await p.click("#reset");
    await step(
      (small ? "#small" : "#big") + " #reset r u9 / :ARAD e",
      /^USER .*ARAD .*REF OBK/,
    );
    await step("l", /^USER .*cursor 0 .*ARAD/);
    await step("r", /Modify User Waypoint REF WPT/);
    scenario = "frequency use";
    for (const path of ["#reset r / :KPWK e u2 / r2", "#reset u2 / d e r"]) {
      await step(path, /KPWK .*Info\? 124.700/);
      await step("e", /Frequency Information Done/, /WHEN TWR CLSD/);
      await snapshot(path.includes("KPWK") ? "frequency-info" : "navcom-info");
      await step("e r e", /COM 121800 124700/);
    }
    await step("#reset", /^MAP/);
    await setFlight(125, 3000, "KABR");
    await step("r3 u6 /", /Site HON ABERDEEN 2 channels 122.100 TX/);
    await step("r e", /COM 121800 122100/);
    await step(
      "r e",
      /COM 121800 122100.*VLOC 113000 113000.*113.00 RX ABR VOR/,
    );
    await snapshot("duplex");
    scenario = "nearest airspace";
    await step("#reset r3 u7 /", /Airspace DPA AHEAD <2 NM/, /00:17/);
    await snapshot("airspace-prediction");
    await step("e", /CLASS D Done/, /KDPA/);
    await step("r e", /KDPA Frequencies/);
    await step("e", /COM 121800 120900.*KDPA Frequencies/);
    await step("#com", /COM 120900 121800/);
    await step("#com r3 e", /CLASS D KDPA Airport Frequencies/);
    await step("l e", /^AIRSPACE .*cursor 0(?!.*Frequencies)/);
    await step(
      small ? "#reset r2 u2 / r e" : "#reset r2 u2 / e",
      /SELECTED CDI Auto/,
      /SYSTEM CDI 1.00 NM/,
    );
    await step("r", /ILS CDI Auto/);
    scenario = "cancel direct navigation and select course";
    await step(
      "#reset FPL / r2 #direct e #direct #menu",
      /Cancel Direct-To NAV/,
    );
    await step("e FPL", /Active leg KARR to KPWK/);
    await step("#reset #direct :KMDW e r u :271 e", /^DIRECT .*Confirm KMDW/);
    await step("e", /^MAP to KMDW/);
    assert.match(await p.textContent("#lesson"), /INBOUND.*271/);
    await setFlight(125, 3000, "KUGN");
    await step(
      "#direct #menu e FPL",
      /Active leg KPWK to KUGN/,
      small ? /ARRIVING WPT/ : /Arriving at waypoint/i,
    );
    scenario = "parallel track";
    await step("#reset FPL #menu r8 e", /Parallel Track OFFSET 1 NM/);
    await step(":0 e", /1 TO 99/);
    await step("c :5 e u", /DIRECTION Left/);
    await step("e e", /^MAP /, /PTK/);
    assert.match(await p.textContent("#lesson"), /Left 5 NM/);
    await step("FPL #menu r8 e", /^FPL (?!.*Page Menu)/);
    scenario = "catalog copy, trip and fuel";
    await step("#reset FPL #menu r e", /Copy Flight Plan Yes/);
    await step("e", /^CATALOG .*3 wpts/);
    await step("#menu r4 e l", /COPY TO 2/);
    await step("d r e", /Overwrite plan 1.*No/);
    await step("e l u r e", /^CATALOG .*3 wpts/);
    await step("#reset r2 / r e r u2", /Trip Planning FPL 02 KARR \/ KUGN/);
    await step("r u", /LEG KARR \/ KPWK/);
    await step("r :2300 e :20270229 e", /INVALID DATE/);
    await step("c :20280229 e :135 e", /DTK/);
    await step("r3", /ETA/);
    await step("#reset r2 / e r u r u r :40 e :10 e :125 e", /REQ/);
    await step("#menu r e u e", /Change Fields FIELD 2/);
    await step("c #menu r2 e", /Fuel Planning REQ/);
    await step("#reset FPL u #menu r7 e #menu r7", /Sort List By Number/);
    await step("c #menu r6 e", /Delete ALL plans.*Yes/);
    await step("e", /^CATALOG /);
    assert.deepEqual(
      await p.evaluate(() =>
        JSON.parse(localStorage.getItem("waypoint.routes.v1")),
      ),
      [],
    );
    scenario = "WAAS failure before and after the FAF";
    const approach = "#reset PROC e e u3 e e u e FPL";
    await step(
      approach + " #receiver u e e MSG",
      /Approach downgraded - Use LNAV minima/i,
    );
    assert.match(await p.getAttribute("#needles", "aria-label"), /flagged/);
    await step(approach, /MAP to FOVOJ .*APR/);
    await p.selectOption("#rate", { label: "30×" });
    await step("#play", /^MAP /);
    for (let j = 0; j < 400 && !/^MAP to (HIGEK|RW05)/.test(await out()); j++)
      await p.clock.fastForward(500);
    await step("#play", /^MAP to (HIGEK|RW05).*APR/);
    await step("#receiver u e e MSG", /Abort Approach - Loss of Navigation/i);
    assert.match(await p.getAttribute("#needles", "aria-label"), /flagged/);
    assert.equal(await p.textContent("#mode"), "ABORT");
    await snapshot("waas-abort");
    scenario = "setup map and zoom";
    await step("#reset #menu e e u", /ORIENTATION Track up/);
    await step("c", /ORIENTATION North up/);
    await step("u e", /AUTO ZOOM Off/, /Track up/);
    await step("c r e", /Airport LARGE 200 NM/);
    await step("u e u e", /MEDIUM 150 NM/, /350 NM/);
    await step("c r e", /NAVAID VOR 200 NM/);
    await step("c r e", /Waypoint USER WPT/);
    await step("c r e", /Line ACTIVE FPL/);
    await step("c r e", /Control CLASS B/);
    await step("c r e", /Airspace RESTRICTED/);
    await step("c r e", /City LARGE/);
    await step("c r e", /Road ROADS/);
    await step("c r e", /Other STATES/);
    await step("c r e r e", /^MAP /);
    await step(Array(10).fill("#in").join(" "), /OVERZOOM/);
    await step("#in #in #in", /NO MAP/);
    await step("#reset / #direct e e", /^MAP to \+MAP/);
    scenario = "duplicate identifier";
    await step(
      "#reset #direct :MAZ e",
      /Duplicate Waypoints (?:VOR|NDB) MAZ/,
      /MAYAGUEZ/,
    );
    if (!/NDB MAZ/.test(await out())) await step("r", /NDB MAZ/);
    await snapshot("duplicates");
    await step("e", /Confirm MAZ/, /254/);
    await step("e", /^MAP to MAZ .*Selected NDB 254/);
    await step("#direct #menu e", /^MAP to KPWK (?!.*Selected)/);
    await step("#reset r u8 / :MAZ e", /^VOR .*MAZ/, /110.6/);
    scenario = "RAIM, light and contrast";
    await step("#reset r2 u / r3 e c e", /RAIM .*DATE YYYYMMDD/);
    await step(":20280229 e :2355 e", /Compute RAIM/);
    await step("e", /STATUS SIM RAIM (Not )?Available/, /SYNTHETIC SV/);
    await snapshot("raim");
    await step(
      small ? "#reset r2 u3 / e u e" : "#reset r2 u2 / r3 e u e",
      /BRIGHTNESS 100/,
    );
    await step("d e", small ? /CONTRAST Auto/ : /MODE Manual/);
    if (small) await step("u e u", /LEVEL 101/);
    await step("#menu e", /MODE Auto/);
    scenario = "CDI, arrival and airspace alarms";
    await step(
      small ? "#reset r2 u2 / r e u e" : "#reset r2 u2 / e u e",
      /ILS CDI Auto/,
      /SYSTEM CDI 0.30 NM/,
    );
    await step("r d e :99.9 e", /VNAV MSG/);
    await step("#reset #direct :KUGN e e #play", /^MAP to KUGN/);
    await p.clock.fastForward(1500);
    await step("MSG", /Arrival at KUGN/);
    scenario = "crossfill, paired receiver tabs";
    const peer = await p.context().newPage();
    await peer.goto("http://127.0.0.1:8430/");
    await peer.waitForSelector(
      'article canvas:is([aria-label="Welcome"], [aria-label^="Database Confirmation"])',
    );
    await peer.click("#reset");
    await peer.click(small ? "#big" : "#small");
    const cross = small ? "r2 / r3 e" : "r2 / r4 e";
    await step("#reset " + cross + " u", /Crossfill .*METHOD Auto/);
    await step("c #direct :KMDW e e", /^MAP to KMDW/);
    await peer.waitForSelector('article canvas[aria-label^="FPL to KMDW"]', {
      timeout: 3000,
    });
    await peer.close();
    await step("#reset " + cross + " d", /Crossfill .*METHOD Manual/);
    scenario = "unconnected baro on missed approach";
    await step("#reset #receiver r6 e PROC e e e u e", /^MAP to BILCO .*VTF/);
    await step("#play", /^MAP /);
    for (let j = 0; j < 350 && !(await out()).includes(" SUSP "); j++)
      await p.clock.fastForward(500);
    await step("", /RW05 .*SUSP/);
    await step("OBS", /^MAP to CLIMB .*MA .*SUSP .*No baro/);
    await step("#play", /CLIMB/);
    for (let j = 0; j < 20; j++) await p.clock.fastForward(500);
    await step("#play", /^MAP to CLIMB .*SUSP/);
    await snapshot("no-baro");
    await step("OBS", /^MAP to (?!CLIMB).*MA (?!.*SUSP)/);
    scenario = "airspace warning and MSG return";
    await step(
      small ? "#reset r2 u2 / e r2" : "#reset r2 u2 / e r7",
      /CLASS D Off/,
    );
    await step("d e #reset #play", /^MAP /);
    await p.clock.fastForward(500);
    await step("#play MSG", /^MSG .*Airspace near and ahead/i);
    await step("MSG", /^MAP /);
    scenario = "inversion and approach selection";
    await step("#reset FPL #menu r2 e r e", /^FPL to KUGN .*Direct to KUGN/);
    await step("#reset FPL #menu r3 e r e", /^FPL to PPOS/);
    await step("OBS MSG", /OBS not available/);
    await step("#reset r3 u5 /", /^CENTER .*Site/);
    await step("r e", /^CENTER .*Frequency/);
    await step("#reset r3 u / e", /^INT .*Done/, /REF/);
    await step("e / u2 / e", /^VOR .*Done/);
    await step("e", /^N_VOR/);
    scenario = "range extremes and final alarm isolation";
    await step("#reset " + Array(8).fill("#out").join(" "), /Range 2000 NM/);
    await step(Array(22).fill("#in").join(" "), /Range 500 FT .*NO MAP/);
    await step("#reset #play", /^MAP /);
    await p.clock.fastForward(500);
    await step("#play MSG", /^(?!.*Arrival at KPWK)MSG/);
    scenario = "vectors activated inside the FAF";
    await step("#reset", /^MAP/);
    await setFlight(125, 2500, "KUGN");
    await step(
      "PROC e e e u e",
      /^MAP to BILCO .*Service LPV .*VTF FROM SUSP/,
      /SUSP/,
    );
    assert.match(await p.getAttribute("#needles", "aria-label"), /flagged/);
    await snapshot("vtf-susp");
    await step("#play", /VTF FROM SUSP/);
    for (let j = 0; j < 90 && (await out()).includes("VTF FROM"); j++)
      await p.clock.fastForward(500);
    await step("#play", /^MAP to BILCO (?!.*SUSP).*VTF/);
    await step("d", /Leg icon VTF/);
    await snapshot("vtf-nav");
    if (!small) {
      await step(
        "#reset d " + Array(8).fill("#in").join(" "),
        /Look ahead 5 NM/,
      );
      for (const n of [10, 15, 20, 35, 50, 100, 150, 200, 200]) {
        await step("#out", new RegExp("Look ahead " + n + " NM"));
      }
      await step("u", /Range 50 NM/);
    }
    await context.close();
    console.log(model + "W passed " + checks + " fidelity checks");
  }
} finally {
  await browser.close();
}
