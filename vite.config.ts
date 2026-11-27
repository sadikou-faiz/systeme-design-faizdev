import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// Chaque démo a son propre serveur ; l'app y accède via /api/<démo>/...
const demos = { lb: 8080, stateless: 8081, cache: 8082, async: 8083, index: 8084, liens: 8085 };
const proxy = Object.fromEntries(
  Object.entries(demos).map(([name, port]) => [
    `/api/${name}`,
    { target: `http://127.0.0.1:${port}`, rewrite: (p: string) => p.replace(`/api/${name}`, "") || "/" },
  ]),
);

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": path.resolve(__dirname, "./src") } },
  server: { port: 5200, proxy },
});
