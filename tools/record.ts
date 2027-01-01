// Keeps a live reading as a sample's recorded result, word for word: npx vite-node tools/record.ts deposit class logo
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { Masked, buildCase } from "../src/engine/case.ts";
import { readText } from "../src/engine/files.ts";
import { truth } from "../tests/help.ts";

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
  writeFileSync(`public/cases/${id}/case.json`, JSON.stringify({ files: truth[id].files, case: live.case, attacks: live.attacks, replies }, null, 1));
  console.log(id, live.case.proofs.length, "proofs", live.attacks.length, "attacks");
}
