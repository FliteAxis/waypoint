import { chromium } from "playwright";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import {
  viewport,
  terrainRanges,
  lookAhead,
  prematureDescent,
  TerrainStore,
  tileName,
  allowsDetail,
  drawHeights,
} from "./public/terrain.mjs";

const root = "http://127.0.0.1:8430";
const index = await (await fetch(root + "/terrain/index.json")).json();
const airports = Object.entries(
  JSON.parse(readFileSync("public/nav.json")).points,
).filter(([, p]) => p[2] === "APT");
assert(index.base);
assert(index.details.n40w107);
assert.equal(tileName([39.2, -106.8]), "n40w107");
assert.equal(tileName([39, -106]), "n40w106");
assert.equal(allowsDetail([21.3, -158]), false);
const grid = new TerrainStore(index);
const originalFetch = globalThis.fetch;
globalThis.fetch = (path) => originalFetch(new URL(path, root));
try {
  const groups = new Map();
  for (const [id, p] of airports) {
    const x = Math.floor((p[1] + 180 + index.shift) / 2) % 180,
      y = Math.floor((84 - index.shift - p[0]) / 2);
    const key = y * 180 + x;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push([id, p]);
  }
  for (const [key, items] of groups) {
    grid.request(key);
    await Promise.all(grid.pending.values());
    for (const [id, p] of items) {
      const z = grid.sample(p[0], p[1]);
      assert.notEqual(z, null, id + " missing");
      assert(z > -1800 && z < 26000, id + " invalid height " + z);
    }
  }
  const aspen = [39.221878, -106.868233];
  // The airport sweep can evict this base tile. Check both products separately.
  const coarse = new TerrainStore({ ...index, details: {} });
  coarse.prepare(aspen, 10);
  await Promise.all(coarse.pending.values());
  assert.equal(coarse.sample(...aspen), 8110);
  assert.equal(coarse.source(aspen), "GMTED2010");
  grid.prepare(aspen, 10);
  await Promise.all(grid.pending.values());
  assert.equal(grid.source(aspen), "3DEP");

  // Direct comparison with the installed data, even after a USGS refresh.
  const detail = gunzipSync(readFileSync("terrain/n40w107.gz"));
  const reference = detail.readInt16LE((933 * 1200 + 158) * 2);
  assert(Math.abs(reference - 7838) < 160);
  assert.equal(grid.sample(...aspen), reference);
  grid.refresh({ ...index, details: {} });
  assert.equal(grid.source(aspen), "GMTED2010");
  assert.equal(grid.sample(...aspen), 8110);
  assert.equal(grid.failed.size, 0);
  console.log(
    airports.length,
    "airport locations on",
    groups.size,
    "local GMTED grids, plus 3DEP at Aspen",
  );
} finally {
  globalThis.fetch = originalFetch;
}
for (const angle of [0, 90, 180, 245, 359]) {
  const view = viewport([48, 179.97], angle, 25, true, 130, 440);
  for (const [x, y] of [
    [20, 100],
    [-120, 180],
    [130, -2],
  ]) {
    const p = view.project(view.point(x, y));
    assert(Math.hypot(p[0] - view.center - x, p[1] - view.y + y) < 1e-7);
  }
  assert.equal(view.visible(view.center, view.y + 1), false);
  assert.equal(view.visible(view.center, view.y - 50), true);
}
const mock = {
  createImageData: (w, h) => ({ data: new Uint8Array(w * h * 4) }),
  putImageData(img) {
    this.frame = img.data;
  },
};
for (const [height, red, green] of [
  [900, 238, 37],
  [899, 255, 235],
  [0, 255, 235],
  [-1, 0, 0],
  [null, 65, 65],
]) {
  drawHeights(
    mock,
    { sample: () => height },
    viewport([40, -105], 17, 10, false, 130, 440),
    1000,
  );
  assert.equal(mock.frame[0], red);
  assert.equal(mock.frame[1], green);
}
const sample = {
  mode: "terminal",
  grid: { sample: () => 0 },
  advance: (p, t, d) => [d, 0],
  vector: (p, d) => [d[0], 0],
  pos: [0, 0],
  track: 0,
  speed: 120,
  vs: 0,
  altitude: 1800,
};
assert.equal(lookAhead(sample), null);
for (const [mode, level, descending] of [
  ["enroute", 700, 500],
  ["terminal", 350, 300],
  ["approach", 150, 100],
  ["departure", 100, 100],
]) {
  for (const [vs, minimum] of [
    [0, level],
    [-60, descending],
  ]) {
    // At 60 seconds this descent has lost exactly 60 feet.
    assert.equal(
      lookAhead({ ...sample, mode, vs, altitude: minimum - vs }),
      null,
    );
    assert.equal(
      lookAhead({ ...sample, mode, vs, altitude: minimum - vs - 1 }).type,
      "TERRAIN",
    );
  }
}
const edge = lookAhead({
  ...sample,
  advance: ([x, y], track, d) => [
    x + Math.cos((track * Math.PI) / 180) * d,
    y + Math.sin((track * Math.PI) / 180) * d,
  ],
  grid: { sample: (x, y) => (x > 0.6 && y > 0.07 ? 1750 : 0) },
});
assert.equal(edge.type, "TERRAIN");
assert.equal(edge.location[1], 0.08);
const palmdale = JSON.parse(
  readFileSync("public/procedures.json"),
).airports.KPMD.find((p) => p.name === "S25");
assert.equal(palmdale.final.at(-1).id, "EKOTY");
assert(
  palmdale.threshold &&
    Math.abs(palmdale.threshold[1] - palmdale.final.at(-1).lon) > 0.001,
);
const runwayAlert = (nm, altitude) =>
  lookAhead({
    ...sample,
    mode: "approach",
    altitude,
    runway: nm == null ? null : [nm, 0],
    obstacles: () => [[0.1, 0, 200, 250]],
  });
for (const [nm, alt, suppressed] of [
  [0.5, 199, true],
  [0.5, 200, false],
  [0.51, 199, false],
  [1, 124, true],
  [1, 125, false],
  [1.01, 124, false],
  [null, 105, false],
])
  assert.equal(runwayAlert(nm, alt) == null, suppressed);
assert(!prematureDescent(0.5, 0));
assert(!prematureDescent(1, 100));
assert(!prematureDescent(5, 350));
assert(prematureDescent(5, 349));
assert(!prematureDescent(15.1, 250));
const lowFinal = { ...sample, altitude: 300, mode: "approach", runway: [5, 0] };
assert.equal(lookAhead(lowFinal), null);
assert.equal(
  lookAhead({ ...lowFinal, inbound: true }).caption,
  "TOO LOW - TERRAIN",
);
assert.equal(
  lookAhead({ ...sample, grid: { sample: (x) => (x >= 1.6 ? 1700 : 0) } })
    .warning,
  false,
);
assert.equal(
  lookAhead({ ...sample, grid: { sample: (x) => (x >= 0.7 ? 1700 : 0) } })
    .warning,
  true,
);
assert.equal(
  lookAhead({ ...sample, obstacles: () => [[0.3, 0, 1500, 1750]] }).type,
  "OBSTACLE",
);
assert.equal(
  lookAhead({ ...sample, obstacles: () => [[0.3, 0, 199, 1750]] }),
  null,
);
assert.equal(lookAhead({ ...sample, grid: { sample: () => null } }), null);
assert.equal(
  lookAhead({ ...sample, altitude: 100, mode: "approach", runway: [0.4, 0] }),
  null,
);
assert.equal(
  (await fetch(root + "/terrain/detail/n40w107", { method: "POST" })).status,
  403,
);
assert.equal((await fetch(root + "/terrain/base/12600")).status, 404);
assert.equal((await fetch(root + "/terrain/gmted2010.sqlite3")).status, 404);
assert.equal(
  (
    await fetch(root + "/terrain/detail/n40w107", {
      method: "POST",
      headers: { Origin: root, "X-Trainer-Action": "install-terrain" },
    })
  ).status,
  200,
);
const b = await chromium.launch({ channel: "chrome" });
try {
  for (const model of [430, 530]) {
    const p = await b.newPage({ viewport: { width: 1390, height: 1130 } });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("response", (r) => {
      if (r.status() >= 400) errors.push(r.url());
    });
    await p.clock.install();
    await p.goto(root);
    const lcd = p.locator("article canvas");
    const label = () => lcd.getAttribute("aria-label");
    const wait = async (re) => {
      for (let n = 0; n < 100; n++) {
        if (re.test(await label())) return;
        await p.clock.fastForward(50);
        await p.waitForTimeout(15);
      }
      assert.match(await label(), re);
    };
    const click = (id) => p.click("#" + id);
    const key = (s) => p.keyboard.press(s);
    const shot = async (name) => {
      if (!process.env.CAPTURE) return;
      await p.mouse.move(5, 5);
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
    await p.waitForSelector(
      'article canvas:is([aria-label="Welcome"], [aria-label^="Database Confirmation"])',
    );
    await click("reset");
    await wait(/KPWK/);
    await click(model === 430 ? "small" : "big");
    await click("flight");
    await click("aspen");
    await p.click("#setup button");
    await wait(/Ready 3DEP 10 NM 360° TRK 335°/);
    await p.waitForLoadState("networkidle");
    await p.clock.fastForward(150);
    await shot("aspen");
    const colors = await lcd.evaluate((canvas) => {
      const a = canvas.getContext("2d").getImageData(170, 30, 446, 265).data;
      let red = 0,
        yellow = 0;
      for (let i = 0; i < a.length; i += 4) {
        if (a[i] === 238 && a[i + 1] === 37) red++;
        if (a[i] === 255 && a[i + 1] === 235) yellow++;
      }
      return [red, yellow];
    });
    assert(
      colors.every((x) => x > 160),
      JSON.stringify(colors),
    );
    await click("menu");
    await key("ArrowUp");
    await wait(/View 120/);
    await shot("terrain-menu");
    await click("enter");
    await wait(/120° TRK 335°/);
    await click("clear");
    await wait(/Aviation On/);
    await click("clear");
    await wait(/Aviation Off/);
    await click("flight");
    await p.fill('[name="track"]', "165");
    await p.click("#setup button");
    await key("ArrowUp");
    await wait(/120° TRK 165°/);
    await shot("sector");
    for (let i = 0; i < 4; i++) await click("in");
    for (const nm of terrainRanges) {
      await wait(new RegExp(" " + nm + " NM 120"));
      await click("out");
    }
    await wait(/100 NM 120/);
    await click("menu");
    await key("ArrowUp");
    await click("enter");
    await wait(/360° TRK/);
    await click("data");
    assert.match(await p.textContent("#terrainDetail"), /3DEP/);
    assert((await p.locator("#terrainArea option").count()) >= 9);
    await key("Escape");
    for (const station of ["PANC", "PHNL", "KSEA"]) {
      await click("flight");
      await p.fill('[name="start"]', station);
      await p.click("#setup button");
      await key("ArrowUp");
      await wait(/Ready (GMTED2010|3DEP)/);
      assert(!errors.length, errors.join());
    }
    for (const ack of ["clear", "enter"]) {
      await click("flight");
      await click("aspen");
      await p.fill('[name="altitude"]', "8100");
      await p.fill('[name="track"]', "120");
      await p.click("#setup button");
      await wait(/Ready 3DEP/);
      await key("ArrowDown");
      await click("play");
      for (let n = 0; n < 12 && !/Alert TERRAIN AHEAD/.test(await label()); n++)
        await p.clock.fastForward(500);
      await wait(/Alert TERRAIN AHEAD/);
      await click("play");
      await shot("terrain-alert");
      await click(ack);
      await wait(ack === "clear" ? /^MAP / : /^TERRAIN /);
      assert.doesNotMatch(await label(), /Alert TERRAIN AHEAD/);
      if (ack === "clear") {
        // Acknowledging the popup leaves the hazard annunciation on the
        // paused map. Injecting an unrelated COM fault must not erase it.
        assert.match(await lcd.textContent(), /TERRAIN/);
        for (let pass = 0; pass < 2; pass++) {
          await click("receiver");
          for (const k of [
            ...Array(16).fill("ArrowRight"),
            "Enter",
            "ArrowRight",
            "ArrowRight",
            "Enter",
            "ArrowRight",
            "ArrowRight",
            "Enter",
          ])
            await key(k);
          assert.match(await lcd.textContent(), /TERRAIN/);
          assert.doesNotMatch(await label(), /Alert TERRAIN AHEAD/);
          assert.equal(
            (await label()).includes("COM reduced power"),
            pass === 0,
          );
        }
      }
    }
    await click("menu");
    await click("enter");
    await key("ArrowDown");
    await click("play");
    for (let n = 0; n < 12; n++) await p.clock.fastForward(500);
    assert.doesNotMatch(await label(), /Alert/);
    await click("play");
    await key("ArrowUp");
    await wait(/Ready 3DEP/);
    assert.deepEqual(errors, []);
    await p.close();
    console.log(
      model +
        "W passed terrain pages, range, sector, both acknowledgements and inhibit",
    );
  }
} finally {
  await b.close();
}
