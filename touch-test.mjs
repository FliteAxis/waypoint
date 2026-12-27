// Use Chrome's touch input so hit testing, pointer capture and the click
// synthesized on release all go through the browser.
import assert from "node:assert/strict";
import { chromium } from "playwright";

const browser = await chromium.launch({ channel: "chrome" });
async function checkDials(pointer) {
  const mobile = pointer === "touch";
  const p = await browser.newPage({
    isMobile: mobile,
    hasTouch: mobile,
    deviceScaleFactor: mobile ? 3 : 1,
    viewport: { width: 390, height: 844 },
  });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.route("https://static.cloudflareinsights.com/**", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: "",
      headers: { "Access-Control-Allow-Origin": "*" },
    }),
  );
  const cdp = await p.context().newCDPSession(p);
  const touch = async (type, point) => {
    if (!mobile) {
      if (point) await p.mouse.move(point.x, point.y);
      if (type === "touchStart") await p.mouse.down();
      if (type === "touchEnd") await p.mouse.up();
      return;
    }
    await cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: point ? [{ ...point, id: 1, radiusX: 1, radiusY: 1 }] : [],
    });
    // Chrome can acknowledge input before it dispatches the pointer move.
    if (type !== "touchStart")
      await p.evaluate(() => new Promise(requestAnimationFrame));
  };
  const display = () => p.getAttribute("article canvas", "aria-label");
  const reset = async () => {
    await p.click("#reset");
    assert.match(await display(), /^MAP /, "Reset must return to Map");
  };
  const dial = async (ring) => {
    const el = p.locator(".right [data-ring=" + ring + "]");
    const box = await el.boundingBox();
    const x = box.x + box.width / 2,
      y = box.y + box.height / 2,
      r = box.width * 0.434;
    return {
      x,
      y,
      r,
      angle: async () => Number(await el.getAttribute("data-angle")),
      point: (degrees) => {
        const a = (degrees * Math.PI) / 180;
        // Vary the radius as a finger would. The initial ring stays captured.
        const dist = r * (1 + 0.18 * Math.sin(2 * a));
        return { x: x + dist * Math.cos(a), y: y + dist * Math.sin(a) };
      },
    };
  };
  await p.goto(process.env.TRAINER_URL || "http://127.0.0.1:8430/");
  await p.waitForSelector(
    'article canvas:is([aria-label="Welcome"], [aria-label^="Database Confirmation"])',
  );
  await p.click("#reset");
  for (const model of ["430", "530"]) {
    await p.click(model === "430" ? "#small" : "#big");
    const end = model === "430" ? /^VNAV / : /^SAT /;
    for (const [ring, first, last] of [
      ["inner", /^NAV /, end],
      ["outer", /^MAP /, /^NRST /],
    ]) {
      await reset();
      const knob = await dial(ring);
      let degrees = -90;
      await touch("touchStart", knob.point(degrees));
      // Go beyond each stop, then reverse without lifting the finger.
      for (const direction of [1, -1]) {
        let previous = await knob.angle();
        for (let i = 0; i < 36; i++) {
          degrees += direction * 15;
          await touch("touchMove", knob.point(degrees));
          const current = await knob.angle();
          assert.ok(
            (current - previous) * direction >= 0,
            model + " " + pointer + " " + ring + " reversed at " + degrees,
          );
          if (i >= 24) assert.equal(current, previous, "continued past stop");
          previous = current;
        }
        assert.match(await display(), direction > 0 ? last : first);
      }
      await touch("touchEnd");
      assert.match(await display(), first);
    }
    // Start counterclockwise against the first PROC item. Turning back one
    // detent must work immediately, however far the finger went past the stop.
    await reset();
    await p.locator("footer").getByText("PROC", { exact: true }).click();
    assert.match(await display(), /PROC.*Select Approach/);
    const proc = await dial("inner");
    await touch("touchStart", proc.point(0));
    for (let a = -30; a >= -360; a -= 30) {
      await touch("touchMove", proc.point(a));
      assert.match(await display(), /PROC.*Select Approach/);
    }
    await touch("touchMove", proc.point(60));
    assert.match(await display(), /PROC.*Select Arrival/);
    await touch("touchMove", proc.point(120));
    await touch("touchEnd");
    assert.match(await display(), /PROC.*Select Departure/);

    // A straight drag through the hub must stay on its starting axis even
    // if the finger drifts sideways. The next tap must still work.
    await reset();
    const { x, y, r } = await dial("inner");
    await touch("touchStart", { x, y: y + r });
    await touch("touchMove", { x, y: y + r - 16 });
    assert.match(await display(), /^TERRAIN /);
    await touch("touchMove", { x: x - 16, y: y + r - 18 });
    assert.match(await display(), /^TERRAIN /);
    await touch("touchMove", { x: x - 18, y: y - 92 });
    await touch("touchEnd");
    assert.match(await display(), end);
    await touch("touchStart", { x: x - r, y });
    await touch("touchEnd");
    await p.waitForSelector(
      'article canvas[aria-label^="' +
        (model === "430" ? "SAT " : "NAVCOM ") +
        '"]',
      { timeout: 3000 },
    );
    await reset();
    if (!mobile) {
      await p.mouse.move(x + r, y);
      const wheel = async (horizontal, vertical) => {
        await p.mouse.wheel(horizontal, vertical);
        await p.evaluate(() => new Promise(requestAnimationFrame));
      };
      await wheel(0, -40);
      assert.match(await display(), /^TERRAIN /);
      await wheel(40, 0);
      assert.match(await display(), /^TERRAIN /);
      await wheel(0, 40);
      assert.match(await display(), /^MAP /);
    }
    const headingDial = p.locator("#headingDial");
    await headingDial.scrollIntoViewIfNeeded();
    const box = await headingDial.boundingBox();
    const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const headingBug = async () =>
      parseInt(await p.innerText("#headingTarget"), 10);
    const initial = await headingBug();
    const indicated = await p.innerText("#headingReadout");
    for (const side of [1, -1]) {
      await touch("touchStart", {
        x: center.x + (side * box.width) / 4,
        y: center.y,
      });
      await touch("touchEnd");
      assert.equal(await headingBug(), (initial + (side > 0 ? 1 : 0)) % 360);
    }
    await touch("touchStart", center);
    await touch("touchMove", { x: center.x, y: center.y - 28 });
    await touch("touchEnd");
    assert.equal(await headingBug(), (initial + 2) % 360);
    assert.equal(await p.innerText("#headingReadout"), indicated);
    assert.equal(await p.getAttribute("#steer", "aria-pressed"), "true");

    // Fingers often start halfway between the OBS knob's hub and rim.
    // Keep each circular gesture in one direction at that radius too.
    const obsDial = p.locator("#courseDial");
    await obsDial.press("ArrowRight");
    await obsDial.scrollIntoViewIfNeeded();
    const obsBox = await obsDial.boundingBox();
    const obsPoint = (degrees) => {
      const radians = (degrees * Math.PI) / 180;
      const radius = obsBox.width * (0.24 + 0.03 * Math.sin(radians * 2));
      return {
        x: obsBox.x + obsBox.width / 2 + radius * Math.cos(radians),
        y: obsBox.y + obsBox.height / 2 + radius * Math.sin(radians),
      };
    };
    const angle = async () => Number(await obsDial.getAttribute("data-angle"));
    const course = async () =>
      parseInt((await p.innerText("#courseSync")).slice(4), 10);
    await touch("touchStart", obsPoint(-90));
    let degrees = -90;
    for (const direction of [1, -1]) {
      const start = await angle();
      const startCourse = await course();
      let previous = start;
      for (let i = 0; i < 24; i++) {
        degrees += direction * 15;
        await touch("touchMove", obsPoint(degrees));
        const current = await angle();
        assert.ok(
          (current - previous) * direction >= 0,
          model + " " + pointer + " OBS reversed",
        );
        previous = current;
      }
      assert.ok((previous - start) * direction >= 7 * 22);
      assert.equal(
        await course(),
        (startCourse + (previous - start) / 22 + 360) % 360,
      );
    }
    await touch("touchEnd");
    console.log(
      model +
        "W passed circular " +
        pointer +
        " turns, stops, reversal, drag and tap",
    );
  }
  assert.deepEqual(errors, []);
  await p.context().close();
}
try {
  await checkDials("mouse");
  await checkDials("touch");
} finally {
  await browser.close();
}
