import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

/**
 * Where the app is served from.
 *
 * The two hosts disagree, and the asset URLs baked into index.html have to
 * match whichever one is building:
 *
 *   - GitHub Pages serves a project site from /<repo>/, so the build needs that
 *     prefix or every asset 404s and the page comes up blank.
 *   - Vercel serves from the root, where that prefix would be wrong.
 *
 * GITHUB_ACTIONS is set only inside the Actions runner that builds for Pages,
 * so it is the one signal that separates them. The repo name is read from the
 * environment rather than written down, so renaming the repo cannot break it.
 */
const repository = process.env.GITHUB_REPOSITORY?.split("/")[1];
const base = process.env.GITHUB_ACTIONS && repository ? `/${repository}/` : "/";

export default defineConfig({
  plugins: [react()],
  base,
  server: { port: 5173, open: true },
});
