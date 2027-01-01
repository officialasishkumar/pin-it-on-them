import { buildCase, Masked, MOST, stand, type Reading } from "./case.ts";
import { rupees } from "./money.ts";
import { namesToHide } from "./mask.ts";
import type { SentFile } from "./prompt.ts";
import { readByRules } from "./rules.ts";
import { POINTS, type Attack, type CaseFile, type Proof, type SourceFile } from "./types.ts";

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

export async function readCase(
  files: SourceFile[], me: string, them: string, post: Post, about?: string,
): Promise<{ case: CaseFile; by: "model" | "rules" }> {
  const masked = new Masked(files, namesToHide(files, me, them));
  try {
    const reading: Reading = await post("/api/read", { files: toSend(masked), ...(about ? { about } : {}) });
    const made = buildCase(reading, masked, me, them);
    if (made.proofs.length) return { case: made, by: "model" };
  } catch { /* The word rules below need no network. */ }
  return { case: buildCase(readByRules(files, me), masked, me, them), by: "rules" };
}

type Spot = Omit<Attack, "id"> & { why: string };

/** Where the other side will push. Worked out from the board, so it is the same every time and never invented. */
export function weakSpots(made: CaseFile, files: SourceFile[]): Spot[] {
  const now = stand(made, files);
  const spots: Spot[] = [];
  for (const proof of made.proofs) {
    if (proof.side !== "against") continue;
    const off = proof.role === "deduct" ? proof.amount : null;
    spots.push({
      point: proof.point, proof: proof.id, source: proof.source, line: proof.line, quote: proof.quote, deduct: off,
      say: off ? `You said to take ${rupees(off)} off.` : "You said this yourself.", ask: "",
      why: off ? "ME already agreed to take this sum off. No message is needed." : `ME wrote this and it helps THEM: "${proof.quote}"`,
    });
  }
  const order = { gone: 0, thread: 1, file: 2, firm: 3 };
  for (const point of [...now.points].sort((a, b) => order[a.state] - order[b.state])) {
    const proof = made.proofs.find(item => item.id === point.up[0]);
    const own = point.up.length > 0 && point.up.every(id => made.proofs.find(item => item.id === id)!.own);
    // Their own refusal in writing is not a weak proof of refusing.
    if (point.state === "firm" || (point.key === "broke" && proof && !own)) continue;
    const text = made.points[point.key];
    const said = text.replace(/^(You|They)\b/, word => word.toLowerCase());
    spots.push({
      point: point.key, proof: proof?.id ?? null, deduct: null,
      ...(proof && point.state === "thread" ? { source: proof.source, line: proof.line, quote: proof.quote } : {}),
      say: point.state === "gone" ? `Nothing shows ${said}.` : own ? `Only you say ${said}.` : point.state === "thread" ? `Just one line shows ${said}.` : `One file is all that shows ${said}.`,
      ask: `Just to confirm in writing: ${said}, right?`,
      why: point.state === "gone" ? `Nothing proves: "${text}"` : own ? `Only ME's own words prove: "${text}". The line is: "${proof!.quote}"`
        : `All that proves "${text}" is: ${point.up.map(id => `"${made.proofs.find(item => item.id === id)!.quote}"`).join(" and ")}`,
    });
  }
  return spots;
}

export interface Argument {
  attacks: Attack[];
  /** Proof the first reading missed, for a point that was weak. */
  found: Proof[];
}

export async function attackCase(made: CaseFile, files: SourceFile[], post: Post): Promise<Argument> {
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

/** The model's messages for the computed spots, and one attack of its own if they really wrote the line it leans on. */
export function mergeAttacks(spots: Spot[], answer: any, made: CaseFile, masked: Masked): Argument {
  const clean = (text: unknown, max: number) => text && text !== "null"
    ? masked.unmask(String(text).replace(/\s+/g, " ").trim().slice(0, max), made.me, made.them) : "";
  const messages: any[] = Array.isArray(answer?.messages) ? answer.messages : [];
  const missed: Proof[] = [];
  const left = spots.filter((spot, index) => {
    const found = messages.find(item => Number(item?.spot) === index + 1)?.found;
    if (spot.deduct || !found || typeof found.quote !== "string") return true;
    const [proof] = buildCase({ proofs: [{ ...found, point: spot.point, side: "for" }] }, masked, made.me, made.them).proofs;
    if (!proof || proof.own || [...made.proofs, ...missed].some(item => item.source === proof.source && item.line === proof.line)) return true;
    missed.push({ ...proof, id: `p${made.proofs.length + missed.length + 1}` });
    return false;
  });
  const found = left.map(spot => {
    const words = messages.find(item => Number(item?.spot) === spots.indexOf(spot) + 1);
    const { why: _, ...attack } = spot;
    // The reader sometimes pins the nearest line to an empty point. The second model says whether the line shows it.
    const misread = words?.shown === false && !spot.deduct && spot.proof !== null && !made.proofs.find(item => item.id === spot.proof)?.own;
    const said = made.points[spot.point].replace(/^(You|They)\b/, word => word.toLowerCase());
    return { ...attack, id: "", ...(misread ? { misread, say: `That does not show ${said}.` } : {}), ask: spot.deduct ? "" : clean(words?.ask, 260) || spot.ask };
  });
  const extra = answer?.extra;
  const at = extra && typeof extra.quote === "string" && clean(extra.english, 130)
    ? masked.locate(Number(extra.file ?? 1) - 1, Number(extra.line ?? 0), extra.quote) : null;
  const source = at ? masked.files[at.file] : null;
  const theirs = at && source!.lines.find(line => line.n === at.line)?.who !== made.me;
  if (at && theirs && !found.some(attack => attack.source === source!.name && attack.line === at.line)) {
    const known = made.proofs.find(proof => proof.source === source!.name && proof.line === at.line);
    found.push({
      id: "", point: known?.point ?? "broke", proof: known?.id ?? null,
      source: source!.name, line: at.line, quote: at.quote, deduct: null,
      // Now and then the model copies the line instead of putting it in plain words. The line is shown anyway.
      say: masked.locate(at.file, at.line, String(extra.english)) ? "They give a reason." : clean(extra.english, 130), ask: clean(extra.ask, 260),
    });
  }
  // An attack that leans on a line comes before one that only says "more". Three is enough to answer in one go.
  const rank = (attack: { misread?: boolean; source?: string }) => attack.misread ? 0 : attack.source ? 1 : 2;
  const attacks = found.sort((a, b) => rank(a) - rank(b)).slice(0, 3).map((attack, index) => ({ ...attack, id: `a${index + 1}` }));
  return { attacks, found: missed };
}

/** Adds proof to a case. New proof goes first, and the person's own words make room for it. */
export function withProof(made: CaseFile, added: Proof[]): CaseFile {
  let proofs = [...made.proofs];
  for (const proof of added) {
    const same = proofs.filter(item => item.point === proof.point && item.side === "for");
    if (proof.side === "for" && same.length >= MOST) {
      const out = same.findLast(item => item.own) ?? same.at(-1)!;
      proofs = proofs.filter(item => item !== out);
    }
    proofs = [...proofs, proof];
  }
  return { ...made, proofs };
}
