/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { serviceWorkerPlugin } from "./src/pwa/plugin";

export default defineConfig({
  base: "/ametyst-guitar/",
  plugins: [svelte(), serviceWorkerPlugin()],
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
  },
});
