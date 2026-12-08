import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));

export default defineConfig({
  resolve: {
    alias: { "@": path("./src"), "server-only": path("./tests/helpers/empty.ts") },
  },
  test: {
    include: ["tests/**/*.test.ts"],
    coverage: {
      include: ["src/lib/**/*.ts", "src/app/api/**/*.ts"],
      thresholds: { lines: 80, functions: 80, branches: 80, statements: 80 },
    },
  },
});
