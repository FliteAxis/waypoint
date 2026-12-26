import { pattern, entryType } from "./public/patterns.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const catalog = JSON.parse(readFileSync("public/procedures.json")).airports;
// Independently check each published AF leg at both endpoints. Reuse
// neither the importer's coordinate conversion nor the simulator's vector.
function checkArc(arc, from, to) {
  assert.match(arc.turn, /^[LR]$/);
  assert.ok(arc.station && arc.radius > 0);
  const radians = Math.PI / 180;
  const [lat, lon] = arc.center;
  for (const fix of [from, to]) {
    const hav =
      Math.sin(((fix.lat - lat) * radians) / 2) ** 2 +
      Math.cos(lat * radians) *
        Math.cos(fix.lat * radians) *
        Math.sin(((fix.lon - lon) * radians) / 2) ** 2;
    const nm = 6880.13 * Math.asin(Math.sqrt(hav));
    assert.ok(
      Math.abs(nm - arc.radius) <= 0.15,
      arc.station + " arc at " + fix.id,
    );
  }
}
for (const [id, procedures] of Object.entries(catalog)) {
  assert.equal(id, id.trim());
  for (const proc of procedures) {
    for (const [name, fixes] of Object.entries(proc.transitions)) {
      for (const [i, fix] of fixes.entries())
        if (fix.arc) checkArc(fix.arc, fixes[i - 1], fix);
      const arc = proc.entryArcs?.[name];
      if (arc) checkArc(arc, fixes.at(-1), proc.final[0]);
    }
    if (proc.lateral === "LP") assert.equal(proc.vertical, null);
    if (proc.waas) {
      assert.match(proc.waas.channel, /^[4-9]\d{4}$/);
      assert.match(proc.waas.ident, /^W[A-Z0-9]{3}$/);
    }
    assert.equal(proc.final.filter((l) => l.role === "F").length, 1);
    assert.equal(proc.final.at(-1).role, "M");
    assert(
      proc.missed.length > 0 &&
        (proc.hold.distance > 0 || proc.hold.minutes > 0),
    );
    for (const l of [
      ...proc.final,
      ...proc.missed,
      ...Object.values(proc.transitions).flat(),
    ]) {
      assert(Math.abs(l.lat) <= 90 && Math.abs(l.lon) <= 180 && l.id);
    }
  }
}
for (const turn of ["L", "R"]) {
  for (const [angle, type] of [
    [0, "Direct"],
    [150, "Teardrop"],
    [230, "Parallel"],
  ]) {
    const arrival = turn === "R" ? angle : -angle;
    assert.equal(entryType(arrival, 0, turn), type);
    const { points } = pattern({ turn, inbound: 0, minutes: 1 }, arrival, 120);
    assert.equal(points.at(-1).x, 0);
    assert.equal(points.at(-1).y, 0);
    assert(points.every((q) => Number.isFinite(q.x + q.y)));
    if (type === "Parallel") {
      const side = turn === "R" ? 1 : -1;
      const out = points.find((p) => p.stage === "Outbound");
      assert(out.x * side < 0, "parallel outbound on nonholding side");
      assert(points.at(-2).x * side > 0, "return turn toward holding side");
      const byDistance = pattern(
        { turn, inbound: 0, distance: 4 },
        arrival,
        120,
      );
      const i = byDistance.points.findIndex((p) => p.stage === "Outbound");
      assert(
        Math.abs(byDistance.points[i].y - byDistance.points[i - 1].y + 4) <
          0.01,
      );
    }
  }
}
assert.deepEqual(catalog.KUGN.find((p) => p.name === "R05").waas, {
  channel: "81812",
  ident: "W05A",
});
assert.equal(
  catalog.KUGN.find((p) => p.name === "R05").vertical.service,
  "LPV",
);
assert.equal(
  catalog.KUGN.find((p) => p.name === "I23").vertical.frequency,
  110700,
);
assert.equal(catalog.KUGN.find((p) => p.name === "I23").hold.minutes, 1);
assert.equal(catalog.KBUU.find((p) => p.name === "R11").lateral, "LP");
const abr = catalog.KABR.find((p) => p.name === "S31");
assert.equal(abr.entryArcs.OPLOW.turn, "R");
assert.equal(abr.entryArcs.OPNAH.turn, "L");
assert.equal(abr.entryArcs.OPLOW.radius, 9);
assert.equal(abr.final[0].arc, undefined);
assert.equal(
  catalog.KUGN.find((p) => p.name === "I23").reversals.OBK.type,
  "PI",
);
assert.equal(
  catalog.KUGN.find((p) => p.name === "R05").reversals.FOVOJ.type,
  "HF",
);
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({ viewport: { width: 1230, height: 920 } });
  let errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto("http://127.0.0.1:8430/");
  const display = p.locator("article canvas");
  const check = async (re) =>
    assert.match(await display.getAttribute("aria-label"), re);
  const click = (s) => p.locator(s).click();
  const key = (k) => p.keyboard.press(k);
  await p.waitForSelector(
    'article canvas:is([aria-label="Welcome"], [aria-label^="Database Confirmation"])',
  );
  await p.click("#reset");
  await click("#com");
  await check(/124750 121800/);
  await click("#small");
  await click("#direct");
  await p.keyboard.type("ZZZZZ");
  await key("Enter");
  await check(/DIRECT to KPWK ZZZZZ/);
  await key("Escape");
  await click("#direct");
  await p.keyboard.type("KMDW");
  await key("Enter");
  await check(/Confirm KMDW/);
  await key("Enter");
  await check(/MAP to KMDW/);
  await click("#layer");
  await click("#play");
  await p.waitForTimeout(1250);
  assert.notEqual(await p.textContent("time"), "00:00:00");
  await click("#play");
  await click("#menu");
  for (let i = 0; i < 7; i++) await key("ArrowUp");
  await key("Enter");
  await check(/MAP to KPWK/);
  await click("#big");
  await click("#flight");
  await p.fill("[name=start]", "KPWK");
  await click("#setup button");
  await click("#play");
  await p.waitForTimeout(450);
  await check(/MAP to KUGN/);
  await click("#reset");
  await check(/MAP to KPWK/);
  await click("#layer");
  await p.clock.install();
  await p.reload();
  await p.waitForSelector(
    'article canvas:is([aria-label="Welcome"], [aria-label^="Database Confirmation"])',
  );
  await p.click("#reset");
  const proc = () => click("footer button:last-child");
  const ent = () => key("Enter");
  for (const model of ["#big", "#small"]) {
    async function capture(name) {
      if (!process.env.CAPTURE) return;
      await p.mouse.move(1, 1);
      const id = model === "#small" ? "430" : "530";
      await p.locator("article").screenshot({
        path: process.env.CAPTURE + "/" + id + "-" + name + ".png",
      });
    }
    await click(model);
    await click("#reset");
    await proc();
    await check(/Select Approach/);
    await ent();
    await check(/RNAV 05/);
    await ent();
    await check(/VECTORS/);
    await key("ArrowUp");
    await check(/JETRU/);
    await ent();
    await check(/Load\?/);
    await p.screenshot({ path: "/tmp/preview" + model.slice(1) + ".png" });
    await ent();
    await check(/FPL to KPWK.*KUGN RNAV 05/);
    await proc();
    await key("ArrowUp");
    await ent();
    await check(/MAP to JETRU.*APR/);
    await p.selectOption("#rate", { label: "30×" });
    await click("#play");
    const seen = new Set();
    async function until(phase, limit) {
      for (let i = 0; i < limit; i++) {
        await p.clock.fastForward(500);
        const label = await display.getAttribute("aria-label");
        seen.add(label.split(" ")[2]);
        if (label.match(/ COM \d+ \d+ (\w+)/)?.[1] === phase) return;
      }
      throw Error(
        phase + " missing at " + (await display.getAttribute("aria-label")),
      );
    }
    await until("SUSP", 300);
    for (const name of ["JETRU", "FOVOJ", "BILCO", "HIGEK", "RW05"])
      assert(seen.has(name), name);
    await check(/FROM MAP 0.00 NM Service LPV/);
    assert.match(await p.getAttribute("#needles", "aria-label"), /flagged/);
    await click("#play");
    await p.clock.fastForward(1000);
    await click("#play");
    await check(/SUSP.*FROM MAP (?!0\.00)\d+\.\d+ NM/);
    await p.screenshot({ path: "/tmp/susp" + model.slice(1) + ".png" });
    await capture("map-susp");
    await click("footer button:nth-child(2)");
    await check(/MAP to CLIMB.*MA.*MAPR 0.30 NM/);
    await check(/Advisory (Next )?DTK/);
    await capture("missed-dtk");
    await p.clock.fastForward(5100);
    assert.doesNotMatch(
      await display.getAttribute("aria-label"),
      /Advisory (Next )?DTK/,
    );
    await click("#play");
    await until("HOLD", 160);
    assert(seen.has("LIRIC"));
    await click("#play");
    await p.screenshot({ path: "/tmp/hold" + model.slice(1) + ".png" });
    await click("footer button:nth-child(4)");
    await check(/Active hold LIRIC/);
    await capture("missed-fpl");
    await click("footer button:nth-child(4)");
    // Arm the exit on arrival. With manual track the aircraft is still
    // inside the fix radius, so this must not count as a second crossing.
    await click("#headingMode");
    await click("footer button:nth-child(2)");
    await click("#play");
    await p.clock.fastForward(100);
    await check(/^MAP to LIRIC .*HOLD/);
    await click("#steer");
    await until("END", 160);
    await proc();
    await ent();
    await check(/MAP to BILCO.*VTF/);
    await proc();
    for (let i = 0; i < 5; i++) await key("ArrowUp");
    await ent();
    await check(/FPL to KPWK/);
    await click("#reset");
    await proc();
    await ent();
    await ent();
    await key("ArrowUp");
    await ent();
    await key("ArrowUp");
    await ent();
    await check(/FPL to JETRU.*APR/);
    await key("/");
    for (let j = 0; j < 3; j++) await key("ArrowRight");
    await click("#menu");
    await check(/Activate Leg/);
    await ent();
    await check(/Activate Leg .* to BILCO Activate/);
    await ent();
    await check(/MAP to BILCO.*APR/);
    const fpl = () => click("footer button:nth-child(4)");
    await fpl();
    await key("/");
    for (let i = 0; i < 3; i++) await key("ArrowRight");
    await click("#direct");
    await check(/Confirm BILCO/);
    await ent();
    await check(/MAP to BILCO.*APR/);
    await click("#play");
    await until("SUSP", 300);
    await check(/MAP to RW05.*SUSP/);
    await click("#reset");
    await fpl();
    await key("/");
    await key("ArrowRight");
    await key("ArrowUp");
    await p.keyboard.type("KMDW");
    await ent();
    await ent();
    await check(/FPL to KMDW.*KMDW/);
    await click("#clear");
    await check(/REMOVE.*Yes/);
    await key("ArrowUp");
    await ent();
    await check(/FPL to KMDW.*KMDW/);
    await click("#menu");
    await key("ArrowUp");
    await key("ArrowUp");
    await check(/Copy Flight Plan/);
    await ent();
    await check(/Copy Flight Plan Yes/);
    await ent();
    await check(/CATALOG.*4 wpts/);
    await key("ArrowDown");
    await key("/");
    await key("ArrowRight");
    await click("#clear");
    await ent();
    await check(/FPL to KPWK/);
    await key("/");
    await key("ArrowUp");
    await key("/");
    await click("#menu");
    await check(/Activate Flight Plan/);
    await ent();
    await check(/FPL to KARR/);
    await key("/");
    await key("ArrowRight");
    await check(/FPL to KARR.*KMDW/);
    await click("#reset");
    await click("#direct");
    await p.keyboard.type("00U");
    await ent();
    await ent();
    await proc();
    await ent();
    await check(/APPROACH to 00U.*RNAV/);
    // Fly both types of reversal and verify each receiver independently.
    async function untilText(selector, re, limit = 400) {
      for (let i = 0; i < limit; i++) {
        if (re.test(await p.textContent(selector))) return;
        await p.clock.fastForward(500);
      }
      throw Error(
        re +
          " missing at " +
          (await p.textContent("#lesson")) +
          " / " +
          (await p.textContent("#mode")),
      );
    }
    for (const ils of [false, true]) {
      await click("#reset");
      await proc();
      await ent();
      if (ils) {
        await key("ArrowUp");
        await key("ArrowUp");
        await check(/ILS 23/);
      }
      await ent();
      for (let i = 0; i < (ils ? 1 : 3); i++) await key("ArrowUp");
      await check(ils ? /OBK/ : /FOVOJ/);
      await ent();
      if (!ils) {
        await check(/HOLD_CONFIRM .*Yes.*Hold at FOVOJ/);
        await ent();
      }
      await check(/^PREVIEW .*Load/);
      await key("ArrowUp");
      await ent();
      await check(/^FPL .*APR/);
      await fpl();
      if (ils) {
        if ((await p.textContent("#mode")).includes("TRANSFER"))
          await click("#vloc");
        else {
          await click("#vloc");
          assert.equal(await p.textContent("#mode"), "TRANSFER VLOC");
          await click("#vloc");
        }
      }
      await click("#play");
      await untilText("#lesson", ils ? /45\/180/ : /Entry turn|Outbound/);
      await p.screenshot({
        path: "/tmp/" + (ils ? "pt" : "hf") + model.slice(1) + ".png",
        fullPage: true,
      });
      if (ils) {
        await key("ArrowDown");
        await check(/Leg icon Procedure L/);
        await key("ArrowUp");
        // Sample at short intervals to catch the
        // ten-second procedure-turn alert on each side of the reversal.
        for (const stage of ["Outbound", "One minute"]) {
          let label = "";
          for (let n = 0; n < 85; n++) {
            label = await display.getAttribute("aria-label");
            if (
              label.includes("Advisory") &&
              label.includes("Maneuver 45/180 " + stage + " ")
            )
              break;
            await p.clock.fastForward(150);
          }
          assert.match(
            label,
            model === "#small"
              ? /Advisory (?:LT|RT) TO /
              : /Advisory (?:Left|Right) to /,
          );
          assert(label.includes("Maneuver 45/180 " + stage + " "), label);
        }
      } else {
        await click("footer button:nth-child(2)");
        await check(/Maneuver .*Sequencing suspended/);
        await untilText("#lesson", /Circuit/);
        await key("ArrowDown");
        await check(/NAV to FOVOJ .*Maneuver .*Sequencing suspended.*4\.0 NM/);
        await check(/Leg icon Hold [RL]/);
        await capture("hold-nav");
        await fpl();
        await check(/Active hold FOVOJ/);
        assert.match(await display.textContent(), /hold 048 ° T [01]\.\d n m/);
        await capture("hold-active");
        await fpl();
        await click("footer button:nth-child(2)");
        await key("ArrowUp");
      }
      await untilText("#mode", ils ? /LOC \/ GS/ : /LPV \/ GP/);
      await untilText("#advisory", /ON PATH/);
      await untilText("#verticalSpeed", /-[1-9]/);
      await click("#play");
      assert.match(
        await p.getAttribute("#needles", "aria-label"),
        /Vertical deviation/,
      );
      await p.screenshot({
        path: "/tmp/" + (ils ? "ils" : "lpv") + model.slice(1) + ".png",
        fullPage: true,
      });
      if (ils) {
        await click("#vloc");
        assert.match(await p.getAttribute("#needles", "aria-label"), /flagged/);
        await click("#vloc");
      } else {
        for (let i = 0; i < 10; i++) await click("[data-turn='5']");
        assert.match(await p.getAttribute("#needles", "aria-label"), /flagged/);
        for (let i = 0; i < 10; i++) await click("[data-turn='-5']");
        assert.match(
          await p.getAttribute("#needles", "aria-label"),
          /Vertical deviation/,
        );
      }
      await click("[data-turn='1']");
      assert.equal(
        await p.getAttribute("#headingMode", "aria-pressed"),
        "true",
      );
      await click("#panel");
      assert.equal(await p.isVisible("#needles"), false);
      await click("#panel");
      assert.equal(await p.isVisible("#needles"), true);
      await click("#steer");
      await click("#altHold");
      assert.equal(await p.getAttribute("#altHold", "aria-pressed"), "true");
      await click("[data-vs='-100']");
      assert.match(await p.textContent("#verticalSpeed"), /-100/);
      await click("#couple");
      await p.fill("#minimum", "1100");
      await click("#play");
      await untilText("#advisory", /MINIMUMS/);
      const atMinimum = parseInt(await p.textContent("#alt"));
      await click("#go");
      assert.match(await p.getAttribute("#needles", "aria-label"), /flagged/);
      await until("SUSP", 80);
      assert(parseInt(await p.textContent("#alt")) > atMinimum);
      await click("footer button:nth-child(2)");
      if (ils) {
        assert.match(await p.textContent("#lesson"), /restore GPS/);
        await click("footer button:first-child");
      }
      await click("#play");
      await until("HOLD", 240);
      await untilText("#lesson", /Direct|Teardrop|Parallel/, 3);
      await key("ArrowDown");
      await check(
        ils ? /Leg icon Hold L .*\d\d:\d\d/ : /Leg icon Hold R .*4\.0 NM/,
      );
      if (ils) await capture("timed-hold");
      await key("ArrowUp");
      await click("footer button:nth-child(2)");
      await until("END", 240);
    }
  }

  assert.deepEqual(errors, []);
  assert.equal(
    (await p.request.get("http://127.0.0.1:8430/server.py")).status(),
    404,
  );
} finally {
  await browser.close();
}
