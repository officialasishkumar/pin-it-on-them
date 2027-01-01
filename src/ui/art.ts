import * as THREE from "three";
import type { Proof, SourceFile } from "../engine/types.ts";

/** Pixels for one unit of the board. */
const PX = 230;
const INK = "#2b2620";

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const el = document.createElement("canvas");
  el.width = Math.round(w * PX);
  el.height = Math.round(h * PX);
  const ctx = el.getContext("2d")!;
  ctx.scale(PX, PX);
  return [el, ctx];
}

export function texture(el: HTMLCanvasElement): THREE.CanvasTexture {
  const map = new THREE.CanvasTexture(el);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

/** Same numbers every time, so a slip always tears the same way. */
function seeded(text: string): () => number {
  let state = 2166136261;
  for (let i = 0; i < text.length; i++) state = Math.imul(state ^ text.charCodeAt(i), 16777619);
  return () => {
    state = Math.imul(state ^ (state >>> 15), 2246822507) ^ Math.imul(state ^ (state >>> 13), 3266489909);
    return ((state ^= state >>> 16) >>> 0) / 4294967296;
  };
}

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > width) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

/** Sets text as large as fits, then cuts it with an ellipsis if it still does not. */
function fit(ctx: CanvasRenderingContext2D, text: string, font: (size: number) => string, sizes: number[], width: number, most: number | ((size: number) => number)) {
  const rowsAt = typeof most === "number" ? () => most : most;
  const rows = rowsAt(sizes.at(-1)!);
  for (const size of sizes) {
    ctx.font = font(size);
    const lines = wrap(ctx, text, width);
    if (lines.length <= rowsAt(size) && lines.every(line => ctx.measureText(line).width <= width)) return { lines, size };
  }
  const size = sizes.at(-1)!;
  ctx.font = font(size);
  const lines = wrap(ctx, text, width).slice(0, rows);
  let last = lines[rows - 1] ?? "";
  while (last && ctx.measureText(`${last}…`).width > width) last = last.slice(0, -1);
  lines[rows - 1] = `${last.trimEnd()}…`;
  return { lines, size };
}

function speckle(ctx: CanvasRenderingContext2D, random: () => number, w: number, h: number, strength: number): void {
  for (let i = 0; i < w * h * 90; i++) {
    ctx.fillStyle = `rgba(${random() > 0.5 ? "90,70,40" : "255,255,255"},${random() * strength})`;
    ctx.fillRect(random() * w, random() * h, 0.02 + random() * 0.02, 0.008);
  }
}

const shortDate = (iso?: string) => iso ? new Date(`${iso}T12:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : "";

export type Look = "bubble-me" | "bubble-them" | "bill" | "mail" | "sms" | "photo";

export function lookOf(proof: Proof, file: SourceFile | undefined, me: string): Look {
  if (file?.kind === "chat") return proof.who === me ? "bubble-me" : "bubble-them";
  if (file?.kind === "mail") return "mail";
  if (file?.kind === "picture") return "photo";
  if (/\b(sms|upi|bank)\b/i.test(file?.name ?? "")) return "sms";
  return "bill";
}

export function slip(proof: Proof, look: Look, w: number, h: number): HTMLCanvasElement {
  const [el, ctx] = canvas(w, h);
  const random = seeded(proof.source + proof.quote);
  const pad = 0.17;
  const bubble = look.startsWith("bubble");
  const shape = new Path2D();
  if (bubble) {
    shape.roundRect(0.03, 0.03, w - 0.06, h - 0.06, 0.17);
  } else if (look === "sms") {
    shape.moveTo(0.02, 0.02);
    shape.lineTo(w - 0.02, 0.02);
    shape.lineTo(w - 0.02, h - 0.07);
    for (let x = w - 0.02, up = true; x > 0.02; x -= 0.065, up = !up) shape.lineTo(x, up ? h - 0.07 : h - 0.02);
    shape.closePath();
  } else {
    // A torn strip: clean at the sides, rough where it was torn.
    shape.moveTo(0.02, 0.05);
    for (let x = 0.02; x < w - 0.02; x += 0.07) shape.lineTo(x, 0.025 + random() * 0.045);
    shape.lineTo(w - 0.02, 0.05);
    shape.lineTo(w - 0.02, h - 0.05);
    for (let x = w - 0.02; x > 0.02; x -= 0.07) shape.lineTo(x, h - 0.025 - random() * 0.045);
    shape.closePath();
  }
  const paper = { "bubble-me": "#dcf3cf", "bubble-them": "#fdfcf8", bill: "#f6ecd2", mail: "#f4f6f8", sms: "#eef1ee", photo: "#fbfaf6" }[look];
  ctx.fillStyle = paper;
  ctx.fill(shape);
  ctx.save();
  ctx.clip(shape);
  speckle(ctx, random, w, h, bubble ? 0.05 : 0.11);
  if (look === "mail") {
    ctx.fillStyle = "#c9573f";
    for (let x = -0.1; x < w; x += 0.34) {
      ctx.fillStyle = Math.round(x / 0.34) % 2 ? "#4a6fa5" : "#c9573f";
      ctx.beginPath();
      ctx.moveTo(x, h); ctx.lineTo(x + 0.2, h); ctx.lineTo(x + 0.26, h - 0.065); ctx.lineTo(x + 0.06, h - 0.065);
      ctx.fill();
    }
  }
  ctx.restore();

  const face = bubble || look === "sms" || look === "photo" ? "Hind" : "'Special Elite'";
  const font = (size: number) => `500 ${size}px ${face}, Hind, sans-serif`;
  const top = 0.2;
  const { lines, size } = fit(ctx, proof.quote, font, bubble ? [0.24, 0.215, 0.19, 0.168] : [0.215, 0.19, 0.165], w - pad * 2, size => size < 0.18 ? 3 : 2);
  const lead = size * 1.16;
  const block = lines.length * lead;
  const room = h - top - 0.27;
  let y = top + Math.max(0, (room - block) / 2) + size * 0.86;
  for (const line of lines) {
    if (!bubble) {
      ctx.fillStyle = "rgba(255,222,64,.62)";
      ctx.fillRect(pad - 0.04, y - size * 0.78, ctx.measureText(line).width + 0.08, size * 1.02);
    }
    ctx.fillStyle = INK;
    ctx.fillText(line, pad, y);
    y += lead;
  }
  ctx.font = `500 0.135px Hind, sans-serif`;
  ctx.fillStyle = "rgba(43,38,32,.62)";
  const meta = bubble ? `${proof.who?.split(" ")[0] ?? ""}  ${shortDate(proof.date)}`.trim() : proof.source.replace(/\.[a-z0-9]+$/i, "");
  ctx.textAlign = bubble ? "right" : "left";
  ctx.fillText(meta.length > 34 ? `${meta.slice(0, 33)}…` : meta, bubble ? w - pad : pad, h - 0.13);
  return el;
}

export function card(text: string, w: number, h: number): HTMLCanvasElement {
  const [el, ctx] = canvas(w, h);
  const random = seeded(text);
  const shape = new Path2D();
  shape.roundRect(0.02, 0.02, w - 0.04, h - 0.04, 0.05);
  ctx.fillStyle = "#fffdf6";
  ctx.fill(shape);
  ctx.save();
  ctx.clip(shape);
  speckle(ctx, random, w, h, 0.05);
  ctx.fillStyle = "rgba(196,54,58,.75)";
  ctx.fillRect(0, 0.2, w, 0.018);
  ctx.fillStyle = "rgba(74,111,165,.25)";
  for (let y = 0.45; y < h; y += 0.27) ctx.fillRect(0, y, w, 0.01);
  ctx.restore();
  const { lines, size } = fit(ctx, text, s => `700 ${s}px Kalam, cursive`, [0.33, 0.29, 0.255, 0.225], w - 0.34, 2);
  ctx.fillStyle = "#1d2b53";
  ctx.textAlign = "center";
  const lead = size * 1.06;
  let y = 0.2 + (h - 0.2 - lines.length * lead) / 2 + size * 0.82;
  for (const line of lines) {
    ctx.fillText(line, w / 2, y);
    y += lead;
  }
  return el;
}

/** The demand: an enamel plate, like an old house or railway sign. */
export function sign(them: string, amount: string, w: number, h: number): HTMLCanvasElement {
  const [el, ctx] = canvas(w, h);
  const random = seeded(them);
  const glaze = ctx.createLinearGradient(0, 0, w * 0.35, h * 2.4);
  glaze.addColorStop(0, "#1d4685"); glaze.addColorStop(0.35, "#143263"); glaze.addColorStop(0.52, "#1b4381"); glaze.addColorStop(1, "#0f2850");
  ctx.fillStyle = glaze;
  ctx.beginPath();
  ctx.roundRect(0, 0, w, h, 0.16);
  ctx.fill();
  ctx.strokeStyle = "#f5efdc";
  ctx.lineWidth = 0.045;
  ctx.beginPath();
  ctx.roundRect(0.1, 0.1, w - 0.2, h - 0.2, 0.1);
  ctx.stroke();
  ctx.fillStyle = "#f5efdc";
  ctx.textBaseline = "alphabetic";
  const words = `${them} owes me`;
  const type = (size: number) => `400 ${size}px 'Yatra One', Hind, serif`;
  if (w > 8) {
    const size = 0.98;
    ctx.font = type(size);
    const money = ctx.measureText(amount).width;
    const { lines, size: small } = fit(ctx, words, type, [0.74, 0.66, 0.58, 0.5, 0.42], w - money - 1.5, 1);
    ctx.font = type(small);
    const left = ctx.measureText(lines[0]).width;
    const start = (w - left - money - 0.5) / 2;
    ctx.fillText(lines[0], start, h / 2 + small * 0.33);
    ctx.font = type(size);
    ctx.fillStyle = "#ffd34d";
    ctx.fillText(amount, start + left + 0.5, h / 2 + size * 0.34);
  } else {
    ctx.textAlign = "center";
    const { lines, size } = fit(ctx, words, type, [0.42, 0.37, 0.32, 0.27], w - 0.8, 1);
    ctx.fillText(lines[0], w / 2, 0.37 + size * 0.5);
    ctx.font = type(0.8);
    ctx.fillStyle = "#ffd34d";
    ctx.fillText(amount, w / 2, h - 0.3);
  }
  // Chips in the enamel, at the edges.
  for (let i = 0; i < 26; i++) {
    const side = random();
    const x = side < 0.5 ? random() * w : side < 0.75 ? random() * 0.06 : w - random() * 0.06;
    const y = side < 0.25 ? random() * 0.05 : side < 0.5 ? h - random() * 0.05 : random() * h;
    ctx.fillStyle = random() > 0.4 ? "#3a2a20" : "#6b4630";
    ctx.beginPath();
    ctx.ellipse(x, y, 0.02 + random() * 0.05, 0.015 + random() * 0.03, random() * 3, 0, 7);
    ctx.fill();
  }
  return el;
}

/** What is left where nothing is pinned: a gap to fill. */
export function gap(w: number, h: number, mark: "+" | "back"): HTMLCanvasElement {
  const [el, ctx] = canvas(w, h);
  ctx.strokeStyle = "rgba(70,40,15,.55)";
  ctx.fillStyle = mark === "+" ? "rgba(60,34,12,.2)" : "rgba(255,236,200,.13)";
  ctx.lineWidth = 0.028;
  ctx.setLineDash([0.1, 0.075]);
  ctx.beginPath();
  ctx.roundRect(0.04, 0.04, w - 0.08, h - 0.08, 0.1);
  ctx.fill();
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = "rgba(58,32,12,.8)";
  ctx.lineWidth = 0.05;
  ctx.lineCap = "round";
  ctx.beginPath();
  const x = w / 2, y = h / 2;
  if (mark === "+") {
    ctx.moveTo(x - 0.16, y); ctx.lineTo(x + 0.16, y);
    ctx.moveTo(x, y - 0.16); ctx.lineTo(x, y + 0.16);
  } else {
    ctx.arc(x, y + 0.02, 0.15, -2.5, 2.4);
    ctx.moveTo(x - 0.17, y - 0.19); ctx.lineTo(x - 0.13, y - 0.06); ctx.lineTo(x + 0.005, y - 0.09);
  }
  ctx.stroke();
  return el;
}

export function cork(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const size = 1024;
  const random = seeded("cork");
  const make = () => {
    const el = document.createElement("canvas");
    el.width = el.height = size;
    return [el, el.getContext("2d")!] as const;
  };
  const [color, c] = make();
  const [height, b] = make();
  c.fillStyle = "#bd8a52";
  c.fillRect(0, 0, size, size);
  b.fillStyle = "#808080";
  b.fillRect(0, 0, size, size);
  const tones = ["#c99a62", "#b58149", "#cfa26b", "#a9753f", "#c08d55", "#99673a", "#d3a874"];
  for (let i = 0; i < 15000; i++) {
    const x = random() * size, y = random() * size, r = 2 + random() ** 2 * 10;
    const tone = Math.floor(random() * tones.length);
    const shape = [r, r * (0.45 + random() * 0.5), random() * 3] as const;
    c.globalAlpha = 0.2 + random() * 0.4;
    c.fillStyle = tones[tone];
    const level = Math.round(90 + random() * 90);
    b.globalAlpha = 0.5;
    b.fillStyle = `rgb(${level},${level},${level})`;
    // Drawn again across each edge, so the tile has no seam.
    for (const ox of [0, x < 14 ? size : x > size - 14 ? -size : 0]) for (const oy of [0, y < 14 ? size : y > size - 14 ? -size : 0]) {
      for (const ctx of [c, b]) {
        ctx.beginPath();
        ctx.ellipse(x + ox, y + oy, shape[0], shape[1], shape[2], 0, 7);
        ctx.fill();
      }
    }
  }
  for (let i = 0; i < 900; i++) {
    const x = random() * size, y = random() * size;
    c.globalAlpha = 0.55;
    c.fillStyle = "#5d3615";
    b.globalAlpha = 0.9;
    b.fillStyle = "#202020";
    for (const ctx of [c, b]) {
      ctx.beginPath();
      ctx.ellipse(x, y, 1 + random() * 3, 1 + random() * 2, random() * 3, 0, 7);
      ctx.fill();
    }
  }
  const map = texture(color), bump = new THREE.CanvasTexture(height);
  for (const t of [map, bump]) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return { map, bump };
}

export function wood(): THREE.CanvasTexture {
  const el = document.createElement("canvas");
  el.width = 1024; el.height = 128;
  const ctx = el.getContext("2d")!;
  const random = seeded("wood");
  ctx.fillStyle = "#5b3a22";
  ctx.fillRect(0, 0, 1024, 128);
  for (let i = 0; i < 260; i++) {
    ctx.strokeStyle = `rgba(${random() > 0.5 ? "30,16,6" : "140,95,55"},${0.08 + random() * 0.2})`;
    ctx.lineWidth = 0.5 + random() * 2;
    const y = random() * 128;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(300, y + random() * 10 - 5, 700, y + random() * 10 - 5, 1024, y);
    ctx.stroke();
  }
  const map = texture(el);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  return map;
}

export function twine(): THREE.CanvasTexture {
  const el = document.createElement("canvas");
  el.width = 32; el.height = 32;
  const ctx = el.getContext("2d")!;
  ctx.fillStyle = "#e02a36";
  ctx.fillRect(0, 0, 32, 32);
  ctx.strokeStyle = "#9c1420";
  ctx.lineWidth = 7;
  for (const x of [-32, 0, 32]) {
    ctx.beginPath();
    ctx.moveTo(x, 36); ctx.lineTo(x + 36, -4);
    ctx.stroke();
  }
  const map = texture(el);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  return map;
}
