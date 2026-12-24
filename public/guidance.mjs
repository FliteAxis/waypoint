// Inputs are simulated nautical miles, true tracks, feet and seconds.
// The Garmin guides specify the automatic switch region and gradual transfer.
// Three seconds models the slew, not a measured firmware constant.
export function vlocBlend(previous, dt, g, enabled) {
  if (!enabled || !g?.inbound || !g.toFaf || Math.abs(g.cross) > 1.2) return 0;
  const outside = g.along - g.length;
  if (outside > 15 || outside <= 0 || (!previous && outside < 2)) return 0;
  const next = previous + dt / 3;
  return next >= 1 - 1e-9 ? 1 : next;
}

// Localizer deflection is an angle at the transmitter. The terminal GPS
// scale changes separately. The synthetic beam uses a nominal half-width.
export function radioDeflection(g, service) {
  const sense = service === "LOC BC" ? -1 : 1;
  const angle = service === "VOR" ? 10 : 2.5;
  return (
    (sense * g.cross) /
    Math.max(0.06, g.along * Math.tan((angle * Math.PI) / 180))
  );
}

export function mixDeflection(gps, radio, blend) {
  if (!blend) return gps;
  const stop = (v) => Math.max(-1.14, Math.min(1.14, v));
  return stop(gps) * (1 - blend) + stop(radio) * blend;
}

// This is the trainer's altitude follower, not GNS autopilot firmware.
// A path in view can be well above or below the aircraft. Only couple
// when intercepting near center from below. Manual control keeps the cue.
export function capturePath(wasTracking, enabled, g, lateral) {
  if (!enabled || !g?.valid || !g.aligned || Math.abs(lateral) > 1)
    return false;
  if (wasTracking) return true;
  return g.delta >= -15 && g.delta <= 15;
}

// The current FAA subset has no clearance or complete NoPT-sector model.
// A direct arrival within a quarter turn of inbound can be offered the
// choice. Use the arrival course at the fix, not the airplane's heading.
export function offerHold(arrival, inbound) {
  return Math.abs(((arrival - inbound + 540) % 360) - 180) <= 90;
}
