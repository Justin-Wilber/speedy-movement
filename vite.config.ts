import { defineConfig } from "vite";

// The game is a static page: one HTML file, its script and the city's data in public/. A relative base so the build
// runs from any folder or static host.
export default defineConfig({
  base: "./",
  build: {
    target: "es2022",
    sourcemap: true,
    chunkSizeWarningLimit: 1200,
  },
  server: {
    port: 5173,
  },
});
