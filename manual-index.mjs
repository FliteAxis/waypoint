import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

// Each guide has ten preliminary pages before printed page 1.
// Catch broken links, page omissions, overlaps and stale coverage totals.
const front = [
  "Cover and guide revision",
  "Foreword and notices",
  "Warnings and operating limits",
  "Cautions and notes",
  "Accessories and packing list",
  "Warranty",
  "Contents",
  "Contents",
  "Contents",
  "Blank divider",
];
function validateWalkthrough() {
  const guides = [];
  const rows = readFileSync(
    new URL("./MANUAL.md", import.meta.url),
    "utf8",
  ).split("\n");
  for (const [column, model, total] of [
    [0, 430, 220],
    [1, 530, 238],
  ]) {
    const pages = new Set();
    const topics = front.map((prompt, i) => ({
      pdf: i + 1,
      prompt,
      name: "Front matter",
      evidence: "Reference",
    }));
    let name;
    const counts = { Test: 0, Partial: 0, Gap: 0, Reference: 10 };
    for (const row of rows) {
      if (row.startsWith("## ")) name = row.slice(3);
      if (!/^\| (?:\[\d|—)/.test(row)) continue;
      const cells = row
        .split("|")
        .slice(1)
        .map((cell) => cell.trim());
      if (cells[column] === "—") continue;
      const range = cells[column].match(
        /^\[(\d+)(?:–(\d+))?\]\(https:\/\/static\.garmin\.com\/pumac\/190-0035([67])-00_K\.pdf#page=(\d+)\)$/,
      );
      assert.ok(range, row);
      const first = Number(range[1]),
        last = Number(range[2] || range[1]);
      assert.equal(Number(range[3]), 6 + column, row);
      assert.equal(Number(range[4]), first + 10, row);
      assert.ok(first >= 1 && last >= first && last <= total - 10, row);
      const link = cells[2].match(/^\[\w+\]\(([\w-]+\.mjs)\)$/);
      if (link) assert.ok(existsSync(new URL(link[1], import.meta.url)), row);
      const partial = cells[2].startsWith("[Partial](");
      const status = link ? "Test" : cells[2];
      assert.ok(Object.hasOwn(counts, status), row);
      for (let n = first; n <= last; n++) {
        assert.ok(!pages.has(n), "Repeated page in " + row);
        pages.add(n);
        topics.push({
          pdf: n + 10,
          name,
          prompt: cells[3],
          range: range[1] + (range[2] ? "–" + range[2] : ""),
          evidence: link ? "Test-linked" : status,
          test: link?.[1],
          partial: partial || undefined,
        });
        counts[status]++;
        if (partial) counts.Partial++;
      }
    }
    guides.push(topics.sort((a, b) => a.pdf - b.pdf));
    assert.equal(pages.size, total - 10, model + "W manual page count");
    assert.ok(
      rows.includes(
        "| " +
          [model + "W", ...Object.values(counts), total].join(" | ") +
          " |",
      ),
      model + "W totals changed",
    );
  }
  return guides;
}
const guides = validateWalkthrough();
const file = new URL("./public/walkthrough.html", import.meta.url);
const original = readFileSync(file, "utf8");
const tag =
  /(<script type="application\/json" id="matrix">)[\s\S]*?(<\/script>)/;
assert.match(original, tag);
const data = JSON.stringify(guides).replaceAll("<", "\\u003c");
const updated = original.replace(
  tag,
  (_, head, tail) => head + "\n      " + data + "\n    " + tail,
);
if (process.argv.includes("--write")) writeFileSync(file, updated);
else
  assert.ok(
    updated === original,
    "Walkthrough changed. Run npm run walkthrough to update the offline checklist.",
  );
