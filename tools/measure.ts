// Scores the live reader against answers written before any model ran.
// npx vite-node tools/measure.ts full|gap [url] [case,case]    (saves tests/measured/<kind>.json)
import { mkdirSync, writeFileSync } from "node:fs";
import { attackCase, readCase, weakSpots, withProof, type Post } from "../src/engine/ask.ts";
import { stand } from "../src/engine/case.ts";
import { readText } from "../src/engine/files.ts";
import { POINTS } from "../src/engine/types.ts";
import { gapFiles } from "../tests/help-gap.ts";
import { load, truth } from "../tests/help.ts";

const [kind = "full", url = "https://pin-it-on-them.pages.dev", only = ""] = process.argv.slice(2);
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
let next = 0;
const post: Post = async (path, body) => {
  // The site allows 12 calls a minute from one address.
  const wait = Math.max(0, next - Date.now());
  next = Math.max(next, Date.now()) + 5500;
  await sleep(wait);
  const response = await fetch(url + path, { method: "POST", headers: { "content-type": "application/json", origin: url }, body: JSON.stringify(body) });
  const answer = await response.json() as any;
  if (!response.ok) throw new Error(`${response.status} ${answer.error}`);
  return answer;
};

const rows = await Promise.all(Object.keys(truth).filter(id => !only || only.split(",").includes(id)).map(async id => {
  const answer = truth[id];
  const files = kind === "gap" ? gapFiles(id).map(([name, text]) => readText(name, text, undefined, new TextEncoder().encode(text))) : load(id);
  const read = await readCase(files, answer.me, answer.them, post);
  let made = read.case;
  const argued = process.env.READ_ONLY ? { attacks: [], found: [] } : await attackCase(made, files, post);
  made = withProof(made, argued.found);
  const now = stand(made, files);
  const at = (proof: { source: string; line: number }) => `${proof.source}:${proof.line}`;
  const row: any = { id, by: read.by, amount: now.amount, wanted: answer.amount, verdict: now.verdict, invented: made.rejected.map(item => item.quote), points: Object.fromEntries(now.points.map(point => [point.key, point.state])) };
  row.pins = made.proofs.map(proof => ({ point: proof.point, side: proof.side, at: at(proof), quote: proof.quote, own: proof.own }));
  row.misread = argued.attacks.filter(attack => attack.misread).map(attack => `${attack.point}: ${attack.say}`);
  row.attacks = argued.attacks.map(attack => `${attack.point}: ${attack.say} | ${attack.ask}`);
  if (kind === "gap") {
    row.gap = answer.gap.what;
    row.weak = weakSpots(made, files).map((spot: any) => `${spot.point}: ${spot.say}`);
    row.named = answer.gap.point.some((point: string) => argued.attacks.some(attack => attack.misread && attack.point === point)) || answer.gap.point.some((point: string) => ["gone", "thread"].includes(row.points[point]) && !made.proofs.some(proof => proof.point === point && proof.side === "for" && !proof.own));
  } else {
    const pins = row.pins.filter((pin: any) => pin.side === "for");
    row.right = pins.filter((pin: any) => answer[pin.point].includes(pin.at)).length;
    row.pinned = pins.length;
    row.wrong = pins.filter((pin: any) => !answer[pin.point].includes(pin.at)).map((pin: any) => `${pin.point} ${pin.at} ${pin.quote}`);
    row.missed = POINTS.filter(point => !pins.some((pin: any) => pin.point === point));
  }
  return row;
}));
mkdirSync("tests/measured", { recursive: true });
writeFileSync(`tests/measured/${kind}${only && "-some"}.json`, JSON.stringify(rows, null, 1));
for (const row of rows) {
  if (kind === "gap") console.log(row.named ? "named " : "SILENT", row.id.padEnd(9), JSON.stringify(row.points), row.misread.join("; "), row.invented.length ? `invented ${row.invented.length}` : "", row.named ? "" : `\n       wanted: ${row.gap}\n       ${row.pins.filter((pin: any) => truth[row.id].gap.point.includes(pin.point)).map((pin: any) => `${pin.point} ${pin.at} ${pin.quote}`).join("\n       ")}`);
  else console.log(row.id.padEnd(9), `${row.right}/${row.pinned} pins`, row.amount === row.wanted ? "sum ok" : `SUM ${row.amount} wanted ${row.wanted}`, row.verdict, row.misread.length ? `SAYS ${row.misread.join("; ")}` : "", row.missed.length ? `MISSED ${row.missed}` : "", row.invented.length ? `invented ${row.invented.length}` : "", row.wrong.map((line: string) => `\n          ? ${line}`).join(""));
}
const sum = (pick: (row: any) => number) => rows.reduce((all, row) => all + pick(row), 0);
console.log(kind === "gap" ? `named ${sum(row => Number(row.named))} of ${rows.length}` : `pins ${sum(row => row.right)} of ${sum(row => row.pinned)}, sums ${sum(row => Number(row.amount === row.wanted))} of ${rows.length}, points found ${sum(row => 4 - row.missed.length)} of ${4 * rows.length}, invented quotes refused ${sum(row => row.invented.length)}`);
