import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

// The build writes a policy that lets the page talk to its collector and nothing else.
export default defineConfig(({ mode }) => {
  const api = loadEnv(mode, process.cwd()).VITE_API_URL || "http://localhost:8787";
  return {
    base: "./",
    plugins: [react(), {
      name: "csp",
      apply: "build",
      transformIndexHtml: () => [{
        tag: "meta",
        attrs: { "http-equiv": "Content-Security-Policy", content: `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src ${new URL(api).origin}; base-uri 'none'; form-action 'none'` },
        injectTo: "head-prepend",
      }],
    }],
  };
});
