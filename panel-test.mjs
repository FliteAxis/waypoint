import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({ viewport: { width: 1350, height: 1060 } });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.clock.install();
  await p.goto("http://127.0.0.1:8430/");
  const screen = p.locator("article canvas"),
    key = (k) => p.keyboard.press(k),
    click = (s) => p.locator(s).click();
  const check = async (re) =>
    assert.match(await screen.getAttribute("aria-label"), re);
  const shot = async (name) => {
    if (!process.env.CAPTURE) return;
    await p.mouse.move(2, 2);
    await p.evaluate(() => document.activeElement?.blur());
    await p.waitForTimeout(35);
    const a = await p.locator("article").boundingBox();
    await p.screenshot({
      path: process.env.CAPTURE + "/" + name + ".png",
      clip: {
        x: a.x - 9,
        y: a.y - 9,
        width: a.width + 18,
        height: a.height + 18,
      },
    });
  };
  const ring = async (side, which, dir = 1) => {
    const el = p.locator("." + side + " [data-ring=" + which + "]");
    const a = await el.boundingBox();
    // Use the real annulus, not programmatic button activation.
    await p.mouse.click(
      a.x + a.width * (0.5 + dir * 0.434),
      a.y + a.height * 0.5,
    );
  };
  const push = (side) => click("." + side + " [data-ring=push]");
  const outer = (dir = 1) => ring("right", "outer", dir),
    inner = (dir = 1) => ring("right", "inner", dir);
  const hold = async (s, ms) => {
    await p.locator(s).hover();
    await p.mouse.down();
    await p.clock.fastForward(ms);
    await p.mouse.up();
  };
  for (const model of ["430", "530"]) {
    const small = model === "430";
    await p.reload();
    await p.waitForSelector(
      'article canvas:is([aria-label="Welcome"], [aria-label^="Database Confirmation"])',
    );
    await p.click("#reset");
    await click(small ? "#small" : "#big");
    await check(/^MAP /);
    assert.equal(
      await p.locator("footer button:visible").count(),
      small ? 5 : 6,
    );
    await shot(model + "-map");
    await push("right");
    await outer();
    await inner(-1);
    await check(/^MAP .*cursor/);
    await push("right");
    await hold("#clear", 1000);
    await check(/^NAV /);
    await shot(model + "-nav");
    const stacks = [
      [
        "NAV",
        "MAP",
        "TERRAIN",
        "NAVCOM",
        ...(small ? ["POSITION"] : []),
        "SAT",
        ...(small ? ["VNAV"] : []),
      ],
      [
        "WPT",
        "RUNWAY",
        "FREQUENCY",
        "APT_APR",
        "ARRIVAL",
        "DEPARTURE",
        "INT",
        "NDB",
        "VOR",
        "USER",
      ],
      ["AUX", "UTILITY", "SETUP1", "SETUP2"],
      [
        "NRST",
        "N_INT",
        "N_NDB",
        "N_VOR",
        "N_USER",
        "CENTER",
        "FSS",
        "AIRSPACE",
      ],
    ];
    await outer(-1);
    await inner(-1);
    await check(/^NAV /);
    for (const pages of stacks) {
      for (const name of pages) {
        await check(new RegExp("^" + name + " "));
        const markers = await screen.evaluate((canvas, n) => {
          const step = canvas.height === 341 ? 16 : 15,
            context = canvas.getContext("2d");
          return Array.from(
            { length: n },
            (_, i) =>
              context.getImageData(
                640 - (n - i) * step - 8,
                canvas.height - 14,
                1,
                1,
              ).data[0] > 200,
          );
        }, pages.length);
        assert.deepEqual(
          markers,
          pages.map((s) => s === name),
          model + " " + name + " strip",
        );
        if (process.env.ALL) await shot(model + "-" + name.toLowerCase());
        await inner();
      }
      await check(new RegExp("^" + pages.at(-1) + " "));
      for (let i = 0; i < pages.length; i++) await inner(-1);
      await check(new RegExp("^" + pages[0] + " "));
      await outer();
    }
    await check(/^NRST /);
    await push("right");
    await outer();
    await shot(model + "-nearest");
    await key("Enter");
    await check(/^NRST .*cursor/);
    await outer(-1);
    await key("Enter");
    await check(/^WPT /);
    await key("Escape");
    await check(/^NRST /);
    await click("#direct");
    await check(/^DIRECT /);
    await key("Enter");
    await check(/Confirm/);
    await key("Enter");
    await check(/^MAP /);
    await click("#reset");
    await hold("#clear", 1000);
    if (small) {
      for (let n = 0; n < 6; n++) await inner();
    } else await click("footer button:nth-child(5)");
    await check(/^VNAV /);
    await push("right");
    await outer();
    await inner();
    await outer();
    await inner();
    await check(/cursor 2/);
    await shot(model + "-vnav");
    await click("#reset");
    await outer();
    await check(/^WPT .*KUGN/);
    await inner();
    await check(/^RUNWAY /);
    await shot(model + "-runway");
    await click("footer button:nth-child(4)");
    await inner();
    await check(/^CATALOG /);
    await inner();
    await check(/^CATALOG /);
    await inner(-1);
    await inner(-1);
    await check(/^FPL /);
    await inner();
    await click("footer button:nth-child(4)");
    await check(/^RUNWAY /);
    if (!small) {
      await click("footer button:nth-child(5)");
      await check(/^VNAV /);
      await click("footer button:nth-child(5)");
      await check(/^RUNWAY /);
    }
    await outer();
    await inner();
    await check(/^UTILITY /);
    await push("right");
    await outer();
    await key("Enter");
    await check(/Flight Timers/);
    await key("Escape");
    await push("right");
    await outer(-1);
    await check(/^RUNWAY /);
    await inner();
    await push("right");
    await outer();
    await key("Enter");
    await check(/COM 121800 132400/);
    await push("right");
    await inner();
    await push("right");
    await outer();
    await inner();
    await check(/Approach RNAV 05/);
    await key("Enter");
    await check(/Edit Trans/);
    await inner();
    await inner();
    await key("Enter");
    await check(/Trans JETRU/);
    await shot(model + "-approach");
    await click("#menu");
    await check(/Load into Active FPL/);
    await key("Enter");
    await check(/^FPL /);
    await shot(model + "-fpl");
    await click("#reset");
    await inner();
    await inner();
    await check(/^NAVCOM /);
    await push("right");
    await inner();
    await check(/ com$/);
    // KUGN is the last airport. Another clockwise detent must leave it selected.
    await inner();
    await key("Enter");
    await check(/cursor 1 KUGN/);
    await outer();
    await key("Enter");
    await check(/COM 121800 121650/);
    await shot(model + "-navcom");
    for (let i = 0; i < 5; i++) await outer();
    await key("Enter");
    await check(/VLOC 113000 110700/);
    await push("left");
    await push("right");
    await outer();
    await push("right");
    await p.keyboard.type("KMDW");
    await key("Enter");
    await check(/^WPT .*KMDW/);
    await hold("#clear", 1000);
    await click("#menu");
    await key("Enter");
    await inner();
    await shot(model + "-fields");
    await key("Enter");
    await push("right");
    await check(/^NAV /);
    await ring("left", "outer");
    await ring("left", "inner");
    await check(/COM 121800 122675/);
    await push("left");
    await ring("left", "inner");
    await ring("left", "outer");
    await check(/VLOC 113000 111750/);
    await p.clock.fastForward(31000);
    await ring("left", "inner", -1);
    await check(/COM 121800 122650/);
    await click("#power");
    await click("#volume");
    await check(/ ID RX/);
    await hold("#com", 2100);
    await check(/COM 121500 /);
    const a = await p.locator("#power").boundingBox();
    await p.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await p.mouse.down();
    await p.mouse.move(a.x + a.width / 2, a.y + a.height / 2 + 85);
    await p.mouse.up();
    await check(/^Power off/);
    await p.locator("#power").hover();
    await p.mouse.wheel(0, -100);
    await p.waitForFunction(() =>
      /Welcome|Database Confirmation/.test(
        document.querySelector("article canvas").ariaLabel,
      ),
    );
    await key("Enter");
    await check(/^Welcome/);
    for (const stage of [
      /^Software check/,
      ...(small
        ? [
            /^Land, terrain and obstacles/,
            /^Aviation data/,
            /^Terrain advisory/,
          ]
        : [/^Aviation data/, /^Land, terrain and obstacles/]),
    ]) {
      await p.clock.runFor(700);
      await check(stage);
    }
    await p.clock.runFor(700);
    await check(/^Database Confirmation.*CIFP .*effective .*expires /);
    assert.match(await screen.textContent(), /EXPIRES/);
    await shot(model + "-database");
    await key("Enter");
    await check(/Instrument Panel Self-Test OK/);
    await outer();
    await check(/Self-Test OK/);
    for (let i = 0; i < 6; i++) await outer(-1);
    await check(/Self-Test CAP/);
    for (let i = 0; i < 5; i++) await outer();
    await check(/Self-Test OK/);
    await key("Enter");
    await check(/^SAT .*Acquiring/);
    await p.clock.fastForward(5000);
    await check(/^MAP /);
    console.log(model + "W passed panel and page tests");
    assert.deepEqual(errors, []);
  }
} finally {
  await browser.close();
}
