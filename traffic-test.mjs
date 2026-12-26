import assert from "node:assert/strict";
import { chromium } from "playwright";
import {
  Traffic,
  classification,
  visibleTraffic,
  canPop,
  exercises,
  rings,
} from "./public/traffic.mjs";
import { Equipment } from "./public/receiver.mjs";
import { stack } from "./public/pages.mjs";

const root = "http://127.0.0.1:8430";
const own = { pos: [0, 0], track: 0, alt: 3000, speed: 125, vs: 0, elapsed: 0 };
const advance = ([x, y], t, d) => [
  x + Math.sin((t * Math.PI) / 180) * d,
  y + Math.cos((t * Math.PI) / 180) * d,
];
const vector = ([x, y], [a, b]) => [
  Math.hypot(a - x, b - y),
  (Math.atan2(a - x, b - y) * 180) / Math.PI,
];
for (const [mode, lower, upper] of [
  ["NRM", -2700, 2700],
  ["ABV", -2700, 9000],
  ["BLW", -9000, 2700],
  ["UNR", -9900, 9900],
]) {
  const targets = [lower - 1, lower, upper, upper + 1].map((delta) => ({
    distance: 1,
    kind: "TRFC",
    delta,
  }));
  assert.deepEqual(visibleTraffic(targets, mode), targets.slice(1, 3));
}
for (const exercise of Object.keys(exercises)) {
  const t = new Traffic(advance, vector);
  t.configure("sim", exercise, own);
  const advanceTo = (s, heading = 0) =>
    t.update(
      {
        ...own,
        pos: advance(own.pos, heading, (s * 125) / 3600),
        track: heading,
        elapsed: s,
      },
      "MAP",
    );
  advanceTo(0);
  assert.equal(t.popup, false);
  advanceTo(22);
  assert.equal(t.popup, exercise !== "area", exercise);
  if (exercise === "crossing") {
    const faults = new Equipment(() => t.faults(faults));
    const length = t.inView.length;
    faults.toggle(["alerts", "Alerts", "No alerts"]);
    advanceTo(22);
    assert.equal(t.popup, false);
    assert.equal(t.advisories.size, 0);
    assert.equal(t.inView.length, length);
    faults.toggle(["tcad", "Altitude", "No altitude"]);
    advanceTo(22);
    assert(
      t.inView.length > 0 &&
        t.inView.every(
          (x) => x.delta === null && x.vs === 0 && x.kind === "TRFC",
        ),
    );
    faults.reset();
    t.faults(faults);
    advanceTo(22);
    assert(t.popup && t.advisories.size);
  }
  t.popup = false;
  advanceTo(24);
  assert.equal(t.popup, false);
  advanceTo(70);
  assert(!t.advisories.size);
  t.configure("sim", exercise, own);
  advanceTo(22, 180);
  assert.equal(t.popup, false);
  for (let s = 25; s <= 1800; s += 5) {
    advanceTo(s);
    assert(t.targets.length <= 35);
    assert(t.inView.length <= 8);
  }
}
for (const flag of [
  { speed: 29 },
  { hazard: true },
  { approach: true },
  { invalid: true },
])
  assert(!canPop({ ...own, ...flag }, "MAP"));
assert(!canPop(own, "TRAFFIC"));
assert(canPop(own, "MAP"));
for (const dist of [5.9, 6.01]) {
  assert.equal(
    classification(own, { distance: dist, delta: 1200 }, false),
    dist <= 6 ? "PA" : "TRFC",
  );
}
const headers = { Origin: root, "X-Trainer-Action": "read-traffic" };
for (const [suffix, h, status] of [
  ["420/-880", {}, 403],
  ["420/-880", { ...headers, Origin: "https://example.com" }, 403],
  ["901/0", headers, 400],
  ["42/1801", headers, 400],
]) {
  assert.equal(
    (await fetch(root + "/traffic/" + suffix, { method: "POST", headers: h }))
      .status,
    status,
  );
}
// A late provider reply cannot restore old tracks or an old credential.
{
  const t = new Traffic(advance, vector);
  const original = globalThis.fetch;
  let finish, signal;
  try {
    globalThis.fetch = (_, init) => {
      signal = init.signal;
      return new Promise((resolve) => {
        finish = resolve;
      });
    };
    t.configure("fr24", "area", own, "FR-test-only");
    assert(!t.automatic);
    await t.poll(own);
    assert.equal(t.calls, 0);
    const faults = new Equipment(() => t.faults(faults));
    const interrupted = t.poll(own, true);
    faults.toggleGdl();
    assert(signal.aborted);
    finish(Response.json({ at: Date.now(), tracks: [] }));
    await interrupted;
    assert.equal(t.snapshot, null);
    assert.equal(t.status, "ADS FAIL");
    await t.poll(own, true);
    assert.equal(t.calls, 1);
    faults.toggleGdl();
    assert(!t.offline && !t.needsKey);
    assert.equal(t.calls, 1);
    assert.equal(t.snapshot, null);
    t.configure("fr24", "area", own, "FR-test-only");
    const pending = t.poll(own, true);
    assert(!JSON.stringify(t).includes("FR-test-only"));
    t.configure("flightaware", "area", own);
    assert(signal.aborted);
    assert(t.needsKey);
    finish(Response.json({ at: Date.now(), tracks: [] }));
    await pending;
    assert.equal(t.snapshot, null);
    t.configure("fr24", "area", own);
    assert(t.needsKey);
  } finally {
    globalThis.fetch = original;
  }
}
const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const model of [430, 530]) {
    const p = await browser.newPage({
      viewport: { width: 1390, height: 1140 },
    });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.clock.install();
    let requests = 0,
      reply = "ok";
    const paid = [];
    const samples = { fr24: "FR-test-only", flightaware: "AERO-test-only" };
    // Controlled reports for repeatable stale, quota and disconnect checks.
    await p.route("**/traffic/**", async (r) => {
      requests++;
      const req = r.request();
      const match = req
        .url()
        .match(/\/traffic\/(fr24|flightaware)\/4\d\d\/-\d{3}\/(6|12)$/);
      if (match) {
        assert.equal(req.method(), "POST");
        assert.equal(req.headers()["x-trainer-action"], "read-keyed-traffic");
        assert.equal(req.headers()["content-type"], "application/json");
        assert.deepEqual(req.postDataJSON(), { key: samples[match[1]] });
        paid.push([match[1], Number(match[2])]);
      } else {
        assert.equal(req.headers()["x-trainer-action"], "read-traffic");
        assert.match(req.url(), /\/traffic\/4\d\d\/-\d{3}$/);
        assert.equal(req.postData(), null);
      }
      const at = await p.evaluate(() => Date.now());
      const tracks = [
        { pos: [41.8, -88.22], alt: 3300, speed: 120, track: 120, vs: 512, at },
      ];
      await r.fulfill({
        json:
          reply === "ok"
            ? match
              ? { at, tracks, partial: true }
              : { at, tracks, remaining: 499 }
            : { error: reply, retry: 300 },
      });
    });
    await p.goto(root);
    await p.waitForSelector(
      'article canvas:is([aria-label="Welcome"], [aria-label^="Database Confirmation"])',
    );
    await p.click("#reset");
    const lcd = p.locator("article canvas"),
      label = () => lcd.getAttribute("aria-label");
    const check = async (re) => assert.match(await label(), re);
    const click = (id) => p.click("#" + id, { timeout: 4000 });
    const key = (k) => p.keyboard.press(k);
    const steps = async (s) => {
      for (const k of s.split(" ")) {
        if (k[0] === "#") await click(k.slice(1));
        else
          await key(
            {
              u: "ArrowUp",
              d: "ArrowDown",
              r: "ArrowRight",
              l: "ArrowLeft",
              e: "Enter",
              c: "Escape",
            }[k] || k,
          );
      }
    };
    const shot = async (name) => {
      if (!process.env.CAPTURE) return;
      await p.mouse.move(3, 3);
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
    const select = async (source) => {
      await click("traffic");
      await p.selectOption("#trafficSource", source);
      await click("trafficApply");
    };
    const advanceClock = async (n) => {
      for (let i = 0; i < n; i++) await p.clock.fastForward(500);
    };
    await click(model === 430 ? "small" : "big");
    await steps("u");
    await check(/^TERRAIN/);
    await select("sim");
    await check(/^TRAFFIC .*sim NRM ADS ON 6 NM/);
    await shot("traffic");
    await steps("u");
    await check(/^TERRAIN/);
    await steps("d");
    await steps("#in #in");
    for (const [, nm] of rings) {
      await check(new RegExp(" " + nm + " NM "));
      await click("out");
    }
    await steps("/");
    for (const mode of ["ABV", "BLW", "UNR", "UNR"]) {
      await steps("u");
      await check(new RegExp("sim " + mode + " ADS ON"));
    }
    await steps("d d d d");
    await check(/sim NRM ADS ON/);
    await steps("r u");
    await check(/ADS OFF\?/);
    await steps("e /");
    await check(/ADS OFF 40 NM 0 targets/);
    await steps("#menu");
    await check(/Self Test/);
    await steps("e");
    await check(/ADS TEST 6 NM 3 targets/);
    await p.clock.fastForward(7200);
    await check(/ADS OFF 6 NM 0 targets/);
    await steps("/ r u e /");
    await check(/ADS ON 6 NM/);
    await steps("r r u u u u");
    await check(/^ADSB .*RECEIVER ADS ON/);
    await steps("#menu e");
    await check(/ANON MODE ARMED/);
    await steps("#menu u e");
    await check(/PALT RPT OFF/);
    await shot("adsb-status");
    await steps("l l d #in #in #in #in");
    await check(/^MAP .*Map traffic/);
    await shot("map-traffic");
    await steps("#menu e u u u u u u u u u u e");
    await check(/TRFC MODE/);
    await steps("u");
    await check(/TA \+ PA/);
    await steps("c c c c");
    if (model === 530) await steps("#menu u u e");
    await steps("#menu u u u e e u u u u u u u e /");
    await check(/TRFC thumbnail/);
    await shot("traffic-thumbnail");
    if (model === 530) {
      await steps("r r d d / r r r r r e u u e c / l l");
      await check(/VLOC Traffic watch/);
    }
    for (const ack of ["clear", "enter"]) {
      await click("trafficAgain");
      await click("play");
      await advanceClock(36);
      await click("play");
      await check(/Traffic Alert ENT/);
      await shot("traffic-alert");
      await click(ack);
      await check(ack === "clear" ? /^MAP / : /^TRAFFIC .*targets TA/);
      assert.doesNotMatch(await label(), /Traffic Alert/);
    }
    await shot("traffic-advisory");
    await click("reset");
    await steps("u");
    await check(/^TERRAIN/);
    assert(!stack(model === 430).NAV.includes("TRAFFIC"));
    const proc = () => p.locator("footer button:last-child").click();
    await proc();
    await steps("e e u e e");
    await proc();
    await steps("u e");
    await check(/^MAP .*APR/);
    await select("sim");
    await steps("d #play");
    await advanceClock(38);
    await click("play");
    assert.doesNotMatch(await label(), /Traffic Alert/);
    await check(/^MAP .*APR/);
    await click("reset");
    assert.equal(requests, 0);
    await p.selectOption("#rate", { index: 2 });
    await select("live");
    const wait = async (re) => {
      for (let i = 0; i < 80; i++) {
        if (re.test(await label())) return;
        await p.waitForTimeout(25);
      }
      await check(re);
    };
    await wait(/live NRM ADS INC 6 NM 1 targets/);
    assert(await p.isDisabled("#rate"));
    assert.equal(requests, 1);
    await p.clock.fastForward(31000);
    await check(/ADS N\/A 6 NM 0 targets/);
    assert.equal(requests, 1);
    await click("trafficAgain");
    await wait(/ADS INC 6 NM 1 targets/);
    assert.equal(requests, 2);
    reply = "quota";
    await click("play");
    await p.clock.fastForward(17000);
    await wait(/ADS N\/A 6 NM 0 targets/);
    assert.match(await p.textContent("#trafficName"), /Daily limit/);
    await p.clock.fastForward(55000);
    assert.equal(requests, 3);
    await click("play");
    reply = "unavailable";
    await select("live");
    await wait(/ADS FAIL 6 NM 0 targets/);
    await select("off");
    assert(await p.isHidden("#trafficStrip"));
    assert.equal(await p.inputValue("#rate"), "5×");
    assert(!(await p.isDisabled("#rate")));
    const statusText = async (id, text) => {
      await p.waitForFunction(
        ([id, text]) => document.getElementById(id).textContent.includes(text),
        [id, text],
        { timeout: 3500 },
      );
    };
    const source = async (name) => p.selectOption("#trafficSource", name);
    const submit = async (name, budget = "1") => {
      await source(name);
      await p.fill("#trafficKey", samples[name]);
      await p.selectOption("#trafficBudget", budget);
      await click("trafficApply");
    };
    reply = "ok";
    await click("traffic");
    await source("fr24");
    assert.equal(await p.getAttribute("#trafficKey", "type"), "password");
    assert.equal(await p.inputValue("#trafficBudget"), "1");
    if (process.env.CAPTURE)
      await p.locator("#trafficDialog").screenshot({
        path: process.env.CAPTURE + "/" + model + "-traffic-api.png",
      });
    await p.fill("#trafficKey", "Bearer invalid");
    await click("trafficApply");
    assert(await p.isVisible("#trafficDialog"));
    await source("flightaware");
    assert.equal(await p.inputValue("#trafficKey"), "");
    assert.equal(paid.length, 0);
    await submit("fr24");
    await wait(/fr24 NRM ADS INC 6 NM 1 targets/);
    assert(await p.isHidden("#credit"));
    await statusText("trafficName", "Flightradar24");
    await statusText("trafficInfo", "Limited results");
    assert.equal(await p.inputValue("#trafficKey"), "");
    assert.doesNotMatch(
      await p.evaluate(() =>
        JSON.stringify([
          document.body.innerText,
          localStorage,
          sessionStorage,
          location.href,
          performance.getEntriesByType("resource").map((r) => r.name),
        ]),
      ),
      /FR-test-only/,
    );
    await click("play");
    await p.clock.fastForward(32000);
    await check(/ADS N\/A 6 NM 0 targets/);
    assert.equal(paid.length, 1);
    await steps("#play #out #trafficAgain");
    await wait(/ADS INC 12 NM 1 targets/);
    assert.deepEqual(paid, [
      ["fr24", 6],
      ["fr24", 12],
    ]);
    await click("trafficDisconnect");
    assert(await p.isHidden("#trafficStrip"));
    assert.equal(await p.inputValue("#rate"), "5×");
    await click("traffic");
    await source("fr24");
    assert(await p.locator("#trafficKey").evaluate((el) => el.required));
    for (const [code, message] of [
      ["auth", "Key rejected"],
      ["credits", "Check API credits"],
    ]) {
      reply = code;
      await submit("flightaware", "40");
      await statusText("trafficName", message);
      await click("play");
      await p.clock.fastForward(320000);
      await steps("#play #trafficAgain");
      assert(await p.isVisible("#trafficDialog"));
      assert(
        await p
          .locator("#trafficKey")
          .evaluate((el) => el.required && !el.value),
      );
    }
    assert.equal(paid.length, 4);
    reply = "ok";
    await submit("flightaware", "10");
    await wait(/flightaware NRM ADS INC 6 NM 1 targets/);
    await statusText("trafficInfo", "9 auto requests left");
    await p.clock.fastForward(32000);
    assert.equal(paid.length, 5);
    await click("play");
    for (let left = 8; left >= 0; left--) {
      await p.clock.fastForward(16000);
      await statusText(
        "trafficInfo",
        left ? left + " auto requests left" : "Limit reached",
      );
      await p.waitForFunction(
        () =>
          !document
            .querySelector("#trafficAgain")
            .textContent.includes("Connecting"),
        null,
        { timeout: 3500 },
      );
    }
    await p.clock.fastForward(60000);
    assert.equal(paid.length, 14);
    assert(paid.slice(2).every(([name]) => name === "flightaware"));
    await click("reset");
    assert(await p.isHidden("#trafficStrip"));
    await click("traffic");
    await source("flightaware");
    assert(
      await p.locator("#trafficKey").evaluate((el) => el.required && !el.value),
    );
    assert.deepEqual(errors, []);
    await p.close();
    console.log(
      model +
        "W passed simulated, live, keyed providers, request caps, map, alert, approach suppression and feed loss tests",
    );
  }
} finally {
  await browser.close();
}
