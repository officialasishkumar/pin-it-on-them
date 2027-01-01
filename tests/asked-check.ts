// The "never more than you asked for" rule on the saved full run: npx vite-node tests/asked-check.ts
import { readFileSync } from "node:fs";
import { askedFor } from "../src/engine/case.ts";
import { load, truth } from "./help.ts";
let right = 0;
const rows = JSON.parse(readFileSync("tests/measured/full-final.json", "utf8"));
for (const row of rows) {
  const ask = askedFor(load(row.id), (truth as any)[row.id].me), now = Math.min(row.amount, ask ?? row.amount);
  if (now === row.wanted) right++;
  if (now !== row.amount || now !== row.wanted) console.log(row.id, "was", row.amount, "now", now, "right answer", row.wanted);
}
console.log(`${right} of ${rows.length} sums right`);
