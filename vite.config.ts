import { defineConfig, type Plugin } from "vite";
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";

/** the build's version and commit, for the diagnostics a player can copy (src/game/diagnostics.ts) */
const VERSION = (JSON.parse(readFileSync("package.json", "utf8")) as { version: string }).version;
let COMMIT = "unknown";
try {
  COMMIT = execSync("git rev-parse --short HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
} catch {
  // not a git checkout (a downloaded zip): the report says so
}

/**
 * The Content Security Policy the shipped page carries: scripts only from the page's own origin, styles from it and
 * Google Fonts, fonts from Google's font host, and network calls only to the page's own files and Anthropic's API (the
 * coach). No inline script, no eval, no plugins, no form posts. It goes on the build only: the dev server injects its
 * own client and styles, which a strict policy would block. The end-to-end suite runs against the build in CI, where any
 * violation logs an error and fails the run.
 */
export const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' https://fonts.googleapis.com",
  "font-src https://fonts.gstatic.com",
  "img-src 'self' data: blob:",
  "connect-src 'self' https://api.anthropic.com",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join("; ");

function csp(): Plugin {
  return {
    name: "speedy-csp",
    apply: "build",
    transformIndexHtml: (html) => html.replace("<head>", `<head>\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`),
  };
}

// The game is a static page: one HTML file, its script and the city's data in public/. A relative base so the build
// runs from any folder or static host.
export default defineConfig({
  base: "./",
  plugins: [csp()],
  define: {
    __APP_VERSION__: JSON.stringify(VERSION),
    __APP_COMMIT__: JSON.stringify(COMMIT),
  },
  build: {
    target: "es2022",
    sourcemap: true,
    chunkSizeWarningLimit: 1200,
  },
  server: {
    port: 5173,
  },
});
