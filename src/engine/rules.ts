import { amountsIn } from "./money.ts";
import type { Reading } from "./case.ts";
import type { PointKey, SourceFile } from "./types.ts";

const PAID = /\b(paid|credited|received|recieved|transferred|transfer(?:red)? kar|sent|bhej|deposit(?:ed)?|debited|payment|mil ga[iy]a|advance)\b|मिल गय|भेज/i;
const AGREED = /\b(refundable|refund(?:ed)?|return(?:ed)?|within \d+ days|shall|will (?:pay|return|refund|transfer)|agreed|wapas|vapas|lauta|de du+ng[ai]|kar du+ng[ai]|pakka)\b|वापस|लौटा/i;
const KEPT = /\b(vacat|handed|hand(?:ing)? over|keys?|chab[hi]i|cancel|returned the|delivered|submitted|completed|moved out|khali)\b|खाली|चाबी/i;
const BROKE = /\b(busy|later|next week|agle|kal|not possible|non-?refundable|cannot|can't|won't|no refund|delay|nahi|wait|waiting|still (?:not|waiting)|no reply)\b|नहीं/i;

const NEVER = /\b(?:non|not|never|no|cannot be|can't be)[- ]+(?:be )?refund/i;

/** Reads without a model, by plain word rules. Used offline and when the daily model allowance is spent. */
export function readByRules(files: SourceFile[], me: string): Reading {
  const proofs: NonNullable<Reading["proofs"]> = [];
  const count: Record<PointKey, number> = { gave: 0, agreed: 0, kept: 0, broke: 0 };
  files.forEach((file, index) => {
    for (const line of file.lines) {
      const mine = line.who === me;
      const sums = amountsIn(line.text);
      const point: PointKey | null = sums.length && PAID.test(line.text) ? "gave"
        : !mine && NEVER.test(line.text) ? (line.who ? "broke" : null)
        : !mine && BROKE.test(line.text) && line.who ? "broke"
          : KEPT.test(line.text) ? "kept"
            : !mine && AGREED.test(line.text) ? "agreed" : null;
      if (!point || count[point] >= 4) continue;
      count[point]++;
      const words = line.text.split(/\s+/);
      const quote = words.slice(0, 25).join(" ");
      proofs.push({ file: index + 1, line: line.n, quote, say: quote, point, side: "for", amount: sums[0] ?? null, role: point === "gave" ? "paid" : "none" });
    }
  });
  return { title: "My case", kind: "person", points: {}, proofs };
}
