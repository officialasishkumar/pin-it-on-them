/** A small position-based solver: stiff plates (paper, cards, the sign) joined by cords that only pull. */

const GRAVITY = -26;
const LEAN = -7;
const STEP = 1 / 480;
const CORNERS = [[-0.5, 0.5], [0.5, 0.5], [0.5, -0.5], [-0.5, -0.5]] as const;

export interface Pose { x: number; y: number; z: number; angle: number }

export class Plate {
  readonly at = new Float64Array(12);
  readonly was = new Float64Array(12);
  fixed = true;
  /** Air drag across the face: high for paper, low for card and metal. */
  air = 0;
  gone = false;
  floor: number | null = null;
  grab: { u: number; v: number; x: number; y: number; z: number } | null = null;
  private flight: { from: Float64Array; time: number; delay: number; length: number; then: () => void } | null = null;

  constructor(readonly w: number, readonly h: number, public home: Pose, readonly inv: number, readonly back: number) {
    this.place(home);
  }

  private corners(pose: Pose): Float64Array {
    const out = new Float64Array(12);
    const cos = Math.cos(pose.angle), sin = Math.sin(pose.angle);
    CORNERS.forEach(([u, v], i) => {
      out[i * 3] = pose.x + u * this.w * cos - v * this.h * sin;
      out[i * 3 + 1] = pose.y + u * this.w * sin + v * this.h * cos;
      out[i * 3 + 2] = pose.z;
    });
    return out;
  }

  place(pose: Pose): void {
    this.at.set(this.corners(pose));
    this.was.set(this.at);
    this.flight = null;
    this.gone = false;
  }

  /** Lets go of the board, with a push. */
  release(vx = 0, vy = 0, vz = 0, twist = 0, tip = 0): void {
    this.fixed = false;
    this.flight = null;
    for (let i = 0; i < 4; i++) {
      const [u, v] = CORNERS[i];
      this.at[i * 3 + 2] = Math.max(this.at[i * 3 + 2], this.back);
      this.was[i * 3] = this.at[i * 3] - (vx - v * this.h * twist) * STEP;
      this.was[i * 3 + 1] = this.at[i * 3 + 1] - (vy + u * this.w * twist) * STEP;
      this.was[i * 3 + 2] = this.at[i * 3 + 2] - (vz + v * tip) * STEP;
    }
  }

  /** Carries the plate back to where it hangs. */
  flyHome(length: number, delay: number, then: () => void): void {
    if (this.gone) {
      this.place({ x: this.home.x + (Math.random() - 0.5) * 3, y: this.home.y - 9, z: 1.5, angle: (Math.random() - 0.5) * 1.5 });
    }
    this.fixed = true;
    this.floor = null;
    this.flight = { from: this.at.slice(), time: 0, delay, length, then };
  }

  get flying(): boolean { return this.flight !== null; }

  point(u: number, v: number, out: Float64Array, o = 0): void {
    const a = this.at;
    const k0 = (0.5 - u) * (0.5 + v), k1 = (0.5 + u) * (0.5 + v), k2 = (0.5 + u) * (0.5 - v), k3 = (0.5 - u) * (0.5 - v);
    for (let c = 0; c < 3; c++) out[o + c] = a[c] * k0 + a[3 + c] * k1 + a[6 + c] * k2 + a[9 + c] * k3;
  }

  /** Pushes the point (u, v) by a vector, spread over the corners. */
  push(u: number, v: number, dx: number, dy: number, dz: number, still = false): void {
    const k = [(0.5 - u) * (0.5 + v), (0.5 + u) * (0.5 + v), (0.5 + u) * (0.5 - v), (0.5 - u) * (0.5 - v)];
    for (let i = 0; i < 4; i++) {
      this.at[i * 3] += dx * k[i];
      this.at[i * 3 + 1] += dy * k[i];
      this.at[i * 3 + 2] += dz * k[i];
      if (!still) continue;
      this.was[i * 3] += dx * k[i];
      this.was[i * 3 + 1] += dy * k[i];
      this.was[i * 3 + 2] += dz * k[i];
    }
  }

  ease(u: number, v: number): number {
    if (this.fixed) return 0;
    const k = [(0.5 - u) * (0.5 + v), (0.5 + u) * (0.5 + v), (0.5 + u) * (0.5 - v), (0.5 - u) * (0.5 - v)];
    return this.inv * (k[0] * k[0] + k[1] * k[1] + k[2] * k[2] + k[3] * k[3]);
  }

  fly(dt: number): void {
    const flight = this.flight;
    if (!flight) return;
    flight.time += dt;
    const t = Math.min(1, Math.max(0, (flight.time - flight.delay) / flight.length));
    const s = 1 - (1 - t) ** 3;
    const to = this.corners(this.home);
    const lift = Math.sin(Math.PI * s) * 0.9;
    for (let i = 0; i < 12; i++) this.at[i] = flight.from[i] + (to[i] - flight.from[i]) * s + (i % 3 === 2 ? lift : 0);
    this.was.set(this.at);
    if (t === 1) {
      this.flight = null;
      flight.then();
    }
  }

  move(): void {
    if (this.fixed || this.gone) return;
    const { at, was } = this;
    // Face normal, for air drag.
    const ux = at[3] - at[0], uy = at[4] - at[1], uz = at[5] - at[2];
    const vx = at[0] - at[9], vy = at[1] - at[10], vz = at[2] - at[11];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const size = Math.hypot(nx, ny, nz) || 1;
    nx /= size; ny /= size; nz /= size;
    for (let i = 0; i < 12; i += 3) {
      let dx = (at[i] - was[i]) * 0.9988, dy = (at[i + 1] - was[i + 1]) * 0.9994, dz = (at[i + 2] - was[i + 2]) * 0.9985;
      const across = (dx * nx + dy * ny + dz * nz) * this.air;
      dx -= nx * across; dy -= ny * across; dz -= nz * across;
      was[i] = at[i]; was[i + 1] = at[i + 1]; was[i + 2] = at[i + 2];
      at[i] += dx;
      at[i + 1] += dy + GRAVITY * STEP * STEP;
      at[i + 2] += dz + LEAN * STEP * STEP;
    }
  }

  /** Puts the corners back into a flat rectangle and keeps them in front of the board and above the ledge. */
  settle(): void {
    if (this.fixed || this.gone) return;
    const { at, was } = this;
    if (this.grab) {
      const spot = new Float64Array(3);
      this.point(this.grab.u, this.grab.v, spot);
      const pull = 0.06;
      this.push(this.grab.u, this.grab.v, (this.grab.x - spot[0]) * pull, (this.grab.y - spot[1]) * pull, (this.grab.z - spot[2]) * pull);
    }
    for (let i = 0; i < 12; i += 3) {
      if (at[i + 2] < this.back) {
        // No bounce off the board: what it gains by being moved out must not become speed.
        was[i + 2] = Math.min(this.back, was[i + 2] + this.back - at[i + 2]);
        at[i + 2] = this.back;
        was[i] += (at[i] - was[i]) * 0.004;
      }
      if (this.floor !== null && at[i + 1] < this.floor && at[i + 2] < 1.4) {
        at[i + 1] = this.floor;
        was[i + 1] = at[i + 1] + (at[i + 1] - was[i + 1]) * 0.25;
        was[i] = at[i] - (at[i] - was[i]) * 0.9;
        was[i + 2] = at[i + 2] - (at[i + 2] - was[i + 2]) * 0.9;
      }
    }
    let cx = 0, cy = 0, cz = 0;
    for (let i = 0; i < 12; i += 3) { cx += at[i] / 4; cy += at[i + 1] / 4; cz += at[i + 2] / 4; }
    const u = [0, 0, 0], v = [0, 0, 0];
    for (let c = 0; c < 3; c++) {
      u[c] = at[3 + c] + at[6 + c] - at[c] - at[9 + c];
      v[c] = at[c] + at[3 + c] - at[6 + c] - at[9 + c];
    }
    unit(u); unit(v);
    const e = [u[0] + v[0], u[1] + v[1], u[2] + v[2]], f = [u[0] - v[0], u[1] - v[1], u[2] - v[2]];
    unit(e); unit(f);
    for (let i = 0; i < 4; i++) {
      const a = CORNERS[i][0] * this.w * Math.SQRT1_2, b = CORNERS[i][1] * this.h * Math.SQRT1_2;
      at[i * 3] = cx + (e[0] + f[0]) * a + (e[0] - f[0]) * b;
      at[i * 3 + 1] = cy + (e[1] + f[1]) * a + (e[1] - f[1]) * b;
      at[i * 3 + 2] = cz + (e[2] + f[2]) * a + (e[2] - f[2]) * b;
    }
    if (cy < -14) this.gone = true;
  }

  get speed(): number {
    if (this.flight) return 1;
    if (this.fixed || this.gone) return 0;
    let most = 0;
    for (let i = 0; i < 12; i++) most = Math.max(most, Math.abs(this.at[i] - this.was[i]));
    return most / STEP;
  }
}

function unit(v: number[]): void {
  const size = Math.hypot(v[0], v[1], v[2]) || 1;
  v[0] /= size; v[1] /= size; v[2] /= size;
}

export const NODES = 11;

/** A cord between two plates. The pull is solved between its ends; the nodes only make it look like a cord. */
export class Cord {
  readonly at = new Float64Array(NODES * 3);
  readonly was = new Float64Array(NODES * 3);
  /** Holding both ends. */
  tied = true;
  /** Where it was cut: nodes up to this one stay with the top end. 0 = came off the top, NODES - 1 = off the bottom. */
  cut: number | null = null;
  hidden = false;
  thick = 0.024;
  rest: number;
  private readonly ends = new Float64Array(6);

  constructor(
    readonly top: Plate, readonly tu: number, readonly tv: number,
    readonly low: Plate, readonly lu: number, readonly lv: number,
  ) {
    this.rest = this.measure() * 1.004;
    this.straighten();
  }

  private measure(): number {
    this.top.point(this.tu, this.tv, this.ends, 0);
    this.low.point(this.lu, this.lv, this.ends, 3);
    return Math.hypot(this.ends[3] - this.ends[0], this.ends[4] - this.ends[1], this.ends[5] - this.ends[2]);
  }

  straighten(): void {
    this.measure();
    for (let i = 0; i < NODES; i++) {
      const t = i / (NODES - 1);
      for (let c = 0; c < 3; c++) this.at[i * 3 + c] = this.ends[c] + (this.ends[3 + c] - this.ends[c]) * t;
    }
    this.was.set(this.at);
  }

  /** Put away until it is tied again: it neither shows nor pulls. */
  stow(): void {
    this.hidden = true;
    this.tied = false;
  }

  tie(): void {
    this.cut = null;
    this.tied = true;
    this.hidden = false;
    this.straighten();
  }

  snap(node: number): void {
    if (this.cut !== null) return;
    this.tied = false;
    this.cut = node;
    // The loose ends whip to one side; a cord left perfectly straight would balance on its end.
    const side = Math.random() < 0.5 ? -1 : 1;
    for (let i = 0; i < NODES; i++) {
      const loose = i <= node ? i / Math.max(1, node) : (NODES - 1 - i) / (NODES - 1 - node);
      this.was[i * 3] = this.at[i * 3] - side * loose * (0.02 + Math.random() * 0.02);
      this.was[i * 3 + 2] = this.at[i * 3 + 2] - loose * 0.012;
    }
  }

  pull(): void {
    if (!this.tied) return;
    const length = this.measure();
    if (length <= this.rest) return;
    const a = this.top.ease(this.tu, this.tv), b = this.low.ease(this.lu, this.lv);
    if (a + b === 0) return;
    // A cord far too long (just tied to something that had dropped) is reeled in, and that gives no speed.
    const over = length - this.rest;
    const reel = over > 0.12;
    const k = (reel ? 0.012 : over) / (length * (a + b));
    const dx = (this.ends[3] - this.ends[0]) * k, dy = (this.ends[4] - this.ends[1]) * k, dz = (this.ends[5] - this.ends[2]) * k;
    if (a) this.top.push(this.tu, this.tv, dx * this.top.inv, dy * this.top.inv, dz * this.top.inv, reel);
    if (b) this.low.push(this.lu, this.lv, -dx * this.low.inv, -dy * this.low.inv, -dz * this.low.inv, reel);
  }

  /** Moves the nodes once a frame. */
  drape(dt: number): void {
    this.measure();
    const { at, was } = this;
    const topHeld = this.cut === null || this.cut > 0, lowHeld = this.cut === null || this.cut < NODES - 1;
    const steps = 4;
    const h = dt / steps;
    const length = this.rest / (NODES - 1);
    for (let s = 0; s < steps; s++) {
      for (let i = 0; i < NODES * 3; i += 3) {
        for (let c = 0; c < 3; c++) {
          const now = at[i + c];
          at[i + c] += (now - was[i + c]) * 0.985 + (c === 1 ? GRAVITY : c === 2 ? LEAN : 0) * h * h;
          was[i + c] = now;
        }
      }
      for (let round = 0; round < 7; round++) {
        if (topHeld) for (let c = 0; c < 3; c++) at[c] = this.ends[c];
        if (lowHeld) for (let c = 0; c < 3; c++) at[(NODES - 1) * 3 + c] = this.ends[3 + c];
        for (let i = 0; i < NODES - 1; i++) {
          if (this.cut !== null && i === this.cut) continue;
          const p = i * 3, q = p + 3;
          const dx = at[q] - at[p], dy = at[q + 1] - at[p + 1], dz = at[q + 2] - at[p + 2];
          const size = Math.hypot(dx, dy, dz) || 1e-6;
          const k = (size - length) / size / 2;
          at[p] += dx * k; at[p + 1] += dy * k; at[p + 2] += dz * k;
          at[q] -= dx * k; at[q + 1] -= dy * k; at[q + 2] -= dz * k;
        }
        for (let i = 2; i < NODES * 3; i += 3) if (at[i] < 0.06) at[i] = 0.06;
      }
      if (topHeld) for (let c = 0; c < 3; c++) at[c] = this.ends[c];
      if (lowHeld) for (let c = 0; c < 3; c++) at[(NODES - 1) * 3 + c] = this.ends[3 + c];
    }
  }

  get speed(): number {
    let most = 0;
    for (let i = 0; i < NODES * 3; i++) most = Math.max(most, Math.abs(this.at[i] - this.was[i]));
    return most * 240;
  }
}

export class World {
  plates: Plate[] = [];
  cords: Cord[] = [];
  private spare = 0;

  step(dt: number): void {
    this.spare = Math.min(this.spare + dt, 1 / 20);
    for (const plate of this.plates) plate.fly(dt);
    while (this.spare >= STEP) {
      this.spare -= STEP;
      for (const plate of this.plates) plate.move();
      for (let round = 0; round < 2; round++) {
        for (const cord of this.cords) cord.pull();
        for (const plate of this.plates) plate.settle();
      }
    }
    for (const cord of this.cords) if (!cord.hidden) cord.drape(Math.min(dt, 1 / 30));
  }

  /** Runs ahead to a standstill, so the first frame is already hanging. */
  warm(seconds: number): void {
    for (let t = 0; t < seconds; t += 1 / 60) this.step(1 / 60);
  }

  get speed(): number {
    let most = 0;
    for (const plate of this.plates) most = Math.max(most, plate.speed);
    for (const cord of this.cords) if (!cord.hidden) most = Math.max(most, cord.speed);
    return most;
  }
}
