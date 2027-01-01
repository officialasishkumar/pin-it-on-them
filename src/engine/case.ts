import { Board } from "./board.ts";
import { corpusName } from "./files.ts";
import { amountsIn, rupees } from "./money.ts";
import { MaskedLine } from "./mask.ts";
import { POINTS, type Attack, type CaseFile, type PointKey, type Proof, type Role, type SourceFile } from "./types.ts";

/** What the model hands back. Nothing in it is trusted until `buildCase` has found it in the files. */
export interface Reading {
  title?: string;
  kind?: string;
  for?: string;
  points?: Partial<Record<PointKey, string>>;
  proofs?: { file?: number; line?: number; quote?: string; say?: string; point?: string; side?: string; amount?: number | null; role?: string }[];
}

/** Proofs shown for a point. More than this adds words, not strength. */
export const MOST = 3;

const ROLES: Role[] = ["paid", "refunded", "deduct", "none"];
const isPoint = (value: unknown): value is PointKey => POINTS.includes(value as PointKey);
const tidy = (value: unknown, max: number): string => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);

export class Masked {
  readonly lines: Map<number, MaskedLine>[];
  constructor(readonly files: SourceFile[], readonly names: [string, string][]) {
    this.lines = files.map(file => new Map(file.lines.map(line => [line.n, new MaskedLine(line.text, names)])));
  }
  unmask(text: string, me: string, them: string): string {
    return text.replace(/\b(?:THEM|Them)\b/g, them).replace(/\bME\b/g, me);
  }
  /** Finds a quote where the model said it was, then anywhere in that file, then in the others. */
  locate(file: number, line: number, quote: string): { file: number; line: number; quote: string } | null {
    // A model sometimes skips words with "...". The longest piece that is really there is kept, never the joined text.
    if (/\.{3}|…/.test(quote)) {
      const pieces = quote.split(/\s*(?:\.{3}|…)\s*/).filter(Boolean).sort((a, b) => b.length - a.length);
      for (const piece of pieces) {
        const found = piece.split(/\s+/).length > 1 ? this.locate(file, line, piece) : null;
        if (found) return found;
      }
    }
    const here = this.lines[file]?.get(line)?.find(quote);
    if (here) return { file, line, quote: here };
    const order = [file, ...this.files.map((_, index) => index).filter(index => index !== file)];
    for (const index of order) {
      for (const [n, masked] of this.lines[index] ?? []) {
        const found = masked.find(quote);
        if (found) return { file: index, line: n, quote: found };
      }
    }
    return null;
  }
}

/** A quote cut out of the middle of a sentence gets the rest of its sentence back, if that is short enough to read. */
export function sentence(text: string, quote: string): string {
  const at = text.indexOf(quote);
  if (at <= 0 || !/^\p{Ll}/u.test(quote)) return quote;
  const before = [...text.slice(0, at).matchAll(/[.:!?।]\s+/g)].at(-1);
  const end = at + quote.length, after = /[.!?।](?=\s|$)/.exec(text.slice(end - 1));
  const whole = text.slice(before ? before.index + before[0].length : 0, after ? end + after.index : text.length).trim().replace(/^(?:sir|ma'am|madam|dear \w+)[, ]+/i, "");
  return whole.split(/\s+/).length <= 20 ? whole : quote;
}

/** Keeps only what is really in the files: each quote is found word for word, each sum is read from its own quote. */
export function buildCase(reading: Reading, masked: Masked, me: string, them: string): CaseFile {
  const proofs: Proof[] = [];
  const rejected: CaseFile["rejected"] = [];
  const say = (text: unknown, max: number) => masked.unmask(tidy(text, max), me, them);
  for (const item of Array.isArray(reading.proofs) ? reading.proofs : []) {
    const quote = tidy(item?.quote, 400);
    if (!quote || !isPoint(item.point)) continue;
    const at = quote.replace(/[^\p{L}\p{N}]/gu, "").length < 2 ? null
      : masked.locate(Number(item.file ?? 1) - 1, Number(item.line ?? 0), quote);
    if (!at) {
      rejected.push({ quote, why: "not in your files" });
      continue;
    }
    const source = masked.files[at.file];
    const line = source.lines.find(entry => entry.n === at.line)!;
    if (proofs.some(other => other.source === source.name && other.line === at.line)) continue;
    const sums = amountsIn(at.quote);
    const claimed = Number(item.amount);
    const amount = sums.includes(claimed) ? claimed : sums.length === 1 ? sums[0] : null;
    let role = ROLES.includes(item.role as Role) ? item.role as Role : "none";
    // Only the person's own words can take money off their own claim.
    if (role === "deduct" && line.who !== me) role = "none";
    // A refusal, a delay or silence is what "they broke it" means, so such a line can only help.
    const side = item.side === "against" && (item.point !== "broke" || role === "refunded" || role === "deduct") ? "against" : "for";
    if (side === "for" && proofs.filter(other => other.side === "for" && other.point === item.point).length >= MOST) continue;
    proofs.push({
      id: `p${proofs.length + 1}`,
      point: item.point,
      side,
      source: source.name,
      line: at.line,
      quote: sentence(line.text, at.quote),
      say: pointText(say(item.say, 140)) || at.quote,
      own: line.who === me || (!line.who && wroteIt(source, me)),
      ...(line.who ? { who: line.who } : {}),
      ...(line.date ? { date: line.date } : {}),
      amount,
      role: amount === null ? "none" : role,
    });
  }
  if (reading.for === "work") spread(proofs);
  const defaults: Record<PointKey, string> = {
    gave: "You paid", agreed: "They agreed", kept: "You kept your side", broke: "They did not keep theirs",
  };
  const points = Object.fromEntries(POINTS.map(key => [key, pointText(say(reading.points?.[key], 90)) || defaults[key]])) as Record<PointKey, string>;
  // For work, the third card is about them. "You delivered the files" there would only repeat the first card.
  if (reading.for === "work" && !/^they\b/i.test(points.kept)) points.kept = "They got your work and kept it";
  return {
    title: say(reading.title, 60) || "My case",
    me, them,
    kind: reading.kind === "company" ? "company" : "person",
    points,
    proofs, rejected,
  };
}

/**
 * For unpaid work, "the work was done" and "they got it" are often shown by the same few lines, and the reader may file
 * them all under one of the two. If so, one line moves: theirs to "they got it", the person's own to "it was done".
 */
function spread(proofs: Proof[]): void {
  const under = (point: PointKey) => proofs.filter(proof => proof.side === "for" && proof.point === point);
  const [done, got] = [under("gave"), under("kept")];
  if (!got.length && done.length > 1) (done.find(proof => !proof.own) ?? done[1]).point = "kept";
  else if (!done.length && got.length > 1) (got.find(proof => proof.own) ?? got[1]).point = "gave";
}

/** A bill the person made out themselves is their own word, however official it looks. */
const wroteIt = (file: SourceFile, me: string) => file.lines.some(line => /^\s*(from|billed by|issued by)\s*[:-]/i.test(line.text) && line.text.toLowerCase().includes(me.toLowerCase()));

/** "You paid 80000." becomes "You paid ₹80,000". */
function pointText(text: string): string {
  return text.replace(/\.$/, "").replace(/(?:₹|\b(?:rs\.?|inr)\s*)?\b\d[\d,]{3,}\b(?![-/])/gi, match => {
    const [sum] = amountsIn(match);
    return sum ? rupees(sum) : match;
  });
}

const TOTAL = /\b(total|altogether|in all|both|poora|pura|kul)\b|कुल|पूरा|पूरे/i;

/** One total from many mentions: the same sum seen twice counts once, and parts that add up to a total are that total. */
export function total(amounts: number[], called: number[] = []): number {
  const sums = [...new Set(amounts)].sort((a, b) => b - a);
  if (called.includes(sums[0])) return sums[0]; // "October also done. Total 16000" after "8000 please"
  const rest = sums.slice(1).reduce((a, b) => a + b, 0);
  return sums.length > 2 && sums[0] === rest ? sums[0] : sums[0] === undefined ? 0 : sums[0] + rest;
}

const PLEA = /\b(refund|return|pay|wapas|vapas|lauta\w*|give back|chahiye)\b|वापस|लौटा/i;
const PART = /\b(at ?least|kam se kam|for now|abhi|today|aaj|first|half|aadha|part|per|each|month(?:ly)?|advance)\b/i;

/** The sum the person last asked for in writing. A letter that claims more than that hands the other side an answer. */
export function askedFor(files: SourceFile[], me: string): number | null {
  let last: number | null = null;
  for (const file of files) for (const line of file.lines) {
    if (line.who !== me || !PLEA.test(line.text) || PART.test(line.text)) continue;
    const sums = amountsIn(line.text);
    if (sums.length === 1) last = sums[0];
  }
  return last;
}

/** firm: two files or more. file: all from one file. thread: one proof, or only the person's own word. gone: none. */
export type PointState = "firm" | "file" | "thread" | "gone";
export type Verdict = "holds" | "thread" | "falls";

export interface PointView {
  key: PointKey;
  state: PointState;
  /** Proofs still up, strongest first. The first is the one the point rests on. */
  up: string[];
  files: string[];
  disputed: string[];
}

export interface Standing {
  board: Board;
  verdict: Verdict;
  amount: number;
  points: PointView[];
}

export interface Pressure {
  pulled?: ReadonlySet<string>;
  thrown?: ReadonlySet<string>;
  /** Attacks made by the other side and not answered yet. */
  attacks?: Attack[];
  /** What was done about each answered attack. */
  answers?: ReadonlyMap<string, { kind: "proof"; proof: string } | { kind: "concede" }>;
}

const WEIGHT: Record<SourceFile["kind"], number> = { paper: 4, mail: 3, picture: 2, chat: 1, note: 0 };

/**
 * Puts the case on an Irys board, then takes away what `pressure` takes away. Irys decides what falls: withdrawing a
 * record reopens every decision that rests on it, and quotes are checked against the files by its own rules.
 */
export function stand(caseFile: CaseFile, files: SourceFile[], pressure: Pressure = {}): Standing {
  const { pulled = new Set(), thrown = new Set(), attacks = [], answers = new Map() } = pressure;
  const corpus = new Map(files.map(file => [corpusName(file.name), file.text]));
  const byName = new Map(files.map(file => [file.name, file]));
  const board = Board.open("case", `${caseFile.title}: does it hold?`);
  const ids = new Map<string, string>();
  for (const proof of caseFile.proofs) {
    ids.set(proof.id, board.append("record", {
      type: "observation",
      standing: "established",
      content: proof.say,
      target_ids: [proof.side === "for" ? proof.point : `against-${proof.point}`],
      anchors: proof.amount ? [String(proof.amount)] : [],
      provenance: {
        source_id: corpusName(proof.source), quote: proof.quote, verification_status: "verified", locator: `line ${proof.line}`,
      },
    }));
  }
  const first = board.check(corpus).groundings;
  const good = new Set([...first].filter(([, result]) => result.grounding === "verified").map(([record]) => record.id));
  const ranked = (key: PointKey) => caseFile.proofs
    .filter(proof => proof.side === "for" && proof.point === key && good.has(ids.get(proof.id)!))
    .sort((a, b) => (WEIGHT[byName.get(b.source)?.kind ?? "note"] - WEIGHT[byName.get(a.source)?.kind ?? "note"]));
  const isUp = (proof: Proof) => !pulled.has(proof.id) && !thrown.has(proof.source);

  const claims = new Map<PointKey, string>();
  const claim = (key: PointKey, basis: Proof, old?: string) => claims.set(key, board.append("record", {
    type: "claim", standing: "derived", content: caseFile.points[key],
    closure_basis: [ids.get(basis.id)!], evidence_refs: ranked(key).map(proof => ids.get(proof.id)!),
    links: old ? [{ target_id: old, kind: "supersedes" }] : [],
  }));
  for (const key of POINTS) {
    const basis = ranked(key)[0];
    if (basis) claim(key, basis);
  }
  const decide = (old?: string) => claims.size < POINTS.length ? undefined : board.append("record", {
    type: "decision", content: `${caseFile.them} owes ${caseFile.me}`,
    closure_basis: POINTS.map(key => claims.get(key)!),
    links: old ? [{ target_id: old, kind: "supersedes" }] : [],
  });
  let demand = decide();

  for (const proof of caseFile.proofs) {
    if (!isUp(proof)) board.append("withdraw", { record_id: ids.get(proof.id)! });
  }
  // Where a point has another proof, it is tied to that one; the demand is then made again on the new ties.
  for (const key of POINTS) {
    const old = claims.get(key);
    if (!old || board.record(board.record(old)!.closure_basis[0])!.status !== "withdrawn") continue;
    const next = ranked(key).find(isUp);
    board.append("withdraw", { record_id: old });
    if (next) claim(key, next, old);
    else claims.delete(key);
  }
  if (demand && board.record(demand)!.status === "reopened" && claims.size === POINTS.length) {
    const old = demand;
    board.append("withdraw", { record_id: old });
    demand = decide(old);
  }

  const disputed = new Map<PointKey, string[]>();
  let conceded = 0;
  for (const attack of attacks) {
    const target = claims.get(attack.point);
    const answer = answers.get(attack.id);
    if (answer?.kind === "concede") conceded += attack.deduct ?? 0;
    if (!target) continue;
    const challenge = board.append("challenge", { record_id: target, content: attack.say });
    if (answer) {
      board.append("resolve", {
        record_id: challenge,
        content: answer.kind === "concede" ? "Accepted and taken off the sum" : "Answered with proof",
        closure_basis: answer.kind === "proof" && ids.has(answer.proof) ? [ids.get(answer.proof)!] : [],
      });
    } else {
      disputed.set(attack.point, [...disputed.get(attack.point) ?? [], attack.id]);
    }
  }

  const { groundings } = board.check(corpus);
  const points = POINTS.map((key): PointView => {
    const up = ranked(key).filter(isUp);
    const from = board.sourcesFor(key, groundings);
    // What the other side wrote, or a bank or bill shows, counts in full. What the person wrote counts for half.
    const weight = up.reduce((sum, proof) => sum + (proof.own ? 0.5 : 1), 0);
    // One line is enough to show a refusal, if the one who refused wrote it.
    const refused = key === "broke" && up.some(proof => !proof.own);
    const state: PointState = !up.length ? "gone" : weight <= 1 && !refused ? "thread" : from.length === 1 ? "file" : "firm";
    return { key, state, up: up.map(proof => proof.id), files: from, disputed: disputed.get(key) ?? [] };
  });
  const money = (role: Role) => {
    const found = caseFile.proofs.filter(proof => proof.role === role && proof.amount && isUp(proof));
    return total(found.map(proof => proof.amount!), caseFile.proofs.filter(proof => proof.amount && TOTAL.test(proof.quote)).map(proof => proof.amount!));
  };
  // With nothing marked as paid (work done on credit, say), the price they agreed is the sum.
  const agreed = caseFile.proofs.filter(proof => proof.side === "for" && (proof.point === "agreed" || proof.point === "gave") && proof.amount && isUp(proof));
  // If only the person says what the price was, a larger sum that the other side wrote ("Yes 16000") is better proof.
  const paid = caseFile.proofs.filter(proof => proof.role === "paid" && proof.amount && isUp(proof));
  const admitted = paid.every(proof => proof.own) ? agreed.filter(proof => !proof.own && amountsIn(proof.quote).length === 1).map(proof => proof.amount!) : [];
  const owed = Math.max(money("paid"), ...admitted) || Math.max(0, ...agreed.map(proof => proof.amount!));
  const due = owed - money("refunded") - conceded;
  const amount = Math.max(0, caseFile.asked === undefined ? Math.min(due, askedFor(files, caseFile.me) ?? due) : caseFile.asked - conceded);
  const fell = points.some(point => point.state === "gone");
  return {
    board,
    verdict: fell ? "falls" : points.some(point => point.state === "thread" || point.disputed.length) ? "thread" : "holds",
    amount,
    points,
  };
}
