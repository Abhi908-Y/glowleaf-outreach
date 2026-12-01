import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { environment: "node", testTimeout: 30_000, env: { MAIL_MODE: "simulate" } },
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)) } },
});
