// Local east/north geometry in NM. Positive turns increase true track.
const rad = Math.PI / 180;
const wrap = (a) => ((a % 360) + 360) % 360;
const delta = (a) => wrap(a + 180) - 180;
export function entryType(arrival, inbound, turn) {
  const angle = wrap((arrival - inbound) * (turn === "R" ? 1 : -1));
  if (angle >= 110 && angle < 180) return "Teardrop";
  if (angle >= 180 && angle < 290) return "Parallel";
  return "Direct";
}
export function pattern(spec, arrival, kt, repeat = false) {
  const sign = spec.turn === "R" ? 1 : -1;
  const inbound = spec.inbound;
  const outbound = wrap(inbound + 180);
  const pi = spec.type === "PI";
  const entry = pi
    ? "45/180"
    : repeat
      ? "Circuit"
      : entryType(arrival, inbound, spec.turn);
  const points = [];
  // Standard-rate turns limited to a nominal 25 degree bank.
  const omega = Math.min(
    3 * rad,
    (9.80665 * Math.tan(25 * rad)) / (kt * 0.514444),
  );
  const radius = kt / 3600 / omega;
  let x = 0,
    y = 0,
    hdg = repeat ? inbound : arrival;
  function straight(nm, stage) {
    x += Math.sin(hdg * rad) * nm;
    y += Math.cos(hdg * rad) * nm;
    points.push({ x, y, stage });
  }
  function arc(angle, stage) {
    const count = Math.ceil(Math.abs(angle) / 4);
    for (let i = 0; i < count; i++) {
      const da = angle / count;
      hdg += da / 2;
      straight(2 * radius * Math.sin((Math.abs(da) * rad) / 2), stage);
      hdg += da / 2;
    }
  }
  if (pi) {
    arc(delta(outbound - hdg), "Outbound turn");
    straight(Math.min(spec.limit * 0.38, kt / 60), "Outbound");
    arc(delta(spec.away - hdg), "45° turn");
    straight(kt / 60, "One minute");
    arc(180 * sign, "180° turn");
    // Intersect the extended final course after the reversal.
    const cross = x * Math.cos(inbound * rad) - y * Math.sin(inbound * rad);
    const length = -cross / Math.sin((hdg - inbound) * rad);
    if (length > 0 && length < spec.limit) straight(length, "Intercept");
  } else {
    const parallel = entry === "Parallel",
      tear = entry === "Teardrop";
    const out = outbound - (tear ? 30 * sign : 0);
    const length = spec.distance || (kt * spec.minutes) / 60;
    arc(
      parallel || tear ? delta(out - hdg) : sign * wrap(sign * (out - hdg)),
      "Entry turn",
    );
    straight(
      spec.distance || (parallel || tear ? kt / 60 : length),
      "Outbound",
    );
    // A parallel entry starts outside the racetrack and turns back into it
    // (FAA AIM fig. 5-3-8). Subsequent circuits use the published turn.
    const back = parallel ? -sign : sign;
    let turned = 0;
    do {
      arc(back * 2, "Inbound turn");
      turned += 2;
      const bearing = Math.atan2(-x, -y) / rad;
      if (turned > 90 && Math.abs(delta(hdg - bearing)) < 2) break;
    } while (turned < 270);
    points.push({ x: 0, y: 0, stage: "Inbound" });
  }
  return { entry, points, radius };
}

// Geometry of an FAA AF (arc to a fix) leg. Bearings are true, lengths in NM.
const arcSign = (arc) => (arc.turn === "R" ? 1 : -1);

export function arcGuidance(arc, position, vector) {
  const [range, inward] = vector(position, arc.center);
  const direction = arcSign(arc);
  return {
    course: wrap(inward - direction * 90),
    deviation: direction * (range - arc.radius),
    range,
  };
}

// The actual station radial fixes the sweep. Never treat a tiny overshoot
// as another full orbit. The importer accepts sweeps shorter than 180°.
function sweep(arc, start, end, vector) {
  const first = vector(arc.center, start)[1];
  const last = vector(arc.center, end)[1];
  const angle = wrap((last - first) * arcSign(arc));
  return { first, angle: angle > 180 ? 0 : angle };
}
export function arcDistance(arc, start, end, vector) {
  return arc.radius * rad * sweep(arc, start, end, vector).angle;
}
export function arcPath(arc, start, end, vector, advance) {
  const { first, angle } = sweep(arc, start, end, vector);
  const n = Math.max(1, Math.ceil(angle / 2));
  const path = [start];
  for (let i = 1; i < n; i++)
    path.push(
      advance(arc.center, first + (arcSign(arc) * angle * i) / n, arc.radius),
    );
  path.push(end);
  return path;
}
export function arcTrack(arc, position, vector, speed, dt) {
  const { course, deviation } = arcGuidance(arc, position, vector);
  // Close radial error smoothly on recapture. Steer to the midpoint of
  // this simulation step so the chord follows the curve at all sim rates.
  const lead = (arcSign(arc) * speed * dt) / (7200 * arc.radius * rad);
  const correction = Math.atan2(deviation, Math.max(0.35, speed / 90)) / rad;
  return wrap(course + lead + Math.max(-45, Math.min(45, correction)));
}
