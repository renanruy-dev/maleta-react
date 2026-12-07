import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";
import { vaultApiPlugin } from "./server/vite-vault-plugin";

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    ...(!process.env.VITEST ? [vaultApiPlugin(__dirname)] : []),
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: {
    port: 5177,
    strictPort: true,
    watch: {
      ignored: ["**/library/**", "**/logs/**"],
    },
  },
  preview: {
    port: 5177,
    strictPort: true,
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
  },
});
