import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import type { Standing } from "../engine/case.ts";
import { rupees } from "../engine/money.ts";
import { POINTS, type CaseFile, type PointKey, type Proof, type SourceFile } from "../engine/types.ts";
import { card, cork, gap, lookOf, sign, slip, texture, twine, wood } from "./art.ts";
import { Cord, NODES, Plate, World, type Pose } from "./physics.ts";
import { Scissors } from "./scissors.ts";
import type { Sound } from "./sound.ts";

const SLIP = { w: 2.7, h: 1 };
const ROW = 1.08;
const RINGS = 26;
const SIDES = 6;

interface Slip { proof: Proof; point: PointKey; plate: Plate; mesh: THREE.Mesh; cord: Cord; pin: Pin; up: boolean; lift: number; hole: THREE.Mesh }
interface Hung { key: PointKey; plate: Plate; mesh: THREE.Mesh; cord: Cord; up: boolean; x: number; y: number }
interface Pin { mesh: THREE.Group; home: THREE.Vector3; speed: THREE.Vector3; loose: boolean; drop: number }

export interface Events {
  pull(id: string): void;
  back(id: string): void;
  fill(point: PointKey): void;
  hover(id: string | null): void;
  sum(): void;
  sound(name: Sound, volume?: number): void;
}

/** Where everything hangs, in board units, for a wide or a tall screen. */
function plan(tall: boolean) {
  const cardSize = tall ? { w: 3.02, h: 0.86 } : { w: 3.3, h: 0.95 };
  const signSize = tall ? { w: 6.1, h: 1.5 } : { w: 12.9, h: 1.42 };
  const offset = tall ? 0.13 : 0.38;
  const columns = tall ? [-1.63, 1.63, -1.63, 1.63] : [-5.6, -1.87, 1.87, 5.6];
  const cards = tall ? [-3.55, -3.55, -8.05, -8.05] : [-3.85, -3.85, -3.85, -3.85];
  const signY = tall ? -9.82 : -5.68;
  const floor = signY - signSize.h / 2 - (tall ? 0.5 : 0.62);
  const ties = tall ? [-0.055, 0.055, -0.42, 0.42] : columns.map(x => x / signSize.w);
  const cardTie = tall ? [0.478, -0.478, -0.3, 0.3] : [0, 0, 0, 0];
  return { cardSize, signSize, offset, columns, cards, signY, floor, ties, cardTie, width: tall ? 6.5 : 15.2, top: tall ? 0.62 : 0.5 };
}

export class Stage {
  readonly world = new World();
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(24, 1, 0.1, 200);
  /** Set by the film to take the camera over. */
  shot: { x: number; y: number; z: number; tx: number; ty: number; tz: number; roll: number } | null = null;
  timeScale = 1;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly sun = new THREE.DirectionalLight("#fff3dc", 2.5);
  private readonly boardGroup = new THREE.Group();
  private readonly pieces = new THREE.Group();
  private readonly scissors = new Scissors();
  private readonly twine = new THREE.MeshStandardMaterial({ map: twine(), roughness: 0.75 });
  private readonly brass = new THREE.MeshStandardMaterial({ color: "#dba638", metalness: 0.95, roughness: 0.24 });
  private layout = plan(false);
  private tall = false;
  private insets = { top: 70, bottom: 96 };
  private slips: Slip[] = [];
  private cards: Hung[] = [];
  private gaps: THREE.Mesh[] = [];
  private signPlate!: Plate;
  private signMesh!: THREE.Group;
  private signUp = true;
  private cordMeshes: { cord: Cord; mesh: THREE.Mesh }[] = [];
  private current: { made: CaseFile; files: SourceFile[]; standing: Standing; cut: ReadonlySet<PointKey> } | null = null;
  private later: { at: number; run: () => void }[] = [];
  private clock = 0;
  private last = 0;
  private quiet = 0;
  private shake = 0;
  private shownAmount = 0;
  private amountFrom = { value: 0, at: 0, to: 0 };
  private readonly eye = { x: 0, y: 0, zoom: 1, lean: 0, rise: 0 };
  private readonly aim = { x: 0, y: 0, zoom: 1, lean: 0, rise: 0 };
  private view = { cx: 0, cy: 0, distance: 20, unit: 0.01 };
  private held: { plate: Plate; slip?: Slip; x: number; y: number; moved: boolean } | null = null;
  private over: Slip | null = null;
  private readonly still = matchMedia("(prefers-reduced-motion: reduce)").matches;

  constructor(private readonly canvas: HTMLCanvasElement, private readonly events: Events) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.NoToneMapping;
    const studio = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = studio.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.32;
    this.scene.background = new THREE.Color("#3a2414");
    this.scene.add(new THREE.HemisphereLight("#fff8ea", "#9a7048", 1.15), this.sun, this.sun.target, this.boardGroup, this.pieces, this.scissors.group);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.radius = 5;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.02;
    this.buildBoard();
    this.listen();
    requestAnimationFrame(now => this.frame(now));
  }

  // ---------- the board itself

  private cork = cork();
  private corkMesh!: THREE.Mesh;
  private ledge!: THREE.Mesh;
  private skirt!: THREE.Mesh;

  private buildBoard(): void {
    const { map, bump } = this.cork;
    map.repeat.set(13, 13);
    bump.repeat.set(13, 13);
    this.corkMesh = new THREE.Mesh(new THREE.PlaneGeometry(54, 54), new THREE.MeshStandardMaterial({ map, bumpMap: bump, bumpScale: 1.1, roughness: 0.96 }));
    this.corkMesh.receiveShadow = true;
    const grain = wood();
    grain.repeat.set(4, 1);
    const timber = new THREE.MeshStandardMaterial({ map: grain, roughness: 0.62 });
    this.ledge = new THREE.Mesh(new THREE.BoxGeometry(54, 0.3, 1.5), timber);
    this.ledge.castShadow = this.ledge.receiveShadow = true;
    this.skirt = new THREE.Mesh(new THREE.BoxGeometry(54, 12, 0.3), timber);
    this.skirt.receiveShadow = true;
    this.boardGroup.add(this.corkMesh, this.ledge, this.skirt);
  }

  resize(): void {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    if (!w || !h) return;
    const tall = w < h * 1.05;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, tall ? 2.5 : 2));
    this.renderer.setSize(w, h, false);
    const style = getComputedStyle(document.documentElement);
    this.insets = { top: parseFloat(style.getPropertyValue("--bar")) || 70, bottom: parseFloat(style.getPropertyValue("--dock")) || 96 };
    const changed = tall !== this.tall;
    this.tall = tall;
    this.layout = plan(tall);
    const need = { w: this.layout.width, h: this.layout.top - this.layout.floor + 0.12 };
    const free = { w, h: h - this.insets.top - this.insets.bottom };
    const unit = Math.max(need.w / free.w, need.h / free.h);
    const middle = (this.layout.top + this.layout.floor - 0.12) / 2;
    const shift = (this.insets.top - this.insets.bottom) / 2 * unit;
    this.camera.aspect = w / h;
    this.view = { cx: 0, cy: middle + shift, distance: (h * unit) / 2 / Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)), unit };
    this.ledge.position.set(0, this.layout.floor - 0.15, 0.75);
    this.skirt.position.set(0, this.layout.floor - 6.3, 0.15);
    const reach = Math.max(w * unit, h * unit) / 2 + 2;
    this.sun.position.set(-7, this.view.cy + 11, 17);
    this.sun.target.position.set(0, this.view.cy, 0);
    Object.assign(this.sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 50 });
    this.sun.shadow.camera.updateProjectionMatrix();
    if (changed && this.current) {
      const { made, files, standing, cut } = this.current;
      this.show(made, files, standing, cut, false);
    }
    this.wake();
  }

  // ---------- putting a case up

  show(made: CaseFile, files: SourceFile[], standing: Standing, cut: ReadonlySet<PointKey>, enter: boolean, fresh: ReadonlySet<string> = new Set()): void {
    this.clear();
    this.current = { made, files, standing, cut };
    const { layout } = this;
    const world = this.world;
    world.plates = [];
    world.cords = [];
    enter &&= !this.still;

    const signHome: Pose = { x: 0, y: layout.signY, z: 0.14, angle: 0 };
    this.signPlate = new Plate(layout.signSize.w, layout.signSize.h, signHome, 0.16, 0.14);
    this.signPlate.air = 0.0004;
    this.shownAmount = standing.amount;
    this.amountFrom = { value: standing.amount, at: 0, to: standing.amount };
    this.signMesh = this.buildSign(made.them, standing.amount);
    this.pieces.add(this.signMesh);

    POINTS.forEach((key, column) => {
      const view = standing.points[column];
      const x = layout.columns[column], y = layout.cards[column];
      const plate = new Plate(layout.cardSize.w, layout.cardSize.h, { x, y, z: 0.17, angle: 0 }, 1, 0.17);
      plate.air = 0.004;
      const mesh = this.paper(card(made.points[key], plate.w, plate.h), plate.w, plate.h, 0.03, 0.02);
      this.pieces.add(mesh);
      const cord = new Cord(plate, layout.cardTie[column], -0.44, this.signPlate, layout.ties[column], 0.42);
      this.addCord(cord, 0.03);
      this.eyelet(mesh, layout.cardTie[column] * plate.w, -0.44 * plate.h);
      const thin = new THREE.Mesh(new THREE.CircleGeometry(0.075, 24), new THREE.MeshBasicMaterial({ color: "#f0a020" }));
      thin.name = "thin";
      thin.position.set(plate.w / 2 - 0.17, plate.h / 2 - 0.17, 0.035);
      mesh.add(thin);
      this.cards.push({ key, plate, mesh, cord, up: true, x, y });
      world.plates.push(plate);

      const proofs = made.proofs.filter(proof => proof.point === key && proof.side === "for").slice(0, 3);
      const count = proofs.length;
      proofs.forEach((proof, index) => {
        const row = count === 1 ? 1 : count === 2 ? index + 0.5 : index;
        const shift = count === 1 ? 0 : count === 2 ? (index ? layout.offset : -layout.offset) : [-layout.offset, layout.offset, 0][index];
        const tie = count === 1 ? 0 : count === 2 ? (index ? 0.43 : -0.43) : [-0.44, 0.44, 0][index];
        const angle = (((proof.line * 7 + index * 13) % 9) - 4) * 0.008;
        const home: Pose = { x: x + shift, y: y + 1.0 + (2.5 - row) * ROW - (this.tall ? 0.12 : 0), z: 0.05, angle };
        const paper = new Plate(SLIP.w, SLIP.h, home, 5, 0.28);
        paper.air = 0.012;
        const look = lookOf(proof, files.find(file => file.name === proof.source), made.me);
        const sheet = this.paper(slip(proof, look, SLIP.w, SLIP.h), SLIP.w, SLIP.h, 0.07, 0.05);
        sheet.userData = { slip: proof.id };
        this.pieces.add(sheet);
        const upper = new Cord(paper, tie, -0.46, plate, tie * SLIP.w / plate.w + shift / plate.w, 0.44);
        this.addCord(upper, view.state === "thread" ? 0.013 : 0.025);
        this.eyelet(mesh, tie * SLIP.w + shift, 0.44 * plate.h);
        const pin = this.pin(home);
        const hole = this.patch("back", home, proof.id);
        this.slips.push({ proof, point: key, plate: paper, mesh: sheet, cord: upper, pin, up: true, lift: 0, hole });
        world.plates.push(paper);
      });
      if (!count) {
        const empty = this.patch("+", { x, y: y + 1.0 + 1.5 * ROW, z: 0.02, angle: 0 }, "");
        empty.userData = { fill: key };
        empty.visible = true;
        this.gaps.push(empty);
      }
    });
    world.plates.push(this.signPlate);
    for (const hung of this.cards) hung.plate.release();
    this.signPlate.release();
    world.warm(0.6);

    if (enter) this.enter();
    this.signUp = true;
    this.update(standing, cut, !enter);
    for (const item of this.slips) {
      if (!fresh.has(item.proof.id) || !item.up) continue;
      // A card with nothing else to hang from waits where it is until this proof arrives.
      if (!this.slips.some(other => other.point === item.point && other.up && !fresh.has(other.proof.id))) this.hungFor(item).plate.fixed = true;
      item.plate.place({ x: 0, y: layout.floor - 3, z: 4, angle: 0.5 });
      this.pinBack(item);
    }
    this.wake();
  }

  private enter(): void {
    const { slips, cards, signPlate } = this;
    const fromTop = this.layout.top + 3;
    slips.forEach((item, index) => {
      item.plate.place({ x: item.plate.home.x * 0.5 + (Math.random() - 0.5) * 4, y: this.layout.floor - 4, z: 4, angle: (Math.random() - 0.5) * 2 });
      item.cord.stow();
      item.pin.mesh.visible = false;
      item.plate.flyHome(0.62, 0.1 + index * 0.075, () => {
        item.pin.mesh.visible = true;
        item.pin.drop = 1;
        this.events.sound("tack", 0.6);
      });
    });
    const landed = 0.1 + slips.length * 0.075 + 0.55;
    for (const [index, hung] of cards.entries()) {
      hung.cord.stow();
      hung.plate.place({ x: hung.x, y: fromTop, z: 3, angle: 0 });
      hung.plate.flyHome(0.6, landed + index * 0.06, () => {
        for (const item of slips) if (item.point === hung.key && item.up) item.cord.tie();
        hung.plate.release();
      });
    }
    signPlate.place({ x: 0, y: this.layout.floor - 5, z: 3, angle: 0.1 });
    signPlate.flyHome(0.75, landed + 0.4, () => {
      for (const hung of cards) if (hung.up) hung.cord.tie();
      signPlate.release(0, -1.5);
      this.thud(0.35);
    });
  }

  private clear(): void {
    this.later = [];
    this.pieces.traverse(item => {
      if (item instanceof THREE.Mesh) {
        item.geometry.dispose();
        const material = item.material as THREE.MeshStandardMaterial;
        if (material.map && material !== this.twine) { material.map.dispose(); material.dispose(); }
      }
    });
    this.pieces.clear();
    this.slips = [];
    this.cards = [];
    this.gaps = [];
    this.cordMeshes = [];
    this.held = this.over = null;
    this.scissors.leave(true);
  }

  // ---------- changing what holds

  /** Makes the board match the case: what lost its proof comes down, what got it back goes up. */
  update(standing: Standing, cut: ReadonlySet<PointKey>, quick = false): void {
    if (!this.current) return;
    this.current.standing = standing;
    this.current.cut = cut;
    const up = new Set(standing.points.flatMap(point => point.up));
    const wait = (seconds: number, run: () => void) => quick ? run() : this.after(seconds, run);
    let lost = false;

    for (const item of this.slips) {
      const want = up.has(item.proof.id);
      if (want === item.up) continue;
      item.up = want;
      if (!want) this.drop(item);
      else this.pinBack(item);
    }
    for (const [index, hung] of this.cards.entries()) {
      const view = standing.points[index];
      const want = view.state !== "gone";
      for (const item of this.slips) if (item.point === hung.key) this.thickness(item.cord, view.state === "thread" ? 0.013 : 0.025);
      // The same amber as "By a thread": this is the card it means.
      hung.mesh.getObjectByName("thin")!.visible = view.state === "thread" || view.disputed.length > 0;
      this.thickness(hung.cord, view.state === "thread" || view.disputed.length ? 0.016 : 0.03);
      if (want !== hung.up) {
        hung.up = want;
        if (!want) {
          lost = true;
          hung.plate.floor = this.layout.floor;
          wait(0.28, () => { hung.cord.snap(0); this.events.sound("snap", 0.7); });
        } else this.hoist(hung);
      }
    }
    const hold = standing.verdict !== "falls" && cut.size === 0;
    if (hold === this.signUp) return;
    this.signUp = hold;
    if (!hold) {
      this.signPlate.floor = this.layout.floor;
      for (const key of cut) this.cards.find(hung => hung.key === key)?.cord.snap(5);
      const start = quick ? 0 : lost || cut.size ? 1.15 : 0;
      const others = this.cards.filter(hung => hung.up && !cut.has(hung.key));
      others.forEach((hung, index) => wait(start + index * 0.16, () => { hung.cord.snap(5); this.events.sound("snap"); }));
      wait(start + others.length * 0.16 + 0.24, () => this.thud(1));
    } else {
      this.signPlate.flyHome(this.still ? 0.01 : 0.8, 0.25, () => {
        for (const hung of this.cards) hung.cord.tie();
        this.signPlate.release();
        this.signPlate.floor = null;
      });
    }
    if (quick) this.world.warm(1.5);
    this.wake();
  }

  private drop(item: Slip): void {
    const { pin, plate } = item;
    this.events.sound("pull");
    item.cord.snap(0);
    pin.loose = true;
    pin.speed.set((Math.random() - 0.5) * 3, 3.5 + Math.random() * 2, 7);
    plate.floor = null;
    if (this.held?.slip === item) plate.release();
    else plate.release((Math.random() - 0.5) * 3, 2.6, 7, (Math.random() - 0.5) * 3, -7);
    this.after(0.5, () => { if (!item.up) item.hole.visible = true; });
    this.wake();
  }

  private pinBack(item: Slip): void {
    item.hole.visible = false;
    item.cord.stow();
    item.pin.mesh.visible = false;
    item.pin.loose = false;
    item.pin.mesh.position.copy(item.pin.home);
    item.pin.mesh.rotation.set(Math.PI / 2, 0, 0);
    item.plate.flyHome(this.still ? 0.01 : 0.55, 0, () => {
      item.pin.mesh.visible = true;
      item.pin.drop = 1;
      this.events.sound("tack");
      const { plate } = this.hungFor(item);
      if (plate.flying) return;
      item.cord.tie();
      if (plate.fixed) plate.release();
    });
    this.wake();
  }

  private hungFor(item: Slip): Hung { return this.cards.find(hung => hung.key === item.point)!; }

  private hoist(hung: Hung): void {
    hung.plate.flyHome(this.still ? 0.01 : 0.7, 0.12, () => {
      for (const item of this.slips) if (item.point === hung.key && item.up) item.cord.tie();
      hung.plate.release();
      hung.plate.floor = null;
    });
  }

  /** Runs the sum on the sign to a new value. */
  amount(value: number): void {
    this.amountFrom = { value: this.shownAmount, at: this.clock, to: value };
    this.wake();
  }

  // ---------- the other side

  /** Brings the scissors to the thread that holds this point to the sign. */
  threaten(key: PointKey | null): void {
    const hung = this.cards.find(item => item.key === key);
    if (!hung) {
      this.scissors.leave();
      Object.assign(this.aim, { x: 0, y: 0, zoom: 1, lean: 0, rise: 0 });
    } else {
      const middle = this.cordMiddle(hung);
      const side = middle.x > 0.2 ? 1 : -1;
      this.scissors.come(middle, side, this.view.unit * this.canvas.clientWidth);
      const zoom = this.tall ? 1.12 : 1.42;
      Object.assign(this.aim, { x: middle.x * (this.tall ? 0.15 : 0.62), y: (middle.y - this.view.cy) * (this.tall ? 0.1 : 0.55), zoom, lean: -side * 0.1, rise: 0.05 });
    }
    this.wake();
  }

  snip(then: () => void): void {
    this.scissors.snip(() => { this.events.sound("snip"); then(); });
    this.wake();
  }

  private cordMiddle(hung: Hung): THREE.Vector3 {
    const i = (NODES >> 1) * 3;
    return new THREE.Vector3(hung.cord.at[i], hung.cord.at[i + 1], hung.cord.at[i + 2]);
  }

  // ---------- pieces

  private paper(art: HTMLCanvasElement, w: number, h: number, curl: number, side: number): THREE.Mesh {
    const shape = new THREE.PlaneGeometry(w, h, 12, 5);
    const at = shape.attributes.position;
    const twist = Math.random() - 0.5;
    for (let i = 0; i < at.count; i++) {
      const u = at.getX(i) / w, v = at.getY(i) / h;
      at.setZ(i, curl * (0.5 - v) ** 2 * (1 + twist * u * 2) + side * (2 * u) ** 4);
    }
    shape.computeVertexNormals();
    const material = new THREE.MeshStandardMaterial({
      map: texture(art), roughness: 0.92, side: THREE.DoubleSide, alphaTest: 0.5, alphaToCoverage: true, envMapIntensity: 0.4,
    });
    const mesh = new THREE.Mesh(shape, material);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    return mesh;
  }

  private buildSign(them: string, amount: number): THREE.Group {
    const { w, h } = this.layout.signSize;
    const group = new THREE.Group();
    group.matrixAutoUpdate = false;
    const outline = new THREE.Shape();
    const r = 0.16, x = w / 2, y = h / 2;
    outline.moveTo(-x + r, -y); outline.lineTo(x - r, -y); outline.quadraticCurveTo(x, -y, x, -y + r);
    outline.lineTo(x, y - r); outline.quadraticCurveTo(x, y, x - r, y); outline.lineTo(-x + r, y);
    outline.quadraticCurveTo(-x, y, -x, y - r); outline.lineTo(-x, -y + r); outline.quadraticCurveTo(-x, -y, -x + r, -y);
    const body = new THREE.Mesh(
      new THREE.ExtrudeGeometry(outline, { depth: 0.07, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 3 }),
      new THREE.MeshStandardMaterial({ color: "#1b3a69", roughness: 0.3, metalness: 0.15 }),
    );
    body.castShadow = true;
    const front = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshStandardMaterial({ map: texture(sign(them, rupees(amount), w, h)), roughness: 0.28, metalness: 0.05, alphaTest: 0.5, envMapIntensity: 1.3 }),
    );
    front.position.z = 0.104;
    front.receiveShadow = true;
    front.name = "front";
    group.add(body, front);
    for (const tie of this.layout.ties) this.eyelet(group, tie * w, 0.42 * h, 0.11);
    return group;
  }

  private repaint(value: number): void {
    const front = this.signMesh.getObjectByName("front") as THREE.Mesh;
    const material = front.material as THREE.MeshStandardMaterial;
    const { w, h } = this.layout.signSize;
    material.map!.image = sign(this.current!.made.them, rupees(value), w, h);
    material.map!.needsUpdate = true;
  }

  private ring = new THREE.TorusGeometry(0.06, 0.022, 8, 18);

  private eyelet(on: THREE.Object3D, x: number, y: number, z = 0.02): void {
    const ring = new THREE.Mesh(this.ring.clone(), this.brass);
    ring.position.set(x, y, z);
    on.add(ring);
  }

  private pin(home: Pose): Pin {
    const mesh = new THREE.Group();
    const head = new THREE.Mesh(new THREE.LatheGeometry([
      [0, 0.16], [0.07, 0.155], [0.105, 0.125], [0.1, 0.095], [0.055, 0.075], [0.05, 0.03], [0.085, 0.012], [0.085, 0], [0, 0],
    ].map(([x, y]) => new THREE.Vector2(x, y)), 24), this.brass);
    const needle = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.002, 0.2, 8), new THREE.MeshStandardMaterial({ color: "#ccc", metalness: 1, roughness: 0.25 }));
    needle.position.y = -0.1;
    head.castShadow = needle.castShadow = true;
    mesh.add(head, needle);
    const reach = SLIP.h * 0.4;
    const at = new THREE.Vector3(home.x - Math.sin(home.angle) * reach, home.y + Math.cos(home.angle) * reach, 0.07);
    mesh.position.copy(at);
    mesh.rotation.x = Math.PI / 2;
    this.pieces.add(mesh);
    return { mesh, home: at, speed: new THREE.Vector3(), loose: false, drop: 0 };
  }

  private patch(mark: "+" | "back", home: Pose, id: string): THREE.Mesh {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(SLIP.w, SLIP.h),
      new THREE.MeshBasicMaterial({ map: texture(gap(SLIP.w, SLIP.h, mark)), transparent: true, depthWrite: false }),
    );
    mesh.position.set(home.x, home.y, 0.012);
    mesh.rotation.z = home.angle;
    mesh.visible = false;
    mesh.userData = { back: id };
    this.pieces.add(mesh);
    return mesh;
  }

  private addCord(cord: Cord, thick: number): void {
    cord.thick = thick;
    this.world.cords.push(cord);
    const shape = new THREE.BufferGeometry();
    const count = RINGS * (SIDES + 1);
    shape.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    shape.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    const uv = new Float32Array(count * 2);
    const length = cord.rest;
    for (let r = 0; r < RINGS; r++) for (let s = 0; s <= SIDES; s++) {
      uv[(r * (SIDES + 1) + s) * 2] = s / SIDES;
      uv[(r * (SIDES + 1) + s) * 2 + 1] = (r / (RINGS - 1)) * length * 9;
    }
    shape.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    const index: number[] = [];
    for (let r = 0; r < RINGS - 1; r++) for (let s = 0; s < SIDES; s++) {
      const a = r * (SIDES + 1) + s, b = a + SIDES + 1;
      index.push(a, b, a + 1, b, b + 1, a + 1);
    }
    shape.setIndex(index);
    const mesh = new THREE.Mesh(shape, this.twine);
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    this.pieces.add(mesh);
    this.cordMeshes.push({ cord, mesh });
  }

  private thickness(cord: Cord, thick: number): void { cord.thick = thick; }

  // ---------- every frame

  private after(seconds: number, run: () => void): void { this.later.push({ at: this.clock + seconds, run }); }
  private thud(force: number): void {
    this.events.sound("thud", force);
    if (!this.still) this.shake = Math.max(this.shake, force);
  }

  wake(): void { this.quiet = 0; }

  private frame(now: number): void {
    requestAnimationFrame(next => this.frame(next));
    const dt = Math.min((now - this.last) / 1000, 0.05);
    this.last = now;
    if (this.manual || document.hidden) return;
    this.tick(dt);
  }

  /** The film steps time itself. */
  manual = false;

  tick(real: number): void {
    const dt = real * this.timeScale;
    if (this.quiet > 50 && !this.held) return;
    this.clock += dt;
    const due = this.later.filter(item => item.at <= this.clock);
    this.later = this.later.filter(item => item.at > this.clock);
    for (const item of due) item.run();

    this.world.step(dt);
    const cutting = this.scissors.step(dt);
    let busy = cutting || this.world.speed > 0.035 || this.later.length > 0;

    for (const item of this.slips) {
      const aim = this.over === item && item.up ? 1 : 0;
      if (Math.abs(aim - item.lift) > 0.002) { item.lift += (aim - item.lift) * Math.min(1, dt * 14); busy = true; }
      this.pose(item.mesh, item.plate, item.lift * 0.13, item.lift * 0.05);
      item.mesh.visible = !item.plate.gone;
      if (this.movePin(item.pin, item.lift, dt)) busy = true;
    }
    for (const hung of this.cards) this.pose(hung.mesh, hung.plate, 0, 0);
    if (this.signPlate) this.pose(this.signMesh, this.signPlate, 0, 0);
    for (const { cord, mesh } of this.cordMeshes) this.drawCord(cord, mesh);

    const run = this.amountFrom;
    if (run.to !== this.shownAmount) {
      const t = Math.min(1, (this.clock - run.at) / 0.9);
      const value = Math.round(run.value + (run.to - run.value) * (1 - (1 - t) ** 3));
      if (value !== this.shownAmount || t === 1) { this.shownAmount = t === 1 ? run.to : value; this.repaint(this.shownAmount); }
      busy = true;
    }
    for (const key of ["x", "y", "zoom", "lean", "rise"] as const) {
      const gap = this.aim[key] - this.eye[key];
      if (Math.abs(gap) > 0.0004) { this.eye[key] += gap * (1 - Math.exp(-dt * (this.still ? 60 : 4.2))); busy = true; }
    }
    this.shake *= Math.exp(-dt * 7);
    if (this.shake > 0.01) busy = true;
    this.look();
    this.renderer.render(this.scene, this.camera);
    this.quiet = busy || this.shot ? 0 : this.quiet + 1;
  }

  private look(): void {
    const { cx, cy, distance } = this.view;
    const jolt = this.shake * 0.07;
    if (this.shot) {
      const s = this.shot;
      this.camera.up.set(Math.sin(s.roll), Math.cos(s.roll), 0);
      this.camera.position.set(s.x + Math.sin(this.clock * 71) * jolt, s.y + Math.cos(this.clock * 83) * jolt, s.z);
      this.camera.lookAt(s.tx, s.ty, s.tz);
    } else {
      const e = this.eye;
      const d = distance / e.zoom;
      const x = cx + e.x + Math.sin(this.clock * 71) * jolt, y = cy + e.y + Math.cos(this.clock * 83) * jolt;
      this.camera.up.set(0, 1, 0);
      this.camera.position.set(x + Math.sin(e.lean) * d, y + Math.sin(e.rise) * d, d);
      this.camera.lookAt(x, y, 0);
    }
    this.camera.updateProjectionMatrix();
  }

  private readonly m = new THREE.Matrix4();

  private pose(mesh: THREE.Object3D, plate: Plate, lift: number, tilt: number): void {
    const a = plate.at;
    const c = [0, 1, 2].map(i => (a[i] + a[3 + i] + a[6 + i] + a[9 + i]) / 4);
    const u = new THREE.Vector3(a[3] - a[0], a[4] - a[1], a[5] - a[2]).normalize();
    const v = new THREE.Vector3(a[0] - a[9], a[1] - a[10], a[2] - a[11]).normalize();
    const n = new THREE.Vector3().crossVectors(u, v);
    if (tilt) { v.addScaledVector(n, -tilt).normalize(); n.crossVectors(u, v); }
    this.m.makeBasis(u, v, n).setPosition(c[0], c[1], c[2] + lift);
    mesh.matrix.copy(this.m);
    mesh.matrixWorldNeedsUpdate = true;
  }

  private movePin(pin: Pin, lift: number, dt: number): boolean {
    if (pin.loose) {
      if (pin.mesh.position.y < -16) { pin.mesh.visible = false; return false; }
      pin.speed.y -= 26 * dt;
      pin.mesh.position.addScaledVector(pin.speed, dt);
      pin.mesh.rotation.x += dt * 11;
      pin.mesh.rotation.z += dt * 6;
      return true;
    }
    pin.drop = pin.drop > 0.01 ? pin.drop * Math.exp(-dt * 26) : 0;
    pin.mesh.position.copy(pin.home);
    pin.mesh.position.z += pin.drop * 0.9 + lift * 0.13;
    return pin.drop > 0;
  }

  private drawCord(cord: Cord, mesh: THREE.Mesh): void {
    mesh.visible = !cord.hidden;
    if (cord.hidden) return;
    const position = mesh.geometry.attributes.position as THREE.BufferAttribute;
    const normal = mesh.geometry.attributes.normal as THREE.BufferAttribute;
    const at = cord.at;
    const point = (t: number, c: number) => {
      const i = Math.min(NODES - 2, Math.floor(t)), f = t - i;
      const p0 = at[Math.max(0, i - 1) * 3 + c], p1 = at[i * 3 + c], p2 = at[(i + 1) * 3 + c], p3 = at[Math.min(NODES - 1, i + 2) * 3 + c];
      return 0.5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (3 * p1 - p0 - 3 * p2 + p3) * f * f * f);
    };
    const cut = cord.cut;
    for (let r = 0; r < RINGS; r++) {
      let t = (r / (RINGS - 1)) * (NODES - 1);
      let size = cord.thick;
      if (cut !== null && t > cut && t < cut + 1) { t = t < cut + 0.5 ? cut : cut + 1; size = 0; }
      const ahead = Math.min(NODES - 1, t + 0.15), behind = Math.max(0, t - 0.15);
      const x = point(t, 0), y = point(t, 1), z = point(t, 2) + 0.035;
      let tx = point(ahead, 0) - point(behind, 0), ty = point(ahead, 1) - point(behind, 1), tz = point(ahead, 2) - point(behind, 2);
      const long = Math.hypot(tx, ty, tz) || 1;
      tx /= long; ty /= long; tz /= long;
      // Two directions square to the cord.
      let ax = ty, ay = -tx, az = 0;
      const flat = Math.hypot(ax, ay) || 1;
      ax /= flat; ay /= flat;
      const bx = ty * az - tz * ay, by = tz * ax - tx * az, bz = tx * ay - ty * ax;
      for (let s = 0; s <= SIDES; s++) {
        const angle = (s / SIDES) * Math.PI * 2;
        const cos = Math.cos(angle), sin = Math.sin(angle);
        const nx = ax * cos + bx * sin, ny = ay * cos + by * sin, nz = az * cos + bz * sin;
        const k = r * (SIDES + 1) + s;
        position.setXYZ(k, x + nx * size, y + ny * size, z + nz * size);
        normal.setXYZ(k, nx, ny, nz);
      }
    }
    position.needsUpdate = normal.needsUpdate = true;
  }

  // ---------- hands

  private readonly ray = new THREE.Raycaster();

  private hit(x: number, y: number): { slip?: Slip; hung?: Plate; back?: string; fill?: PointKey; point?: THREE.Vector3 } {
    const box = this.canvas.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2(((x - box.left) / box.width) * 2 - 1, 1 - ((y - box.top) / box.height) * 2), this.camera);
    for (const found of this.ray.intersectObjects(this.pieces.children, true)) {
      let top: THREE.Object3D = found.object;
      while (top.parent && top.parent !== this.pieces) top = top.parent;
      if (!top.visible) continue;
      const item = this.slips.find(entry => entry.mesh === top || entry.pin.mesh === top);
      if (item?.up && !item.plate.flying) return { slip: item, point: found.point };
      if (top.userData.back) return { back: top.userData.back };
      if (top.userData.fill) return { fill: top.userData.fill };
      const hung = this.cards.find(entry => entry.mesh === top)?.plate ?? (top === this.signMesh ? this.signPlate : undefined);
      if (hung) return { hung, point: found.point };
    }
    return {};
  }

  /** Where a slip, card or the sign is on the page, for labels and the keyboard ring. */
  where(target: { slip?: string; card?: PointKey; fill?: PointKey }): DOMRect | null {
    const item = target.slip ? this.slips.find(entry => entry.proof.id === target.slip) : undefined;
    const plate = item?.plate ?? this.cards.find(entry => entry.key === target.card)?.plate;
    const spot = this.gaps.find(mesh => mesh.userData.fill === target.fill)?.position;
    if (!plate && !spot) return null;
    const box = this.canvas.getBoundingClientRect();
    const at = new Float64Array(3);
    const corners = ([[-0.5, 0.5], [0.5, -0.5]] as const).map(([u, v]) => {
      const p = spot ? new THREE.Vector3(spot.x + u * SLIP.w, spot.y + v * SLIP.h, 0)
        : item ? new THREE.Vector3(item.plate.home.x + u * SLIP.w, item.plate.home.y + v * SLIP.h, 0.05)
          : (plate!.point(u, v, at), new THREE.Vector3(...at));
      p.project(this.camera);
      return [box.left + (p.x + 1) / 2 * box.width, box.top + (1 - p.y) / 2 * box.height];
    });
    return new DOMRect(corners[0][0], corners[0][1], corners[1][0] - corners[0][0], corners[1][1] - corners[0][1]);
  }

  /** The point on the page where the scissors wait. */
  get scissorsAt(): { x: number; y: number } {
    const p = this.scissors.target.clone().project(this.camera);
    const box = this.canvas.getBoundingClientRect();
    return { x: box.left + (p.x + 1) / 2 * box.width, y: box.top + (1 - p.y) / 2 * box.height };
  }

  point(id: string | null): void {
    this.over = this.slips.find(item => item.proof.id === id) ?? null;
    this.wake();
  }

  private reach(event: PointerEvent): { x: number; y: number } {
    const box = this.canvas.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2(((event.clientX - box.left) / box.width) * 2 - 1, 1 - ((event.clientY - box.top) / box.height) * 2), this.camera);
    const { origin, direction } = this.ray.ray;
    const t = (0.7 - origin.z) / direction.z;
    return { x: origin.x + direction.x * t, y: origin.y + direction.y * t };
  }

  private listen(): void {
    const { canvas } = this;
    canvas.addEventListener("pointerdown", event => {
      const found = this.hit(event.clientX, event.clientY);
      if (found.back) return this.events.back(found.back);
      if (found.fill) return this.events.fill(found.fill);
      const plate = found.slip?.plate ?? found.hung;
      if (!plate || !found.point) return;
      canvas.setPointerCapture(event.pointerId);
      const c = [0, 1].map(i => (plate.at[i] + plate.at[3 + i] + plate.at[6 + i] + plate.at[9 + i]) / 4);
      const grab = { u: clamp((found.point.x - c[0]) / plate.w), v: clamp((found.point.y - c[1]) / plate.h), ...this.reach(event), z: 0.7 };
      this.held = { plate, slip: found.slip, x: event.clientX, y: event.clientY, moved: false };
      if (!found.slip) plate.grab = grab;
      else this.held.plate.grab = null;
      this.pending = grab;
      this.wake();
    });
    canvas.addEventListener("pointermove", event => {
      if (this.held) {
        const far = Math.hypot(event.clientX - this.held.x, event.clientY - this.held.y);
        const at = this.reach(event);
        if (this.held.slip && !this.held.moved && far > 9) {
          this.held.moved = true;
          this.events.pull(this.held.slip.proof.id);
          this.held.plate.grab = { ...this.pending!, ...at };
        }
        if (this.held.plate.grab) Object.assign(this.held.plate.grab, at);
        this.wake();
        return;
      }
      if (event.pointerType === "touch") return;
      const found = this.hit(event.clientX, event.clientY);
      const next = found.slip ?? null;
      canvas.style.cursor = next || found.back || found.fill ? "pointer" : found.hung ? "grab" : "default";
      if (next !== this.over) {
        this.over = next;
        this.events.hover(next?.proof.id ?? null);
        this.wake();
      }
    });
    const release = (event: PointerEvent) => {
      const { held } = this;
      if (!held) return;
      held.plate.grab = null;
      this.held = null;
      const tapped = event.type === "pointerup" && Math.hypot(event.clientX - held.x, event.clientY - held.y) < 7;
      if (held.slip && !held.moved && event.type === "pointerup") this.events.pull(held.slip.proof.id);
      else if (tapped && held.plate === this.signPlate) this.events.sum();
      this.wake();
    };
    canvas.addEventListener("pointerup", release);
    canvas.addEventListener("pointercancel", release);
    canvas.addEventListener("pointerleave", () => { if (!this.held && this.over) { this.over = null; this.events.hover(null); this.wake(); } });
  }

  private pending: Plate["grab"] = null;
}

const clamp = (value: number) => Math.max(-0.45, Math.min(0.45, value));
