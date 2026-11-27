// Démo Cas pratique : le raccourcisseur de liens (port 8085).
//   Mode "probleme" : un seul serveur, une seule base, pas de cache.
//   Mode "solution" : load balancer + 2 serveurs + cache + base + copie de la base.
//
// Le stockage commun (port 6390) joue le cache, la base et sa copie :
//   POST /create          → écrit dans la base (lente), puis la copie suit
//   GET  /resolve/:code   → cache d'abord (solution), sinon la base
// L'app pilote la démo avec :
//   GET/POST /_lb/mode, GET /_lb/state, POST /_lb/stop|start/:i
import http from "node:http";
import { fileURLToPath } from "node:url";
import { createCluster } from "../lib/cluster.js";
import { json, readBody, sleep, color } from "../lib/util.js";

const PORT = 8085;
const STORE_PORT = 6390;
const DB_DELAY = 120; // une base sollicitée : trop lente pour l'objectif de 50 ms
const REPLICATION_DELAY = 400; // la copie reçoit les écritures un peu après

let mode = "probleme";
const base = new Map(); // code → URL longue
const copie = new Map();
const cache = new Map();
const stats = { lecturesBase: 0 };

const newCode = () => {
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  let c;
  do c = Array.from({ length: 5 }, () => abc[Math.floor(Math.random() * abc.length)]).join("");
  while (base.has(c));
  return c;
};

// ---------- Stockage commun : cache, base, copie ----------
http
  .createServer(async (req, res) => {
    if (req.url === "/create") {
      const { url } = await readBody(req);
      const code = newCode();
      await sleep(DB_DELAY);
      base.set(code, url);
      console.log(`  ${color("orange", "[Base]")} INSERT ${code} → ${url}`);
      if (mode === "solution") {
        setTimeout(() => {
          copie.set(code, url);
          console.log(`  ${color("dim", "[Copie]")} ${code} recopié`);
        }, REPLICATION_DELAY);
      }
      return json(res, 200, { code });
    }
    const m = req.url.match(/^\/resolve\/(\w+)$/);
    if (m) {
      const code = m[1];
      if (mode === "solution" && cache.has(code)) {
        console.log(`  ${color("green", "[Cache] HIT ")} ${code}`);
        return json(res, 200, { url: cache.get(code), source: "cache" });
      }
      await sleep(DB_DELAY);
      stats.lecturesBase++;
      const url = base.get(code) ?? null;
      if (url && mode === "solution") cache.set(code, url);
      console.log(`  ${color("red", mode === "solution" ? "[Cache] MISS" : "[Base]      ")} ${code} lu dans la base`);
      return json(res, 200, { url, source: "base" });
    }
    json(res, 404, {});
  })
  .listen(STORE_PORT, "127.0.0.1");

// ---------- Les serveurs API REST derrière le load balancer ----------
const cluster = createCluster({
  script: fileURLToPath(new URL("./server.js", import.meta.url)),
  env: { STORE_PORT: String(STORE_PORT) },
  quiet: true,
  servers: [
    { name: "Serveur 1", port: 3021, color: "#3b82f6" },
    { name: "Serveur 2", port: 3022, color: "#22c55e" },
  ],
});
cluster.stop(1); // au départ : mode problème, un seul serveur

http
  .createServer(async (req, res) => {
    if (req.url === "/_lb/mode") {
      if (req.method === "POST") {
        mode = (await readBody(req)).mode === "solution" ? "solution" : "probleme";
        base.clear(); copie.clear(); cache.clear();
        stats.lecturesBase = 0;
        cluster.start(0);
        if (mode === "solution") cluster.start(1); else cluster.stop(1);
        await cluster.waitHealthy();
        console.log(color("orange", `\n  Raccourcisseur · ${mode === "solution" ? "solution (load balancer, cache, copie)" : "problème (un serveur, une base)"}\n`));
        return json(res, 200, { mode });
      }
      return json(res, 200, { mode });
    }
    if (req.url === "/_lb/state") {
      return json(res, 200, {
        mode,
        servers: cluster.state(),
        base: base.size,
        copie: copie.size,
        cache: [...cache.keys()],
        lecturesBase: stats.lecturesBase,
      });
    }
    const m = req.url.match(/^\/_lb\/(stop|start)\/(\d)$/);
    if (m && req.method === "POST") {
      await readBody(req);
      cluster[m[1]](Number(m[2]));
      return json(res, 200, { ok: true });
    }
    cluster.proxy(req, res);
  })
  .listen(PORT, "127.0.0.1");
