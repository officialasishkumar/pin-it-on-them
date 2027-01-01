// Keeps a live reading as a sample's recorded result, word for word: npx vite-node tools/record.ts deposit class logo
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { Masked, buildCase } from "../src/engine/case.ts";
import { readText } from "../src/engine/files.ts";
import { checkHindi, turnRound } from "../src/engine/letter.ts";
import { POINTS } from "../src/engine/types.ts";
import { truth } from "../tests/help.ts";

const SITE = "https://pin-it-on-them.pages.dev";
/** The letter's four facts in Hindi, asked for once here, so that an example's letter opens at once. */
async function inHindi(made: { me: string; them: string; points: Record<string, string> }): Promise<Record<string, string>> {
  const facts = POINTS.map(point => `${turnRound(made.points[point], made.them)}.`);
  const hide = (text: string) => text.replaceAll(made.them, "THEM").replaceAll(made.me, "ME");
  const response = await fetch(`${SITE}/api/hindi`, { method: "POST", headers: { "content-type": "application/json", origin: SITE }, body: JSON.stringify({ facts: facts.map(hide) }) });
  const lines = checkHindi(facts, (await response.json() as any).hindi);
  if (!lines) throw new Error("The Hindi did not pass its check");
  return Object.fromEntries(facts.map((fact, index) => [fact, lines[index].replace(/\bTHEM\b/g, made.them).replace(/\bME\b/g, made.me)]));
}

const REPLY = { deposit: "reply from Shetty.txt" } as Record<string, string>;
for (const id of process.argv.slice(2)) {
  const live = JSON.parse(readFileSync(`notes/live/${id}.json`, "utf8"));
  const replies: Record<string, unknown> = {};
  const name = REPLY[id];
  const ask = live.attacks.find((attack: any) => attack.point === "kept" && !attack.deduct);
  if (name && ask && existsSync(`public/cases/${id}/${name}`)) {
    // The reply is ours, like the rest of the example: the message the model drafted, and an answer to it.
    const text = `14/08/26, 12:05 - Mahesh Shetty: Ok\n01/10/26, 10:05 - Riya Nair: ${ask.ask}\n01/10/26, 10:41 - Mahesh Shetty: Haan, keys usi din mil gayi thi\n`;
    writeFileSync(`public/cases/${id}/${name}`, text);
    const file = readText(name, text);
    const made = buildCase({ proofs: [{ file: 1, line: 3, quote: "Haan, keys usi din mil gayi thi", say: "They got the keys that day", point: "kept", side: "for" }] }, new Masked([file], []), truth[id].me, truth[id].them);
    replies[ask.id] = { file: name, proof: { ...made.proofs[0], id: "p90" } };
  }
  writeFileSync(`public/cases/${id}/case.json`, JSON.stringify({ files: truth[id].files, case: live.case, attacks: live.attacks, replies, hindi: await inHindi(live.case) }, null, 1));
  console.log(id, live.case.proofs.length, "proofs", live.attacks.length, "attacks");
}
