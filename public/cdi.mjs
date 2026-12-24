// Conventional analog course indicator. The card represents selected
// course, never airplane heading. Needles deflect toward the desired path.
export function drawIndicator(
  canvas,
  { course, lateral, vertical, source, sense, offline },
) {
  const d = canvas.getContext("2d");
  const ivory = "#f8f4df",
    amber = "#ffd360";
  d.save();
  d.setTransform(
    canvas.width / 500,
    0,
    0,
    canvas.height / 500,
    canvas.width / 2,
    canvas.height / 2,
  );
  const disk = (r, fill, stroke, width = 1, x = 0, y = 0) => {
    d.beginPath();
    d.arc(x, y, r, 0, 2 * Math.PI);
    if (fill) {
      d.fillStyle = fill;
      d.fill();
    }
    if (stroke) {
      d.lineWidth = width;
      d.strokeStyle = stroke;
      d.stroke();
    }
  };
  const line = (a, b, x, y, color, width = 2) => {
    d.beginPath();
    d.moveTo(a, b);
    d.lineTo(x, y);
    d.strokeStyle = color;
    d.lineWidth = width;
    d.stroke();
  };
  const label = (s, x, y, size, color) => {
    d.font = "bold " + size + "px Arial, sans-serif";
    d.fillStyle = color;
    d.textAlign = "center";
    d.textBaseline = "middle";
    d.fillText(s, x, y);
  };
  const triangle = (x, y, k, color) => {
    d.beginPath();
    d.moveTo(x, y);
    d.lineTo(x - 12, y + k);
    d.lineTo(x + 12, y + k);
    d.closePath();
    d.fillStyle = color;
    d.fill();
  };
  const rim = d.createLinearGradient(-82, -245, 84, 245);
  for (const [a, b] of [
    [0, "#81878b"],
    [0.15, "#37393b"],
    [0.52, "#191c1f"],
    [0.93, "#0c0d0d"],
    [1, "#474b4e"],
  ])
    rim.addColorStop(a, b);
  disk(249, rim, "#080b0e", 2);
  disk(234, "#131518", "#080909", 6);
  const face = d.createRadialGradient(-30, -44, 40, 0, 0, 228);
  face.addColorStop(0, "#25282b");
  face.addColorStop(0.94, "#13161b");
  face.addColorStop(1, "#030405");
  disk(226, face, "#585c60", 2);
  disk(152, "#15181b", "#050607", 5);
  disk(148, null, "#3b3e41", 1);
  for (let a = 0; a < 360; a += 5) {
    d.save();
    d.rotate(((a - course) * Math.PI) / 180);
    line(0, -220, 0, a % 10 ? -208 : -198, ivory, a % 30 ? 3 : 5);
    if (a % 30 === 0)
      label(
        { 0: "N", 90: "E", 180: "S", 270: "W" }[a] || String(a / 10),
        0,
        -175,
        34,
        ivory,
      );
    d.restore();
  }
  triangle(0, -210, -23, amber);
  triangle(0, 208, 21, ivory);
  for (const direction of [-1, 1]) {
    for (let i = 1; i <= 5; i++)
      disk(5.5, ivory, null, 1, direction * i * 21, 0);
    for (let i = 1; i <= 2; i++)
      disk(6, ivory, null, 1, 0, direction * i * 52.5);
  }
  const lamp = (s, x, y, width, color, bg) => {
    d.fillStyle = bg;
    d.fillRect(x - width / 2, y - 14, width, 28);
    label(s, x, y + 1, 22, color);
  };
  if (!offline)
    lamp(source, -85, -74, 68, source === "GPS" ? "#8cfa79" : amber, "#080b09");
  if (lateral === null) lamp("NAV", 70, -69, 63, ivory, "#af2c25");
  else if (sense) {
    const to = sense === "TO";
    triangle(70, to ? -108 : -45, to ? 18 : -18, ivory);
    label(sense, 70, to ? -72 : -81, 21, ivory);
  }
  if (vertical === null) lamp("GS", 71, 71, 52, ivory, "#af2c25");
  const travel = (v) => Math.max(-1.14, Math.min(1.14, v)) * 105;
  d.save();
  d.beginPath();
  d.arc(0, 0, 144, 0, Math.PI * 2);
  d.clip();
  function needle(x1, y1, x2, y2) {
    line(x1 + 4, y1 + 3, x2 + 4, y2 + 3, "rgba(0,0,0,.8)", 10);
    line(x1, y1, x2, y2, "#101212", 11);
    line(x1, y1, x2, y2, ivory, 7);
  }
  // Park behind the mask on signal loss, with the associated flag visible.
  if (vertical !== null)
    needle(-167, -travel(vertical), 167, -travel(vertical));
  if (lateral !== null) needle(travel(lateral), -167, travel(lateral), 167);
  d.restore();
  disk(15, null, "#050708", 7);
  disk(15, null, ivory, 4);
  d.restore();
}
