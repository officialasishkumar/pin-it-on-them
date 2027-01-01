import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";

// Irys's blackboard logic imports Node's createHash. Here it gets the same function built on js-sha256.
const crypto = fileURLToPath(new URL("./src/engine/crypto.ts", import.meta.url));
export default defineConfig({
  resolve: { alias: [{ find: /^crypto$/, replacement: crypto }] },
  build: { target: "es2022", outDir: "dist" },
});
