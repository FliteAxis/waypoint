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
    await p.click("#safety");
    assert.ok(await p.locator("#notices").isVisible());
    assert.equal(await p.locator("#notices a:visible").count(), 2);
    if (process.env.CAPTURE)
      await p.screenshot({
        path: process.env.CAPTURE + "/safety-" + width + ".png",
      });
    await p.locator("#notices form button").click();
    assert.ok(!(await p.locator("#notices").isVisible()));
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
  await p.click("#install [data-notices]");
  assert.ok(await p.locator("#notices").isVisible());
  assert.deepEqual(errors, []);
  console.log(
    "Static trainer, safety notices, simulated traffic, terrain, checklist and load failure passed at",
    base,
  );
} finally {
  await browser.close();
}
