import { chromium } from "playwright";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { geometry, daylight, sky, airData } from "./public/planning.mjs";
import { morse } from "./public/controls.mjs";
import { Receiver, choice } from "./public/receiver.mjs";
import { obstacleIndex, auxLists } from "./public/pages.mjs";
import { terminalPath, branches, assemble } from "./public/routes.mjs";
// Both rings respect the first and last selectable rows, even during a fast drag.
for (const inner of [true, false]) {
  const menu = new Receiver();
  const skip = { disabled: true };
  menu.menu("Test", [skip, { label: "A" }, skip, { label: "B" }, skip], {
    sel: 1,
  });
  for (const [turn, expected] of [
    [-1, 1],
    [8, 3],
    [1, 3],
    [-8, 1],
  ]) {
    menu.turn(inner, turn);
    assert.equal(menu.active.sel, expected);
  }
}
{
  const menu = new Receiver(),
    draft = { unit: "NM" };
  let changes = 0;
  const row = choice("Distance", draft, "unit", ["NM", "KM"], () => changes++);
  menu.open("Units", [row]);
  menu.turn(true, -1);
  assert.equal(changes, 0);
  menu.turn(true, 3);
  menu.turn(true, 1);
  assert.equal(draft.unit, "KM");
  assert.equal(changes, 1);
  menu.active.selectChoices = true;
  menu.turn(true, 1);
  assert.equal(menu.active.sel, 1);
  menu.turn(false, -3);
  menu.enter();
  assert.equal(draft.unit, "NM");
}
const load = (k) => JSON.parse(readFileSync("public/" + k + ".json"));
const nav = load("nav"),
  db = load("procedures"),
  dof = load("obstacles");
const airport = nav.points.KUGN;
assert.deepEqual(morse("OBK"), ["---", "-...", "-.-"]);
const data = readFileSync("public/" + dof.file);
assert.equal(data.length, dof.records * 12);
const obst = obstacleIndex(
  data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
);
assert(obst(airport, 5).length > 0);
assert(geometry(sky(airport, Date.UTC(2026, 11, 21))) > 0);
assert.deepEqual(daylight([0, 0], Date.UTC(2026, 2, 21)), ["06:05", "18:11"]);
assert.equal(
  airData({
    alt: 0,
    baro: 29.92,
    temp: 15,
    heading: 0,
    track: 0,
    ias: 100,
    gs: 90,
  }).headwind,
  10,
);
const arrival = db.terminal.KUGN.arrival;
const transition = Object.keys(arrival.GOPAC3.transition)[0];
const a = terminalPath(
  branches(arrival, "GOPAC3", "arrival", "ALL", transition),
  new Map(Object.entries(nav.points)),
);
assert.equal(a.fixes.at(-1), "TAAIL");
const route = assemble(["KPWK", "KUGN"], null, a);
assert(route.gaps.get(route.ids.length - 1).includes("FM"));
const b = await chromium.launch({ channel: "chrome" });
try {
  for (const model of [430, 530]) {
    const p = await b.newPage({ viewport: { width: 1420, height: 1120 } });
    const errors = [];
    p.on("pageerror", (e) => {
      errors.push(e.message);
      console.error(e.stack);
    });
    p.on("response", (r) => {
      if (r.status() >= 400) errors.push(r.url() + " " + r.status());
    });
    const display = p.locator("article canvas"),
      label = () => display.getAttribute("aria-label");
    const content = () => display.textContent();
    const snap = async (name) => {
      if (!process.env.CAPTURE) return;
      await p.mouse.move(1, 1);
      await p.evaluate(() => document.activeElement?.blur());
      const a = await p.locator("article").boundingBox();
      await p.screenshot({
        path: process.env.CAPTURE + "/" + model + "-" + name + ".png",
        clip: {
          x: a.x - 9,
          y: a.y - 9,
          width: a.width + 18,
          height: a.height + 18,
        },
      });
    };
    async function steps(s, re, view) {
      for (const k of s.split(" ")) {
        if (!k) continue;
        if (k.startsWith(":"))
          await p.keyboard.type(k.slice(1).replaceAll("_", " "));
        else if (k.startsWith("#")) await p.click(k);
        else if (k === "PROC" || k === "OBS" || k === "FPL" || k === "MSG")
          await p.locator("footer").getByText(k, { exact: true }).click();
        else
          for (let i = 0; i < (Number(k.slice(1)) || 1); i++)
            await p.keyboard.press(
              {
                "+": "ArrowUp",
                "-": "ArrowDown",
                r: "ArrowRight",
                l: "ArrowLeft",
                "/": "/",
                e: "Enter",
                c: "Escape",
              }[k[0]],
            );
      }
      const state = await label();
      if (re) assert.match(state, re, s + " -> " + state);
      if (view)
        assert.match(await content(), view, s + " -> " + (await content()));
      assert.deepEqual(errors, []);
    }
    const id = model === 430 ? "#small" : "#big";
    await p.clock.install();
    await p.goto("http://127.0.0.1:8430/");
    await p.waitForSelector(
      'article canvas:is([aria-label="Welcome"], [aria-label^="Database Confirmation"])',
    );
    await p.click("#reset");
    await steps(id + " #reset #startup", /^Welcome/);
    await p.clock.fastForward(4000);
    await steps("", /Database Confirmation/);
    await snap("database");
    await steps("e l5 :64 e r2 e e", /^SAT .*Acquiring/);
    await steps("#reset r2 / e r3", /FOB 64.0 GAL/);
    await steps("#reset - #menu", /Page Menu Change Fields/);
    await steps("e + e / #menu + e", /^NAV /, model === 430 ? /DIS/ : /DTK/);
    await steps("#reset #menu", /Setup Map/);
    await snap("map-options");
    await steps("e e +", /ORIENTATION Track up/);
    await steps("c", /ORIENTATION North up/);
    await steps("+ e", /AUTO ZOOM Off/, /Track up/);
    await steps("c c c #menu + e r e + r", /^MAP /, /TO/);
    await snap("measure");
    await steps("#reset + #in #in #in #in", /^TERRAIN /, /FAA OBSTACLES/);
    await snap("terrain");
    await steps("#menu e", /^TERRAIN /, /TER INHB/);
    await steps("#reset #volume", / ID/);
    await steps("#volume");
    await p.locator("footer").getByText("CDI").click();
    await steps("OBS :045 e e", /^MAP/);
    assert.equal(await p.textContent("#mode"), "VOR OBK");
    assert.match(await p.textContent("#advisory"), /045/);
    await p.click('[data-vs="100"]');
    assert.equal(await p.textContent("#verticalSpeed"), "100 fpm");
    await steps(
      "#panel #reset #receiver +2 e e",
      /Loss of GPS Navigation/,
      /No GPS Position/,
    );
    await steps("c", /^MAP /, /No GPS Position/);
    await steps(
      "#reset #direct :KSTL e e #receiver +2 e e",
      /Loss of GPS Navigation/,
      /Dead Reckoning/,
    );
    await steps("c", /^MAP /, / DR /);
    await snap("dead-reckoning");
    await steps("#reset FPL #menu r8 e r2 e", /^MAP /);
    assert.match(await p.textContent("#lesson"), /PARALLEL/);
    if (model === 530) {
      await steps(
        "#reset r2 +2 / r5 e + e + e",
        /Data Field Configuration FIELD TRK/,
      );
      await steps("c #reset", /^MAP /, /TRK/);
      await snap("configurable");
      await steps("r2 +2 / r5 e - e c");
    }
    for (const [page, group] of Object.values(
      auxLists(model === 430),
    ).entries()) {
      await steps("#reset r2 " + (page ? "+" + page : "") + " /");
      for (const item of group) {
        await steps("e");
        const expected =
          item === "RAIM Prediction" ? "RAIM • Simulation" : item;
        assert(
          (await label()).includes(expected),
          item + " missing from " + (await label()),
        );
        await steps(item === "RAIM Prediction" ? "/ r" : "c r");
      }
    }
    await steps("#reset r2 / e r3 :52 e :13 e", /GS/, /52.0 GAL/);
    await snap("fuel");
    await steps("#reset r2 / r e + r :KARR e :KUGN e", /Trip Planning/, /KUGN/);
    await snap("trip");
    await steps("#reset r2 / r2 e r3", /Density Alt/, /TAS/);
    await snap("winds");
    await steps(
      (model === 430 ? "c r2" : "c r") + " e e :REVIEW e r2 e",
      /Scheduler/,
      /REVIEW/,
    );
    await steps("/ / + / e #menu e :FLIGHT e :TEST e / e", /FLIGHT/, /✓/);
    await snap("checklist");
    await steps("#reset r2 + / r3 e", /RAIM/, /SYNTHETIC SV/);
    if (model === 430) {
      await steps("/ r e", /Sunrise/, /SUNSET/);
      await snap("sun");
    }
    await steps(
      model === 430 ? "#reset r2 +2 / r2 e + e" : "#reset r2 +2 / r e + e",
      /MAG VAR/,
      /Auto Mag/,
    );
    await steps(
      model === 430 ? "c / + / r e + e :100 e r" : "c r3 e + e :100 e r",
      /100 FT/,
    );
    await steps("#reset r +9 #menu + e :TEST1 e r", /REF WPT/);
    await snap("create-user");
    await steps(":OBK e :090 e :12 e r3 e", /^USER /, /TEST1/);
    await p.reload();
    await p.waitForSelector(
      'article canvas:is([aria-label="Welcome"], [aria-label^="Database Confirmation"])',
    );
    await p.click("#reset");
    await steps(id + " #reset r3 +4", /^N_USER /, /TEST1/);
    await steps("#reset #direct r2 :WAUKEGAN e", /Confirm KUGN/, /Activate/);
    await snap("direct");
    await steps("e #direct #menu e", /^MAP to KPWK/);
    await steps("#reset #direct r3 + r e e", /^MAP to KUGN/);
    await steps("#reset #direct r4 +", /Nearest Airports/);
    await steps(
      "#reset #direct #menu e r :WAUKEGAN e e",
      /Search Results/,
      /KUGN/,
    );
    await steps("#reset #direct :KUGN #menu +3 e :045 e e e", /^MAP to KUGN/);
    await steps("#reset #direct :OBK #menu +4 e r3 e", /^MAP to OBK/);
    await p.selectOption("#rate", { index: 4 });
    await steps("#play");
    for (let count = 0; count < 80; count++) {
      if ((await p.textContent("#lesson")).includes("arm exit")) break;
      await p.clock.fastForward(500);
    }
    assert.match(await p.textContent("#lesson"), /arm exit/);
    await snap("hold");
    await steps("OBS");
    for (let count = 0; count < 40; count++) {
      if (!(await p.textContent("#lesson")).includes("HOLD OBK")) break;
      await p.clock.fastForward(500);
    }
    assert.doesNotMatch(await p.textContent("#lesson"), /HOLD OBK/);
    await steps("MSG", /^MSG /, /Hold complete/);
    await steps("#reset #flight");
    await p.fill('[name="start"]', "KORD");
    await p.locator("#setup button").click();
    await steps("#in #in #in / r2 e", /Review Airspace/);
    await steps("e", /CLASS |Review Airspace/);

    await steps(
      "#reset FPL + #menu e l :TEST e :KARR e :KUGN e /",
      /^CATALOG /,
      /TEST/,
    );
    await steps("#menu", /Catalog Options/);
    await snap("catalog");
    await steps("r4 e", /Copy Flight Plan Yes/);
    await steps("e", /^CATALOG /, /TEST/);
    assert.equal(
      await p.evaluate(
        () => JSON.parse(localStorage.getItem("waypoint.routes.v1")).length,
      ),
      2,
    );
    await steps("#menu r5", /Catalog Options Delete Flight Plan/);
    await steps("e", /Delete plan 1.*Yes/);
    await steps("e", /^CATALOG /);
    assert.equal(
      await p.evaluate(
        () => JSON.parse(localStorage.getItem("waypoint.routes.v1")).length,
      ),
      1,
    );
    await steps(
      "#reset #direct :KUGN e e PROC + e e e r2 e +11 e",
      /^FPL /,
      /CHZHD STAR/,
    );
    await steps("#reset PROC + e e e r2 e +10", /GOPAC3/, /TAAIL/);
    await snap("arrival");
    await steps("+ e", /^FPL /, /CHZHD STAR/);
    await steps("#reset PROC +2 e l :KUGN e e e r2 e", /JORJO5/, /JILYN/);
    await snap("departure");
    await steps("+9 e", /^FPL .*man seq SUSP/, /man seq.*JILYN/i);
    assert.match(await p.textContent("#lesson"), /SUSP/);
    await steps("FPL", /^MAP .*man seq SUSP/, /man seq/i);
    await steps("-", /^NAV .*man seq SUSP/, /man seq/i);
    await steps("OBS", /^NAV (?!.*man seq SUSP)/, /JILYN/);
    assert.doesNotMatch(await p.textContent("#lesson"), /SUSP/);
    await steps(
      "#reset r3 +7 / e",
      /CLASS .*Done/,
      /CONTROLLING AGENCY .*STATUS VERT LIMITS/,
    );
    await snap("airspace");
    await steps("#reset PROC e +3 e e + e", /^MAP .*VTF/, /110.70/);
    await steps("#vloc #reset #receiver + e e", /^MAP /);
    await steps("PROC e e e + e", /^MAP .*VTF/);
    assert.match(await p.textContent("#lesson"), /WAAS/);
    await steps(
      "#reset r2 / " + (model === 430 ? "r3" : "r4") + " e r4 e",
      /Crossfill/,
      /Sent to/,
    );
    await steps(
      (model === 430 ? "#big" : "#small") +
        " #reset r2 / " +
        (model === 430 ? "r4" : "r3") +
        " e r2 + r2 e + e",
      /^FPL /,
    );
    console.log(model + "W passed receiver workflows");
    await p.close();
  }
} finally {
  await b.close();
}
