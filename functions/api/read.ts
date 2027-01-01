import { READ_SYSTEM, printFiles } from "../../src/engine/prompt.ts";
import { asFiles, askForJson, guarded, json, READER, type Env } from "../_model.ts";

/** Lines in, proofs out. The browser checks every quote against the files before using it. */
export const onRequestPost = ({ request, env }: { request: Request; env: Env }) => guarded(request, async body => {
  const files = asFiles(body?.files);
  if (!files) return json({ error: "bad_request" }, 400);
  return json(await askForJson(env, READER, READ_SYSTEM, printFiles(files), 3500));
});
