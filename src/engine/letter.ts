import type { Standing } from "./case.ts";
import { docx, type Block } from "./docx.ts";
import { rupees } from "./money.ts";
import type { CaseFile, SourceFile } from "./types.ts";

export interface Letter {
  from: string;
  to: string;
  date: string;
  sum: string;
  off: string | null;
  facts: { text: string; refs: { mark: string; quote: string; where: string }[] }[];
  pay: string;
  next: string;
  annexures: { mark: string; name: string; sha256: string }[];
}

const DAYS = 15;
const long = (date: Date) => date.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
const nice = (iso?: string) => iso ? long(new Date(`${iso}T12:00`)) : "";

/** "You paid them" on the board is "I paid you" in the letter. */
export function turnRound(text: string, them: string): string {
  const swap: Record<string, string> = {
    "you are": "I am", "you were": "I was", "you have": "I have", you: "I", your: "my", yours: "mine", yourself: "myself",
    they: "you", them: "you", their: "your", theirs: "yours", "they are": "you are", "they were": "you were",
  };
  const named = them ? text.split(them).join("they") : text;
  const out = named.replace(/\b(?:you are|you were|you have|they are|they were|yourself|yours?|you|theirs?|them|they)\b/gi, word => swap[word.toLowerCase()] ?? word);
  // "paid I" at the end of a clause is "paid me".
  return (out[0]?.toUpperCase() ?? "") + out.slice(1).replace(/\b(to|for|from|with|paid|pay|told|gave|give|sent|owes?|asked|refused|promised) I\b/g, "$1 me");
}

/** Built by code from what still stands. Every sentence has its proof, and the sum is the one on the sign. */
export function writeLetter(made: CaseFile, files: SourceFile[], now: Standing, conceded: number, today = new Date()): Letter {
  const used = files.filter(file => now.points.some(point => point.up.some(id => made.proofs.find(proof => proof.id === id)!.source === file.name)));
  const mark = new Map(used.map((file, index) => [file.name, String.fromCharCode(65 + index)]));
  const by = new Date(today.getTime() + DAYS * 86_400_000);
  return {
    from: made.me,
    to: made.them,
    date: long(today),
    sum: rupees(now.amount),
    off: conceded ? rupees(conceded) : null,
    facts: now.points.filter(point => point.up.length).map(point => ({
      text: `${turnRound(made.points[point.key], made.them)}.`,
      refs: point.up.map(id => {
        const proof = made.proofs.find(item => item.id === id)!;
        return { mark: mark.get(proof.source)!, quote: proof.quote, where: [nice(proof.date), `line ${proof.line}`].filter(Boolean).join(", ") };
      }),
    })),
    pay: `Please pay ${rupees(now.amount)} by ${long(by)}.`,
    next: made.kind === "company"
      ? "If you do not, I will complain to the National Consumer Helpline (1915) and then to the Consumer Commission."
      : "If you do not, I will take legal steps to get it back.",
    annexures: used.map(file => ({ mark: mark.get(file.name)!, name: file.name, sha256: file.sha256 })),
  };
}

export function letterDocx(letter: Letter): Uint8Array {
  const blocks: Block[] = [
    { text: letter.date }, { text: `To\n${letter.to}` },
    { text: `Payment of ${letter.sum}`, bold: true, size: 14 },
    ...letter.facts.flatMap((fact, index): Block[] => [
      { text: `${index + 1}.  ${fact.text}`, after: 40 },
      ...fact.refs.map((ref): Block => ({ text: `“${ref.quote}”  (Annexure ${ref.mark}, ${ref.where})`, indent: 420, size: 10, gray: true, after: 60 })),
      { text: "", after: 0, size: 5 },
    ]),
    ...(letter.off ? [{ text: `I have already taken off ${letter.off}.` }] : []),
    { text: letter.pay, bold: true }, { text: letter.next },
    { text: `\n\n${letter.from}` },
    { text: "Annexures", bold: true, after: 60 },
    ...letter.annexures.map((item): Block => ({ text: `${item.mark}.  ${item.name}`, after: 30 })),
  ];
  return docx(blocks);
}

/** A draft of the certificate that Section 63(4)(c) of the Bharatiya Sakshya Adhiniyam, 2023 asks for (Schedule, Part A). */
export function certificateDocx(letter: Letter): Uint8Array {
  const line = "____________________";
  return docx([
    { text: "DRAFT. Fill the blanks, check every line, then sign.", gray: true, size: 9 },
    { text: "THE SCHEDULE\n[See section 63(4)(c)]\nCERTIFICATE\nPART A\n(To be filled by the Party)", bold: true, center: true, size: 12 },
    { text: `I, ${letter.from} (Name), Son/daughter/spouse of ${line} residing/employed at ${line}${line} do hereby solemnly affirm and sincerely state and submit as follows:` },
    { text: "I have produced electronic record/output of the digital record taken from the following device/digital record source (tick mark):" },
    { text: "☐ Computer / Storage Media   ☐ DVR   ☐ Mobile   ☐ Flash Drive   ☐ CD/DVD   ☐ Server   ☐ Cloud   ☐ Other\nOther: " + line },
    { text: `Make & Model: ${line}   Color: ${line}\nSerial Number: ${line}\nIMEI/UIN/UID/MAC/Cloud ID: ${line} (as applicable)\nand any other relevant information, if any, about the device/digital record: ${line}` },
    { text: "The digital device or the digital record source was under the lawful control for regularly creating, storing or processing information for the purposes of carrying out regular activities and during this period, the computer or the communication device was working properly and the relevant information was regularly fed into the computer during the ordinary course of business. If the computer/digital device at any point of time was not working properly or out of operation, then it has not affected the electronic/digital record or its accuracy. The digital device or the source of the digital record is:" },
    { text: "☐ Owned   ☐ Maintained   ☐ Managed   ☐ Operated by me (select as applicable)." },
    { text: "I state that the HASH value/s of the electronic/digital record/s is as follows, obtained through the following algorithm:", after: 60 },
    { text: "☐ SHA1   ☒ SHA256   ☐ MD5   ☐ Other (Legally acceptable standard)" },
    { rows: [["Annexure", "Record", "SHA-256"], ...letter.annexures.map(item => [item.mark, item.name, item.sha256])], widths: [1000, 2900, 5400] },
    { text: "(Hash report to be enclosed with the certificate)" },
    { text: `\n(Name and signature)\n\nDate (DD/MM/YYYY): ${line}\nTime (IST): ${line} hours (In 24 hours format)\nPlace: ${line}` },
    { text: "Part B is for an expert to fill. It is not in this draft.", gray: true, size: 9 },
  ]);
}

export function proofDocx(letter: Letter, made: CaseFile, files: SourceFile[]): Uint8Array {
  const mark = new Map(letter.annexures.map(item => [item.name, item.mark]));
  const dated = made.proofs.filter(proof => mark.has(proof.source)).sort((a, b) => (a.date ?? "9").localeCompare(b.date ?? "9"));
  return docx([
    { text: "Proof, in order", bold: true, size: 14 },
    { rows: [["Date", "What it shows", "Word for word", "Where"], ...dated.map(proof => [nice(proof.date), proof.say, proof.quote, `${mark.get(proof.source)}, line ${proof.line}`])], widths: [1500, 2700, 3900, 1200] },
    { text: "Hash report", bold: true, size: 14 },
    { rows: [["", "File", "SHA-256", "Lines"], ...letter.annexures.map(item => [item.mark, item.name, item.sha256, String(files.find(file => file.name === item.name)?.lines.length ?? "")])], widths: [500, 2600, 5400, 800] },
  ]);
}
