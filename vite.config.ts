/// <reference types="vitest/config" />
import { defineConfig } from "vite";

// base "./" deixa o build abrir de qualquer pasta: página do Claude, GitHub Pages ou itch.io.
export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(process.env.npm_package_version ?? "dev") },
  base: "./",
  build: {
    target: "es2022",
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 900,
  },
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
  },
});
