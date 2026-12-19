import { join } from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // Für exits.test.ts: Es zeichnet echte Seiten, React Native ist dort ersetzt
  esbuild: { jsx: "automatic" },
  resolve: { alias: { "@": join(__dirname, "src") } },
  test: { include: ["src/**/*.test.ts"], env: { TZ: "Europe/Berlin" } },
});
