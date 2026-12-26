import assert from "node:assert/strict";
import { chromium } from "playwright";
import {
  vlocBlend,
  mixDeflection,
  radioDeflection,
  capturePath,
  offerHold,
} from "./public/guidance.mjs";

// Exercise both sides and both ends of the documented intercept region.
const final = {
  length: 5,
  along: 9,
  cross: 0,
  inbound: true,
  toFaf: true,
  valid: true,
  aligned: true,
  delta: 0,
};
for (const side of [-1, 1]) {
  for (const nm of [1.99, 2, 8, 15, 15.01]) {
    const g = { ...final, along: 5 + nm, cross: 1.2 * side };
    assert.equal(vlocBlend(0, 0.5, g, true) > 0, nm >= 2 && nm <= 15);
    assert.equal(vlocBlend(0, 0.5, { ...g, cross: 1.21 * side }, true), 0);
    assert.equal(vlocBlend(0, 0.5, g, false), 0);
  }
  assert.equal(
    Math.sign(radioDeflection({ ...final, cross: 0.3 * side }, "ILS")),
    side,
  );
  assert.equal(
    Math.sign(radioDeflection({ ...final, cross: 0.3 * side }, "LOC BC")),
    -side,
  );
  assert.equal(capturePath(false, true, final, 1.1 * side), false);
}
let blend = 0;
for (let i = 0; i < 6; i++) blend = vlocBlend(blend, 0.5, final, true);
assert.equal(blend, 1);
assert.equal(vlocBlend(0.5, 0.5, final, false), 0);
assert.equal(vlocBlend(0, 0.5, { ...final, toFaf: false }, true), 0);
assert.equal(vlocBlend(0, 0.5, { ...final, inbound: false }, true), 0);
assert.equal(mixDeflection(0.8, -0.2, 0.5).toFixed(2), "0.30");
assert.equal(offerHold(359, 1), true);
assert.equal(offerHold(355, 85), true);
assert.equal(offerHold(354, 85), false);
assert.equal(offerHold(181, 1), false);
assert.equal(capturePath(false, true, final, 0), true);
assert.equal(capturePath(true, true, { ...final, valid: false }, 0), false);
assert.equal(capturePath(false, false, final, 0), false);
for (const delta of [-200, 200])
  assert.equal(capturePath(false, true, { ...final, delta }, 0), false);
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
    await p.goto(process.env.TRAINER_URL || "http://127.0.0.1:8430/");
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
    const needles = () => p.getAttribute("#needles", "aria-label");
    const full = async (name) => {
      if (!process.env.CAPTURE) return;
      await p.mouse.move(1, 1);
      await p.screenshot({
        path: process.env.CAPTURE + "/" + model + "-" + name + ".png",
        fullPage: true,
      });
    };
    async function waitDial(re, limit = 250, dt = 500) {
      for (let i = 0; i < limit; i++) {
        if (re.test(await needles())) return;
        await p.clock.fastForward(dt);
      }
      assert.fail(
        scenario +
          " missing " +
          re +
          " at " +
          (await needles()) +
          " " +
          (await out()),
      );
    }
    scenario = "Hold entry from each side of FOVOJ and via WPT";
    await step("#reset PROC e e u3 e", /HOLD_CONFIRM .*FOVOJ/);
    await step("#reset", /^MAP/);
    await setFlight(125, 2400, "KUGN");
    await step("PROC e e u3 e", /^PREVIEW .*Load/);
    await step("u e / r2", /hold FOVOJ/);
    await step("#reset PROC e e u e", /^PREVIEW .*Load/);
    await step("#reset r u3 / r u e u4 e #menu r e", /^HOLD_CONFIRM .*FOVOJ/);
    await step("c", /^APT_APR .*Trans FOVOJ/);
    await step("#menu r e u e / r2", /BILCO FAF/);
    await step("#reset r u3 / r u e u4 e #menu e", /^HOLD_CONFIRM .*FOVOJ/);
    await step("e", /^FPL to KPWK .*FOVOJ/);

    scenario = "Automatic ILS transfer and pilot override";
    const ils = "PROC e u2 e e u e";
    async function activateIls() {
      await step("#reset", /^MAP/);
      await setFlight(125, 1900, "WAUKE");
      await step(ils, /VTF/);
      if (!/VLOC 110700 /.test(await out())) await step("#vloc", /VLOC 110700/);
      await step("d #play", /^NAV .*VTF/);
    }
    await p.selectOption("#rate", { label: "10×" });
    await activateIls();
    await waitDial(/VLOC transfer/, 150, 150);
    await step("#play", /GPS CDI TO/);
    assert.match(await needles(), /flagged .*GPS/);
    await full("ils-transfer");
    await step("#play", /Service LNAV/);
    await waitDial(/VLOC CRS/);
    await step("#play", /Service LNAV/);
    await p.selectOption("#rate", { label: "30×" });
    assert.match(await needles(), /Vertical deviation .*VLOC/);
    await full("ils-armed");
    await step("CDI #play", /Service LNAV/);
    await p.clock.fastForward(1200);
    assert.match(await needles(), /flagged .*GPS/);
    await step("#play CDI", /Service LNAV/);
    assert.match(await needles(), /Vertical deviation .*VLOC/);
    scenario = "External OBS knob without localizer steering";
    const dial = p.locator("#courseDial");
    const initial = await needles();
    const crs = Number(initial.match(/CRS (\d+)°/)[1]);
    const lateral = initial.match(/lateral \S+/)[0];
    await dial.click({ position: { x: 6, y: 18 } });
    assert.match(await needles(), new RegExp("CRS " + (crs - 1) + "°"));
    await dial.press("ArrowRight");
    assert.match(await needles(), new RegExp("CRS " + crs + "°"));
    await dial.hover();
    await p.mouse.wheel(0, -80);
    await p.waitForFunction(
      (expected) =>
        document.querySelector("#courseSync").textContent.includes(expected),
      String(crs + 1),
    );
    const box = await dial.boundingBox();
    await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await p.mouse.down();
    await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2 - 40);
    await p.mouse.up();
    assert.match(await needles(), new RegExp("CRS " + (crs + 4) + "°"));
    assert.equal((await needles()).match(/lateral \S+/)[0], lateral);
    await full("obs-knob");
    await step("#play", /Service LNAV/);
    await waitDial(/GS CAPTURED/);
    await until(/^NAV to RW23/);
    await step("#play", /GPS CDI TO/);
    assert.match(await display.textContent(), /WAUKE FA RW23 MA/);
    await full("ils-captured");
    await step("#vloc", /Service LNAV/);
    assert.match(await needles(), /flagged .*VLOC .*NAV flag/);
    await full("ils-flag");
    scenario = "Glidepath above, intercepted, then below aircraft";
    await step("#reset PROC e e e u e d #play", /VTF/);
    await waitDial(/GP ARMED/);
    await step("#play", /Service LPV/);
    await full("gp-armed");
    assert.equal(await p.textContent("#verticalSpeed"), "0 fpm");
    await step("#play", /Service LPV/);
    await waitDial(/GP CAPTURED/);
    await step("#play", /Service LPV/);
    await full("gp-captured");
    await p.setViewportSize({ width: 390, height: 850 });
    assert.equal(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
    );
    await full("gp-phone");
    await p.setViewportSize({ width: 1360, height: 1080 });
    await setFlight(125, 3100);
    await step("d #play", /Service LPV/);
    await p.clock.fastForward(500);
    await step("#play", /Service LPV/);
    assert.match(await needles(), /Vertical deviation -\d+ .*GP BELOW/);
    assert.equal(await p.textContent("#verticalSpeed"), "0 fpm");
    await full("gp-high");
    scenario = "Manual selection via AUX CDI alarms";
    await step(
      small ? "#reset r2 u2 / r e r" : "#reset r2 u2 / e r",
      /ILS CDI Auto/,
    );
    await step("u e", /ARRIVAL ALARM/);
    await activateIls();
    await until(/Service LNAV/);
    await p.clock.fastForward(1300);
    assert.match(await needles(), /flagged .*GPS/);
    await step("#play CDI", /Service LNAV/);
    assert.match(await needles(), /Vertical deviation .*VLOC/);
    scenario = "The first OBS click preserves the magnetic course reference";
    await step("#reset", /^MAP/);
    const readCard = async () =>
      Number((await needles()).match(/CRS (\d+)°/)[1]);
    const trueCourse = await readCard();
    await step(small ? "r2 u2 / r2 e u2 e" : "r2 u2 / r e u2 e", /MAG VAR/);
    await step(":8 e l", /E008°/);
    assert.equal(await readCard(), (trueCourse + 360 - 8) % 360);
    if (!(await dial.isVisible())) await p.click("#panel");
    await dial.click({ position: { x: 6, y: 18 } });
    assert.equal(await readCard(), (trueCourse + 360 - 9) % 360);
    assert.equal(
      await p.textContent("#courseSync"),
      "CRS " + String(await readCard()).padStart(3, "0") + "° M",
    );
    assert.deepEqual(errors, []);
    await context.close();
    console.log(
      model + "W passed hold choices, source switching, CDI flags and capture",
    );
  }
} finally {
  await browser.close();
}
