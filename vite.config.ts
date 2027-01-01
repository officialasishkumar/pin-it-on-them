import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";

// Irys's blackboard logic imports Node's createHash. Here it gets the same function built on js-sha256.
const crypto = fileURLToPath(new URL("./src/engine/crypto.ts", import.meta.url));
export default defineConfig({
  resolve: { alias: [{ find: /^crypto$/, replacement: crypto }] },
  // While developing, the model is asked through the live site.
  server: { proxy: { "/api": { target: "https://pin-it-on-them.pages.dev", changeOrigin: true, headers: { origin: "https://pin-it-on-them.pages.dev" } } } },
  build: { target: "es2022", outDir: "dist" },
});
