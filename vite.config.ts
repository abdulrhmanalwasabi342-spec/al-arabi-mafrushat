import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

// The client is the exact Muse artifact UI (client/src/App.tsx etc.).
// Only the transport differs: ./api posts to /actions on this server.
export default defineConfig({
  root: "client",
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      // App.tsx imports the artifact SDK's fields macro; standalone we
      // serve the same input limits from a local shim (client/src/fields.ts).
      "@hatch/space-sdk/fields": fileURLToPath(new URL("./client/src/fields.ts", import.meta.url)),
    },
  },
  build: {
    outDir: "../dist/client",
    emptyOutDir: true,
    chunkSizeWarningLimit: 2000,
  },
  server: {
    proxy: {
      "/actions": "http://localhost:3000",
      "/media": "http://localhost:3000",
    },
  },
});
