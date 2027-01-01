import { sha256 } from "js-sha256";

/** The one part of Node's crypto that Irys's logic uses, for the browser. */
export function createHash(algorithm: string) {
  if (algorithm !== "sha256") throw new Error(`Unsupported hash: ${algorithm}`);
  const hash = sha256.create();
  return {
    update(data: string | Uint8Array) { hash.update(data); return this; },
    digest(_encoding: "hex") { return hash.hex(); },
  };
}

export const sha256Hex = (data: string | Uint8Array): string => sha256(data);
