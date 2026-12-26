// Guide message exercises, using only receiver controls and simulated inputs.
import assert from "node:assert/strict";
import { chromium } from "playwright";
const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const model of [430, 530]) {
    const small = model === 430;
    const context = await browser.newContext({
      viewport: { width: 1360, height: 1080 },
    });
    const p = await context.newPage();
    p.setDefaultTimeout(5000);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.stack));
    await p.clock.install({ time: new Date("2026-12-22T18:45:00Z") });
    await p.goto("http://127.0.0.1:8430/");
    const display = p.locator("article canvas");
    await p.waitForSelector(
      'article canvas:is([aria-label="Welcome"], [aria-label^="Database Confirmation"])',
    );
    await p.click("#reset");
    const out = async () => display.getAttribute("aria-label");
    const buttons = {
      u: "ArrowUp",
      d: "ArrowDown",
      l: "ArrowLeft",
      r: "ArrowRight",
      e: "Enter",
      c: "Escape",
      "/": "/",
    };
    const snapshot = async (name) => {
      if (process.env.CAPTURE)
        await p.locator("article").screenshot({
          path: process.env.CAPTURE + "/" + model + "-" + name + ".png",
        });
    };
    let scenario = "",
      checks = 0;
    const step = async (seq, expected, lcd) => {
      for (const key of seq.trim().split(/ +/).filter(Boolean)) {
        if ("#.".includes(key[0])) await p.click(key);
        else if (key.startsWith(":")) await p.keyboard.type(key.slice(1));
        else if (buttons[key[0]]) {
          for (let n = 0; n < Number(key.slice(1) || 1); n++)
            await p.keyboard.press(buttons[key[0]]);
        } else
          await p.locator("footer").getByText(key, { exact: true }).click();
        assert.deepEqual(
          errors,
          [],
          scenario + " at " + key + ": " + errors.join("\n"),
        );
      }
      const label = await out();
      assert.match(
        label,
        expected,
        model + " " + scenario + " [" + seq + "] " + label,
      );
      if (lcd) assert.match(await display.textContent(), lcd);
      checks++;
    };
    await step(small ? "#small" : "#big", /^MAP /);
    const fault = (group, item) =>
      "#receiver r16 e " +
      (group ? "r" + group : "") +
      " e " +
      (item ? "r" + item : "") +
      " e";
    const restore = "#receiver r16 e r6 e";
    const filter = () => display.evaluate((el) => el.style.filter);
    scenario = "MSG interrupt, scrolling, acknowledgement and clearing";
    await step(
      "MSG",
      /^MSG .*No new messages/,
      small
        ? /MESSAGES No new messages/
        : /MESSAGES Press MSG to continue No new messages/,
    );
    // Measure the actual yellow pixels over the physical MSG key. The
    // annunciator reverses foreground/background every 610 ms.
    await p.clock.pauseAt(
      new Date((await p.evaluate(() => Date.now())) + 2000),
    );
    await step("MSG " + fault(0, 2), /Unread MSG/);
    const pixelCount = () =>
      display.evaluate((el) => {
        const data = el
          .getContext("2d")
          .getImageData(0, el.height - 25, el.width, 22).data;
        let min = el.width,
          max = 0,
          n = 0;
        for (let i = 0; i < data.length; i += 4)
          if (data[i] == 255 && data[i + 1] == 223 && data[i + 2] == 37) {
            const x = (i / 4) % el.width;
            n++;
            min = Math.min(x, min);
            max = Math.max(x, max);
          }
        return [n, (min + max) / 2];
      });
    const msg = p.locator("footer").getByText("MSG", { exact: true });
    const canvas = await display.boundingBox(),
      key = await msg.boundingBox();
    const x = ((key.x + key.width / 2 - canvas.x) * 640) / canvas.width;
    const [lit, position] = await pixelCount();
    await p.clock.fastForward(610);
    const [dark] = await pixelCount();
    assert(lit > 0 && dark > 0 && Math.abs(lit - dark) > 450);
    assert(Math.abs(position - x) < 5, position + " vs " + x);
    await p.emulateMedia({ reducedMotion: "reduce" });
    await step(fault(0, 4) + " FPL / r2", /^FPL .*cursor 2 .*Unread MSG/);
    const steady = await pixelCount();
    assert.equal(steady[0], Math.max(lit, dark));
    await p.clock.fastForward(610);
    assert.deepEqual(await pixelCount(), steady);
    await p.emulateMedia({ reducedMotion: "no-preference" });
    await p.clock.resume();
    await step(
      "MSG",
      /^MSG .*Messages 1 of 2/,
      /ADS-B is not transmitting position ADS-B Traffic Alerting not available/,
    );
    await snapshot("messages");
    await step("r", /Messages 2 of 2 ADS-B Traffic Alerting/);
    await step("l MSG", /^FPL (?!.*Unread MSG).*cursor 2/);
    assert.equal((await pixelCount())[0], 0);
    await step("MSG #menu e", /Messages 1 of 2/);
    await step("MSG " + restore + " MSG #menu e", /No new messages/);
    await step("MSG", /^FPL .*cursor 2/);
    scenario = "Airspace details";
    await step("#reset r3 u7 /", /Airspace DPA AHEAD/, /00:17/);
    await step(
      "e",
      /CLASS D Done/,
      /KDPA .*CONTROLLING AGENCY .*VERT LIMITS .*3300 MSL Surface/,
    );
    await snapshot("airspace-detail");
    await step("r2 e", /DPA .*FAA data Done/, /BASE SFC TOP/);
    await step("c l e", /KDPA Frequencies/);
    await step("e", /COM 121800 120900/);
    await step("c l e", /^AIRSPACE .*cursor 0/);
    scenario = "Display temperature and backlight";
    await step("#reset", /^MAP /);
    const brightness = await filter();
    await step(fault(2, 0) + " MSG", /Check unit cooling/);
    assert.match(await filter(), /brightness\(55%\)/);
    await step("MSG " + fault(2, 1) + " MSG", /Display backlight failure/);
    assert.match(await filter(), /brightness\(25%\)/);
    await step("MSG " + fault(2, 1), /Unread MSG/);
    assert.match(await filter(), /brightness\(55%\)/);
    await step(restore, /^MAP /);
    assert.equal(await filter(), brightness);
    await step(fault(2, 3) + " MSG", /Low Battery - Unit Needs Service/);
    await step("MSG " + fault(2, 4), /^MAIN processor requires service/);
    assert(await p.isDisabled("#play"));
    await step("FPL CDI", /^MAIN processor requires service/);
    await step(restore, /^MAP /);
    assert(!(await p.isDisabled("#play")));
    scenario = "COM board fallback, reduced power and remote transfer switches";
    await step(
      "#reset " + fault(3, 0) + " #com",
      /COM 121800 120900 .*COM board 121.500/,
    );
    await step(
      fault(2, 2) + " #receiver r3 e MSG",
      /COM transmitter power has been reduced.*MIC TX .*COM reduced power/,
    );
    await step(
      "MSG #reset #receiver r17 e r2 e MSG",
      /COM remote transfer key is stuck/,
    );
    await step(
      "MSG #receiver r17 e e MSG",
      /COM 121800 120900 .*COM remote key released/,
    );
    await step("MSG #receiver r17 e e", /COM 120900 121800/);
    await step("#receiver r17 e r3 e MSG", /VLOC remote transfer key is stuck/);
    await step(
      "MSG #receiver r17 e r e MSG",
      /VLOC remote key released.*VLOC 113000 108400/,
    );
    await step("MSG #receiver r17 e r e", /VLOC 108400 113000/);
    scenario =
      "Land data loss leaves route and radios, terrain layers fail separately";
    await step("#reset " + fault(1, 0), /^MAP to KPWK .*NO MAP/);
    await step("MSG", /Basemap database integrity error/);
    await step("MSG " + restore, /^MAP (?!.*NO MAP)/);
    await step("u " + fault(1, 1), /^TERRAIN /, /OBSTACLES OFF/);
    await step("MSG", /Obstacle database integrity error/);
    await step("MSG " + fault(1, 2), /Airport terrain unavailable/);
    await step("MSG", /Airport terrain database integrity error/);
    await step("MSG " + fault(1, 4), /^TERRAIN /, /PROXIMITY/);
    await step(fault(1, 3), /Terrain failed/, /TERRAIN FAILED/);
    await step("MSG", /Terrain database integrity error/);
    await step("MSG " + restore, /^TERRAIN (?!.*failed)/i);
    scenario = "Traffic failure, recovery and separate ADS-B output status";
    await step("#reset #traffic", /^MAP /);
    await p.selectOption("#trafficSource", "sim");
    await step("#trafficApply", /^TRAFFIC .*ADS ON .* [1-9] targets/);
    await step(fault(0, 2), /targets No traffic alerts (?!.*\bTA\b)/);
    await step("r2 u4", /^ADSB .*STATUS NO ALERTING/);
    await step(
      restore + " " + fault(0, 3),
      /RECEIVER ADS ON .*OUTPUT TX FAILED/,
    );
    await snapshot("adsb-output");
    await step(restore + " " + fault(0, 4), /OUTPUT NO POSITION/);
    await step(restore + " " + fault(0, 7), /STATUS SERVICE REQD/);
    await step(
      "l2 #trafficAgain " + restore + " " + fault(0, 5),
      /^TRAFFIC .* [1-9] targets Relative altitude invalid (TRFC ?)+$/,
    );
    await step("MSG", /TCAD altitude data invalid/);
    await step("MSG " + fault(0, 1), /ADS FAIL .*0 targets/, /FAILED/);
    await step(restore, /ADS ON .* [1-9] targets/);
    await step(fault(0, 6), /ADS FAIL .*0 targets/);
    await step("MSG", /GDL 88 Traffic Failure/);
    scenario = "External OBS 10 degree threshold and sync";
    await step(
      "#reset #receiver r14 e " + "#courseRight ".repeat(9),
      /^MAP (?!.*Unread MSG)/,
    );
    await step("#courseRight MSG", /Set course to \d+°/);
    await step("MSG #courseSync", /^MAP (?!.*Unread MSG)/);
    scenario = "ARINC 429 timeout freezes the external input until recovery";
    await p.clock.pauseAt(
      new Date((await p.evaluate(() => Date.now())) + 2000),
    );
    const course = () => p.textContent("#courseSync");
    await step(fault(4, 0), /^MAP (?!.*Unread MSG)/);
    await p.clock.fastForward(5000);
    await step("#courseRight", /^MAP (?!.*Unread MSG)/);
    const before = await course();
    await p.clock.fastForward(1);
    await step(
      "#courseRight MSG",
      /Not receiving input data on 429 Channel #1/,
    );
    assert.equal(await course(), before);
    await step("MSG " + fault(4, 0) + " #courseLeft", /^MAP /);
    assert.notEqual(await course(), before);
    await step(fault(4, 1), /^MAP /);
    await p.clock.fastForward(5001);
    assert.match(await p.getAttribute("#needles", "aria-label"), /unavailable/);
    await step("MSG", /429 Channel #2/);
    scenario =
      "RS-232 port count and ten second timeouts, including reset cancellation";
    await step(
      "#reset #receiver r16 e r4 e " + (small ? "r5" : "r6"),
      small ? /RS-232 #4 OK/ : /RS-232 #5 OK/,
    );
    await step("e", /^MAP (?!.*Unread MSG)/);
    await p.clock.fastForward(10000);
    await step("", /^MAP (?!.*Unread MSG)/);
    await p.clock.fastForward(1);
    await step("MSG", small ? /232 Channel #4/ : /232 Channel #5/);
    await step(
      "#reset " + fault(4, 2) + " " + fault(4, 3) + " " + fault(4, 4),
      /^MAP /,
    );
    await p.clock.fastForward(10001);
    await step("MSG", /232 Channel #3/);
    await step("r", /232 Channel #2/);
    await step("r", /232 Channel #1/);
    await step(
      "#reset " + fault(4, 0) + " " + fault(4, 2) + " #reset",
      /^MAP /,
    );
    await p.clock.fastForward(11000);
    await step("MSG", /No new messages/);
    await p.clock.resume();
    scenario = "Crossfill rejection before local storage changes";
    const cross = small ? "r2 / r3 e" : "r2 / r4 e";
    const mailbox = () =>
      p.evaluate(() =>
        Object.keys(localStorage).filter((k) => k.startsWith("gns.cross.")),
      );
    for (const [i, msg] of [
      /crossfill is busy/,
      /version mismatch/,
      /data invalid/,
      /please re-transmit/,
    ].entries()) {
      await step("#reset " + fault(5, i) + " " + cross + " r4 e", msg);
      assert.deepEqual(await mailbox(), []);
    }
    await step("#reset " + cross + " r4 e MSG", /Data transfer is complete/);
    assert.equal((await mailbox()).length, 1);
    scenario = "Course reference warning on both setup layouts";
    await step(
      (small ? "#reset r2 u2 / r2 e" : "#reset r2 u2 / r e") + " u2 e MSG",
      /User Magnetic Variation is active/,
    );
    scenario =
      "KUGN ILS inbound prompts before the training pause and needle behavior";
    await p.selectOption("#rate", { label: "30×" });
    await step(
      "#reset PROC e u2 e e u e MSG MSG #play",
      /VTF .*VLOC \d+ 110700/,
    );
    for (let n = 0; n < 180 && !(await out()).includes("Unread MSG"); n++)
      await p.clock.fastForward(500);
    await step(
      "MSG",
      /Select appropriate frequency for approach.*Select VLOC on CDI for approach/,
    );
    assert.match(await p.textContent("#play"), /Pause/);
    await snapshot("ils-prompts");
    await step("MSG #play #vloc CDI", /Service LNAV/);
    const needle = () => p.getAttribute("#needles", "aria-label");
    assert.match(await needle(), /Vertical deviation/);
    await step(fault(3, 2) + " MSG", /G\/S is not responding/);
    assert.match(await needle(), /flagged/);
    assert.match(await p.textContent("#mode"), /LOC .*G\/S FLAG/);
    await step("MSG " + restore, /Service LNAV/);
    assert.match(await needle(), /Vertical deviation/);
    await step(fault(3, 3), /Service LNAV/);
    assert.match(await needle(), /indicator unavailable/);
    await step(restore + " " + fault(3, 1), /VLOC FAIL/);
    assert.match(await needle(), /flagged/);
    await step(restore, /Service LNAV/);
    assert.match(await needle(), /Vertical deviation/);
    scenario = "Remote NRST is independent of the bezel";
    await step("#reset #receiver r17 e r5 e MSG", /NRST key stuck/);
    await step("MSG #receiver r17 e r4 e MSG", /NRST key released/);
    await step("MSG #receiver r17 e r4 e", /^NRST /);
    scenario = "Card integrity fault, limited mode and recovery";
    await step("#reset .card1 #cardPower #badNav #cardPower", /^Welcome/);
    await p.clock.fastForward(4000);
    await step(
      "",
      /Database Confirmation Aviation database integrity error/,
      /Aviation database integrity error/,
    );
    await step(
      "e e",
      /^User waypoints only .*True North/,
      /All data referenced to True North/,
    );
    assert(await p.isDisabled("#play"));
    await step("FPL", /^User waypoints only/);
    await step(".card1 #cardPower #badNav #cardPower", /^Welcome/);
    await p.clock.fastForward(4000);
    await step("e e", /^SAT /);
    await p.clock.fastForward(4600);
    await step("", /^MAP /);
    assert(!(await p.isDisabled("#play")));
    scenario = "Count down to zero and expire a one-time scheduler entry";
    await step("#reset r2 u / r e r u e :000001 e l3 e", /Flight Timers Stop/);
    await step("#play", /Flight Timers Stop/);
    await p.clock.fastForward(500);
    await step("#play MSG", /Timer has expired/);
    await step("MSG", /Flight Timers Start/);
    await step(
      (small ? "#reset r2 / r4 e" : "#reset r2 / r3 e") + " :REVIEW e r :1 e e",
      /Scheduler MESSAGE REVIEW/,
    );
    await step("c #play", /^AUX|^PLANNING|^FPL/);
    for (let i = 0; i < 5; i++) await p.clock.fastForward(500);
    await step("#play MSG", /Scheduler message 1 .*REVIEW/);
    scenario = "GDL 88 fault accessible through both menus";
    await step("#reset #traffic", /^MAP /);
    await p.selectOption("#trafficSource", "sim");
    await step("#trafficApply #receiver r15 e r4 e", /ADS FAIL .*0 targets/);
    await step(fault(0, 6), /ADS ON .* [1-9] targets/);
    await step(
      "#receiver r15 e r4 e #receiver r15 e r4 e",
      /ADS ON .* [1-9] targets/,
    );
    scenario = "A new NavData cycle moved one fix and removed two others";
    await p.evaluate(() => {
      localStorage.setItem(
        "waypoint.routes.v1",
        JSON.stringify([
          ["KARR", "Q9ZZZ", "KUGN"],
          ["KMDW", "Z9ZZZ", "KORD"],
          ["KARR", "KORD"],
        ]),
      );
      localStorage.setItem(
        "gns.catalogPositions",
        JSON.stringify({ cycle: "2001-01-01", fixes: { KARR: [41, -87] } }),
      );
    });
    await p.reload();
    await p.waitForSelector(
      'article canvas:is([aria-label="Welcome"], [aria-label^="Database Confirmation"])',
    );
    await p.click("#reset");
    await step(
      (small ? "#small" : "#big") + " MSG",
      /FPL waypoint is locked .*Q9ZZZ/,
    );
    await step("r", /FPL waypoint moved .*KARR/);
    await step("MSG FPL u /", /CATALOG to KPWK .*LOCKD/);
    await step("#menu e MSG", /Cannot navigate locked FPL/);
    await step("MSG e c e", /Stored Flight Plan/, /LOCKD/);
    await snapshot("locked-fix");
    await step("r e :KPWK e", /Stored Flight Plan/);
    const saved = () =>
      p.evaluate(() => JSON.parse(localStorage.getItem("waypoint.routes.v1")));
    assert.deepEqual((await saved())[0], ["KARR", "KPWK", "KUGN"]);
    assert.deepEqual((await saved())[1], ["KMDW", "Z9ZZZ", "KORD"]);
    await step("/ #menu e", /^FPL to KARR/);
    await step(
      "#reset r2 / r e r u2",
      /Trip Planning FPL 2/,
      /FPL WAYPOINT LOCKED/,
    );
    assert.deepEqual(errors, []);
    await context.close();
    console.log(model + "W passed " + checks + " message checks");
  }
} finally {
  await browser.close();
}
