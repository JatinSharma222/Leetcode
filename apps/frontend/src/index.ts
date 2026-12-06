/**
 * Development server: bundles index.html on the fly with hot module reloading.
 * Production serves the prebuilt dist/ via src/server.ts (`bun run start`).
 */
import { serve } from "bun";
import index from "./index.html";

const server = serve({
  port: Number(process.env.PORT) || 3000,
  routes: {
    // SPA: every path renders the app; react-router handles routing
    "/*": index,
  },
  development: {
    hmr: true,
    console: true,
  },
});

console.log(`Frontend dev server running at ${server.url}`);
