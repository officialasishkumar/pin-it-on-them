import { ARGUE_SYSTEM, printFiles } from "../../src/engine/prompt.ts";
import { asFiles, askForJson, guarded, json, type Env } from "../_model.ts";

/** The same lines, read by the other side's lawyer. */
export const onRequestPost = ({ request, env }: { request: Request; env: Env }) => guarded(request, async body => {
  const files = asFiles(body?.files);
  if (!files || typeof body?.points !== "string" || body.points.length > 9000) return json({ error: "bad_request" }, 400);
  return json(await askForJson(env, ARGUE_SYSTEM, `ME's four points and proof:\n${body.points}\n\n${printFiles(files)}`, 1800));
});
