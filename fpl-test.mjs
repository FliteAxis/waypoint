import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const model of [430, 530]) {
    const small = model === 430;
    const p = await browser.newPage({
      viewport: { width: 1420, height: 1120 },
    });
    const errors = [];
    p.on("pageerror", (error) => errors.push(error.message));
    await p.clock.install();
    await p.goto("http://127.0.0.1:8430/");
    await p.waitForSelector(
      'article canvas:is([aria-label="Welcome"], [aria-label^="Database Confirmation"])',
    );
    await p.click("#reset");
    const screen = p.locator("article canvas");
    const keys = {
      r: "ArrowRight",
      l: "ArrowLeft",
      u: "ArrowUp",
      d: "ArrowDown",
      e: "Enter",
      c: "Escape",
      "/": "/",
    };
    async function steps(sequence, re) {
      for (const k of sequence.split(" ")) {
        if (k.startsWith("#")) await p.click(k);
        else if (k === "FPL" || k === "PROC")
          await p.locator("footer").getByText(k, { exact: true }).click();
        else if (k.startsWith(":")) await p.keyboard.type(k.slice(1));
        else
          for (let j = 0; j < (Number(k.slice(1)) || 1); j++)
            await p.keyboard.press(keys[k[0]]);
      }
      const state = await screen.getAttribute("aria-label");
      if (re) assert.match(state, re, sequence + " -> " + state);
      assert.deepEqual(errors, []);
    }
    async function snap(name) {
      if (!process.env.CAPTURE) return;
      await p.mouse.move(1, 1);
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
    }
    // Sample native LCD coordinates, independently of CSS scale or browser zoom.
    const pixel = (x, y) =>
      screen.evaluate(
        (el, { x, y, small }) => {
          const col = Math.floor(((x + 0.5) * el.width) / (small ? 240 : 320));
          const row = Math.floor(((y + 0.5) * el.height) / (small ? 128 : 234));
          return Array.from(
            el.getContext("2d").getImageData(col, row, 1, 1).data,
          ).slice(0, 3);
        },
        { x, y, small },
      );
    const pink = [250, 83, 162],
      green = [16, 219, 133],
      black = [0, 0, 0];
    const x = small ? 61 : 71,
      first = small ? 51 : 62,
      step = small ? 18 : 28;
    await steps(
      (small ? "#small" : "#big") + " #reset FPL",
      small
        ? /DTK DIS Active leg KARR to KPWK/
        : /DTK DIS CUM Active leg KARR to KPWK/,
    );
    assert.deepEqual(await pixel(x, first + step / 2), pink);
    assert.deepEqual(await pixel(x + 6, first + step), pink);
    const last = first + 3 * step + (small ? 5 : 7);
    for (let i = 0; i < 5; i++) {
      // The blank insertion row has five separate strokes.
      const slot = small ? 9 : 10;
      assert.deepEqual(await pixel(x + 8 + i * slot, last), green);
      assert.deepEqual(await pixel(x + 7 + (i + 1) * slot, last), black);
    }
    await snap("fpl");
    await steps("/ l", /cursor 0/);
    await steps("r4", /cursor 3/);
    await steps("l", /cursor 2 .*Active leg KARR to KPWK/);
    assert.deepEqual(await pixel(x + 50, first + 2 * step), green);
    assert.deepEqual(await pixel(x, first + step / 2), pink);
    await snap("fpl-cursor");
    await steps("#menu l d", /Page Menu Activate Leg/);
    await snap("fpl-menu");
    await steps("e", /Activate Leg KPWK to KUGN Activate/);
    assert.match(await screen.textContent(), /Fly Leg KPWK KUGN Activate/);
    await snap("fpl-leg");
    await steps("c", /FPL to KPWK.*cursor 2/);
    await steps("#direct #direct", /Activate Leg KPWK to KUGN/);
    await steps("e FPL", /Active leg KPWK to KUGN/);
    assert.deepEqual(await pixel(x, first + step / 2), black);
    assert.deepEqual(await pixel(x, first + step * 1.5), pink);
    await steps("/ r2 #direct e FPL", /Direct to KUGN/);
    assert.deepEqual(await pixel(x, first + step * 1.5), black);
    assert.deepEqual(await pixel(x + 6, first + step * 2), pink);
    await snap("fpl-direct");
    await steps("#reset FPL / r2 c", /REMOVE.*Yes/);
    await snap("fpl-remove");
    await steps("u e", /FPL to KPWK.*KUGN/);
    await steps("#reset FPL #menu r6", /Page Menu Select Departure/);
    await steps("r", /Page Menu Closest Point/);
    await steps("r2 e", /Edit DTK/);
    await steps(small ? "l r" : "l r2", small ? /Edit DIS/ : /Edit CUM/);
    await steps(small ? "r l u" : "r l2 u", /Select Field Type DTK/);
    await snap("fpl-fields");
    await steps("u e", /Edit ETA/);
    await steps("/ #menu r10 e", /DTK DIS /);
    await steps("#reset PROC l d", /PROC.*Select Approach/);
    await steps("r3 u", /PROC.*Select Departure/);
    await steps("d2", /PROC.*Select Approach/);
    await snap("procedures");
    await steps("e e u", /TRANS.*JETRU/);
    await snap("transition");
    await steps("e e", /FPL.*RNAV 05/);
    await snap("fpl-approach");
    await steps("/ r3 c", /Remove RNAV 05.*Yes/);
    await steps("c", /FPL.*RNAV 05/);
    await steps("c e", /FPL to KPWK/);
    await steps("PROC", /PROC.*Select Approach/);
    await steps("#reset #direct :KM", /DIRECT.*KM/);
    await snap("direct-entry");
    await steps("#reset #direct r3 u", /Active Flight Plan/);
    await snap("direct-list");
    // Replay the KPDX knob movements on the two pop-out units. The intermediate
    // suffix depends on the nav database. The last 15 clicks go C -> 9 -> X.
    const portland = "u r u15 r u3 r d15";
    await steps("#reset #direct u", /^DIRECT to KPWK K\w+ COM/);
    await steps("r u15 r u3", /^DIRECT to KPWK KPDC COM/);
    await steps("r d5", /^DIRECT to KPWK KPD7 COM/);
    assert.doesNotMatch(await screen.textContent(), /Activate\?/);
    await steps("d10", /^DIRECT to KPWK KPDX COM/);
    assert.match(await screen.textContent(), /OR US PORTLAND INTL PORTLAND/);
    await snap("pdx-knobs");
    await steps("e", /^DIRECT to KPWK Confirm KPDX/);
    await steps("e FPL", /^FPL to KPDX .*Direct to KPDX/);
    assert.doesNotMatch(await screen.textContent(), /KPDX \/ KPDX/);
    assert.deepEqual(await pixel(small ? 93 : 120, small ? 19 : 22), pink);
    assert.deepEqual(await pixel(x + 8, last), green);
    await snap("pdx-direct-plan");
    await steps("#menu", /Page Menu Crossfill/);
    await steps("#menu PROC", /^PROC to KPDX .*Select Approach/);
    await steps("e", /^APPROACH to KPDX .*RNAV 10LY/);
    const apr = await screen.textContent();
    assert.match(apr, /KPDX Public/);
    assert.match(apr, /RNAV 10L Y RNAV 10R Y RNAV 28L X/);
    assert.equal(apr.includes("LOC 10R"), !small);
    await snap("pdx-approaches");
    // X-Plane stopped at approach selection. Continue in the browser through
    // the transition picker, standby tuning, load and separate activation.
    await steps("e u", /^TRANS to KPDX .*HOGUM/);
    assert.match(await screen.textContent(), /HOGUM IA/);
    await snap("pdx-transition");
    await steps("c u4", /^APPROACH to KPDX .*ILS 10L/);
    await steps("e e", /^PREVIEW to KPDX .*Load\?/);
    await steps("e", /^FPL to KPDX .*ILS 10L .*VLOC 113000 111300/);
    await steps("PROC r e", /^MAP to BLAZR .*VTF/);
    await steps(
      "#reset FPL / r2 " + portland + " e e",
      /^FPL to KPWK .*KPDX .*cursor 2/,
    );
    await steps("#reset r / " + portland + " e", /^WPT to KPWK .* KPDX/);
    await steps("#reset #direct u r :MD", /^DIRECT to KPWK KMD COM/);
    await steps(":W e", /^DIRECT to KPWK Confirm KMDW/);
    await steps("#reset #direct r4 u", /Nearest Airports KDPA/);
    const nearby = (await screen.textContent()).split("NEAREST ").at(-1);
    assert.equal(nearby.trim().split(" ").length, small ? 5 : 9);
    await snap("pdx-nearest");
    // Replay the named transition shown on the installed 430 at Glendale.
    await steps("#reset #direct :KGEU e e #flight");
    await p.fill("#setup [name=start]", "KGYR");
    await p.click("#setup button");
    await steps("PROC e u e u", /^TRANS to KGEU .*AVENT/);
    assert.match(await screen.textContent(), /TRANS VECTORS.*AVENT IA/);
    await snap("geu-transition");
    await steps("e", /^PREVIEW .*Load/);
    assert.match(await screen.textContent(), /W19A.*TRANS RNAV 19 AVENT/);
    await snap("geu-preview");
    await steps(
      "u e",
      /^FPL to AVENT .*APR.*Advisory (Next )?DTK \d+° (NOW|now)/,
    );
    assert.match(
      await screen.textContent(),
      /AVENT \/ KGEU.*Approach RNAV 19.*AVENT IA.*BAPPA.*IHIKY FA/,
    );
    await snap("geu-activate");
    await steps("FPL", /^MAP to AVENT/);
    // Check each way out of the RNAV initial hold question. The airport's
    // stored procedure must survive both skipping and removing the hold.
    const initialHold = "#reset PROC e e u3 e";
    await steps(initialHold, /^HOLD_CONFIRM .*Yes.*Hold at FOVOJ/);
    await snap("hold-confirm");
    await steps("c", /^TRANS .*FOVOJ/);
    await steps("e u e u e", /^FPL to FOVOJ .*APR/);
    assert.doesNotMatch(await screen.textContent(), /FOVOJ IA.*hold.*BILCO/);
    assert.match(await screen.textContent(), /FOVOJ IA.*BILCO FA/);
    await steps("/ r2", /BILCO FAF/);
    await steps("r6", /Hold LIRIC/);
    await steps("c", /Holding pattern OK/);
    assert.match(await screen.textContent(), /Cannot remove this hold/);
    await steps("e", /Hold LIRIC/);
    await steps(initialHold + " e u e / r2", /hold FOVOJ  4\.0/);
    await snap("hold-leg");
    await steps("c", /Remove Holding Pattern Yes/);
    await snap("hold-remove");
    await steps("u e", /hold FOVOJ/);
    await steps("c e", /BILCO FAF.*Direct to FOVOJ/);
    await steps(initialHold + " e e", /^FPL to KPWK .*RNAV 05/);
    await steps("/ r5", /hold FOVOJ  4\.0/);
    assert.match(await screen.textContent(), /FOVOJ IA.*hold.*BILCO FA/);
    // Go from the closest airport to runway details, then back to the
    // same item. The right knob must not drop the NRST return context.
    await steps("#reset r3 /", /NRST .*Airport KDPA/);
    await steps("e", /WPT .*KDPA .*Done/);
    await steps("/ u /", /RUNWAY .*KDPA .*Done.*02L\/20R/);
    await snap("nearest-runway");
    await steps("e", /NRST .*cursor 0 .*Airport KDPA/);
    await steps("r2 e / u2 /", /FREQUENCY .*KARR .*Done/);
    await steps("r2", /Frequency 125.850/);
    await steps("e", /COM 121800 125850/);
    await steps("c", /NRST .*cursor 1 .*Airport KARR/);
    await steps("r e", /COM 121800 120600/);
    await steps("#reset r", /^WPT .*KUGN/);
    await snap("airport");
    await steps("#menu", /Select Next FPL Apt/);
    await steps("e", /WPT .*cursor 0 KARR/);
    await steps("#menu r e", /WPT .*KUGN/);
    await steps("u", /RUNWAY .*05\/23 Range 1.5 NM/);
    await steps("#in", /Range 1 NM/);
    await steps("#out / :KM", /Ident KM /);
    assert.doesNotMatch(await screen.textContent(), /05-23|6001ft/);
    await steps("c r u", /Runway 05\/23/);
    await steps("u", /Runway 14\/32/);
    await steps("c", /Runway 05\/23/);
    await steps("u2", /Runway 14\/32/);
    await snap("runway-choice");
    await steps("e", /Runway 14\/32/);
    await steps("/ u / r", /Frequency 132.400/);
    await snap("frequencies");
    await steps("r6 e", /VLOC 113000 110700/);
    await steps("#reset r / :KM", /Ident KM/);
    await snap("airport-entry");
    await steps(":DW e", /WPT .*KMDW/);
    await steps("#reset u2 / d2", /NAVCOM .*com/);
    await snap("navcom-airport");
    await steps("e", /NAVCOM .*KARR .*Frequency 125.850/);
    // Catalog ENT opens the stored plan. Its text, legs and course data are
    // independent of the active flight plan and survive a page reload.
    const saved = () =>
      p.evaluate(() => JSON.parse(localStorage.getItem("waypoint.routes.v1")));
    await steps(
      "#reset FPL u #menu e l :CHICAGO e :KARR e :KUGN e /",
      /CATALOG to KPWK.*CHICAGO/,
    );
    assert.deepEqual(await saved(), [["KARR", "KUGN"]]);
    await snap("catalog-list");
    await steps("e r :KMDW e", /CATALOG to KPWK .*Stored Flight Plan/);
    assert.deepEqual(await saved(), [["KARR", "KMDW", "KUGN"]]);
    await snap("stored-plan");
    await steps("l c", /Remove Waypoint Yes/);
    await snap("stored-remove");
    await steps("r e", /Stored Flight Plan/);
    assert.deepEqual(await saved(), [["KARR", "KMDW", "KUGN"]]);
    await steps("c e", /Stored Flight Plan/);
    assert.deepEqual(await saved(), [["KARR", "KUGN"]]);
    await steps(":QZXQZ e", /UNKNOWN WAYPOINT/);
    await steps("c / / d", /FPL to KPWK .*Active leg KARR to KPWK/);
    await p.reload();
    await p.waitForSelector(
      'article canvas:is([aria-label="Welcome"], [aria-label^="Database Confirmation"])',
    );
    await p.click("#reset");
    await steps("FPL u / e", /CATALOG to KPWK.*CHICAGO.*Stored Flight Plan/);
    await steps("/ #menu e", /FPL to KARR .*Direct to KARR/);
    // A previously saved 20th route remains readable and editable. No new
    // routes can be created beyond 19 or overwrite older data silently.
    await p.evaluate(() =>
      localStorage.setItem(
        "waypoint.routes.v1",
        JSON.stringify(Array.from({ length: 20 }, () => ["KARR", "KUGN"])),
      ),
    );
    await p.reload();
    await p.waitForSelector(
      'article canvas:is([aria-label="Welcome"], [aria-label^="Database Confirmation"])',
    );
    await p.click("#reset");
    await steps("FPL u / r19 e", /CATALOG .*20 .*Stored Flight Plan/);
    await steps("r :KMDW e / #menu r2 e", /Catalog OK/);
    assert.match(await screen.textContent(), /Catalog full/);
    assert.equal((await saved()).length, 20);
    assert.deepEqual((await saved())[19], ["KARR", "KMDW", "KUGN"]);
    await p.close();
    console.log(model + "W passed FPL, airport and catalog tests");
  }
} finally {
  await browser.close();
}
