import * as THREE from "three";

/** The other side's argument: a pair of scissors that waits, open, around the thread it would cut. */
export class Scissors {
  readonly group = new THREE.Group();
  readonly target = new THREE.Vector3();
  private readonly halves: THREE.Group[] = [];
  private readonly from = new THREE.Vector3();
  private side = 1;
  private here = 0;
  private want = 0;
  private open = 0.42;
  private time = 0;
  private cutting: { time: number; then: (() => void) | null } | null = null;

  constructor() {
    const steel = new THREE.MeshStandardMaterial({ color: "#d9dde2", metalness: 0.95, roughness: 0.22, side: THREE.DoubleSide });
    const grip = new THREE.MeshStandardMaterial({ color: "#20242b", roughness: 0.42, metalness: 0.1 });
    // The blades point along +x from the pivot; the handles run back along -x.
    for (const sign of [1, -1]) {
      const half = new THREE.Group();
      const blade = new THREE.Shape();
      blade.moveTo(-0.28, -0.1);
      blade.quadraticCurveTo(0.5, -0.17, 1.72, 0.012);
      blade.lineTo(1.72, 0.03);
      blade.lineTo(-0.28, 0.07);
      blade.closePath();
      const steelPart = new THREE.Mesh(new THREE.ExtrudeGeometry(blade, { depth: 0.035, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2 }), steel);
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.75, 6, 14), grip);
      arm.rotation.z = Math.PI / 2 + 0.2;
      arm.position.set(-0.68, 0.1, 0.02);
      const loop = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.085, 12, 36), grip);
      loop.scale.set(1.3, 1, 1);
      loop.position.set(-1.42, 0.3, 0.02);
      const inner = new THREE.Group();
      inner.add(steelPart, arm, loop);
      inner.scale.y = sign;
      half.add(inner);
      half.position.z = sign * 0.022;
      half.traverse(item => { item.castShadow = true; });
      this.halves.push(half);
      this.group.add(half);
    }
    const screw = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.13, 20), new THREE.MeshStandardMaterial({ color: "#c99a3b", metalness: 0.9, roughness: 0.3 }));
    screw.rotation.x = Math.PI / 2;
    this.group.add(screw);
    this.group.visible = false;
    this.group.scale.setScalar(0.86);
  }

  come(target: THREE.Vector3, side: number, width: number): void {
    this.target.copy(target);
    this.side = side;
    this.from.set(side * (width / 2 + 3), target.y - 1.2, 2.6);
    if (!this.group.visible) this.here = 0;
    this.want = 1;
    this.cutting = null;
    this.group.visible = true;
  }

  leave(now = false): void {
    this.want = 0;
    this.cutting = null;
    if (now) { this.here = 0; this.group.visible = false; }
  }

  snip(then: () => void): void { this.cutting = { time: 0, then }; }

  /** Returns true while it is moving. */
  step(dt: number): boolean {
    if (!this.group.visible) return false;
    this.time += dt;
    this.here += (this.want - this.here) * (1 - Math.exp(-dt * 5));
    if (this.want === 0 && this.here < 0.015) { this.group.visible = false; return false; }
    let wide = this.open + Math.sin(this.time * 2.1) * 0.035 + Math.max(0, Math.sin(this.time * 0.9) - 0.93) * -2.4;
    if (this.cutting) {
      this.cutting.time += dt;
      const t = this.cutting.time;
      wide = t < 0.22 ? this.open + t * 0.8 : Math.max(0.01, this.open + 0.17 - (t - 0.22) * 7.5);
      if (wide <= 0.06 && this.cutting.then) { const { then } = this.cutting; this.cutting.then = null; then(); }
    }
    this.halves[0].rotation.z = -wide / 1.6;
    this.halves[1].rotation.z = wide / 1.6;
    // The pivot sits back from the thread, so that the thread is between the blades.
    const reach = 0.62;
    const x = this.target.x + this.side * reach, y = this.target.y + 0.12, z = this.target.z + 0.2;
    this.group.position.set(
      this.from.x + (x - this.from.x) * this.here,
      this.from.y + (y - this.from.y) * this.here + Math.sin(this.time * 1.6) * 0.02,
      this.from.z + (z - this.from.z) * this.here,
    );
    const turn = (1 - this.here) * 1.2;
    this.group.rotation.set(0, -this.side * 0.24, this.side > 0 ? Math.PI + 0.24 + turn : -0.24 - turn);
    return true;
  }
}
