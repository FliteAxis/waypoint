// Exercise first boot against any prepared server without deleting its data.
import assert from "node:assert/strict";
import { chromium } from "playwright";

const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.setDefaultTimeout(15000);
  let nav = false;
  let faa = "checking";
  await p.route("**/nav.json", (route) =>
    nav ? route.continue() : route.fulfill({ status: 404, body: "" }),
  );
  await p.route("**/status.json", (route) =>
    route.fulfill({
      json: { nav, procedures: true, updates: { faa, terrain: "checking" } },
    }),
  );
  await p.goto("http://127.0.0.1:8430/");
  const setup = p.locator("#install");
  await setup.getByText("Installed", { exact: true }).waitFor();
  assert.ok(await setup.evaluate((el) => el.scrollWidth <= el.clientWidth));
  assert.match(await setup.innerText(), /Not affiliated with Garmin/);
  assert.equal(await setup.locator(".notice-links a").count(), 2);
  await p.keyboard.press("Escape");
  assert.ok(await setup.isVisible());
  faa = "incomplete";
  await setup.getByText(/retries within five minutes/).waitFor();
  nav = true;
  faa = "checking";
  await setup
    .getByRole("button", { name: "Open with available data" })
    .waitFor();
  assert.ok(await setup.isVisible());
  faa = "done";
  await p.waitForSelector(
    'article canvas[aria-label^="Database Confirmation"]',
  );
  await p.click("#enter");
  await p.waitForSelector(
    'article canvas[aria-label*="Instrument Panel Self-Test"]',
  );
  await p.click("#enter");
  await p.waitForSelector('article canvas[aria-label^="MAP "]');
  assert.ok(!(await setup.isVisible()));
  assert.equal(await p.locator("script[data-cf-beacon]").count(), 0);
  assert.ok(!(await p.locator(".github-install").isVisible()));
  for (const [width, model] of [
    [390, "#small"],
    [1360, "#big"],
  ]) {
    await p.setViewportSize({ width, height: 844 });
    await p.click(model);
    const warning = p.locator("#safety");
    assert.match(
      await warning.innerText(),
      /Training only · Not for navigation/,
    );
    assert.match(await warning.innerText(), /Not affiliated with Garmin/);
    assert.deepEqual(await p.locator("header a").allInnerTexts(), [
      "Control guide",
    ]);
    for (const title of ["Safety", "Legal"]) {
      const link = p.locator(".site-footer").getByRole("link", { name: title });
      const [tab] = await Promise.all([p.waitForEvent("popup"), link.click()]);
      await tab.waitForLoadState();
      assert.equal(await tab.innerText("h1"), title);
      assert.ok(
        await tab.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      const text = await tab.innerText("main");
      if (title === "Safety") {
        assert.match(text, /no flight time, training or currency credit/);
        assert.match(text, /Simulation limits/);
      } else {
        assert.match(text, /not affiliated with Garmin/);
        assert.match(text, /disclaim liability/);
        assert.match(text, /Waypoint GNS Trainer contributors/);
        assert.equal(await tab.locator("main a:visible").count(), 0);
      }
      await tab.close();
    }
  }
  const [guide] = await Promise.all([
    p.waitForEvent("popup"),
    p.click("#help"),
  ]);
  assert.equal(await guide.innerText("h1"), "Control guide");
  assert.match(await guide.innerText("main"), /Live ADS-B uses/);
  assert.ok(await p.locator("article canvas").isVisible());
  await guide.close();
  assert.deepEqual(errors, []);
  console.log("First boot, retry state and map startup passed");
} finally {
  await browser.close();
}
