// Keeps a live reading as a sample's recorded result, word for word: npx vite-node tools/record.ts deposit class logo
import { readFileSync, writeFileSync } from "node:fs";
import { Masked, buildCase, sentence } from "../src/engine/case.ts";
import { readText } from "../src/engine/files.ts";
import { checkHindi, turnRound } from "../src/engine/letter.ts";
import { POINTS, type PointKey } from "../src/engine/types.ts";
import { load, truth } from "../tests/help.ts";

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

/** The replies are ours, like the rest of the examples: an answer to the message the model drafted. */
const chat = (them: string, me: string, asked: string, came: string, before: string) => (ask: string, answer: string) => `${before} - ${them}: Ok\n${asked} - ${me}: ${ask}\n${came} - ${them}: ${answer}\n`;
const kabir = (day: number) => chat("Kabir Sethi", "Meher Gill", `${day}/12/26, 11:05`, `${day}/12/26, 11:40`, "28/10/26, 10:02");
const REPLIES: Record<string, { point: PointKey; file: string; answer: string; say: string; text: (ask: string, answer: string) => string }[]> = {
  deposit: [
    { point: "kept", file: "reply from Shetty.txt", answer: "Haan, keys usi din mil gayi thi", say: "They got the keys that day", text: chat("Mahesh Shetty", "Riya Nair", "01/10/26, 10:05", "01/10/26, 10:41", "14/08/26, 12:05") },
    { point: "broke", file: "second reply from Shetty.txt", answer: "Bill nahi hai, painter ko cash diya tha", say: "They have no painting bill", text: chat("Mahesh Shetty", "Riya Nair", "02/10/26, 09:15", "02/10/26, 13:20", "14/08/26, 12:05") },
  ],
  class: [
    { point: "broke", file: "reply from Zenith.txt", answer: "There is no separate policy document. It is a management decision.", say: "They have no such policy", text: (ask, answer) => `From: Arjun Verma\nTo: Zenith Classes Admissions\nDate: 24 November 2026\nSubject: Refund policy\n\n${ask}\n\nFrom: Zenith Classes Admissions\nTo: Arjun Verma\nDate: 25 November 2026\nSubject: Re: Refund policy\n\n${answer}\n` },
  ],
  logo: [
    { point: "gave", file: "reply from Kabir.txt", answer: "Haan 27 ko sab files mil gayi thi", say: "They got every file", text: kabir(16) },
    { point: "agreed", file: "second reply from Kabir.txt", answer: "Haan 35k hi bola tha", say: "They agreed to ₹35,000", text: kabir(17) },
    { point: "kept", file: "third reply from Kabir.txt", answer: "Board toh lag gaya hai cafe pe", say: "The board is up at their cafe", text: kabir(18) },
  ],
};
for (const id of process.argv.slice(2)) {
  const live = JSON.parse(readFileSync(`notes/live/${id}.json`, "utf8"));
  const before = JSON.parse(readFileSync(`public/cases/${id}/case.json`, "utf8"));
  const lines = new Map(load(id).flatMap(file => file.lines.map(line => [`${file.name}:${line.n}`, line.text])));
  for (const proof of live.case.proofs) proof.quote = sentence(lines.get(`${proof.source}:${proof.line}`)!, proof.quote);
  const replies: Record<string, unknown> = {};
  for (const [index, { point, file: name, answer, say, text }] of REPLIES[id].entries()) {
    const ask = live.attacks.find((attack: any) => attack.point === point && !attack.deduct);
    if (!ask) throw new Error(`${id}: nothing asks about ${point}`);
    const file = readText(name, text(ask.ask, answer));
    writeFileSync(`public/cases/${id}/${name}`, text(ask.ask, answer));
    const made = buildCase({ proofs: [{ file: 1, line: file.lines.at(-1)!.n, quote: answer, say, point, side: "for" }] }, new Masked([file], []), truth[id].me, truth[id].them);
    replies[ask.id] = { file: name, proof: { ...made.proofs[0], id: `p${90 + index}` } };
  }
  const same = JSON.stringify(before.case.points) === JSON.stringify(live.case.points);
  writeFileSync(`public/cases/${id}/case.json`, JSON.stringify({ files: truth[id].files, case: live.case, attacks: live.attacks, replies, hindi: same ? before.hindi : await inHindi(live.case) }, null, 1));
  console.log(id, live.case.proofs.length, "proofs", live.attacks.length, "attacks");
}
