import { strToU8, zipSync, type Zippable } from "fflate";
import type { Standing } from "./case.ts";
import { corpusName } from "./files.ts";
import { certificateDocx, letterDocx, proofDocx, type Letter } from "./letter.ts";
import type { CaseFile, SourceFile } from "./types.ts";

/** Letter, certificate draft, proof list, the files as they came, and the board for Irys's own Blackboard server. */
export function makePack(letter: Letter, made: CaseFile, files: SourceFile[], now: Standing, originals: Map<string, Uint8Array>): Uint8Array {
  const pack: Zippable = {
    "1 Letter.docx": letterDocx(letter),
    "2 Certificate draft (Section 63, Part A).docx": certificateDocx(letter),
    "3 Proof and hashes.docx": proofDocx(letter, made, files),
    ".blackboard/case/events.jsonl": strToU8(now.board.toJsonl()),
  };
  for (const file of files) {
    const original = originals.get(file.name);
    if (original) pack[`evidence/${file.name}`] = original;
    if (!original || corpusName(file.name) !== file.name) pack[`evidence/${corpusName(file.name)}`] = strToU8(file.text);
  }
  return zipSync(pack, { level: 6 });
}
