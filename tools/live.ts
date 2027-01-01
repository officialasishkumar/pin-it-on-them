// Reads sample cases through a running site and saves what came back: npx vite-node tools/live.ts [url] [case...]
import { mkdirSync, writeFileSync } from "node:fs";
import { attackCase, readCase, withProof, type Post } from "../src/engine/ask.ts";
import { stand } from "../src/engine/case.ts";
import { load, truth } from "../tests/help.ts";

const [url = "https://pin-it-on-them.pages.dev", ...ids] = process.argv.slice(2);
const post: Post = async (path, body) => {
  const response = await fetch(url + path, { method: "POST", headers: { "content-type": "application/json", origin: url }, body: JSON.stringify(body) });
  const answer = await response.json() as any;
  if (!response.ok) throw new Error(`${response.status} ${answer.error}`);
  return answer;
};
mkdirSync("notes/live", { recursive: true });
await Promise.all((ids.length ? ids : Object.keys(truth)).map(async id => {
  const files = load(id);
  const { me, them } = truth[id];
  const start = Date.now();
  const read = await readCase(files, me, them, post);
  const readTime = Date.now() - start;
  const { attacks, found } = await attackCase(read.case, files, post);
  read.case = withProof(read.case, found);
  for (const proof of found) console.log(id, "FOUND", proof.source, proof.line, proof.quote);
  const now = stand(read.case, files);
  writeFileSync(`notes/live/${id}.json`, JSON.stringify({ case: read.case, attacks }, null, 1));
  console.log(`\n## ${id} by ${read.by} ${readTime} ms, argue ${Date.now() - start - readTime} ms, ₹${now.amount}, ${now.verdict}`);
  for (const point of now.points) console.log(` ${point.key} [${point.state}] ${read.case.points[point.key]}`);
  for (const proof of read.case.proofs) console.log(`  ${proof.side === "for" ? "+" : "-"} ${proof.point} ${proof.source}:${proof.line} "${proof.quote}" => ${proof.say} (${proof.role} ${proof.amount})`);
  for (const bad of read.case.rejected) console.log("  REJECTED", bad.quote);
  for (const attack of attacks) console.log(`  ! ${attack.point}: ${attack.say} [${attack.source ?? "gap"}:${attack.line ?? ""} ${attack.quote ?? ""}] deduct ${attack.deduct} ask: ${attack.ask}`);
}));
