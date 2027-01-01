import { HINDI_SYSTEM } from "../../src/engine/prompt.ts";
import { askForJson, guarded, json, READER, type Env } from "../_model.ts";

/** The facts of a letter in Hindi. The browser refuses them if a figure changed. */
export const onRequestPost = ({ request, env }: { request: Request; env: Env }) => guarded(request, async body => {
  const facts = Array.isArray(body?.facts) ? body.facts.slice(0, 6).map((fact: unknown) => String(fact).slice(0, 300)) : [];
  if (!facts.length) return json({ error: "bad_request" }, 400);
  return json(await askForJson(env, READER, HINDI_SYSTEM, facts.map((fact: string, index: number) => `${index + 1}. ${fact}`).join("\n"), 900));
});
