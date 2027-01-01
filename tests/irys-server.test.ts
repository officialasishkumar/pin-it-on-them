import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { expect, test } from "vitest";
import { stand } from "../src/engine/case.ts";
import { depositCase } from "./help.ts";

// Runs only where a build of Irys's own server is at hand: IRYS_SERVER=/path/to/blackboard-mcp/dist/index.js
const server = process.env.IRYS_SERVER;

/** Talks to the real Blackboard MCP server over stdio. */
async function callTools(cwd: string, calls: { name: string; arguments: Record<string, unknown> }[]) {
  const child = spawn("node", [server!], { cwd, env: { ...process.env, BLACKBOARD_PROJECT_DIR: cwd }, stdio: ["pipe", "pipe", "inherit"] });
  const waiting = new Map<number, (value: any) => void>();
  createInterface({ input: child.stdout }).on("line", line => {
    const message = JSON.parse(line);
    waiting.get(message.id)?.(message);
  });
  let id = 0;
  const send = (method: string, params: unknown) => new Promise<any>(resolve => {
    waiting.set(++id, resolve);
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
  });
  await send("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } });
  child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");
  const answers = [];
  for (const call of calls) answers.push(JSON.parse((await send("tools/call", call)).result.content[0].text));
  child.kill();
  return answers;
}

test.skipIf(!server)("a board made in the browser opens, checks and matches in Irys's own server", async () => {
  const { files, made } = depositCase();
  const { board } = stand(made, files, { pulled: new Set(["p1"]) });
  const dir = mkdtempSync(join(tmpdir(), "pin-"));
  mkdirSync(join(dir, ".blackboard", "case"), { recursive: true });
  mkdirSync(join(dir, "evidence"));
  writeFileSync(join(dir, ".blackboard", "case", "events.jsonl"), board.toJsonl());
  for (const file of files) writeFileSync(join(dir, "evidence", file.name), file.text);

  const [opened, checked, packet] = await callTools(dir, [
    { name: "bb_open", arguments: { id: "case" } },
    { name: "bb_check", arguments: { blackboard_id: "case" } },
    { name: "bb_packet", arguments: { blackboard_id: "case" } },
  ]);
  expect(opened.created).toBe(false);
  expect(opened.revision).toBe(board.state.revision);
  expect(packet.snapshot).toEqual(JSON.parse(JSON.stringify(board.state)));

  const here = board.check(new Map(files.map((file: any) => [file.name, file.text])));
  expect(checked.grounding_status).toBe(here.summary.grounding_status);
  const grounding = Object.fromEntries(checked.evidence.map((item: any) => [item.record_id, item.grounding]));
  for (const [record, result] of here.groundings) expect(grounding[record.id]).toBe(result.grounding);
  expect(checked.evidence.filter((item: any) => item.check_reason === "file_quote_verified")).toHaveLength(8);
});
