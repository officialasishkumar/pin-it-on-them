import type { CaseFile, SourceFile } from "../engine/types.ts";
import type { Argument } from "../engine/ask.ts";

/** One case of the person's own, kept in this browser and nowhere else. */
export interface Kept { files: SourceFile[]; originals: Map<string, Uint8Array>; made: CaseFile; argument: Argument | null; answers: [string, { kind: "proof"; proof: string } | { kind: "concede" }][] }

const open = () => new Promise<IDBDatabase>((resolve, reject) => {
  const request = indexedDB.open("pin-it-on-them", 1);
  request.onupgradeneeded = () => request.result.createObjectStore("case");
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  try {
    const db = await open();
    return await new Promise((resolve, reject) => {
      const request = work(db.transaction("case", mode).objectStore("case"));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } catch { return undefined; } // Private windows may refuse storage. The board works without it.
}

export const keep = (kept: Kept) => run("readwrite", store => store.put(kept, "mine"));
export const recall = () => run<Kept | undefined>("readonly", store => store.get("mine"));
export const forget = () => run("readwrite", store => store.delete("mine"));
