import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // served from https://<user>.github.io/flow-load-planning/
  base: "/flow-load-planning/",
  server: { port: 5173, open: true },
});
