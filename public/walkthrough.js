// File mode can link directly to the repository. The trainer only serves its public assets.
if (location.protocol !== "file:") {
  document.querySelectorAll("[data-local]").forEach((link) => link.remove());
  document.querySelector("a.primary").href = "./";
}
const $ = (id) => document.getElementById(id);
const guides = JSON.parse($("matrix").textContent);
const storage = "gns-review-k-v1";
let results = {},
  list = [],
  current = 0;
const warning = () => {
  $("status").textContent =
    "Storage is unavailable. Export to keep a copy before closing.";
};
try {
  const data = JSON.parse(localStorage.getItem(storage) || "{}");
  if (data && typeof data === "object" && !Array.isArray(data)) results = data;
} catch {
  warning();
}
const key = () => $("model").value + "-" + list[current].pdf;
const result = (k) => results[k]?.state || "Unchecked";
const guide = () => guides[$("model").selectedIndex];
const displayPage = (p) =>
  p.pdf <= 10 ? "Front " + p.pdf : "Page " + (p.pdf - 10);
function counts() {
  const pages = guide();
  const total = pages.length;
  const done = pages.filter(
    (p) => result($("model").value + "-" + p.pdf) !== "Unchecked",
  ).length;
  const issues = pages.filter(
    (p) => result($("model").value + "-" + p.pdf) === "Mismatch",
  ).length;
  $("count").textContent = done + " of " + total + " pages reviewed or skipped";
  $("issues").textContent = issues + " flagged on the " + $("model").value;
  $("meter").max = total;
  $("meter").value = done;
}
function display() {
  counts();
  const p = list[current];
  $("prev").disabled = current === 0;
  $("next").disabled = current >= list.length - 1;
  $("page").disabled = !p;
  for (const id of ["source", "review"]) $(id).hidden = !p;
  $("position").textContent = p ? current + 1 + " / " + list.length : "";
  $("page").selectedIndex = current;
  $("heading").textContent = p ? p.name : "No pages in this filter";
  $("action").textContent = p ? p.prompt : "Try another chapter or filter.";
  $("folio").textContent = p
    ? $("model").value + "  /  " + displayPage(p) + "  /  PDF " + p.pdf
    : "";
  $("tag").textContent = p?.partial
    ? "Test-linked · Partial"
    : p?.evidence || "";
  $("hint").textContent = "";
  if (!p) return;
  const url =
    "https://static.garmin.com/pumac/190-0035" +
    (6 + $("model").selectedIndex) +
    "-00_K.pdf#page=" +
    p.pdf;
  $("source").href = url;
  $("source").textContent =
    "Open " + displayPage(p).toLowerCase() + " in Garmin guide ↗";
  $("hint").textContent =
    (p.range
      ? (p.range.includes("–") ? "Topic pages " : "Topic page ") +
        p.range +
        " · "
      : "") +
    (p.test
      ? "Automated checks in " + p.test
      : {
          Partial: "Some steps differ or need verification.",
          Gap: "This capability is missing.",
          Reference: "Reference material.",
        }[p.evidence]);
  $("note").value = results[key()]?.note || "";
  for (const b of $("record").children)
    b.setAttribute("aria-pressed", String(result(key()) === b.value));
}
function filter() {
  const filter = $("filter").value;
  list = guide().filter(
    (p) =>
      (!$("chapter").selectedIndex || p.name === $("chapter").value) &&
      (filter === "All pages" ||
        p.evidence === filter ||
        (filter === "Partial" && p.partial) ||
        filter === result($("model").value + "-" + p.pdf)),
  );
  $("page").replaceChildren(
    ...list.map((p) => new Option(displayPage(p), p.pdf)),
  );
  current = 0;
  display();
}
function model() {
  $("chapter").replaceChildren(
    new Option("All chapters"),
    ...Array.from(
      new Set(guide().map((p) => p.name)),
      (name) => new Option(name),
    ),
  );
  $("filter").selectedIndex = 0;
  filter();
  if ($("chapter").selectedIndex === 0 && $("filter").selectedIndex === 0) {
    current = 10;
    display();
  }
}
function save(state) {
  const k = key();
  results[k] = { state, note: $("note").value };
  if (state === "Unchecked" && !results[k].note) delete results[k];
  try {
    localStorage.setItem(storage, JSON.stringify(results));
  } catch {
    warning();
  }
  counts();
}
$("note").oninput = () => save(result(key()));
for (const b of $("record").children)
  b.onclick = () => {
    save(b.value);
    display();
  };
$("prev").onclick = () => {
  current--;
  display();
};
$("next").onclick = () => {
  current++;
  display();
};
$("page").onchange = () => {
  current = $("page").selectedIndex;
  display();
};
$("chapter").onchange = $("filter").onchange = filter;
$("model").onchange = model;
$("export").onclick = () => {
  const a = document.createElement("a");
  const data = Object.entries(results).map(([key, record]) => {
    const [model, pdf] = key.split("-");
    return {
      model,
      pdf: Number(pdf),
      printedPage: pdf > 10 ? pdf - 10 : null,
      ...record,
    };
  });
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify({ revision: "K", results: data }, null, 2)], {
      type: "application/json",
    }),
  );
  a.download = "gns-walkthrough.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
model();
