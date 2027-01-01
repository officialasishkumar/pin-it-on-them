/** The four things any "you owe me" has to show. They never change, so the board is learnt once. */
export const POINTS = ["gave", "agreed", "kept", "broke"] as const;
export type PointKey = typeof POINTS[number];

export interface Line {
  /** 1-based line in the file. */
  n: number;
  text: string;
  who?: string;
  /** ISO date, when the line carries one. */
  date?: string;
}

export interface SourceFile {
  name: string;
  kind: "chat" | "paper" | "mail" | "picture" | "note";
  /** The text that quotes are checked against. */
  text: string;
  lines: Line[];
  /** SHA-256 of the original bytes. */
  sha256: string;
  people: string[];
}

export type Role = "paid" | "refunded" | "deduct" | "none";

export interface Proof {
  id: string;
  point: PointKey;
  side: "for" | "against";
  source: string;
  line: number;
  /** Word for word from the file. */
  quote: string;
  /** What it shows, in plain English. */
  say: string;
  /** Written by the person themselves, so it is their word and not an admission. */
  own: boolean;
  who?: string;
  date?: string;
  amount: number | null;
  role: Role;
}

export interface CaseFile {
  title: string;
  me: string;
  them: string;
  kind: "person" | "company";
  points: Record<PointKey, string>;
  proofs: Proof[];
  /** The sum the person typed over the one worked out from the proof. */
  asked?: number;
  /** Quotes the reader offered that are not in the files, and so were thrown away. */
  rejected: { quote: string; why: string }[];
}

export interface Attack {
  id: string;
  /** The pinned line does not say what its point claims. */
  misread?: boolean;
  point: PointKey;
  say: string;
  /** The proof of theirs on the board that it leans on, if any. */
  proof: string | null;
  /** The line it leans on, checked word for word. None when it attacks a gap. */
  source?: string;
  line?: number;
  quote?: string;
  deduct: number | null;
  /** A message that could get the proof that answers it. */
  ask: string;
}
