// Damped, bounded modes drive the same CPU surface used for ray hits.
// Work in the garment frame. A camera turn leaves fabric trailing the support.
class Spring {
  offset = 0;
  velocity = 0;
  constructor(
    private frequency: number,
    private limit: number,
  ) {}
  push(speed: number) {
    this.velocity = Math.max(-4, Math.min(4, this.velocity + speed));
  }
  integrate(dt: number, returning: boolean) {
    const k = this.frequency;
    const a = -k * k * this.offset - 2 * k * (returning ? 1 : 0.59) * this.velocity;
    this.velocity += dt * a;
    this.offset += dt * this.velocity;
    if (Math.abs(this.offset) > this.limit) {
      this.offset = Math.sign(this.offset) * this.limit;
      this.velocity *= 0.12;
    }
    if (Math.abs(this.offset) + Math.abs(this.velocity) * 0.05 < 0.00012) {
      this.offset = 0;
      this.velocity = 0;
    }
  }
}
function translationAxis() {
  const support = new Spring(23, 0.009),
    body = new Spring(18, 0.017),
    hood = new Spring(15, 0.026),
    hem = new Spring(13, 0.028),
    elbow = new Spring(14, 0.032),
    cuff = new Spring(10.5, 0.052);
  const modes = [support, body, hood, hem, elbow, cuff];
  let speed = 0;
  return {
    modes,
    stop() {
      speed = 0;
    },
    drive(distance: number, dt: number) {
      // High frequency acceleration and a weaker sustained pull. Integrate
      // distance once, irrespective of how a browser coalesces pointer events.
      const next =
        speed + (Math.max(-2.2, Math.min(2.2, distance / dt)) - speed) * (1 - Math.exp(-dt * 38));
      const force = (speed - next) * 0.37 - Math.max(-0.1, Math.min(0.1, distance)) * 4.3;
      speed = next;
      for (const m of modes) m.push(force);
    },
    release() {
      for (const m of modes) m.push(0.29 * speed);
      speed = 0;
    },
    offset(drop: number, fall: number, arm: number, pouch: number) {
      const trunk = support.offset + drop * (body.offset - support.offset);
      const hand = elbow.offset + fall * (cuff.offset - elbow.offset);
      const panel = trunk + fall * (hem.offset - trunk);
      return 900 * (panel + arm * (hand - panel) + pouch * (hood.offset - panel));
    },
  };
}

export function inertia() {
  const chest = new Spring(17, 0.036),
    shoulder = new Spring(22, 0.018),
    sleeve = new Spring(11, 0.12),
    hem = new Spring(15, 0.062),
    lip = new Spring(19, 0.14),
    tilt = new Spring(13, 0.088),
    side = new Spring(13, 0.088);
  const elbow = new Spring(14, 0.074);
  const horizontal = translationAxis(),
    vertical = translationAxis(),
    depth = translationAxis();
  const axes = [horizontal, vertical, depth];
  const modes = [
    sleeve,
    hem,
    lip,
    tilt,
    side,
    chest,
    shoulder,
    elbow,
    ...axes.flatMap((axis) => axis.modes),
  ];
  let enabled = false,
    active = false;
  let lastYaw = 0,
    elapsed = 0;
  // Input measured in fitted garment heights, with positive screen Y down.
  function translate(dx: number, dy: number, yaw: number, pitch: number, interval: number) {
    if (!enabled || (!dx && !dy)) return;
    const c = Math.cos(yaw),
      s = Math.sin(yaw),
      rise = dy * Math.sin(pitch);
    const dt = Math.max(0.004, Math.min(0.08, interval * 0.001));
    horizontal.drive(c * dx + s * rise, dt);
    vertical.drive(-dy * Math.cos(pitch), dt);
    depth.drive(-s * dx + c * rise, dt);
    active = true;
  }
  function release() {
    if (enabled) for (const axis of axes) axis.release();
  }
  function turn(yaw: number, pitch: number, azimuth = 0, interval = 16) {
    if (!enabled) return;
    const rate = (yaw * 16) / Math.max(8, Math.min(80, interval));
    const jerk = rate - lastYaw;
    lastYaw = rate;
    elapsed = 0;
    chest.push(yaw * 1.6 + jerk * 0.48);
    shoulder.push(yaw * 0.87 + jerk * 0.24);
    elbow.push(yaw * 3.4 + jerk * 0.54);
    sleeve.push(yaw * 4.8 + jerk * 0.63);
    hem.push(yaw * 2.7);
    lip.push(yaw * 6);
    // Pitch is around camera-right, so resolve the impulse into both
    // horizontal garment axes, including when viewed from behind.
    tilt.push(-pitch * 4 * Math.cos(azimuth));
    side.push(-pitch * 4 * Math.sin(azimuth));
    active = true;
  }
  function step(ms: number) {
    if (!active) return false;
    elapsed += ms;
    if (elapsed > 90) lastYaw = 0;
    for (let left = Math.min(64, ms); left > 0; left -= 6) {
      for (const spring of modes) spring.integrate(Math.min(6, left) * 0.001, !enabled);
    }
    active = modes.some((m) => !!m.velocity || !!m.offset);
    return true;
  }
  function bend(
    name: string,
    base: Float32Array,
    a: ArrayLike<number> & { [index: number]: number },
    suspension = 0,
    clip = 0,
  ) {
    const hood = name === "hood" || name === "rim" || name === "lining";
    for (let j = 0; j < a.length; j += 3) {
      const x = a[j]!,
        y = a[j + 1]!,
        z = a[j + 2]!,
        h = 440 - base[j + 1]!,
        ax = Math.abs(base[j]!);
      const reach = Math.min(1, Math.max(0, (h - 245) / 621));
      const arm = hood ? 0 : Math.min(1, Math.max(0, (ax - 225) / 100));
      const fall = reach * reach * (3 - 2 * reach);
      const support = Math.min(1, Math.max(0, (h - 125) / 194));
      const weight = (1 - suspension * (1 - support)) * (1 - 0.34 * clip);
      const trunk = (shoulder.offset * (1 - support) + chest.offset * support) * (1 - fall);
      // Constrain the sewn nape, let the rolled edge and upper pouch move.
      const opening = hood
        ? Math.min(1, Math.max(0, (-base[j + 2]! - 129) / 93, (132 - h) / 73))
        : 0;
      const along = arm * arm * (3 - 2 * arm) * Math.min(1, Math.max(0, (h - 169) / 193));
      const torso = trunk + fall * hem.offset;
      const twist =
        weight *
        (torso +
          along * (elbow.offset + (sleeve.offset - elbow.offset) * fall - torso) +
          opening * lip.offset * 0.67);
      const sway =
        weight * (0.11 + 0.27 * support + 0.62 * fall + 0.29 * opening + along * 0.23 * (1 - fall));
      const roll = tilt.offset * sway;
      const lean = side.offset * sway;
      const lever = Math.max(-240, y - 192) * 0.57;
      // Keep the side seam clear of the inner sleeve. Rotate around the vertical
      // axis and shorten the horizontal displacement near the armpit.
      const delta = twist * (z - 0.5 * x * twist) + lean * lever;
      // Resolve both sides of each join in bind space. Limit only the
      // differential movement toward the body, allowing it to travel too.
      const lateral = weight * horizontal.offset(support, fall, along, opening);
      const common = weight * horizontal.offset(support, fall, 0, opening);
      const guard = arm > 0 ? Math.max(0, Math.abs(x) - 235) : Infinity;
      const relative = delta + lateral - common;
      a[j] = x + common + Math.max(-guard, Math.min(guard, relative));
      a[j + 1] =
        y -
        (roll * z + lean * x) * 0.32 +
        (hood ? 0 : Math.abs(twist) * 13) +
        weight * vertical.offset(support, fall, along, opening) * (0.76 - 0.16 * fall);
      a[j + 2] =
        z -
        twist * (x + 0.5 * z * twist) +
        roll * lever +
        weight * depth.offset(support, fall, along, opening);
    }
  }
  return {
    translate,
    release,
    turn,
    step,
    bend,
    get active() {
      return active;
    },
    enable(value: boolean) {
      if (!value) {
        lastYaw = 0;
        for (const axis of axes) axis.stop();
      }
      enabled = value;
    },
  };
}
