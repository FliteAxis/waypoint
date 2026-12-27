// Screen Y grows downwards, so positive angles are clockwise. Measuring the
// angle between successive radii also handles crossing the ±180° boundary.
function dialGesture(button, down, standalone) {
  const rect = button.getBoundingClientRect(),
    cx = rect.left + rect.width / 2,
    cy = rect.top + rect.height / 2,
    arcStep = Math.PI / 4,
    swipeStep = 13;
  let x = down.clientX - cx,
    y = down.clientY - cy;
  const radius = Math.hypot(x, y);
  // The OBS and HDG knobs have a full circular face. A turn can start much
  // closer to the hub than on the thin rings of a dual-concentric knob.
  const turnRadius = rect.width * (standalone ? 0.16 : 0.3);
  const hubRadius = standalone ? rect.width * 0.1 : radius * 0.4;
  const swipeInner = standalone ? 0.45 : 0.6;
  const swipeOuter = standalone ? 1.85 : 1.35;
  let mode =
    button.dataset.ring !== "push" && radius >= turnRadius ? "rim" : "swipe";

  return (e) => {
    const u = e.clientX - cx,
      v = e.clientY - cy,
      dx = u - x,
      dy = y - v,
      angle = Math.atan2(x * v - y * u, x * u + y * v),
      r = Math.hypot(u, v),
      acrossHub =
        Math.min(r, Math.hypot(x, y)) < hubRadius ||
        Math.abs(angle) > (2 * Math.PI) / 3;
    // Decide once per contact. A swipe leaves the rim before it traces a
    // detent. Once turning, allow the finger to stray outside the ring.
    if (mode === "rim") {
      if (acrossHub || r < radius * swipeInner || r > radius * swipeOuter)
        mode = "swipe";
      else if (Math.abs(angle) >= arcStep) mode = "turn";
      else return 0;
    }
    if (mode === "swipe") {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < swipeStep) return 0;
      mode = Math.abs(dy) > Math.abs(dx) ? "vertical" : "horizontal";
    }
    x = u;
    y = v;
    // A pass through the hub has no reliable direction. Re-anchor on exit.
    if (mode === "turn") return acrossHub ? 0 : angle / arcStep;
    return (mode === "vertical" ? dy : dx) / swipeStep;
  };
}

// Capture a dial until release so crossing another ring doesn't retarget a turn.
export function bindDials({ rotate, push, volume, course, heading }) {
  for (const b of document.querySelectorAll(
    ".knob button, .dial, #courseDial, #headingDial",
  )) {
    const ring = b.dataset.ring,
      left = !!b.closest(".left"),
      center = ring === "push",
      externalTurn =
        b.id === "courseDial"
          ? course
          : b.id === "headingDial"
            ? heading
            : null;
    const wheelTarget = center
      ? b.parentElement.querySelector('[data-ring="inner"]')
      : b;
    let gesture,
      downX,
      downY,
      touchPress = false,
      pending = 0,
      blocked = 0,
      dragged = false,
      carried = 0,
      wheelAxis,
      lastWheel = 0;
    const turn = (step) => {
      // A rejected detent at a list boundary must not animate the ring.
      if (externalTurn) externalTurn(step);
      else if (ring) {
        if (rotate(left, ring !== "outer", step) === false) return false;
      } else volume(b.id === "volume" ? 1 : 0, step);
      const angle =
        Number(wheelTarget.dataset.angle || 0) +
        step * (ring === "outer" ? 16 : 22);
      wheelTarget.dataset.angle = angle;
      wheelTarget.style.setProperty("--turn", angle + "deg");
    };
    const press = (x) => {
      if (!ring && !externalTurn) volume(b.id === "volume" ? 1 : 0, 0);
      else if (center) push(left);
      else {
        const rect = b.getBoundingClientRect();
        turn(x < rect.left + rect.width / 2 ? -1 : 1);
      }
    };
    b.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        if (!wheelAxis || e.timeStamp - lastWheel > 160) {
          carried = 0;
          wheelAxis = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? "y" : "x";
        }
        lastWheel = e.timeStamp;
        const delta = wheelAxis === "y" ? e.deltaY : e.deltaX;
        if (!delta) return;
        if (Math.sign(delta) === Math.sign(carried)) carried = 0;
        carried -= delta;
        if (e.deltaMode || Math.abs(carried) >= 12) {
          turn(Math.sign(carried));
          carried = 0;
        }
      },
      { passive: false },
    );
    b.onpointerdown = (e) => {
      if (e.button !== 0 || !e.isPrimary) return;
      b.setPointerCapture(e.pointerId);
      gesture = dialGesture(b, e, !!externalTurn);
      downX = e.clientX;
      downY = e.clientY;
      touchPress = e.pointerType === "touch";
      pending = 0;
      blocked = 0;
      dragged = false;
    };
    b.onpointermove = (e) => {
      if (!gesture || !e.isPrimary || !b.hasPointerCapture(e.pointerId)) return;
      // A short arc can end on the other side of the dial before the first
      // detent. Don't turn that release into an opposite-side tap.
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 8) dragged = true;
      const delta = gesture(e);
      if (!delta || Math.sign(delta) === blocked) return;
      blocked = 0;
      pending += delta;
      const n = Math.trunc(pending);
      if (!n) return;
      dragged = true;
      pending -= n;
      for (let i = 0; i < Math.min(Math.abs(n), 20); i++) {
        if (turn(Math.sign(n)) === false) {
          blocked = Math.sign(n);
          pending = 0;
          break;
        }
      }
    };
    b.onlostpointercapture = (e) => {
      if (e.isPrimary) gesture = null;
    };
    // Tap from the captured touch. Some browsers suppress the synthesized
    // click when a tap follows a drag on the same control.
    b.onpointerup = (e) => {
      if (
        e.pointerType === "touch" &&
        b.hasPointerCapture(e.pointerId) &&
        !dragged
      )
        press(downX);
    };
    b.onclick = (e) => {
      if (e.detail && (dragged || touchPress)) return;
      press(e.detail ? downX : Infinity);
    };
  }
}

export function bindKey(b, press, longPress, delay) {
  let timeout,
    held = false;
  if (longPress) {
    b.onpointerdown = (e) => {
      if (e.button !== 0) return;
      b.setPointerCapture(e.pointerId);
      held = false;
      timeout = setTimeout(() => {
        held = true;
        longPress();
      }, delay);
    };
    b.onlostpointercapture =
      b.onpointerup =
      b.onpointercancel =
        () => clearTimeout(timeout);
  }
  b.onclick = (e) => {
    if (!held || !e.detail) press();
    held = false;
  };
}

// Generate local training audio only after the user pushes a radio knob.
const codes =
  ".- -... -.-. -.. . ..-. --. .... .. .--- -.- .-.. -- -. --- .--. --.- .-. ... - ..- ...- .-- -..- -.-- --.. ----- .---- ..--- ...-- ....- ..... -.... --... ---.. ----.".split(
    " ",
  );
export function morse(id) {
  return [...id.toUpperCase()]
    .map(
      (letter) => codes["ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789".indexOf(letter)],
    )
    .filter(Boolean);
}
export class RadioAudio {
  enable() {
    if (!window.AudioContext) return;
    if (!this.context) {
      this.context = new AudioContext();
      this.channels = Array.from({ length: 2 }, () =>
        this.context.createGain(),
      );
      for (const bus of this.channels) {
        bus.gain.value = 0;
        bus.connect(this.context.destination);
      }
    }
    if (this.context.state === "suspended")
      this.context.resume().catch(() => {});
  }
  update(noise, id, levels) {
    if (!this.context) return;
    const ctx = this.context;
    [noise, id].forEach((value, i) => {
      const bus = this.channels[i];
      const level = (levels[i] / 10) ** 2 * (i ? 0.12 : 0.032);
      if (bus.level !== level) {
        bus.gain.setTargetAtTime(level, ctx.currentTime, 0.01);
        bus.level = level;
      }
      if (bus.key === value) return;
      bus.key = value;
      if (bus.source) {
        bus.source.stop();
        bus.source.disconnect();
        bus.source = null;
      }
      if (!value) return;
      const rate = ctx.sampleRate;
      const buffer = ctx.createBuffer(1, rate * (i ? 10 : 2), rate);
      const out = buffer.getChannelData(0);
      if (i) {
        const dot = Math.round(0.09 * rate);
        let k = dot;
        for (const code of morse(value)) {
          for (const symbol of code) {
            const n = dot * (symbol === "." ? 1 : 3);
            for (let j = 0; j < n; j++) {
              const amp = Math.min(1, j / 200, (n - j) / 200);
              out[k++] = Math.sin((2 * Math.PI * 1020 * j) / rate) * amp;
            }
            k += dot;
          }
          k += 2 * dot;
        }
      } else {
        let filtered = 0;
        for (let k = 0; k < out.length; k++)
          out[k] = filtered = 0.6 * filtered + 0.4 * (2 * Math.random() - 1);
      }
      bus.source = ctx.createBufferSource();
      bus.source.buffer = buffer;
      bus.source.loop = true;
      bus.source.connect(bus);
      bus.source.start();
    });
  }
}
