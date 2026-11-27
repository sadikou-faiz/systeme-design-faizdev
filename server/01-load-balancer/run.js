// Démo Load Balancer : 3 serveurs + un load balancer (port 8080).
//   /_lb/state            → état des serveurs (en ligne, nombre de requêtes)
//   /_lb/stop|start/:i    → couper / relancer un serveur
//   /_lb/reset            → remettre les compteurs à zéro
//   tout le reste         → transmis à un serveur, à tour de rôle
import http from "node:http";
import { fileURLToPath } from "node:url";
import { createCluster } from "../lib/cluster.js";
import { json, readBody } from "../lib/util.js";

const PORT = 8080;
const cluster = createCluster({
  script: fileURLToPath(new URL("./server.js", import.meta.url)),
  servers: [
    { name: "Serveur 1", port: 3001, color: "#3b82f6" },
    { name: "Serveur 2", port: 3002, color: "#22c55e" },
    { name: "Serveur 3", port: 3003, color: "#a855f7" },
  ],
});

http
  .createServer(async (req, res) => {
    const m = req.url.match(/^\/_lb\/(stop|start)\/(\d)$/);
    if (m && req.method === "POST") {
      await readBody(req);
      cluster[m[1]](Number(m[2]));
      return json(res, 200, { ok: true });
    }
    if (req.url === "/_lb/reset" && req.method === "POST") { cluster.resetCounts(); return json(res, 200, { ok: true }); }
    if (req.url === "/_lb/state") return json(res, 200, cluster.state());
    cluster.proxy(req, res);
  })
  .listen(PORT, "127.0.0.1");
