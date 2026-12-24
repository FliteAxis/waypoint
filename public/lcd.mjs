// Original grid lettering for the two LCDs. Vertices are x,y pairs on a
// 7 by 11 design grid. Separate strokes are delimited by spaces.
const strokes = {
  A: "0a032040636a 0666",
  B: "0a0050616445 054565695a0a",
  C: "61501001091a5a69",
  D: "0a004062684a0a",
  E: "60000a6a 0555",
  F: "60000a 0555",
  G: "61501001091a5a696535",
  H: "000a 606a 0565",
  I: "1050 303a 1a5a",
  J: "2060695a1a0907",
  K: "000a 6006 246a",
  L: "000a6a",
  M: "0a0035606a",
  N: "0a006a60",
  O: "105061695a1a090110",
  P: "0a005061645505",
  Q: "105061685a1a090110 476a",
  R: "0a005061645505 356a",
  S: "6150100104155566695a1a09",
  T: "0060 303a",
  U: "00091a5a6960",
  V: "003a60",
  W: "000a356a60",
  X: "006a 600a",
  Y: "003560 353a",
  Z: "00600a6a",
  0: "105061695a1a090110",
  1: "12303a 1a5a",
  2: "021050616354080a6a",
  3: "005061645525 5566695a0a",
  4: "5a50060666",
  5: "600005055566695a0a",
  6: "501001091a5a69665505",
  7: "00601a",
  8: "105061645515040110 1506091a5a696655",
  9: "6555150401105061695a1a",
  a: "1353646a 65551607091a5a69",
  b: "000a 04135364695a1a09",
  c: "64531304091a5a69",
  d: "606a 64531304091a5a69",
  e: "066664531304091a5a",
  f: "1a115060 0555",
  g: "6a6b5c1c 636859190804135364",
  h: "000a 041353646a",
  i: "3031 333a",
  j: "5051 535b4c1c",
  k: "000a 5308 266a",
  l: "20293a4a",
  m: "0a031323343a 344353646a",
  n: "0a03 041353646a",
  o: "135364695a1a090413",
  p: "0c03 0413536468591908",
  q: "6c63 6453130408195968",
  r: "0a03 05145363",
  s: "63531304165667695a0a",
  t: "10193a5a 0353",
  u: "03091a5a69 636a",
  v: "033a63",
  w: "030a366a63",
  x: "036a 630a",
  y: "0308195968 636b5c1c",
  z: "03630a6a",
  "!": "3037 393a",
  "?": "0210506163543637 393a",
  "/": "0a60",
  "\\": "006a",
  "+": "0565 3238",
  "-": "0565",
  "=": "0363 0767",
  _: "0a5a",
  ":": "3334 3839",
  ".": "292a3a39",
  ",": "393a2c",
  "(": "5011195a",
  ")": "1051591a",
  "'": "3032",
  '"': "1012 5052",
  "<": "60056a",
  ">": "00650a",
  "[": "50101a5a",
  "]": "10505a1a",
  "&": "675a1a0907355251402011146a",
  "#": "202a 404a 0363 0767",
  "@": "596961501001091a4a 595323282959",
  "*": "1169 6109 303a",
  "%": "0a60 0020220200 48686a4a48",
  "°": "1050531310",
  "·": "25353626",
  "•": "15244455562415",
  "…": "090a 393a 696a",
  "›": "236629",
  "↑": "303a 033063",
  "→": "0565 326538",
  "↔": "330537 1565 336537",
  "≥": "006408 0a6a",
  "⊙": "125263675818070312 25353626",
  "□": "0161690901",
  "▶": "01650901 12185212",
  "✓": "062960",
  "½": "1014 0a60 36566457496a",
  "|": "303a",
  $: "6150100104155566695a1a09 303a",
};
const aliases = { "⟶": "→", "−": "-", "–": "-", Đ: "D", "　": " ", Ⅱ: "H" };
// Small capital letters and digits are drawn separately at 5 by 7.
const small = {
  a: "00000e010f110f",
  b: "10101e1111111e",
  c: "00000f1010100f",
  d: "01010f1111110f",
  e: "00000e111f100e",
  f: "0608081c080808",
  g: "00000f11110f010e",
  h: "10101e11111111",
  i: "04000404040404",
  j: "020002020202120c",
  k: "10101214181412",
  l: "04040404040402",
  m: "00001a15151515",
  n: "00001e11111111",
  o: "00000e1111110e",
  p: "00001e11111e1010",
  q: "00000f11110f0101",
  r: "00001619101010",
  s: "00000f100e011e",
  t: "08081c08080906",
  u: "0000111111110f",
  v: "00001111110a04",
  w: "0000111115150a",
  x: "0000110a040a11",
  y: "00001111110f010e",
  z: "00001f0204081f",

  A: "0e11111f111111",
  B: "1e11111e11111e",
  C: "0f10101010100f",
  D: "1e11111111111e",
  E: "1f10101e10101f",
  F: "1f10101e101010",
  G: "0f10101711110f",
  H: "1111111f111111",
  I: "0e04040404040e",
  J: "0702020212120c",
  K: "11121418141211",
  L: "1010101010101f",
  M: "111b1515111111",
  N: "11191515131111",
  O: "0e11111111110e",
  P: "1e11111e101010",
  Q: "0e11111115120d",
  R: "1e11111e141211",
  S: "0f10100e01011e",
  T: "1f040404040404",
  U: "1111111111110e",
  V: "11111111110a04",
  W: "1111111515150a",
  X: "11110a040a1111",
  Y: "11110a04040404",
  Z: "1f01020408101f",
  0: "0e11111111110e",
  1: "040c040404040e",
  2: "0e11010204081f",
  3: "1e01010e01011e",
  4: "02060a121f0202",
  5: "1f10101e01011e",
  6: "0e10101e11110e",
  7: "1f010204080808",
  8: "0e11110e11110e",
  9: "0e11110f01010e",
};
const sheets = new Map();
const chars = Object.keys(strokes);
const ids = new Map(chars.map((v, i) => [v, i]));
function atlas(height, color, bold) {
  const key = height + color + bold;
  if (sheets.has(key)) return sheets.get(key);
  const thin = height <= 7;
  const width = thin ? 5 : Math.round(height * 0.65);
  const bw = bold || height >= 11 ? 2 : 1,
    bh = height >= 15 ? 2 : 1;
  const pitch = width + 1;
  const sheet = document.createElement("canvas");
  sheet.width = chars.length * pitch;
  sheet.height = height + Math.ceil(height * 0.24);
  const g = sheet.getContext("2d");
  g.fillStyle = color;
  for (const [i, letter] of chars.entries()) {
    const x = i * pitch;
    if (thin && small[letter]) {
      const bits = small[letter];
      for (let y = 0; y < bits.length / 2; y++)
        for (let col = 0; col < 5; col++)
          if (parseInt(bits.slice(2 * y, 2 * y + 2), 16) & (16 >> col))
            g.fillRect(x + col, y, 1, 1);
      continue;
    }
    for (const path of strokes[letter].split(" ")) {
      let a, b;
      for (let n = 0; n < path.length; n += 2) {
        const u = Math.round((parseInt(path[n], 16) * (width - bw)) / 6);
        const v = Math.round((parseInt(path[n + 1], 16) * (height - bh)) / 10);
        if (n) {
          const count = Math.max(1, Math.abs(a - u), Math.abs(b - v));
          for (let j = 0; j <= count; j++)
            g.fillRect(
              x + Math.round(a + ((u - a) * j) / count),
              Math.round(b + ((v - b) * j) / count),
              bw,
              bh,
            );
        }
        a = u;
        b = v;
      }
    }
  }
  const item = { sheet, pitch, width };
  if (sheets.size >= 128) sheets.delete(sheets.keys().next().value);
  sheets.set(key, item);
  return item;
}
const stepWidth = (ch) =>
  ".,:;'!".includes(ch) ? 0.5 : " ilI()".includes(ch) ? 0.7 : 1;
export class LCD {
  constructor(c) {
    this.c = c;
    this.begin(false);
  }
  begin(compact) {
    this.compact = compact;
    this.w = compact ? 240 : 320;
    this.h = compact ? 128 : 234;
    this.k = this.c.canvas.width / this.w;
    this.sy = this.c.canvas.height / this.h;
    this.words = [];
    this.c.imageSmoothingEnabled = false;
  }
  rect(x, y, w, h, color) {
    const a = Math.round(x * this.k),
      b = Math.round(y * this.sy);
    this.c.fillStyle = color;
    this.c.fillRect(
      a,
      b,
      Math.round((x + w) * this.k) - a,
      Math.round((y + h) * this.sy) - b,
    );
  }
  frame(x, y, w, h, color, fill) {
    this.rect(x, y, w, h, color);
    this.rect(x + 1, y + 1, w - 2, h - 2, fill);
  }
  // All glyph origins and stroke endpoints snap to the model's LCD grid.
  label(value, x, y, h, color, align = "left", max = this.w, options = {}) {
    const str = String(value ?? "");
    if (!str) return;
    this.words.push(str);
    const height = Math.max(5, Math.round(h));
    const { sheet, pitch, width } = atlas(
      Math.max(height, 7),
      color,
      options.bold && height > 7,
    );
    const chars = Array.from(str, (ch) => aliases[ch] || ch);
    const advance = Math.max(pitch, Math.round(options.step || pitch));
    const len = chars.reduce(
      (w, ch) => w + (options.fixed ? 1 : stepWidth(ch)) * advance,
      0,
    );
    const factor = Math.min(1, max / len);
    const span = len * factor;
    let u = x - (align === "center" ? span / 2 : align === "right" ? span : 0);
    const top = Math.round(y - height / 2),
      bottom = top + height;
    const c = this.c;
    for (const ch of chars) {
      const id = ids.get(ch) ?? ids.get("?");
      const dx = (options.fixed ? 1 : stepWidth(ch)) * advance * factor;
      if (ch !== " ") {
        const narrow = ".,:;'!il".includes(ch);
        const cell = Math.min(width, advance - 1) * factor;
        const drawWidth = narrow ? Math.min(width, dx * 1.6) : cell;
        const start = factor === 1 ? Math.round(u) : u + (dx - drawWidth) / 2,
          right = start + drawWidth;
        const a = Math.round(start * this.k),
          b = Math.round(top * this.sy);
        const size =
          Math.round(
            (bottom + ("gjpqy,".includes(ch) ? Math.ceil(height * 0.2) : 0)) *
              this.sy,
          ) - b;
        const src =
          Math.max(7, height) +
          ("gjpqy,".includes(ch) ? Math.ceil(Math.max(7, height) * 0.2) : 0);
        c.drawImage(
          sheet,
          id * pitch,
          0,
          width,
          src,
          a,
          b,
          Math.round(right * this.k) - a,
          size,
        );
      }
      u += dx;
    }
  }
  // Existing charts are drawn in 640-wide logical coordinates.
  text(value, x, y, size, color, align, max) {
    const nativeHeight = Math.max(6, Math.round((size * 0.8) / this.sy));
    const h = nativeHeight <= 7 ? 7 : nativeHeight;
    this.label(value, x / this.k, y / this.sy, h, color, align, max / this.k, {
      step: (size * 0.6) / this.k,
      bold: h >= 10,
    });
  }
  dimRow(x, y, w, h, ink) {
    this.dim(x * this.k, h * this.sy, y * this.sy, w * this.k, ink);
  }
  dim(left, bottom, top = 0, width = 640 - left, ink = "#000") {
    const k = this.k,
      sy = this.sy;
    if (!this.masks) this.masks = new Map();
    if (!this.masks.has(ink)) {
      const tile = document.createElement("canvas");
      tile.width = tile.height = 2;
      const ctx = tile.getContext("2d");
      ctx.fillStyle = ink;
      ctx.fillRect(0, 0, 1, 1);
      ctx.fillRect(1, 1, 1, 1);
      this.masks.set(ink, this.c.createPattern(tile, "repeat"));
    }
    const mask = this.masks.get(ink);
    mask.setTransform(new DOMMatrix().scale(k, sy));
    this.c.fillStyle = mask;
    this.c.fillRect(left, top, width, bottom);
  }
}
