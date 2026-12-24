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
  const notices = p.locator("#notices");
  await setup.locator("[data-notices]").click();
  assert.ok(await notices.isVisible());
  assert.ok(await notices.evaluate((el) => el.scrollWidth <= el.clientWidth));
  await p.keyboard.press("Escape");
  assert.ok(!(await notices.isVisible()));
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
  await p.waitForSelector('article canvas[aria-label^="MAP "]');
  assert.ok(!(await setup.isVisible()));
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
    await warning.click();
    const text = await notices.innerText();
    assert.match(text, /not affiliated with.*Garmin/);
    assert.match(text, /no flight time, training or currency credit/);
    assert.match(text, /disclaim liability/);
    assert.match(text, /Waypoint GNS Trainer contributors/);
    await notices.getByRole("button", { name: "Close", exact: true }).click();
    assert.ok(!(await notices.isVisible()));
  }
  await p.click("#help");
  await p.click("#guide [data-notices]");
  await notices.locator(".close").click();
  assert.ok(await p.locator("#guide").isVisible());
  assert.deepEqual(errors, []);
  console.log("First boot, retry state and map startup passed");
} finally {
  await browser.close();
}
