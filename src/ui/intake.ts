import { strFromU8, unzipSync } from "fflate";
import type { Post } from "../engine/ask.ts";
import { readText } from "../engine/files.ts";
import { amountsIn } from "../engine/money.ts";
import type { SourceFile } from "../engine/types.ts";

export interface Taken { files: SourceFile[]; originals: Map<string, Uint8Array>; skipped: string[] }

const MAX_FILES = 10;
const MAX_TEXT = 48_000;
const PICTURE = /\.(jpe?g|png|webp|heic|gif)$/i;
const MATTERS = /\b(paid|pay|refund|return|deposit|deliver|cancel|keys?|promise|agree|invoice|bill|wapas|paisa|paise|nahi)\b/i;

/** Opens whatever was dropped. Text and PDFs are read here on the device; a picture is sent, small, to be read. */
export async function takeIn(dropped: File[], post: Post, taken: ReadonlySet<string> = new Set()): Promise<Taken> {
  const out: Taken = { files: [], originals: new Map(), skipped: [] };
  const names = new Set(taken);
  const unique = (name: string) => {
    let next = name;
    for (let n = 2; names.has(next); n++) next = name.replace(/(\.[^.]+)?$/, ` (${n})$1`);
    names.add(next);
    return next;
  };
  const entries: [string, Uint8Array][] = [];
  for (const file of dropped) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (/\.zip$/i.test(file.name)) {
      // A WhatsApp export is a zip with one .txt and the photos sent in the chat.
      try {
        const inside = unzipSync(bytes, { filter: item => /\.(txt|pdf|eml)$/i.test(item.name) && item.originalSize < 20_000_000 });
        for (const [name, data] of Object.entries(inside)) {
          const short = name.split("/").pop()!;
          entries.push([/^_chat\.txt$/i.test(short) ? file.name.replace(/\.zip$/i, ".txt") : short, data]);
        }
      } catch { out.skipped.push(file.name); }
    } else entries.push([file.name, bytes]);
  }
  await Promise.all(entries.slice(0, MAX_FILES).map(async ([raw, bytes]) => {
    const name = unique(raw.replace(/[\\/:*?"<>|]/g, " "));
    try {
      const file = PICTURE.test(raw) ? await readPicture(name, bytes, post)
        : /\.pdf$/i.test(raw) ? await readPdf(name, bytes, post)
          : readText(name, strFromU8(bytes), undefined, bytes);
      if (!file.lines.length) throw new Error("empty");
      out.files.push(file);
      out.originals.set(name, bytes);
    } catch { out.skipped.push(raw); }
  }));
  out.skipped.push(...entries.slice(MAX_FILES).map(([name]) => name));
  out.files.sort((a, b) => a.name.localeCompare(b.name));
  return out;
}

async function shrink(blob: Blob): Promise<string> {
  const image = await createImageBitmap(blob);
  const scale = Math.min(1, 1300 / Math.max(image.width, image.height));
  const el = document.createElement("canvas");
  el.width = Math.round(image.width * scale);
  el.height = Math.round(image.height * scale);
  el.getContext("2d")!.drawImage(image, 0, 0, el.width, el.height);
  let url = "";
  for (const quality of [0.8, 0.6, 0.4, 0.25]) {
    url = el.toDataURL("image/jpeg", quality);
    if (url.length < 380_000) break;
  }
  return url;
}

async function readPicture(name: string, bytes: Uint8Array, post: Post): Promise<SourceFile> {
  const { lines } = await post("/api/see", { image: await shrink(new Blob([bytes as BlobPart])) });
  return readText(name, (lines as string[]).join("\n"), "picture", bytes);
}

async function readPdf(name: string, bytes: Uint8Array, post: Post): Promise<SourceFile> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  const pdf = await pdfjs.getDocument({ data: bytes.slice() }).promise;
  const lines: string[] = [];
  for (let n = 1; n <= Math.min(pdf.numPages, 25); n++) {
    const content = await (await pdf.getPage(n)).getTextContent();
    let line = "", y: number | null = null;
    for (const item of content.items) {
      if (!("str" in item)) continue;
      const at = item.transform[5] as number;
      if (y !== null && Math.abs(at - y) > 3 && line.trim()) { lines.push(line.replace(/\s+/g, " ").trim()); line = ""; }
      line += (line && !line.endsWith(" ") && item.str && !item.str.startsWith(" ") ? " " : "") + item.str;
      y = at;
    }
    if (line.trim()) lines.push(line.replace(/\s+/g, " ").trim());
  }
  if (lines.join("").length > 25) return readText(name, lines.join("\n"), undefined, bytes);
  // A scan has no text in it, so its first page is read as a picture.
  const page = await pdf.getPage(1);
  const view = page.getViewport({ scale: 1300 / page.getViewport({ scale: 1 }).height });
  const el = document.createElement("canvas");
  el.width = view.width;
  el.height = view.height;
  await page.render({ canvas: el, viewport: view }).promise;
  const seen = await post("/api/see", { image: el.toDataURL("image/jpeg", 0.7) });
  return readText(name, (seen.lines as string[]).join("\n"), "picture", bytes);
}

/** A long chat is cut to what can matter before it is sent: lines about money or promises with their neighbours, and the end. */
export function trim(files: SourceFile[]): SourceFile[] {
  const size = files.reduce((sum, file) => sum + file.lines.reduce((n, line) => n + line.text.length + 24, 0), 0);
  if (size <= MAX_TEXT) return files;
  const share = MAX_TEXT / files.length;
  return files.map(file => {
    const keep = new Set<number>();
    file.lines.forEach((line, index) => {
      if (amountsIn(line.text).length || MATTERS.test(line.text)) for (let k = -1; k <= 1; k++) keep.add(index + k);
    });
    let room = share;
    const lines = file.lines.filter((_, index) => keep.has(index) || index > file.lines.length - 60).reverse().filter(line => {
      room -= line.text.length + 24;
      return room > 0;
    }).reverse();
    return { ...file, lines };
  });
}
