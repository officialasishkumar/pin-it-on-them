export interface Env { AI: { run(model: string, input: unknown): Promise<any> } }

/** Reads files and pictures: long input, quick, cheap. */
export const READER = "@cf/google/gemma-4-26b-a4b-it";
/** Argues: a stronger model, on a short question. */
export const LAWYER = "@cf/openai/gpt-oss-120b";
const MAX_BODY = 90_000;
const PER_MINUTE = 12;
const seen = new Map<string, number[]>();

export const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "content-type": "application/json", "cache-control": "no-store", "x-content-type-options": "nosniff" },
});

/** Same site only, small bodies, a few calls a minute for each visitor. Nothing is stored or logged. */
export async function guarded(request: Request, work: (body: any) => Promise<Response>): Promise<Response> {
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== new URL(request.url).host) return json({ error: "elsewhere" }, 403);
  const ip = request.headers.get("cf-connecting-ip") ?? "local";
  const now = Date.now();
  const recent = (seen.get(ip) ?? []).filter(time => now - time < 60_000);
  if (recent.length >= PER_MINUTE) return json({ error: "slow_down" }, 429);
  seen.set(ip, [...recent, now]);
  if (seen.size > 5_000) seen.clear();
  const raw = await request.text();
  if (raw.length > MAX_BODY) return json({ error: "too_long" }, 413);
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return json({ error: "bad_request" }, 400); }
  try {
    return await work(body);
  } catch (error) {
    const message = String(error instanceof Error ? error.message : error);
    return json({ error: /neuron|allocation|limit|429|capacity/i.test(message) ? "spent" : "model" }, 503);
  }
}

/** The text of a model's answer, whichever of the two shapes Workers AI uses. */
function textOf(answer: any): string {
  const text = answer?.choices?.[0]?.message?.content ?? answer?.response ?? answer?.result?.response ?? "";
  return typeof text === "string" ? text : JSON.stringify(text);
}

/** The first whole JSON object in a model's answer. */
export function parseObject(text: string): any {
  const clean = text.replace(/```(?:json)?/g, "");
  for (let start = clean.indexOf("{"); start >= 0; start = clean.indexOf("{", start + 1)) {
    let depth = 0;
    let quoted = false;
    for (let i = start; i < clean.length; i++) {
      const char = clean[i];
      if (quoted) {
        if (char === "\\") i++;
        else if (char === '"') quoted = false;
      } else if (char === '"') quoted = true;
      else if (char === "{") depth++;
      else if (char === "}" && !--depth) {
        try { return JSON.parse(clean.slice(start, i + 1)); } catch { break; }
      }
    }
  }
  return null;
}

export async function askForJson(env: Env, model: string, system: string, content: unknown, maxTokens: number): Promise<any> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const answer = await env.AI.run(model, {
      messages: [{ role: "system", content: system }, { role: "user", content }],
      max_completion_tokens: maxTokens,
      temperature: attempt ? 0.4 : 0.1,
      response_format: { type: "json_object" },
      ...(model === LAWYER ? { reasoning_effort: "low" } : { chat_template_kwargs: { enable_thinking: false } }),
    });
    const found = parseObject(textOf(answer));
    if (found) return found;
  }
  throw new Error("no JSON in the answer");
}

export function asFiles(value: unknown) {
  if (!Array.isArray(value) || !value.length || value.length > 12) return null;
  return value.map(file => ({
    name: String(file?.name ?? "file").slice(0, 80),
    kind: String(file?.kind ?? "paper").slice(0, 10),
    lines: (Array.isArray(file?.lines) ? file.lines : []).slice(0, 900).map((line: any) => ({
      n: Number(line?.n) || 0,
      ...(line?.who ? { who: String(line.who).slice(0, 20) } : {}),
      ...(line?.date ? { date: String(line.date).slice(0, 10) } : {}),
      text: String(line?.text ?? "").slice(0, 600),
    })),
  }));
}
