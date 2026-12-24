// Native LCD coordinates, independent of bezel size and browser zoom.
export const fplChoices = [
  ["CUM", "Cumltv Dist."],
  ["DIS", "Leg Distance"],
  ["DTK", "Desired Track"],
  ["ETA", "Est Time Arvl"],
  ["ETE", "Est Time Enrte"],
];
export function direction(lcd, x, y, width, ink, direct = false) {
  const point = lcd.compact ? 5 : 6;
  lcd.rect(x, y - 1, width - point, 3, ink);
  if (direct) {
    const left = x + 3;
    lcd.rect(left, y - 5, 2, 11, ink);
    for (const sign of [1, -1]) {
      lcd.rect(left, sign * 5 + y, 6, 1, ink);
      lcd.rect(left + 5, sign * 4 + y, 2, 1, ink);
    }
    lcd.rect(left + 7, y - 3, 2, 7, ink);
  }
  for (let i = 0; i < point; i++)
    lcd.rect(x + width - 1 - i, y - i, 1, 2 * i + 1, ink);
}
// Draw the active-leg glyph directly on the receiver grid. Mirror the
// path about the course line to distinguish left and right maneuvers.
export function legSymbol(lcd, x, y, ink, kind, turn) {
  if (kind === "VTF") {
    ["V", "T", "F"].forEach((ch, i) =>
      lcd.label(ch, x - 8 + i * 8, y - 3 + 3 * i, 8, ink, "center", 8),
    );
    return;
  }
  const sign = turn === "R" ? 1 : -1;
  function stroke(points) {
    for (let i = 1; i < points.length; i++) {
      const [a, b] = points[i - 1],
        [c, d] = points[i];
      const n = Math.max(Math.abs(c - a), Math.abs(d - b), 1);
      for (let j = 0; j <= n; j++)
        lcd.rect(
          x + Math.round(a + ((c - a) * j) / n),
          y + sign * Math.round(b + ((d - b) * j) / n),
          2,
          2,
          ink,
        );
    }
  }
  if (kind === "Arc") {
    stroke([
      [-9, 2],
      [-8, -1],
      [-5, -4],
      [-3, -5],
      [1, -5],
      [4, -4],
      [7, -1],
      [8, 3],
    ]);
    stroke([
      [5, 1],
      [8, 4],
      [11, 1],
    ]);
  } else {
    stroke([
      [-13, -5],
      [12, -5],
    ]);
    if (kind === "Procedure") {
      stroke([
        [-1, -5],
        [6, 4],
        [9, 5],
        [12, 4],
        [13, 2],
        [13, 0],
        [9, -5],
      ]);
      lcd.frame(x - 10, y - 5 * sign - 1, 4, 4, ink, "#000");
    } else {
      stroke([
        [-8, -5],
        [-11, -2],
        [-11, 2],
        [-8, 5],
        [7, 5],
        [10, 2],
        [10, -2],
        [7, -5],
      ]);
      lcd.frame(x + 6, y - 5 * sign - 1, 4, 4, ink, "#000");
    }
  }
}
function legMark(lcd, x, y, dy, active, color) {
  // A short arrow indicates direct navigation, a bracket connects two fixes.
  if (!active.direct) {
    const head = y - dy;
    lcd.rect(x, head, 2, dy + 1, color);
    if (!active.above) lcd.rect(x + 1, head - 1, 5, 2, color);
  }
  lcd.rect(x, y - 1, 4, 3, color);
  for (let i = 0; i < 4; i++) lcd.rect(x + 6 - i, y - i, 1, 2 * i + 1, color);
}
export function scroll(lcd, x, y, h, n, total, start, color) {
  if (total <= n) return;
  const thumb = Math.max(5, Math.floor(((h - 10) * n) / total));
  const top = y + 5 + Math.round(((h - 10 - thumb) * start) / (total - n));
  lcd.rect(x + 1, y + 4, 1, h - 8, "#14356a");
  lcd.rect(x, top, 3, thumb, color);
  for (const s of [1, -1])
    for (let i = 0; i < 3; i++)
      lcd.rect(
        x + 1 - i,
        (s === 1 ? y : y + h - 1) + s * i,
        i * 2 + 1,
        1,
        color,
      );
}
function blanks(lcd, x, y, count, step, ink) {
  for (let i = 0; i < count; i++) lcd.rect(x + i * step, y, step - 1, 1, ink);
}
export function units(lcd, u, x, y, color) {
  const s = u.toLowerCase();
  lcd.label(s[0], x, y - 3, 6, color, "left", 5);
  lcd.label(s[1] || "", x, y + 3, 6, color, "left", 5);
}
export function flightPlan(
  lcd,
  ink,
  {
    rows,
    comment,
    directHeader = false,
    cursor,
    sel,
    highlight,
    cols,
    focus,
    unit,
    reference,
    field,
    roleTag = () => "",
    number = 0,
    edit,
  },
) {
  const { black, white, green, cyan, blue, pink } = ink;
  const small = lcd.compact,
    x = small ? 56 : 66,
    w = lcd.w - x,
    B = small ? 117 : 220;
  const left = x + 3,
    top = small ? 40 : 48,
    n = small ? 4 : 6,
    step = small ? 18 : 28;
  const height = small ? 11 : 14,
    row0 = small ? 51 : 62;
  const idX = x + 13,
    stamp = small ? 60 : 84;
  lcd.rect(x, 0, w, B, blue);
  lcd.label(
    number ? "FLIGHT PLAN" : "ACTIVE FLIGHT PLAN",
    x + w / 2,
    4.5,
    7,
    white,
    "center",
    w - 4,
    {
      fixed: true,
    },
  );
  lcd.frame(
    stamp,
    small ? 11 : 12,
    small ? 24 : 27,
    small ? 16 : 21,
    cyan,
    black,
  );
  lcd.label(
    String(number).padStart(2, "0"),
    stamp + (small ? 12 : 13),
    small ? 19 : 22,
    small ? 10 : 12,
    green,
    "center",
  );
  const commentX = stamp + (small ? 27 : 30);
  lcd.frame(
    commentX,
    small ? 11 : 12,
    lcd.w - commentX - (small ? 4 : 18),
    small ? 16 : 21,
    cyan,
    black,
  );
  const commentWidth = lcd.w - commentX - (small ? 11 : 23);
  const onComment = cursor && sel === -1 && highlight;
  const commentY = small ? 19 : 22;
  if (onComment)
    lcd.rect(
      commentX + 2,
      commentY - (small ? 6 : 7),
      commentWidth,
      small ? 12 : 14,
      green,
    );
  if (directHeader) direction(lcd, commentX + 3, commentY, 20, pink, true);
  lcd.label(
    comment,
    commentX + (directHeader ? 26 : 3),
    commentY,
    small ? 10 : 12,
    onComment ? black : green,
    "left",
    commentWidth - (directHeader ? 23 : 0),
  );
  if (onComment && edit)
    lcd.rect(
      commentX + 3 + (Math.min(edit.caret, 17) * commentWidth) / 18,
      commentY + (small ? 5 : 6),
      6,
      1,
      black,
    );
  const headY = small ? 35 : 42;
  lcd.label("WAYPOINT", x + (small ? 6 : 14), headY, 7, cyan);
  const centers = small ? [155, 210] : [177, 232, 291];
  cols.forEach((name, k) => {
    const hi = field === k && highlight;
    if (hi) lcd.rect(centers[k] - 13, headY - 5, 26, 10, cyan);
    lcd.label(name, centers[k], headY, 7, hi ? black : cyan, "center", 24, {
      fixed: true,
    });
  });
  lcd.frame(left, top, w - 6, B - top - 2, cyan, black);
  const start = Math.max(
    0,
    Math.min(rows.length - n, cursor ? sel - n + 2 : focus - 1),
  );
  const actual = rows.slice(start, start + n);
  // Unused lines are display strokes only. Keep them out of the route and
  // scroll calculations so there is still just one insertion position.
  while (actual.length < n) actual.push({ blank: true });
  const active = actual.findIndex((r) => r.active);
  if (active >= 0) {
    const r = actual[active];
    legMark(
      lcd,
      x + 5,
      row0 + step * active,
      !active ? row0 - top - 1 : step,
      { direct: r.direct, above: active === 0 },
      pink,
    );
  }
  actual.forEach((r, i) => {
    const y = row0 + i * step,
      hi = cursor && sel === start + i && highlight;
    const chip = (ink, length) => {
      if (hi)
        lcd.rect(
          idX - 1,
          y - Math.ceil(height / 2) - 1,
          length,
          height + 3,
          ink,
        );
      return hi ? black : ink;
    };
    if (r.label && !r.blank) {
      const col = chip(cyan, w - 21);
      lcd.label(
        r.display || r.label,
        idX,
        y,
        small ? 10 : 12,
        col,
        "left",
        w - 25,
      );
      return;
    }
    const idInk = chip(green, small ? 46 : 52);
    if (r.draft) {
      const step = small ? 9 : 10;
      for (let j = 0; j < 5; j++) {
        const xx = idX + j * step;
        if (r.draft.value[j])
          lcd.label(r.draft.value[j], xx, y, height, idInk, "left", step);
        else blanks(lcd, xx, y + Math.floor(height / 2), 1, step, idInk);
        if (j === Math.min(4, r.draft.caret))
          lcd.rect(xx, y + Math.floor(height / 2) + 1, step - 1, 1, idInk);
      }
    } else if (r.blank)
      blanks(lcd, idX, y + Math.floor(height / 2), 5, small ? 9 : 10, idInk);
    else {
      lcd.label(
        r.holdLeg ? "hold" : r.id,
        idX,
        y,
        height,
        idInk,
        "left",
        small ? 44 : 52,
        {
          fixed: true,
          step: small ? 9 : 10,
        },
      );
      const tag = roleTag(r);
      if (tag)
        lcd.label(
          tag,
          idX + (small ? 46 : 54),
          y + 3,
          7,
          pink,
          "left",
          small ? 22 : 23,
        );
    }
    cols.forEach((key, k) => {
      const end = centers[k] + (small ? 19 : 17);
      const v = r[key];
      const valid = v != null && v !== "" && !String(v).includes("---");
      if (key === "DTK") {
        const value = String(v || "").slice(0, 3);
        if (valid)
          lcd.label(value, end - 7, y, height, green, "right", 34, {
            fixed: true,
            step: small ? 9 : 10,
          });
        else
          blanks(
            lcd,
            end - 7 - 3 * (small ? 9 : 10),
            y + Math.floor(height / 2),
            3,
            small ? 9 : 10,
            green,
          );
        lcd.label("°", end - 7, y - 3, 9, green);
        lcd.label(reference, end - 7, y + 4, 6, green, "left", 6);
      } else if (key === "DIS" || key === "CUM") {
        if (valid)
          lcd.label(v, end - 2, y, height, green, "right", small ? 39 : 42);
        else
          blanks(
            lcd,
            end - 2 - 4 * (small ? 8 : 9),
            y + Math.floor(height / 2),
            4,
            small ? 8 : 9,
            green,
          );
        units(lcd, unit, end - 1, y, green);
      } else if (valid)
        lcd.label(v, centers[k], y, height, green, "center", small ? 48 : 50);
      else
        blanks(lcd, centers[k] - 20, y + Math.floor(height / 2), 5, 8, green);
    });
  });
  scroll(lcd, lcd.w - 4, top + 3, B - top - 8, n, rows.length, start, cyan);
}
export function catalogDisplay(
  lcd,
  ink,
  labels,
  sel,
  cursor,
  highlight,
  capacity,
) {
  const { white, green, cyan, blue, black } = ink;
  const small = lcd.compact,
    x = small ? 56 : 66,
    w = lcd.w - x,
    B = small ? 117 : 220;
  const n = small ? 4 : 8,
    top = small ? 38 : 49;
  lcd.rect(x, 0, w, B, blue);
  lcd.label("FLIGHT PLAN CATALOG", x + w / 2, 5, 7, white, "center", w - 4, {
    fixed: true,
  });
  for (const [i, value] of [
    labels.length,
    Math.max(0, capacity - labels.length),
  ].entries()) {
    const xx = x + w * (i ? 0.74 : 0.26);
    lcd.label(i ? "EMPTY" : "USED", xx - 16, small ? 19 : 23, 7, cyan, "right");
    lcd.frame(xx - 12, small ? 11 : 14, 36, small ? 15 : 20, cyan, black);
    lcd.label(value, xx + 6, small ? 19 : 24, small ? 10 : 12, green, "center");
  }
  lcd.label("FPL", x + 7, top - 5, 7, cyan);
  lcd.label("COMMENT", x + 33, top - 5, 7, cyan);
  lcd.frame(x + 3, top, w - 6, B - top - 2, cyan, black);
  if (!labels.length)
    lcd.label(
      "No Stored Flight Plans",
      x + w / 2,
      top + 15,
      small ? 9 : 11,
      green,
      "center",
      w - 15,
    );
  const start = Math.max(0, Math.min(labels.length - n, sel - n + 2)),
    step = Math.floor((B - top - 4) / n);
  labels.slice(start, start + n).forEach(({ number, name }, i) => {
    const y = top + 2 + step * (i + 0.5),
      hi = cursor && highlight && sel === start + i;
    if (hi) lcd.rect(x + 7, y - 7, w - 16, 15, green);
    lcd.label(number, x + 26, y, small ? 10 : 12, hi ? black : green, "right");
    lcd.label(
      name,
      x + 33,
      y,
      small ? 10 : 12,
      hi ? black : green,
      "left",
      w - 45,
    );
  });
  scroll(lcd, lcd.w - 4, top + 2, B - top - 8, n, labels.length, start, cyan);
}
export function fplPrompt(lcd, ink, details) {
  const { white, green, blue, cyan, black, pink } = ink;
  const small = lcd.compact,
    L = small ? 56 : 66,
    B = small ? 117 : 220,
    center = Math.floor((lcd.w + L) / 2);
  const leg = !!details.to,
    w = leg ? (small ? 175 : 194) : small ? 135 : 162,
    h = leg ? 82 : 62;
  const x = center - w / 2,
    y = Math.floor((B - h) / 2);
  lcd.dim(L * lcd.k, B * lcd.sy);
  bevel(lcd, x, y, w, h, blue);
  lcd.label(
    details.title.toUpperCase(),
    center,
    y + 9,
    7,
    leg ? white : cyan,
    "center",
    w - 16,
  );
  if (leg) {
    lcd.frame(x + 6, y + 15, w - 12, 43, cyan, black);
    lcd.label("Fly Leg", center, y + 25, 11, green, "center");
    lcd.label(
      details.from,
      center - 19,
      y + 46,
      small ? 11 : 14,
      green,
      "right",
      w / 2 - 30,
    );
    direction(lcd, center - 10, y + 46, 19, pink, !details.from);
    lcd.label(
      details.to,
      center + 18,
      y + 46,
      small ? 11 : 14,
      green,
      "left",
      w / 2 - 31,
    );
    lcd.rect(x + w - 76, y + 61, 66, 15, white);
    lcd.label("Activate?", x + w - 43, y + 68, 11, blue, "center", 64, {
      bold: true,
    });
  } else {
    lcd.rect(x + 6, y + 15, w - 12, 1, black);
    lcd.label(
      details.message,
      center,
      y + 29,
      small ? 10 : 11,
      white,
      "center",
      w - 13,
      { bold: true },
    );
    lcd.rect(x + 6, y + 40, w - 12, 1, black);
    for (const [i, s] of ["Yes?", "or", "No?"].entries()) {
      const hi = i === details.choice * 2,
        xx = center + (i - 1) * 34;
      if (hi) lcd.rect(xx - 16, y + 43, 32, 14, white);
      lcd.label(s, xx, y + 50, 10, hi ? blue : white, "center", 31, {
        bold: true,
      });
    }
  }
}
function bevel(lcd, x, y, w, h, blue) {
  lcd.rect(x - 1, y - 1, w + 2, h + 2, "#000");
  lcd.frame(x, y, w, h, "#eafaff", blue);
  for (let i = 1; i < 4; i++) {
    lcd.rect(x + i, y + i, w - 2 * i, 1, "#6899cf");
    lcd.rect(x + i, y + i, 1, h - 2 * i, "#81b0de");
    lcd.rect(x + i, y + h - i - 1, w - 2 * i, 1, "#192f64");
    lcd.rect(x + w - i - 1, y + i, 1, h - 2 * i, "#223870");
  }
}
export function menuWindow(
  lcd,
  ink,
  title,
  items,
  index,
  { maxRows, offset = 0, right, dim = true, minWidth, minTop = 0 } = {},
) {
  const { white, black, cyan, blue } = ink;
  const small = lcd.compact,
    L = small ? 56 : 66,
    B = small ? 117 : 220;
  const n = Math.min(items.length, maxRows || (small ? 5 : 11));
  const start = Math.max(0, Math.min(items.length - n, index - n + 2));
  const stride = small ? 15 : 17,
    heading = small ? 21 : 24,
    h = heading + n * stride + 6;
  const chars = Math.max(
    title.length,
    ...items.map((r) => r.label.length + (r.tag ? 2 : 0)),
  );
  const w = Math.min(
    lcd.w - L - 9,
    Math.max(
      minWidth ?? (small ? 113 : 132),
      Math.ceil(chars * (small ? 7 : 7.5)) + 25,
    ),
  );
  const x = right
      ? Math.max(L + 2, right - w)
      : Math.round((lcd.w + L - w) / 2),
    y = Math.min(B - h, Math.max(minTop, Math.floor((B - h) / 2) + offset));
  if (dim) lcd.dim(L * lcd.k, B * lcd.sy);
  bevel(lcd, x, y, w, h, blue);
  lcd.label(
    title.toUpperCase(),
    x + w / 2,
    y + Math.floor(heading / 2),
    7,
    cyan,
    "center",
    w - 12,
  );
  lcd.rect(x + 7, y + heading - 4, w - 15, 1, black);
  lcd.rect(x + 7, y + heading - 3, w - 15, 1, "#649ece");
  items.slice(start, start + n).forEach((r, i) => {
    const rowY = y + heading + i * stride,
      hi = i + start === index;
    if (hi) lcd.rect(x + 7, rowY, w - 21, stride - 1, white);
    lcd.label(
      r.label,
      x + 9,
      rowY + Math.floor(stride / 2),
      small ? 10 : 12,
      hi ? blue : r.disabled ? cyan : white,
      "left",
      w - 25 - (r.tag ? 14 : 0),
      { bold: true, step: small ? 7 : 8 },
    );
    if (r.tag)
      lcd.label(
        r.tag,
        x + w - 16,
        rowY + Math.floor(stride / 2) + 1,
        7,
        hi ? "#9c1755" : ink.pink,
        "right",
        13,
      );
    if (r.disabled) lcd.dimRow(x + 8, rowY, w - 23, stride, blue);
  });
  scroll(
    lcd,
    x + w - 10,
    y + heading,
    n * stride - 1,
    n,
    items.length,
    start,
    cyan,
  );
}

export function procedureList(lcd, ink, choices, selected, loaded) {
  const { black, green, blue, cyan, white } = ink;
  const small = lcd.compact,
    L = small ? 56 : 66,
    cx = (L + lcd.w) / 2;
  const off = loaded[0] ? 0 : 2;
  const items = off
    ? ["Activate Vectors-To-Final?", "Activate Approach?", ...choices]
    : choices;
  const index = selected + off;
  const left = small ? 59 : 77,
    top = small ? 11 : 13,
    width = lcd.w - left - (small ? 3 : 10);
  const n = 6,
    step = small ? 16 : 20,
    start = Math.max(0, index - n + 1);
  lcd.label("PROCEDURES", cx, 5, 7, white, "center", width, { fixed: true });
  lcd.frame(left, top, width, small ? 103 : 122, cyan, black);
  items.slice(start, start + n).forEach((name, i) => {
    const y = top + (small ? 10 : 11) + i * step,
      hi = start + i === index;
    if (hi) lcd.rect(left + 3, y - 7, width - 8, 14, green);
    lcd.label(
      name,
      left + 5,
      y,
      small ? 10 : 12,
      hi ? black : green,
      "left",
      width - 11,
    );
    if (start + i < off) lcd.dimRow(left + 3, y - 7, width - 8, 15);
  });
  scroll(
    lcd,
    lcd.w - 4,
    top + 2,
    small ? 98 : 118,
    n,
    items.length,
    start,
    cyan,
  );
  if (small) return;
  lcd.label("LOADED PROCEDURES", cx, 145, 7, cyan, "center", width, {
    fixed: true,
  });
  lcd.frame(left, 151, width, 62, cyan, black);
  ["APR", "ARVL", "DEP"].forEach((label, i) => {
    const y = 162 + i * 20;
    lcd.label(label, left + 4, y, 7, cyan);
    if (loaded[i])
      lcd.label(loaded[i], left + 39, y, 11, green, "left", width - 44);
    else {
      blanks(lcd, left + 39, y + 5, 4, 9, green);
      lcd.label("-", left + 80, y, 9, green);
    }
  });
}
// Lettered variants keep the runway side and the procedure suffix separate.
function approachName(label) {
  return label
    .replace(/ (LPV|LP)$/, "")
    .replace(/^(RNAV \d\d[LRC]?)([XYZ])$/, "$1 $2");
}
export function approachPage(
  lcd,
  ink,
  {
    airport,
    pick,
    transition,
    frequency,
    page,
    choices,
    selected,
    preview,
    approachFocus,
    transitionFocus,
    terminal,
  },
) {
  const { black, green, blue, cyan, white } = ink;
  const small = lcd.compact,
    x = small ? 58 : 70,
    edge = small ? 181 : 248,
    side = lcd.w - edge;
  const bottom = small ? 117 : 220,
    top = small ? 20 : 23;
  if (page !== "WPT") {
    lcd.label("APT", x + 1, small ? 8 : 11, 7, white);
    lcd.frame(x + 25, 0, edge - x - 25, top - 2, cyan, black);
    airportGlyph(lcd, x + (small ? 76 : 91), small ? 9 : 11, ink.pink, white);
    lcd.label(airport, x + 29, small ? 9 : 11, small ? 10 : 12, green);
    const usageX = x + (small ? 84 : 102);
    lcd.label(
      "Public",
      usageX,
      small ? 9 : 11,
      small ? 9 : 11,
      green,
      "left",
      edge - usageX - 3,
    );
  }
  lcd.frame(x, top, edge - x - 1, bottom - top - 1, cyan, black);
  const showPreview = preview && !(small && page === "TRANS");
  if (showPreview)
    preview(
      (x + 2) * lcd.k,
      (top + 2) * lcd.sy,
      (edge - x - 5) * lcd.k,
      (bottom - top - 5) * lcd.sy,
    );
  const service = pick.match(/ (LPV|LP)$/)?.[1];
  if (service && showPreview) {
    const width = small ? 39 : 50;
    lcd.frame(edge - width - 2, bottom - 14, width, 12, cyan, black);
    lcd.label(service, edge - width / 2 - 2, bottom - 8, 7, white, "center");
  }
  const line1 = small ? 24 : 34,
    line2 = terminal ? (small ? 56 : 94) : small ? 66 : 94;
  lcd.label(
    terminal
      ? small
        ? terminal.name.slice(0, 3)
        : terminal.name
      : small
        ? "APR"
        : "APPROACH",
    edge + 4,
    line1,
    7,
    cyan,
  );
  lcd.label(
    terminal?.second?.toUpperCase() || "TRANS",
    edge + 4,
    line2,
    7,
    cyan,
  );
  const prompt = page === "APPROACH";
  const focus = approachFocus || (small && prompt);
  const focusTrans = !!transitionFocus;
  const h = small ? (terminal ? 17 : 28) : 35;
  lcd.frame(edge, line1 + 5, side, h, cyan, focus ? green : black);
  const main = terminal ? pick : approachName(pick);
  const lines = main.startsWith("RNAV ") ? ["RNAV", main.slice(5)] : [main];
  lines.forEach((value, i) =>
    lcd.label(
      value,
      edge + 3,
      line1 + (small ? 13 : 14) + i * (small ? 12 : 15),
      small ? 10 : 12,
      focus ? black : green,
      "left",
      side - 5,
    ),
  );
  lcd.frame(
    edge,
    line2 + 5,
    side,
    small ? 17 : 20,
    cyan,
    focusTrans ? green : black,
  );
  lcd.label(
    transition,
    edge + 3,
    line2 + (small ? 13 : 15),
    small ? 10 : 12,
    focusTrans ? black : green,
    "left",
    side - 5,
  );
  if (frequency)
    lcd.label(frequency, edge + 3, line1 + h - 2, 7, focus ? black : cyan);
  if (page === "WPT") {
    if (terminal) {
      const y = small ? 88 : 154;
      lcd.label(terminal.third?.toUpperCase() || "____", edge + 4, y, 7, cyan);
      lcd.frame(
        edge,
        y + 5,
        side,
        small ? 17 : 20,
        cyan,
        terminal.focus ? green : black,
      );
      lcd.label(
        terminal.value || "____",
        edge + 3,
        y + (small ? 13 : 15),
        small ? 10 : 12,
        terminal.focus ? black : green,
        "left",
        side - 5,
      );
    }
    return;
  }
  if (!preview) {
    lcd.label(
      choices[0]?.label || "NONE",
      (x + edge) / 2,
      (top + bottom) / 2,
      small ? 9 : 11,
      white,
      "center",
      edge - x - 10,
    );
    return;
  }
  const step = small ? 13 : 18;
  const actions = small ? ["Load?", "Activate?"] : ["Load?", "or", "Activate?"];
  actions.forEach((name, i) => {
    const hi = page === "PREVIEW" && i === (small ? selected : 2 * selected),
      y = bottom - (small ? 7 : 10) - (actions.length - i - 1) * step;
    if (hi)
      lcd.rect(edge + 1, y - (small ? 6 : 7), side - 2, small ? 13 : 15, white);
    lcd.label(
      name,
      edge + side / 2,
      y,
      small ? 10 : 12,
      hi ? blue : name === "or" ? cyan : white,
      "center",
      side - 4,
    );
  });
  if (page !== "PREVIEW")
    menuWindow(
      lcd,
      ink,
      prompt ? (small ? "APR" : "APPROACH") : "TRANS",
      prompt
        ? choices.map((r) => ({ ...r, label: approachName(r.label) }))
        : choices,
      selected,
      {
        maxRows: small ? 3 : 10,
        dim: false,
        right: edge,
        minTop: top,
        offset: prompt ? (small ? 8 : -11) : small ? -5 : 36,
        minWidth: small ? 78 : 90,
      },
    );
}

// The smaller receiver uses the entire page. The 530W uses a framed window.
export function directPage(
  lcd,
  ink,
  {
    id,
    record,
    details,
    name,
    city,
    field,
    typing,
    caret,
    position,
    route,
    nearest,
    course,
    confirming,
    status,
    highlight,
  },
) {
  const { white, green, cyan, blue, pink, black } = ink;
  const small = lcd.compact;
  const x = small ? 59 : 89,
    w = small ? 178 : 207,
    cx = x + w / 2;
  if (!small) {
    lcd.dim(66 * lcd.k, 220 * lcd.sy);
    bevel(lcd, 79, 6, 227, 207, blue);
    for (const y of [27, 111, 146]) {
      lcd.rect(x + 4, y, w - 8, 1, black);
      lcd.rect(x + 4, y + 1, w - 8, 1, "#6ba3d7");
    }
    lcd.label("IDENT, FACILITY & CITY", x + 4, 37, 7, cyan);
    lcd.label("POSITION", x + 2, 157, 7, cyan);
  }
  const ty = small ? 6 : 18;
  lcd.label("SELECT", cx - 16, ty, 7, white, "right");
  direction(lcd, cx - 12, ty, 18, white, true);
  lcd.label("WAYPOINT", cx + 10, ty, 7, white);
  const top = small ? 14 : 43;
  lcd.frame(x, top, w, small ? 48 : 59, cyan, black);
  function input(i, value, left, y, width, chars, height = small ? 10 : 12) {
    const focus = !confirming && field === i,
      editing = focus && typing && i < 3;
    const step = Math.floor(Math.min(width / chars, small ? 9 : 10)),
      span = step * chars;
    const marked = focus && highlight;
    if (marked)
      lcd.rect(
        left - 1 + (editing ? caret * step : 0),
        y - Math.ceil(height / 2) - 1,
        editing ? step : Math.min(width, span) + 1,
        height + 3,
        green,
      );
    if (editing || !value) {
      for (let j = 0; j < chars; j++) {
        const col = marked && (!editing || j === caret) ? black : green;
        if (value?.[j])
          lcd.label(value[j], left + j * step, y, height, col, "left", step);
        else
          blanks(
            lcd,
            left + j * step,
            y + Math.floor(height / 2),
            1,
            step,
            col,
          );
      }
    } else
      lcd.label(value, left, y, height, marked ? black : green, "left", width);
  }
  const y = top + (small ? 8 : 11);
  input(0, id, x + 4, y, small ? 45 : 52, 5);
  if (record) {
    if (record[2] === "APT")
      airportGlyph(lcd, x + (small ? 58 : 68), y, pink, white);
    lcd.label(details, x + w - 4, y, small ? 9 : 10, green, "right", w - 80);
  } else
    blanks(lcd, x + w - (small ? 85 : 94), y + 5, 10, small ? 8 : 9, green);
  input(1, name, x + 4, y + (small ? 15 : 18), w - 8, 20);
  input(2, city, x + 4, y + (small ? 30 : 36), w - 8, 20);
  const by = small ? 64 : 118;
  lcd.label("FPL", x, by + 10, 7, cyan);
  const fp = x + (small ? 23 : 27),
    nr = x + (small ? 123 : 139);
  lcd.frame(fp, by, small ? 61 : 67, 20, cyan, black);
  input(3, route, fp + 4, by + 10, 52, 5);
  lcd.label("NRST", nr - 4, by + 10, 7, cyan, "right");
  lcd.frame(nr, by, x + w - nr, 20, cyan, black);
  input(4, nearest, nr + 4, by + 10, x + w - nr - 6, 5);
  if (field !== 4) lcd.dimRow(nr + 2, by + 2, x + w - nr - 4, 16);
  const py = small ? 86 : 164,
    coordW = small ? 96 : 112;
  lcd.frame(x, py, coordW, small ? 29 : 35, cyan, black);
  for (let i = 0; i < 2; i++) {
    const yy = py + (small ? 8 : 10) + i * (small ? 13 : 16);
    if (position)
      lcd.label(
        position[i],
        x + coordW - 4,
        yy,
        small ? 9 : 11,
        green,
        "right",
        coordW - 8,
      );
    else blanks(lcd, x + 6, yy + 4, 10, small ? 8 : 10, green);
  }
  lcd.label(
    "CRS",
    small ? nr - 2 : nr + 2,
    small ? py + 10 : 157,
    7,
    cyan,
    small ? "right" : "left",
  );
  lcd.frame(nr, py, x + w - nr, small ? 18 : 20, cyan, black);
  input(5, course, nr + 4, py + (small ? 9 : 10), x + w - nr - 6, 5);
  const ay = small ? 111 : 195,
    aw = small ? 62 : 68;
  if (confirming)
    lcd.rect(x + w - aw, ay - (small ? 6 : 7), aw, small ? 12 : 14, white);
  if (record)
    lcd.label(
      "Activate?",
      x + w - aw / 2,
      ay,
      small ? 10 : 11,
      confirming ? blue : white,
      "center",
      aw - 3,
      { bold: true },
    );
  if (status) {
    if (small) lcd.rect(x + 1, py + 1, coordW - 2, 12, black);
    lcd.label(
      status,
      x + 4,
      small ? py + 8 : 205,
      7,
      cyan,
      "left",
      small ? coordW - 7 : 120,
    );
  }
}
export function airportGlyph(lcd, x, y, ink, runway) {
  for (let i = -4; i <= 4; i++) {
    const r = Math.round(Math.sqrt(17 - i * i));
    lcd.rect(x - r, y + i, 2 * r + 1, 1, ink);
    lcd.rect(x - Math.round(i / 3), y + i, 1, 1, runway);
  }
}
