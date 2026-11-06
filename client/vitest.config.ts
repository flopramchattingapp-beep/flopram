import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "path";

const aliasTarget = path.resolve(__dirname, ".");

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": aliasTarget,
    },
  },
  test: {
    alias: {
      "@": aliasTarget,
    },
    environment: "jsdom",
    globals: true,
    setupFiles: ["./tests/setup.ts"],
    include: ["tests/**/*.test.{ts,tsx}"],
    css: false,
  },
});
