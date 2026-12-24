// Capture a dial until release so crossing another ring doesn't retarget a turn.
export function bindDials({ rotate, push, volume, course }) {
  for (const b of document.querySelectorAll(
    ".knob button, .dial, #courseDial",
  )) {
    const ring = b.dataset.ring,
      left = !!b.closest(".left"),
      center = ring === "push";
    const wheelTarget = center
      ? b.parentElement.querySelector('[data-ring="inner"]')
      : b;
    let start,
      dragged = false,
      carried = 0,
      lastWheel = 0;
    const turn = (step) => {
      // A rejected detent at a list boundary must not animate the ring.
      if (b.id === "courseDial") course(step);
      else if (ring) {
        if (rotate(left, ring !== "outer", step) === false) return;
      } else volume(b.id === "volume" ? 1 : 0, step);
      const angle =
        Number(wheelTarget.dataset.angle || 0) +
        step * (ring === "outer" ? 16 : 22);
      wheelTarget.dataset.angle = angle;
      wheelTarget.style.setProperty("--turn", angle + "deg");
    };
    b.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        if (e.timeStamp - lastWheel > 160) carried = 0;
        lastWheel = e.timeStamp;
        carried -= e.deltaY || e.deltaX;
        if (e.deltaMode || Math.abs(carried) >= 12) {
          turn(Math.sign(carried));
          carried = 0;
        }
      },
      { passive: false },
    );
    b.onpointerdown = (e) => {
      if (e.button !== 0) return;
      b.setPointerCapture(e.pointerId);
      start = { x: e.clientX, y: e.clientY };
      dragged = false;
    };
    b.onpointermove = (e) => {
      if (!start || !b.hasPointerCapture(e.pointerId)) return;
      const dx = e.clientX - start.x,
        dy = start.y - e.clientY;
      const n = Math.trunc((Math.abs(dy) > Math.abs(dx) ? dy : dx) / 13);
      if (!n) return;
      dragged = true;
      for (let i = 0; i < Math.min(Math.abs(n), 20); i++) turn(Math.sign(n));
      start = { x: e.clientX, y: e.clientY };
    };
    b.onlostpointercapture = () => {
      start = null;
    };
    b.onclick = (e) => {
      if (dragged && e.detail) return;
      if (!ring && b.id !== "courseDial") volume(b.id === "volume" ? 1 : 0, 0);
      else if (center) push(left);
      else {
        const rect = b.getBoundingClientRect();
        turn(e.detail && e.clientX < rect.left + rect.width / 2 ? -1 : 1);
      }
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
