// Démo Stateless : 3 serveurs derrière un load balancer (port 8081)
// + un stockage partagé qui joue le rôle de Redis (port 6380).
//   GET/POST /_lb/mode  → "memoire" (sessions dans chaque serveur) ou "partage" (Redis)
//   tout le reste       → transmis à un serveur, à tour de rôle
import http from "node:http";
import { fileURLToPath } from "node:url";
import { createCluster } from "../lib/cluster.js";
import { json, readBody, color } from "../lib/util.js";

const PORT = 8081;
const STORE_PORT = 6380;

// ---------- "Redis" simulé : un dictionnaire clé → valeur partagé ----------
const store = new Map();
http
  .createServer(async (req, res) => {
    const [, op, key] = req.url.split("/");
    if (op === "get") return json(res, 200, { value: store.get(key) ?? null });
    if (op === "set") {
      const { value } = await readBody(req);
      store.set(key, value);
      console.log(`  ${color("red", "[Redis]")} SET ${key} = ${JSON.stringify(value)}`);
      return json(res, 200, { ok: true });
    }
    json(res, 404, {});
  })
  .listen(STORE_PORT, "127.0.0.1");

const cluster = createCluster({
  script: fileURLToPath(new URL("./server.js", import.meta.url)),
  env: { SESSION_MODE: "memoire", STORE_PORT: String(STORE_PORT) },
  quiet: true,
  servers: [
    { name: "Serveur 1", port: 3011, color: "#3b82f6" },
    { name: "Serveur 2", port: 3012, color: "#22c55e" },
    { name: "Serveur 3", port: 3013, color: "#a855f7" },
  ],
});

http
  .createServer(async (req, res) => {
    if (req.url === "/_lb/mode") {
      if (req.method === "POST") {
        const { mode } = await readBody(req);
        store.clear();
        console.log(color("orange", `\n  Stateless · mode : ${mode === "partage" ? "sessions partagées dans Redis" : "sessions dans chaque serveur"}\n`));
        await cluster.restartAll({ SESSION_MODE: mode === "partage" ? "partage" : "memoire" });
        await cluster.waitHealthy(); // on répond quand les 3 serveurs sont prêts
        return json(res, 200, { mode }, { "set-cookie": "sid=; Path=/; Max-Age=0" });
      }
      return json(res, 200, { mode: cluster.env().SESSION_MODE });
    }
    cluster.proxy(req, res);
  })
  .listen(PORT, "127.0.0.1");
