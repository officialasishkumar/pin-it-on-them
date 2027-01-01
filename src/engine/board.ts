import {
  activeEnough, applyEvent, COORDINATION_TYPES, groundRecords, outstandingWork, summarizeGrounding,
  type CorpusReader,
} from "../../vendor/irys/logic.ts";
import type {
  Blackboard, BlackboardEvent, BlackboardRecord, GroundingResult,
} from "../../vendor/irys/types.ts";
import { sha256Hex } from "./crypto.ts";

export type { Blackboard, BlackboardEvent, BlackboardRecord, GroundingResult };

/** Sorted-key JSON, the form Irys hashes for `request_hash`. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    const object = value as Record<string, unknown>;
    return `{${Object.keys(object).sort().map(key => `${JSON.stringify(key)}:${canonical(object[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

type Action = "record" | "challenge" | "withdraw" | "resolve";

/**
 * An Irys board held in memory. Every change is an Irys event run through Irys's own `applyEvent`, so the event
 * list is a valid `events.jsonl` for the real server. `fork` gives a copy to try things on.
 */
export class Board {
  private constructor(readonly events: BlackboardEvent[], public state: Blackboard) {}

  static open(id: string, task: string): Board {
    const payload = { id, task, constraints: [], atlas: { corpus_dir: "evidence", gen_cursor: "1" } };
    const event = makeEvent(null, "open", `open-${id}`, payload);
    return new Board([event], applyEvent(null, event));
  }

  static replay(events: BlackboardEvent[]): Board {
    let state: Blackboard | null = null;
    for (const event of events) state = applyEvent(state, event);
    if (!state) throw new Error("An empty event list has no board");
    return new Board([...events], state);
  }

  fork(): Board {
    return new Board([...this.events], this.state);
  }

  /** Applies one event and returns the ID of the record it created or changed. */
  append(action: Action, payload: Record<string, unknown>): string {
    for (const id of (payload.closure_basis as string[] | undefined) ?? []) {
      if (!this.record(id)) throw new Error(`Unknown dependency: ${id}`);
    }
    const event = makeEvent(this.state, action, `pin-${this.state.revision + 1}`, payload);
    this.state = applyEvent(this.state, event);
    this.events.push(event);
    return action === "withdraw" ? String(payload.record_id) : this.state.records.at(-1)!.id;
  }

  record(id: string): BlackboardRecord | undefined {
    return this.state.records.find(record => record.id === id);
  }

  /** `bb_check`, against files held in memory. */
  check(corpus: Map<string, string>) {
    const groundings = groundRecords(this.state.records, readerFor(corpus));
    return { groundings, summary: summarizeGrounding(this.state, groundings), ...outstandingWork(this.state) };
  }

  /** Distinct files whose quotes still hold for a target: the `target_support` measure of `bb_check`. */
  sourcesFor(target: string, groundings: Map<BlackboardRecord, GroundingResult>): string[] {
    return [...new Set(this.state.records
      .filter(record => record.target_ids.includes(target) && activeEnough(record) && record.status !== "disputed"
        && !COORDINATION_TYPES.has(record.type) && groundings.get(record)?.grounding === "verified")
      .map(record => record.provenance.source_id))].sort();
  }

  toJsonl(): string {
    return this.events.map(event => JSON.stringify(event)).join("\n") + "\n";
  }
}

function makeEvent(
  board: Blackboard | null, action: BlackboardEvent["action"], key: string, payload: Record<string, unknown>,
): BlackboardEvent {
  return {
    event_id: crypto.randomUUID(),
    revision: (board?.revision ?? 0) + 1,
    idempotency_key: key,
    action,
    request_hash: sha256Hex(canonical(payload)),
    payload: structuredClone(payload),
    created_at: new Date().toISOString(),
  };
}

function readerFor(corpus: Map<string, string>): CorpusReader {
  return {
    resolve: sourceId => corpus.has(sourceId)
      ? { key: sourceId, path: sourceId, canonical_source: sourceId }
      : { problem: "source_missing" },
    read: (file, want) => {
      const text = corpus.get(file.path)!;
      return { ...(want.hash ? { sha256: sha256Hex(text) } : {}), ...(want.text ? { text } : {}) };
    },
  };
}
