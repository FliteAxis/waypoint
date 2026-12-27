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
  const beacon = "https://static.cloudflareinsights.com/beacon.min.js";
  // The browser check must never register a visit. Only the production build
  // includes the script, and even then we serve an empty module in this test.
  let requests = 0;
  await p.route(beacon, (route) => {
    requests++;
    return route.fulfill({
      contentType: "text/javascript",
      body: "export {};",
      headers: { "Access-Control-Allow-Origin": "*" },
    });
  });
  p.on("request", (r) => {
    if (
      r.url() === beacon &&
      r.method() === "GET" &&
      r.resourceType() === "script"
    )
      return;
    if (
      r.method() !== "GET" ||
      !r.url().startsWith(base) ||
      /\/(traffic\/|status\.json)/.test(r.url())
    )
      errors.push(r.method() + " " + r.url());
  });
  // Exercise the new-tab navigation without downloading third-party PDFs in CI.
  await p
    .context()
    .route("https://static.garmin.com/pumac/**", (r) =>
      r.fulfill({ contentType: "text/plain", body: "Pilot guide test" }),
    );
  await p.goto(base);
  await p.waitForSelector(
    'article canvas[aria-label^="Database Confirmation"]',
  );
  assert.ok(await p.isVisible("#instruments"));
  await p.click("#panel");
  assert.ok(!(await p.isVisible("#instruments")));
  await p.click("#panel");
  assert.ok(await p.isVisible("#instruments"));
  assert.match(
    await p.getAttribute("#needles", "aria-label"),
    /Startup.*flags in view/,
  );
  await p.click("#enter");
  await p.waitForSelector(
    'article canvas[aria-label*="Instrument Panel Self-Test"]',
  );
  assert.match(
    await p.getAttribute("#needles", "aria-label"),
    /Half left, half up/,
  );
  await p.click("#enter");
  await p.waitForSelector('article canvas[aria-label^="MAP "]');
  assert.equal(await p.getAttribute("#panel", "aria-pressed"), "true");
  assert.ok(await p.isVisible("#headingIndicator"));
  assert.ok(await p.isVisible("#needles"));
  const heading = await p.getAttribute("#headingIndicator", "aria-label");
  const originalBug = parseInt(await p.innerText("#headingTarget"), 10);
  const headingDial = p.locator("#headingDial");
  await headingDial.press("ArrowRight");
  await headingDial.hover();
  await p.mouse.wheel(0, -40);
  await p.waitForFunction(
    (degrees) =>
      parseInt(document.querySelector("#headingTarget").textContent, 10) ===
      degrees,
    (originalBug + 2) % 360,
  );
  const presetHeading = await p.innerText("#headingTarget");
  assert.equal(await p.getAttribute("#steer", "aria-pressed"), "true");
  await p.click("#headingMode");
  assert.equal(await p.innerText("#headingTarget"), presetHeading);
  await p.click('[data-turn="5"]');
  const selected = await p.getAttribute("#headingIndicator", "aria-label");
  assert.notEqual(selected, heading);
  await p.click('[data-vs="100"]');
  assert.equal(await p.innerText("#verticalSpeed"), "100 fpm");
  assert.equal(await p.getAttribute("#headingMode", "aria-pressed"), "true");
  assert.equal(
    await p.getAttribute("#headingIndicator", "aria-label"),
    selected,
  );
  await p.click("#altHold");
  assert.equal(await p.innerText("#verticalSpeed"), "0 fpm");
  assert.equal(await p.getAttribute("#altHold", "aria-pressed"), "true");
  await p.click("#steer");
  assert.equal(await p.getAttribute("#altHold", "aria-pressed"), "true");
  await p.click("#reset");
  const revision = await p
    .locator('script[src^="./app.js"]')
    .evaluate((el) => new URL(el.src).search);
  assert.match(revision, /^\?v=[a-f0-9]{16}$/);
  const analytics = await p.locator("script[data-cf-beacon]").count();
  assert.equal(requests, analytics);
  assert.ok(analytics <= 1);
  if (base === "https://waypoint.fliteaxis.app/") assert.equal(analytics, 1);
  const assets = await p.evaluate(() =>
    performance
      .getEntriesByType("resource")
      .map((r) => r.name)
      .filter((name) => /\.(?:css|m?js)$/.test(new URL(name).pathname)),
  );
  assert.ok(assets.some((name) => name.includes("/receiver.mjs?")));
  for (const url of assets)
    if (url !== beacon) assert.equal(new URL(url).search, revision, url);
  for (const [width, model] of [
    [390, "#small"],
    [1360, "#big"],
  ]) {
    await p.setViewportSize({ width, height: 900 });
    await p.click(model);
    const small = model === "#small";
    const manual = small ? "190-00356-00_K.pdf" : "190-00357-00_K.pdf";
    const map = await p.getAttribute("article canvas", "aria-label");
    assert.ok(await p.isVisible("#help svg.new-tab"));
    const [guide] = await Promise.all([
      p.waitForEvent("popup"),
      p.click("#help"),
    ]);
    await guide.waitForLoadState();
    await guide.setViewportSize({ width, height: 900 });
    assert.equal(
      guide.url(),
      base + "guide.html#gns-" + (small ? "430w" : "530w"),
    );
    assert.equal(await guide.innerText("h1"), "Control guide");
    assert.match(
      await guide.innerText("main"),
      /web edition offers simulated traffic only/,
    );
    assert.equal(await guide.evaluate(() => window.opener === null), true);
    assert.ok(
      await guide.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    if (process.env.CAPTURE)
      await guide.screenshot({
        path: process.env.CAPTURE + "/guide-" + width + ".png",
      });
    for (const area of [
      guide.locator(".references"),
      p.locator(".site-footer"),
    ]) {
      const link = area.locator(
        'a[href^="https://static.garmin.com/"]:visible',
      );
      assert.equal(await link.count(), 1);
      assert.match(await link.innerText(), small ? /430W/ : /530W/);
      assert.ok(await link.locator("svg.new-tab").isVisible());
      assert.equal(await link.getAttribute("target"), "_blank");
      assert.match(await link.getAttribute("rel"), /noreferrer/);
      const [pdf] = await Promise.all([
        link.page().waitForEvent("popup"),
        link.click(),
      ]);
      await pdf.waitForLoadState();
      assert.equal(pdf.url(), "https://static.garmin.com/pumac/" + manual);
      assert.equal(await pdf.evaluate(() => window.opener === null), true);
      await pdf.close();
    }
    await guide.close();
    assert.equal(p.url(), base);
    assert.equal(await p.getAttribute("article canvas", "aria-label"), map);
    // A stale stylesheet leaves the footer flush left with tiny inline links.
    const footer = p.locator(".site-footer .notice-links");
    const github = footer.locator(".github-install");
    assert.equal((await github.innerText()).trim(), "GitHub");
    assert.ok(await github.locator("svg.new-tab").isVisible());
    assert.equal(
      await github.getAttribute("href"),
      "https://github.com/FliteAxis/waypoint#install-or-run-with-docker",
    );
    assert.equal(await github.getAttribute("target"), "_blank");
    assert.match(await github.getAttribute("rel"), /noopener/);
    for (const size of [320, 375, width]) {
      await p.setViewportSize({ width: size, height: 900 });
      const boxes = await footer.locator("a:visible").evaluateAll((links) =>
        links.map((a) => {
          const { left, right, top, height } = a.getBoundingClientRect();
          return { left, right, top, height };
        }),
      );
      assert.equal(boxes.length, 4);
      assert.ok(boxes.every((b) => b.height >= 44 && b.top === boxes[0].top));
      assert.ok(Math.abs(boxes[0].left + boxes.at(-1).right - size) < 2);
    }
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
      assert.equal(await tab.locator("script[data-cf-beacon]").count(), 0);
      if (name === "Legal")
        assert.equal(
          (await tab.innerText("main")).includes("Cloudflare Web Analytics"),
          Boolean(analytics),
        );
      assert.equal(
        await tab
          .locator("footer a")
          .first()
          .evaluate((a) => a.href),
        base,
      );
      assert.equal(
        await tab.locator("main a[href$='.txt']:visible").count(),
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
    // Drag beyond the whole NAV strip, then try another detent at each stop.
    const display = p.locator("article canvas");
    const spin = async (ring, clicks) => {
      const el = p.locator('.right [data-ring="' + ring + '"]');
      await el.scrollIntoViewIfNeeded();
      const box = await el.boundingBox();
      const x = box.x + box.width * 0.934,
        y = box.y + box.height / 2;
      if (Math.abs(clicks) === 1) {
        await p.mouse.click(clicks > 0 ? x : box.x + box.width * 0.066, y);
        return;
      }
      await p.mouse.move(x, y);
      await p.mouse.down();
      await p.mouse.move(
        x,
        y - Math.sign(clicks) * (13 * Math.abs(clicks) + 2),
      );
      await p.mouse.up();
    };
    const stop = async (ring, direction, expected) => {
      const dial = p.locator('.right [data-ring="' + ring + '"]');
      const before = await dial.getAttribute("data-angle");
      await spin(ring, direction);
      assert.match(await display.getAttribute("aria-label"), expected);
      assert.equal(await dial.getAttribute("data-angle"), before);
    };
    await stop("outer", -1, /^MAP /);
    await spin("inner", -3);
    await stop("inner", -1, /^NAV /);
    await spin("inner", 9);
    await stop("inner", 1, small ? /^VNAV / : /^SAT /);
    await spin("inner", -9);
    await spin("inner", 1);
    assert.match(await display.getAttribute("aria-label"), /^MAP /);
    await p.click("#menu");
    await p.click("#enter");
    await stop("outer", -1, /Setup Map Map/);
    await spin("inner", 11);
    await stop("inner", 1, /Setup Map Restore map setup/);
    await p.click("#reset");
    for (const [id, count, limit] of [
      ["in", 16, /Range 500 FT/],
      ["out", 24, /Range 2000 NM/],
    ]) {
      await p.locator("#" + id).evaluate((key, n) => {
        while (n--) key.click();
      }, count);
      assert.match(await display.getAttribute("aria-label"), limit);
    }
    await p.click("#reset");
    await p.click("#startup");
    await p.waitForSelector(
      'article canvas[aria-label^="Database Confirmation"]',
    );
    const nav = await p.evaluate(async () => {
      const { date, expires } = await (await fetch("./nav.json")).json();
      return { date, expires };
    });
    const confirmation = await p
      .locator("article canvas")
      .getAttribute("aria-label");
    assert.ok(
      confirmation.includes(
        "FAA NASR effective " + nav.date + " expires " + nav.expires,
      ),
    );
    if (process.env.CAPTURE)
      await p.screenshot({
        path: process.env.CAPTURE + "/database-" + width + ".png",
        fullPage: true,
      });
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
    for (const size of [320, 390, 1360]) {
      const phone = size <= 390;
      await p.setViewportSize({ width: size, height: phone ? 650 : 1060 });
      const receiver = p.locator("article");
      const before = await receiver.boundingBox();
      await p.click("#panel");
      const panel = await p.locator("#instruments").boundingBox();
      const after = await receiver.boundingBox();
      assert.equal(after.width, before.width);
      assert.equal(after.height, before.height);
      assert.ok(panel.x + panel.width <= size);
      if (phone) assert.ok(panel.y >= after.y + after.height);
      else
        assert.ok(
          panel.x >= after.x + after.width && panel.y < after.y + after.height,
        );
      const hi = await p.locator("#headingIndicator").boundingBox();
      const ap = await p.locator("#autopilot-panel").boundingBox();
      const cdi = await indicator.boundingBox();
      assert.ok(hi.y + hi.height <= ap.y && ap.y + ap.height <= cdi.y);
      assert.ok(hi.width >= 230 && hi.width === cdi.width);
      assert.ok((await p.locator("#altHold").boundingBox()).height >= 44);
      const jumps = p.locator(".instrument-jumps");
      assert.equal(await jumps.isVisible(), phone);
      if (phone) {
        for (const [label, target] of [
          ["Heading indicator", "heading-gauge"],
          ["Autopilot", "autopilot-panel"],
          ["Course deviation indicator", "course-gauge"],
          ["Garmin", "receiver-panel"],
        ]) {
          const link = jumps.getByRole("link", { name: label, exact: true });
          if (label === "Autopilot") await link.press("Enter");
          else await link.click();
          await p.waitForURL(base + "#" + target);
          const landmark = await p.locator("#" + target).boundingBox();
          assert.ok(landmark.y >= -1 && landmark.y < 650, target);
        }
        await p.evaluate(() =>
          history.replaceState(null, "", location.pathname),
        );
      }
      if (process.env.CAPTURE && size === 1360)
        await p.screenshot({
          path:
            process.env.CAPTURE +
            "/instruments-" +
            (small ? "430" : "530") +
            ".png",
        });
      await p.click("#panel");
    }
  }
  await p.click("#small");
  await p.click("#flight");
  await p.fill('[name="start"]', "KMDW");
  await p.fill('[name="altitude"]', "4200");
  await p.click("#setup button");
  await p.click("#direct");
  await p.keyboard.type("KUGN");
  await p.click("#enter");
  await p.click("#enter");
  assert.match(
    await p.getAttribute("article canvas", "aria-label"),
    /^MAP to KUGN/,
  );
  await p.click("#flight");
  await p.click("#saveTrip");
  assert.match(await p.innerText("#tripStatus"), /Trip saved/);
  await p.reload();
  await p.waitForSelector(
    'article canvas[aria-label^="Database Confirmation"]',
  );
  assert.equal(await p.locator("article strong").innerText(), "GNS 430W");
  await p.click("#enter");
  await p.waitForSelector(
    'article canvas[aria-label*="Instrument Panel Self-Test"]',
  );
  await p.click("#enter");
  await p.waitForSelector('article canvas[aria-label^="MAP to KPWK"]');
  await p.click("#flight");
  await p.click("#restoreTrip");
  assert.match(
    await p.getAttribute("article canvas", "aria-label"),
    /^MAP to KUGN/,
  );
  assert.match(await p.innerText("#play"), /Run/);
  await p.click("#flight");
  assert.equal(await p.inputValue('[name="altitude"]'), "4200");
  await p.keyboard.press("Escape");
  for (const [url, source] of [
    ["LICENSE.txt", "LICENSE"],
    ["NOTICES.txt", "NOTICES.md"],
    ["robots.txt", "public/robots.txt"],
  ]) {
    const contents = await p.evaluate(
      async (url) => (await fetch(url)).text(),
      url,
    );
    assert.equal(contents, readFileSync(source, "utf8"));
  }
  const heights = await p.evaluate(async (revision) => {
    const { TerrainStore } = await import("./terrain.mjs" + revision);
    const index = await (await fetch("./terrain/index.json")).json();
    const store = new TerrainStore(index);
    const point = [39.221878, -106.868233];
    store.prepare(point, 10);
    await Promise.all(store.pending.values());
    const fine = store.sample(...point);
    store.refresh({ ...index, details: {} });
    return [fine, store.sample(...point), store.failed.size];
  }, revision);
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
