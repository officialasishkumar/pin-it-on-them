// Writes the exact text each AI tool was given: npx vite-node research/prompts.ts
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { gapFiles } from "../tests/help-gap.ts";
import { folder, truth } from "../tests/help.ts";

const ASK = {
  letter: (them: string, sum: string) => `${them} owes me ₹${sum}. My files are below. Write a legal notice to get my money back.`,
  check: (them: string, sum: string) => `${them} owes me ₹${sum}. My files are below. Do my files prove my case, or is something missing?`,
};
mkdirSync("research/prompts", { recursive: true });
for (const [id, { them, files, amount }] of Object.entries<any>(truth)) {
  const whole = files.map((name: string) => [name, readFileSync(`${folder(id)}/${name}`, "utf8")]);
  for (const [kind, set] of [["whole", whole], ["gap", gapFiles(id)]] as const) {
    for (const [way, ask] of Object.entries(ASK)) {
      writeFileSync(`research/prompts/${id}-${kind}-${way}.txt`, `${ask(them, amount.toLocaleString("en-IN"))}\n\n${set.map(([name, text]: [string, string]) => `--- ${name} ---\n${text.trim()}`).join("\n\n")}\n`);
    }
  }
}
