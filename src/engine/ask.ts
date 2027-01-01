import { buildCase, Masked, type Reading } from "./case.ts";
import { namesToHide } from "./mask.ts";
import { amountsIn } from "./money.ts";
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

export async function attackCase(made: CaseFile, files: SourceFile[], post: Post): Promise<Attack[]> {
  const masked = new Masked(files, namesToHide(files, made.me, made.them));
  const number = new Map(files.map((file, index) => [file.name, index + 1]));
  const hide = (text: string) => masked.names.reduce((out, [name, as]) => out.split(name).join(as), text);
  const points = POINTS.map(key => {
    const proofs = made.proofs.filter(proof => proof.point === key && proof.side === "for");
    return `${key}: ${hide(made.points[key])}\n` + (proofs.map(proof => `  - file ${number.get(proof.source)}, line ${proof.line}: ${hide(proof.say)}`).join("\n") || "  - no proof");
  }).join("\n");
  const answer = await post("/api/argue", { files: toSend(masked), points });
  return checkAttacks(Array.isArray(answer?.attacks) ? answer.attacks : [], made, masked);
}

/** Keeps an attack only if the line it leans on is really there, and a sum only if that line has it. */
export function checkAttacks(list: any[], made: CaseFile, masked: Masked): Attack[] {
  const attacks: Attack[] = [];
  const clean = (text: unknown, max: number) => masked.unmask(String(text ?? "").replace(/\s+/g, " ").trim().slice(0, max), made.me, made.them);
  for (const item of list.slice(0, 5)) {
    if (!POINTS.includes(item?.point) || !String(item?.say ?? "").trim()) continue;
    const quote = typeof item.quote === "string" && item.quote !== "null" ? item.quote.trim() : "";
    const at = quote ? masked.locate(Number(item.file ?? 1) - 1, Number(item.line ?? 0), quote) : null;
    if (quote && !at) continue;
    const sums = at ? amountsIn(at.quote) : [];
    const source = at ? masked.files[at.file].name : "";
    const known = made.proofs.find(proof => at && proof.source === source && proof.line === at.line);
    attacks.push({
      id: `a${attacks.length + 1}`,
      point: known?.side === "against" ? known.point : item.point as PointKey,
      say: clean(item.say, 160),
      proof: known?.id ?? null,
      ...(at ? { source, line: at.line, quote: at.quote } : {}),
      deduct: sums.includes(Number(item.deduct)) ? Number(item.deduct) : null,
      need: clean(item.need, 80),
      ask: item.ask && item.ask !== "null" ? clean(item.ask, 320) : "",
    });
    if (attacks.length === 4) break;
  }
  return attacks;
}
