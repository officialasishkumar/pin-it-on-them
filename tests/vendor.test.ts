import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { expect, test } from "vitest";

const hash = (path: string) => createHash("sha256").update(readFileSync(path)).digest("hex");
test("Irys's logic is the published file, unedited", () => {
  expect(hash("vendor/irys/logic.ts")).toBe("89068199191e765e67dd10bba8ef249f59c22fbb25345438784db952d5f03e18");
  expect(hash("vendor/irys/types.ts")).toBe("cc6dbec1e2b588810cdf18584c5964bce0046af220874a9a8285e14481cfc41c");
});
