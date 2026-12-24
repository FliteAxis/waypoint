// Run against a static preview, never the local Python trainer backend.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";

const base = process.env.TRAINER_URL || "http://127.0.0.1:8456/";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage();
  p.setDefaultTimeout(10000);
  const errors = [];
  p.on("pageerror", (error) => errors.push(error.message));
  p.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  p.on("request", (r) => {
    if (
      r.method() !== "GET" ||
      !r.url().startsWith(base) ||
      /\/(traffic\/|status\.json)/.test(r.url())
    )
      errors.push(r.method() + " " + r.url());
  });
  await p.goto(base);
  await p.waitForSelector('article canvas[aria-label^="MAP "]');
  for (const [width, model] of [
    [390, "#small"],
    [1360, "#big"],
  ]) {
    await p.setViewportSize({ width, height: 900 });
    await p.click(model);
    const small = model === "#small";
    const manual = small ? "190-00356-00_K.pdf" : "190-00357-00_K.pdf";
    await p.click("#help");
    for (const area of ["#guide", ".site-footer"]) {
      const link = p.locator(area + " .pilot-guide");
      assert.match(await link.innerText(), small ? /430W/ : /530W/);
      assert.equal(
        await link.getAttribute("href"),
        "https://static.garmin.com/pumac/" + manual,
      );
      assert.equal(await link.getAttribute("target"), "_blank");
      assert.match(await link.getAttribute("rel"), /noreferrer/);
    }
    await p.keyboard.press("Escape");
    await p.evaluate(() => scrollTo(0, 0));
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    if (process.env.CAPTURE)
      await p.screenshot({
        path: process.env.CAPTURE + "/trainer-" + width + ".png",
      });
    assert.match(await p.innerText("#safety"), /Not affiliated with Garmin/);
    for (const name of ["Safety", "Legal"]) {
      const link = p.locator(".site-footer").getByRole("link", { name });
      const [tab] = await Promise.all([p.waitForEvent("popup"), link.click()]);
      await tab.waitForLoadState();
      await tab.setViewportSize({ width, height: 900 });
      assert.equal(tab.url(), base + name.toLowerCase() + ".html");
      assert.equal(await tab.innerText("h1"), name);
      assert.equal(
        await tab
          .locator("footer a")
          .first()
          .evaluate((a) => a.href),
        base,
      );
      assert.equal(
        await tab.locator("main a:visible").count(),
        name === "Legal" ? 2 : 0,
      );
      assert.ok(
        await tab.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      if (process.env.CAPTURE)
        await tab.screenshot({
          path:
            process.env.CAPTURE +
            "/" +
            name.toLowerCase() +
            "-" +
            width +
            ".png",
          fullPage: true,
        });
      await tab.close();
    }
    await p.click("#startup");
    await p.click("#enter");
    await p.click("#enter");
    const screen = p.locator("article canvas");
    assert.match(
      await screen.getAttribute("aria-label"),
      /Instrument Panel Self-Test/,
    );
    const indicator = p.locator("#needles");
    if (!(await indicator.isVisible())) await p.click("#panel");
    assert.match(
      await indicator.getAttribute("aria-label"),
      /TO .*Half left, half up/,
    );
    // Sample the needles away from the scale dots, then check both flag windows.
    const output = await indicator.evaluate((dial) => {
      const ctx = dial.getContext("2d");
      const rgb = (x, y) => ctx.getImageData(x, y, 1, 1).data;
      const needle = (x, y) => rgb(x, y)[0] > 220 && rgb(x, y)[1] > 220;
      const flagged = (x, y) => rgb(x, y)[0] > 150 && rgb(x, y)[1] < 80;
      return [
        needle(197, 280),
        needle(280, 197),
        needle(250, 280),
        needle(280, 250),
        flagged(300, 180),
        flagged(300, 320),
      ];
    });
    assert.deepEqual(output, [true, true, false, false, false, false]);
    if (process.env.CAPTURE)
      await p.screenshot({
        path: process.env.CAPTURE + "/self-test-" + width + ".png",
        fullPage: true,
      });
    const before = await indicator.getAttribute("aria-label");
    await p.locator("#courseDial").press("ArrowRight");
    assert.notEqual(await indicator.getAttribute("aria-label"), before);
    const course = (await indicator.getAttribute("aria-label")).match(
      /CRS (\d+°)/,
    )[1];
    assert.ok((await screen.textContent()).includes("OBS " + course));
    await p.click("#enter");
    assert.doesNotMatch(
      await indicator.getAttribute("aria-label"),
      /Self-test/,
    );
    await p.click("#reset");
    if (await indicator.isVisible()) await p.click("#panel");
    await p.click("#traffic");
    assert.deepEqual(
      await p
        .locator("#trafficSource option")
        .evaluateAll((options) => options.map((o) => o.value)),
      ["sim", "off"],
    );
    assert.equal(await p.locator("input[type=password]").count(), 0);
    await p.click("#trafficApply");
    await p.waitForSelector('article canvas[aria-label^="TRAFFIC "]');
    await p.click("#traffic");
    await p.selectOption("#trafficSource", "off");
    await p.click("#trafficApply");
    await p.click("#data");
    assert.ok(!(await p.locator("#terrainInstall").isVisible()));
    assert.match(await p.innerText("#details"), /Web edition/);
    await p.keyboard.press("Escape");
  }
  for (const [url, source] of [
    ["LICENSE.txt", "LICENSE"],
    ["NOTICES.txt", "NOTICES.md"],
  ]) {
    const contents = await p.evaluate(
      async (url) => (await fetch(url)).text(),
      url,
    );
    assert.equal(contents, readFileSync(source, "utf8"));
  }
  const heights = await p.evaluate(async () => {
    const { TerrainStore } = await import("./terrain.mjs");
    const index = await (await fetch("./terrain/index.json")).json();
    const store = new TerrainStore(index);
    const point = [39.221878, -106.868233];
    store.prepare(point, 10);
    await Promise.all(store.pending.values());
    const fine = store.sample(...point);
    store.refresh({ ...index, details: {} });
    return [fine, store.sample(...point), store.failed.size];
  });
  assert.ok(Math.abs(heights[0] - 7838) < 160);
  assert.deepEqual(heights.slice(1), [8110, 0]);
  await p.goto(base + "walkthrough.html");
  assert.equal(await p.locator("#page option").count(), 220);
  assert.equal(await p.locator("a.primary").evaluate((a) => a.href), base);
  assert.deepEqual(errors, []);
  await p.route("**/nav.json", (route) =>
    route.fulfill({ status: 200, body: "invalid" }),
  );
  await p.goto(base);
  await p.getByText("Navigation data unavailable").waitFor();
  assert.equal(await p.locator("#install .notice-links a:visible").count(), 2);
  assert.match(await p.innerText("#install"), /Not affiliated with Garmin/);
  assert.deepEqual(errors, []);
  console.log(
    "Static trainer, safety notices, simulated traffic, terrain, checklist and load failure passed at",
    base,
  );
} finally {
  await browser.close();
}
