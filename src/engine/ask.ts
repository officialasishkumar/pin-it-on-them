import { buildCase, Masked, stand, type Reading } from "./case.ts";
import { namesToHide } from "./mask.ts";
import type { SentFile } from "./prompt.ts";
import { readByRules } from "./rules.ts";
import { POINTS, type Attack, type CaseFile, type PointKey, type SourceFile } from "./types.ts";

export type Post = (path: string, body: unknown) => Promise<any>;

/** What is sent: each line with names, phone numbers, IDs and account numbers already hidden. */
export function toSend(masked: Masked): SentFile[] {
  const label = new Map(masked.names.map(([name, as]) => [name, as]));
  return masked.files.map((file, index) => ({
    name: `file ${index + 1}`,
    kind: file.kind,
    lines: file.lines.map(line => ({
      n: line.n,
      ...(line.who ? { who: label.get(line.who) ?? "OTHER" } : {}),
      ...(line.date ? { date: line.date } : {}),
      text: masked.lines[index].get(line.n)!.text,
    })),
  }));
}

export async function readCase(files: SourceFile[], me: string, them: string, post: Post): Promise<{ case: CaseFile; by: "model" | "rules" }> {
  const masked = new Masked(files, namesToHide(files, me, them));
  try {
    const reading: Reading = await post("/api/read", { files: toSend(masked) });
    const made = buildCase(reading, masked, me, them);
    if (made.proofs.length) return { case: made, by: "model" };
  } catch { /* The word rules below need no network. */ }
  return { case: buildCase(readByRules(files, me), masked, me, them), by: "rules" };
}

type Spot = Omit<Attack, "id" | "say" | "need" | "ask"> & { why: string; say: string; need: string; ask: string };

/** Where the other side will push. Worked out from the board, so it is the same every time and never invented. */
export function weakSpots(made: CaseFile, files: SourceFile[]): Spot[] {
  const now = stand(made, files);
  const spots: Spot[] = [];
  for (const proof of made.proofs) {
    if (proof.side !== "against") continue;
    spots.push({
      point: proof.point, proof: proof.id, source: proof.source, line: proof.line, quote: proof.quote,
      deduct: proof.role === "deduct" ? proof.amount : null,
      why: `ME wrote this, and it helps THEM: "${proof.quote}"${proof.role === "deduct" ? " (ME already agreed to take this sum off)" : ""}`,
      say: "You said this yourself.", need: proof.role === "deduct" ? "Take it off the sum" : "Something that explains it", ask: "",
    });
  }
  const order = { gone: 0, thread: 1, file: 2, firm: 3 };
  for (const point of [...now.points].sort((a, b) => order[a.state] - order[b.state])) {
    if (point.state === "firm") continue;
    const proof = made.proofs.find(item => item.id === point.up[0]);
    const own = point.up.length > 0 && point.up.every(id => made.proofs.find(item => item.id === id)!.own);
    const said = made.points[point.key];
    spots.push({
      point: point.key, proof: proof?.id ?? null, deduct: null,
      ...(proof && point.state === "thread" ? { source: proof.source, line: proof.line, quote: proof.quote } : {}),
      why: point.state === "gone" ? `Nothing in the files proves: "${said}"`
        : own ? `Only ME's own words prove: "${said}". The line is: "${proof!.quote}"`
          : point.state === "thread" ? `Only one line proves: "${said}". It is: "${proof!.quote}"`
            : `All the proof of "${said}" is in one file`,
      say: point.state === "gone" ? "Nothing shows this." : own ? "Only you say this." : point.state === "thread" ? "One line. That is all you have." : "It is all in one file.",
      need: own || point.state === "gone" ? "Anything from them that says so" : "A second proof, from elsewhere",
      ask: "Just to confirm in writing: this is correct, right?",
    });
  }
  return spots.slice(0, 3);
}

export async function attackCase(made: CaseFile, files: SourceFile[], post: Post): Promise<Attack[]> {
  const masked = new Masked(files, namesToHide(files, made.me, made.them));
  const spots = weakSpots(made, files);
  const number = new Map(files.map((file, index) => [file.name, index + 1]));
  const hide = (text: string) => masked.names.reduce((out, [name, as]) => out.split(name).join(as), text);
  const claim = POINTS.map(key => `${key}: ${hide(made.points[key])}`).join("\n");
  const list = spots.map((spot, index) => `${index + 1}. (${spot.point}${spot.source ? `, file ${number.get(spot.source)} line ${spot.line}` : ""}) ${hide(spot.why)}`).join("\n");
  let answer: any = null;
  try {
    answer = await post("/api/argue", { files: toSend(masked), points: `${claim}\n\nWeak spots:\n${list || "none"}` });
  } catch { /* The spots stand without the model's words. */ }
  return mergeAttacks(spots, answer, made, masked);
}

/** The model's words on the computed spots, and one attack of its own if the line it leans on is really there. */
export function mergeAttacks(spots: Spot[], answer: any, made: CaseFile, masked: Masked): Attack[] {
  const clean = (text: unknown, max: number) => text && text !== "null"
    ? masked.unmask(String(text).replace(/\s+/g, " ").trim().slice(0, max), made.me, made.them) : "";
  const worded = spots.map((spot, index): Attack & { broad: boolean } => {
    const words = (Array.isArray(answer?.attacks) ? answer.attacks : []).find((item: any) => Number(item?.spot) === index + 1);
    const { why: _, ...rest } = spot;
    return {
      ...rest, id: "", broad: !spot.source && !spot.need.startsWith("Anything"),
      say: clean(words?.say, 130) || spot.say,
      need: clean(words?.need, 70) || spot.need,
      ask: spot.deduct ? "" : clean(words?.ask, 260) || spot.ask,
    };
  });
  const extra = answer?.extra;
  const at = extra && POINTS.includes(extra.point) && typeof extra.quote === "string" && clean(extra.say, 130)
    ? masked.locate(Number(extra.file ?? 1) - 1, Number(extra.line ?? 0), extra.quote) : null;
  const source = at ? masked.files[at.file].name : "";
  if (at && !worded.some(attack => attack.source === source && attack.line === at.line)) {
    worded.push({
      id: "", broad: false, point: extra.point as PointKey,
      proof: made.proofs.find(proof => proof.source === source && proof.line === at.line)?.id ?? null,
      source, line: at.line, quote: at.quote, deduct: null,
      say: clean(extra.say, 130), need: clean(extra.need, 70) || "Something that answers it", ask: clean(extra.ask, 260),
    });
  }
  // A line that hurts comes before a point that merely sits in one file. Three is enough to answer in one go.
  return worded.sort((a, b) => Number(a.broad) - Number(b.broad)).slice(0, 3).map(({ broad: _, ...attack }, index) => ({ ...attack, id: `a${index + 1}` }));
}

