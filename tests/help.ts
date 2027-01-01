import { readFileSync } from "node:fs";
import { readText } from "../src/engine/files.ts";
import { Masked, buildCase, type Reading } from "../src/engine/case.ts";
import { namesToHide } from "../src/engine/mask.ts";
import type { SourceFile } from "../src/engine/types.ts";

export const truth = JSON.parse(readFileSync("tests/cases/truth.json", "utf8"));
export const folder = (id: string) => ["deposit", "class", "logo"].includes(id) ? `public/cases/${id}` : `tests/cases/${id}`;
export const load = (id: string): SourceFile[] => truth[id].files.map((name: string) => {
  const bytes = readFileSync(`${folder(id)}/${name}`);
  return readText(name, bytes.toString("utf8"), undefined, bytes);
});

/** A reading written by hand, in the shape the model returns. */
export const READING: Reading = {
  title: "Flat deposit", kind: "person",
  points: { gave: "You paid an ₹80,000 deposit", agreed: "THEM agreed to return it", kept: "You left and gave the keys", broke: "THEM kept it" },
  proofs: [
    { file: 3, line: 2, quote: "Rs.80,000.00 debited from", say: "Bank shows it left", point: "gave", side: "for", amount: 80000, role: "paid" },
    { file: 1, line: 6, quote: "80000 received", say: "THEM says it came", point: "gave", side: "for", amount: 80000, role: "paid" },
    { file: 2, line: 6, quote: "shall refund the deposit within 15 days", say: "Clause 3", point: "agreed", side: "for", amount: null, role: "none" },
    { file: 1, line: 3, quote: "Deposit fully refundable when you vacate", say: "Promise", point: "agreed", side: "for", amount: null, role: "none" },
    { file: 1, line: 11, quote: "Keys given to watchman Raju", say: "Keys given", point: "kept", side: "for", amount: null, role: "none" },
    { file: 1, line: 18, quote: "Deposit adjust ho gaya", say: "Refused", point: "broke", side: "for", amount: null, role: "none" },
    { file: 1, line: 16, quote: "Next week pakka", say: "Put off", point: "broke", side: "for", amount: null, role: "none" },
    { file: 1, line: 14, quote: "1200 kaat lijiye uske liye", say: "ME broke the tap", point: "kept", side: "against", amount: 1200, role: "deduct" },
    { file: 1, line: 9, quote: "He promised double the deposit", say: "Made up", point: "agreed", side: "for", amount: null, role: "none" },
  ],
};
export function depositCase() {
  const files = load("deposit");
  const masked = new Masked(files, namesToHide(files, "Riya Nair"));
  return { files, masked, made: buildCase(READING, masked, "Riya Nair", "Mahesh Shetty") };
}
