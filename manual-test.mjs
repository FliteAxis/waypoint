// Expected sequences are independent of the trainer's menu definitions.
// Printed page pairs and limits are recorded in MANUAL.md.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import "./manual-index.mjs";
import { readFileSync } from "node:fs";
const browser = await chromium.launch({ channel: "chrome" });
try {
  // The companion checklist must work locally without a network request.
  const checklist = await browser.newPage({
    viewport: { width: 390, height: 844 },
  });
  checklist.setDefaultTimeout(5000);
  await checklist.context().setOffline(true);
  await checklist.goto(
    new URL("./public/walkthrough.html", import.meta.url).href,
  );
  assert.equal(await checklist.locator("#page option").count(), 220);
  await checklist.selectOption("#page", "136");
  assert.match(
    await checklist.getAttribute("#source", "href"),
    /356-00_K.pdf#page=136$/,
  );
  await checklist.fill("#note", "Compare channel key");
  await checklist.click("button[value=Mismatch]");
  await checklist.reload();
  await checklist.selectOption("#filter", "Mismatch");
  assert.equal(await checklist.inputValue("#note"), "Compare channel key");
  assert.equal(await checklist.locator("#page option").count(), 1);
  await checklist.selectOption("#model", "530W");
  assert.equal(await checklist.locator("#page option").count(), 238);
  await checklist.selectOption("#page", "141");
  assert.match(
    await checklist.getAttribute("#source", "href"),
    /357-00_K.pdf#page=141$/,
  );
  assert.equal(await checklist.inputValue("#note"), "");
  assert.ok(
    await checklist.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await checklist.click("#next");
  assert.equal(await checklist.inputValue("#page"), "142");
  const download = checklist.waitForEvent("download");
  await checklist.click("#export");
  const report = JSON.parse(
    readFileSync(await (await download).path(), "utf8"),
  );
  assert.deepEqual(report.results, [
    {
      model: "430W",
      pdf: 136,
      printedPage: 126,
      state: "Mismatch",
      note: "Compare channel key",
    },
  ]);
  await checklist.context().setOffline(false);
  await checklist.goto("http://127.0.0.1:8430/walkthrough.html");
  assert.equal(await checklist.locator("#page option").count(), 220);
  assert.equal(await checklist.inputValue("#page"), "11");
  assert.equal(await checklist.locator("[data-local]").count(), 0);
  for (const [unit, pages] of [
    ["430W", 189],
    ["530W", 207],
  ]) {
    await checklist.selectOption("#model", unit);
    await checklist.selectOption("#filter", "Test-linked");
    assert.equal(await checklist.locator("#page option").count(), pages);
    await checklist.selectOption("#filter", "Partial");
    assert.equal(await checklist.locator("#page option").count(), 7);
    assert.match(await checklist.textContent("#tag"), /Test-linked .*Partial/);
    assert.match(await checklist.textContent("#hint"), /message-test.mjs/);
  }
  await checklist.close();
  for (const model of [430, 530]) {
    const small = model === 430;
    const p = await browser.newPage({
      viewport: { width: 1360, height: 1080 },
    });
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
    scenario = "power";
    await step("#startup", /^Welcome/);
    await p.clock.fastForward(4000);
    await step("e", /Self-Test OK/);
    await snapshot("self-test");
    await step("l5 :65 e", /Self-Test FOB/);
    await step("r2 e l4", /FOB 65/);
    await step("r3 e", /Checklists/);
    await step("/", /^SAT .*Acquiring/);
    await p.clock.fastForward(5000);
    await step("", /^MAP /);
    await step("r2 / e r3", /FOB 65.0 GAL/);
    scenario = "interrupt";
    await step("#reset FPL / r2 MSG", /^MSG /);
    await step("MSG", /^FPL .*cursor 2/);
    await step("FPL #direct :KMD MSG MSG", /^DIRECT .*KMD/);
    await step("#reset r2 / r e MSG MSG", /Trip Planning MODE/);
    scenario = "nav";
    await step("#reset d #menu e u c /", /^NAV /);
    await step("u / r u /", /^MAP (?!.*cursor)/);
    await step("#reset u2 / d2", /NAVCOM .* com$/);
    await step("c", /NAVCOM .*cursor 0/);
    await step("r e", /COM 121800 132400/);
    if (small) {
      await step("#reset u3 #menu e r3 u", /Category APT/);
      await step("u3 e", /POSITION .*VOR DPA FROM/);
      await step("u u e", /VOR .*TO/);
      await step("l u u2 e / / u :OBK e", /WPT OBK TO/);
      await snapshot("reference");
      await step("/ #menu r e", /APT .*FROM/);
    }
    await step(small ? "#reset u5" : "#reset VNAV", /^VNAV /);
    await step("#menu", /VNAV Messages On/);
    await step("e #menu", /VNAV Messages Off/);
    await step("r e", /^VNAV /);
    scenario = "VNAV";
    await step("/ d e", /Digit 0 91500/, /ENTER 0 TO 30000/);
    await step("c u d r2 u", /Digit 2 01600/);
    await step("e u e u d r3 u e u", /Target 1600 AGL 0.1 Before KUGN/);
    await step("e d e u d r u e", /Before KPWK Rate 500/);
    await step("r3 u", /After KPWK/);
    await step("/ #menu r e", /1500 MSL 0 Before KUGN Rate 400/);
    await step("#menu e #direct :KPWK e e", /^MAP to KPWK/);
    const setFlight = async (speed, altitude, start = "") => {
      await p.click("#flight");
      await p.fill("#setup [name=start]", start);
      await p.fill("#setup [name=speed]", String(speed));
      await p.fill("#setup [name=altitude]", String(altitude));
      await p.click("#setup button");
    };
    const openProfile = small ? "u5" : "VNAV";
    await setFlight(125, 3000, "KORD");
    await step(openProfile, /Descent 00:00:1\d/);
    await p.click("#play");
    await p.clock.runFor(600);
    await p.click("#play");
    await step("MSG", /^MSG /, /Approaching VNAV Profile/i);
    await step("MSG", /^VNAV /);
    await setFlight(75, 3000);
    await step(openProfile, /Descent 00:00:[12]\d/);
    await snapshot("vnav");
    await setFlight(30, 3000);
    await step(openProfile, /VSR --- Descent INHIBITED/);
    await setFlight(125, 1950);
    await p.click("#play");
    await p.clock.runFor(600);
    await p.click("#play");
    await step("MSG", /^MSG /, /Approaching Target Altitude/i);
    await step("MSG", /^MAP /);
    await step(openProfile + " #menu r e", /^VNAV /);
    scenario = "satellite";
    if (!small) {
      await step("#reset u3 #menu e u u e /", /^SAT .*Field GS/);
      await step("#menu r e", /Field ALT/);
    }
    scenario = "waypoint";
    await step("#reset r / r2 :WAUKEGAN e", /^WPT .*KUGN/);
    await step("/ r :CHICAGO e", /Select Waypoint/);
    await step("c c / u9 / :T1ZZ e", /Create User Waypoint IDENT/);
    await step("r7 e /", /^USER .*T1ZZ/);
    await step("#menu e :T2ZZ e", /Rename T1ZZ to T2ZZ/);
    await step("e", /User Waypoint List T2ZZ/);
    await step("e", /^USER .*T2ZZ/);
    await step("c", /User Waypoint List T2ZZ/);
    await step("c c", /User Waypoint List T2ZZ/);
    await step("c e", /User Waypoint List Create new/);
    await step("#reset r u8 / r2 :NORTHBROOK e", /^VOR .*OBK/);
    await step("/ r e", /VLOC 113000 113000/);
    scenario = "planner";
    await step("#reset r2 / e #menu e", /Fuel Planning FROM/);
    await step("#menu e", /Fuel Planning FPL 00/);
    await step("c r e #menu e", /Trip Planning FROM/);
    scenario = "closest point";
    await step("#reset FPL #menu r7 e", /Closest Point of FPL REF WPT/);
    await step(":Z9ZZZ e", /NOT FOUND/);
    await step("c :OBK e", small ? /Confirm OBK/ : /Load\?/);
    if (small) await step("e", /Load\?/);
    await step("", /Closest Point of FPL Load\?/, /KPWK \/ KUGN.*BRG.*DIST/);
    await snapshot("closest");
    await step("e", /^FPL to KPWK .*OBK01/);
    scenario = "approach";
    await step(
      "#reset r u3 / r u u c",
      /APT_APR .*Approach RNAV 05 .*Edit Approach/,
    );
    await step("u e u u e", /Trans JETRU/);
    await snapshot("wpt-transition");
    await step("#menu", /Load into Active FPL/);
    await step("e", /^FPL to KPWK .*JETRU/);
    await step("/ r3 e", /^APT_APR .*Trans JETRU/);
    await step("c", /^FPL to KPWK .*cursor 3/);
    await step("c r e", /^FPL .*JETRU/);
    await step("FPL #menu r e", /^FPL to JETRU .*APR/);
    await step("/ r9 #direct", /Confirm LIRIC/);
    await step("c", /^FPL .*Hold LIRIC/);
    await step("l #direct #direct", /Activate Leg RW05 to LIRIC/);
    await step("c", /^FPL .*LIRIC/);
    await step("#direct #direct e", /^MAP to LIRIC .*MA/);
    await step("#reset PROC e e u e u e / r9 #direct e", /^MAP to LIRIC .*MA/);
    scenario = "WAAS channel";
    await step("#reset r u3 #menu r2", /Select Approach Chnl/);
    await step("e :00000 e", /CHANNEL NOT FOUND/);
    await step("c c", /^APT_APR .*WAAS W05A/);
    await step("#menu r2 e :86211", /CHANNEL 86211/, /W23A/);
    await snapshot("waas");
    await step("e", /Approach RNAV 23 .*WAAS W23A .*Trans VECTORS/);
    await step("e #menu r2 e d2 r u2 r d2 r u2 r u3", /CHANNEL 81812/, /W05A/);
    await step("e u e", /Trans JETRU WAAS W05A/);
    await step("#menu e", /^FPL to KPWK .*JETRU/);
    scenario = "DME arc";
    for (const [fix, dir] of [
      ["OPLOW", "R"],
      ["OPNAH", "L"],
    ]) {
      await step("#reset #direct :KABR e e", /^MAP to KABR/);
      await setFlight(150, 3000, fix);
      await step(
        "PROC e u6 e " + (dir === "R" ? "u" : "u2"),
        new RegExp("TRANS .*" + fix),
      );
      await step(
        "e u e FPL",
        new RegExp("^MAP to " + fix + " .*APR .*VLOC 113000"),
      );
      await p.selectOption("#rate", { label: "30×" });
      await p.click("#play");
      await p.clock.fastForward(500);
      await step(
        "",
        new RegExp(
          "^MAP to DMEJO .*ARC ABR " + dir + " DME (8[.]99|9[.]0[01])",
        ),
      );
      await step("d", new RegExp("Leg icon Arc " + dir));
      await snapshot("arc-" + dir);
      await step("u", /^MAP .*ARC ABR/);
      const dtk = async () => Number((await out()).match(/DTK (\d+)/)[1]);
      const first = await dtk();
      for (let j = 0; j < 8; j++) await p.clock.fastForward(500);
      await step("#play", /ARC ABR . DME 9\.00/, /TERM/);
      const change = (((await dtk()) - first + 540) % 360) - 180;
      assert.ok(
        (dir === "R" ? change : -change) > 20,
        "DTK must rotate with the arc",
      );
      if (dir === "R") await snapshot("arc");
      await step("MSG", /^MSG /, /Set course to/i);
      await step("MSG CDI #play", /ARC ABR/);

      for (let j = 0; j < 65; j++) {
        await p.clock.fastForward(500);
        const state = await out();
        if (!state.includes("ARC ABR")) break;
        assert.match(state, /DME 9\.00/);
      }
      await step("", /^MAP to ABR /);
      for (let j = 0; j < 40 && !(await out()).includes("SUSP"); j++)
        await p.clock.fastForward(500);
      await step("", /^MAP to RW31 .*SUSP/);
      await step("CDI OBS", /^MAP to CLIMB .*MA/);
      await p.selectOption("#rate", { label: "1×" });
    }
    scenario = "LP lateral only";
    await step("#reset #direct :KBUU e e", /^MAP to KBUU/);
    await setFlight(130, 2600, "JIGTA");
    await step("PROC e", /RNAV 11 LP(?!V)/);
    await step("e e u e", /^MAP to LUCIP .*VTF/);
    // JIGTA lies outside the FAF. The vectors course must point inbound.
    await step("FPL", /^FPL to LUCIP/, /LUCIP FA 109 ° T/);
    await step("FPL", /^MAP to LUCIP/);
    await p.selectOption("#rate", { label: "30×" });
    await p.click("#play");
    for (let j = 0; j < 20 && !(await out()).includes("to HEVEM"); j++)
      await p.clock.fastForward(500);
    await step("#play", /^MAP to HEVEM/, /\bLP\b/);
    assert.equal(await p.textContent("#mode"), "LP");
    assert.match(
      await p.getAttribute("#needles", "aria-label"),
      /^Vertical guidance flagged • GPS CRS \d{3}° TO lateral -?\d+\.\d{3}$/,
    );
    await snapshot("lp");
    // LUCIP is already behind us. Loss of LP integrity after the FAF aborts.
    await step("#receiver u e e", /^MAP to HEVEM/, /TERM/);
    assert.equal(await p.textContent("#mode"), "ABORT");
    await step("MSG", /Abort Approach - Loss of Navigation/);
    await p.selectOption("#rate", { label: "1×" });
    scenario = "arrival";
    await step("#reset r u4 / r u e", /ARRIVAL .*GOPAC3 .*Edit Trans/);
    await step("u e", /Edit Runway/);
    await snapshot("wpt-arrival");
    await step("u e #menu e", /^FPL .*KPWK/);
    await step("/ r2 e", /^ARRIVAL .*GOPAC3/);
    await step("c c", /Remove GOPAC3/);
    await step("e", /^FPL .*KPWK/);
    scenario = "departure";
    await step("#reset r u5 / r u e", /DEPARTURE .*JORJO5 .*Edit Runway/);
    await step("u u e", /Runway RW14 .*Edit Trans/);
    await step("u e #menu e", /^FPL /);
    await step("/ r e", /DEPARTURE .*RW14/);
    await step("c c", /Remove JORJO5/);
    await step("e", /^FPL /);
    scenario = "nearest";
    for (const [i, name] of [
      "NRST",
      "N_INT",
      "N_NDB",
      "N_VOR",
      "N_USER",
      "CENTER",
      "FSS",
      "AIRSPACE",
    ].entries()) {
      await step(
        "#reset r3 " + (i ? "u" + i : "") + " /",
        new RegExp("^" + name + " .*cursor"),
      );
      if (i < 4) {
        await step("e", /Done\?/);
        await step("e", new RegExp("^" + name + " .*cursor"));
      } else if ([5, 6].includes(i)) {
        const radios = async () =>
          (await out()).match(/ COM (\d+) (\d+)/).slice(1);
        const [active, standby] = await radios();
        await step("u r e", new RegExp("^" + name + " .*COM " + active + " "));
        assert.notEqual((await radios())[1], standby, name + " standby load");
      } else if (i === 7) {
        await step("e", /Done\?/);
        await step("e", /^AIRSPACE .*cursor/);
      }
    }
    scenario = "utility";
    await step(
      "#reset r2 u / e #menu e :TAXI e :BRAKES e :LIGHTS e /",
      /TAXI .*LIGHTS/,
    );
    await step("l #menu e :PARK e e", /TAXI .*LIGHTS/, /PARK/);
    await step("/ #menu r e", /Checklists TAXI/);
    await step("#menu r4 e", /Checklists TAXI/);
    await step("#menu r2 e r e", /Checklists TAXI/);
    await step("c r2 e #menu r", /Reset Max Speed/);
    await step("e #menu r3", /Reset All/);
    await step("e", /Trip Statistics/);
    scenario = "timer";
    await step("#reset r2 u / r e", /Flight Timers Start/);
    await step("e", /Stop/);
    await step("e r u e :000125 e l", /TIME 000125/);
    await step("c e", /TIME 000000/);
    await step("r u e", /Reset departure/);
    await step("r u e", /Reset trip/);
    scenario = "scheduler";
    await step(
      small ? "#reset r2 / r4 e :REVIEW e" : "#reset r2 / r3 e :REVIEW e",
      /TYPE One Time/,
    );
    await step("d e :203512311230 e e", /Scheduler MESSAGE REVIEW/);
    await step("c e", /Scheduler MESSAGE/);
    scenario = "setup";
    const setup1 = small
      ? [
          "Airspace Alarms",
          "CDI / Alarms",
          "Units / Mag Var",
          "Position / Map Datum",
          "Date / Time",
        ]
      : [
          "CDI / Alarms",
          "Units / Position",
          "Date / Time",
          "Display Backlight",
          "Nearest Airport Criteria",
          "Data Field Configuration",
          "COM Configuration",
        ];
    const setup2 = small
      ? [
          "Display",
          "Nearest Airport Criteria",
          "SBAS Selection",
          "COM Configuration",
        ]
      : ["SBAS Selection"];
    for (const [idx, items] of [setup1, setup2].entries()) {
      await step(
        "#reset r2 u" + (idx + 2) + " /",
        new RegExp("^SETUP" + (idx + 1) + " "),
      );
      await snapshot("setup" + (idx + 1));
      for (const name of items) {
        await step("e", new RegExp(name));
        await step("#menu", /Restore Defaults/);
        await step("c / r", /cursor/);
      }
      await step(
        (items.length > 1 ? "l" + (items.length - 1) + " " : "") + "e",
        new RegExp(items[0]),
      );
    }
    await step(
      small ? "#reset r2 u3 / r2 e u" : "#reset r2 u3 / e u",
      /WAAS Off/,
    );
    await step("c", /WAAS On/);
    await step("u e", /SBAS Selection/, /Off/i);
    await step("#menu e", /WAAS On/);
    scenario = "preset";
    await step(
      small ? "#reset r2 u3 / r3 e" : "#reset r2 u2 / r6 e",
      /COM Configuration SPACING/,
    );
    await step("r u r u", /PRESET 1 kHz 118.025/);
    await step("r3 u r u2", /PRESET 3 kHz 118.050/);
    await step("/ #receiver r2 e", /COM 121800 118025/);
    await step("#receiver r2 e", /COM 121800 118050/);
    await step("#receiver r2 e", /COM 121800 118025/);
    await step("#com", /COM 118025 121800/);
    await p.close();
    console.log(model + "W passed " + checks + " manual sequence checks");
  }
} finally {
  await browser.close();
}
