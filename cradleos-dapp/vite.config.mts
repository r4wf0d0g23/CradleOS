import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import { readFileSync, readdirSync } from "node:fs";

// VITE_BASE MUST be set explicitly for production builds:
//   CradleOS (Stillness): VITE_BASE=/CradleOS/
//   Hackathon (Utopia):   VITE_BASE=/Reality_Anchor_Eve_Frontier_Hackathon_2026/
// VITE_SERVER_ENV: "utopia" | "stillness"
const base =
  process.env.VITE_BASE ??
  (process.env.NODE_ENV === "production"
    ? (() => {
        throw new Error("VITE_BASE must be set for production builds");
      })()
    : "/");

export default defineConfig({
  publicDir: "sigils-public",
  plugins: [react(), {
    name: "sigils-public-assets",
    generateBundle() {
      const files = ["cradleos-logo.png", "ef-wordmark.svg", "sounds/power-on.mp3", "guide/guide.css", "bg/eve-frontier-bg.gif", "data/sigils-index-baseline.json",
        ...["frontier-drift", "rift-run", "voidhook", "signal-diver", "gatebreaker", "feral-circuit", "dockyard-panic", "wreck-runner", "salvage-swarm", "scrapline-defense"].map(name => `arcade/${name}.webp`)];
      for (const fileName of files) this.emitFile({ type: "asset", fileName, source: readFileSync(new URL(`./public/${fileName}`, import.meta.url)) });
      // Build-tagged Cycle 8 reference data and its ID-joined icon index; no other data directory is published.
      for (const dir of ["data/game-data-cycle8-3849587", "data/icons-cycle8-3849587"])
        for (const entry of readdirSync(new URL(`./public/${dir}`, import.meta.url), { recursive: true }) as string[])
          if (/\.(json|png|txt)$/.test(entry)) this.emitFile({ type: "asset", fileName: `${dir}/${entry}`, source: readFileSync(new URL(`./public/${dir}/${entry}`, import.meta.url)) });
    },
  }],
  base,
  server: {
    host: "0.0.0.0",
    port: 5173,
    // Allow LAN + tailnet dev preview hosts. Customize VITE_DEV_HOSTS in env
    // (comma-separated) when running the dev server behind a remote proxy.
    allowedHosts: (process.env.VITE_DEV_HOSTS ?? "localhost")
      .split(",")
      .map((h) => h.trim())
      .filter(Boolean),
    // HMR over a remote HTTPS proxy: set VITE_HMR_HOST to the public
    // hostname terminating the proxy (e.g. via Tailscale Serve). Default
    // assumes local dev so HMR uses the vite default.
    hmr: process.env.VITE_HMR_HOST
      ? {
          host: process.env.VITE_HMR_HOST,
          port: Number(process.env.VITE_HMR_PORT ?? 4173),
          protocol: "wss",
          clientPort: Number(process.env.VITE_HMR_CLIENT_PORT ?? 4173),
        }
      : undefined,
  },
});
