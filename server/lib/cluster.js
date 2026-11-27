// Un vrai petit load balancer : lance N serveurs (processus séparés),
// vérifie leur santé chaque seconde (health check) et répartit les requêtes
// à tour de rôle (round-robin) entre les serveurs en bonne santé.
import http from "node:http";
import { spawn } from "node:child_process";
import { color, time } from "./util.js";

export function createCluster({ script, servers, env = {}, quiet = false }) {
  const nodes = servers.map((s) => ({ ...s, proc: null, up: false, count: 0 }));
  let currentEnv = { ...env };
  let next = 0;

  function start(i) {
    const n = nodes[i];
    if (n.proc) return;
    const p = spawn(process.execPath, ["--no-warnings", script], {
      stdio: ["inherit", "inherit", "inherit", "ipc"], // ipc : le serveur s'arrête si le LB s'arrête
      env: { ...process.env, ...currentEnv, PORT: String(n.port), SERVER_NAME: n.name, SERVER_COLOR: n.color },
    });
    n.proc = p;
    // seulement si c'est toujours ce processus-là (pas celui d'un redémarrage)
    p.on("exit", () => { if (n.proc === p) { n.proc = null; n.up = false; } });
  }

  function stop(i) {
    const n = nodes[i];
    if (n.proc) n.proc.kill();
    n.proc = null;
    n.up = false;
  }

  async function restartAll(newEnv = {}) {
    currentEnv = { ...currentEnv, ...newEnv };
    nodes.forEach((_, i) => stop(i));
    await new Promise((r) => setTimeout(r, 300));
    nodes.forEach((n, i) => { n.count = 0; start(i); });
  }

  // Health check : GET /health sur chaque serveur, toutes les secondes
  function check(n) {
    const req = http.get({ host: "127.0.0.1", port: n.port, path: "/health", timeout: 500 }, (res) => {
      const wasUp = n.up;
      n.up = res.statusCode === 200;
      res.resume();
      if (!wasUp && n.up) console.log(color("green", `  [LB ${time()}] ${n.name} est en ligne`));
    });
    const fail = () => {
      if (n.up) console.log(color("red", `  [LB ${time()}] ${n.name} ne répond plus : on ne lui envoie plus rien`));
      n.up = false;
    };
    req.on("timeout", () => { req.destroy(); });
    req.on("error", fail);
  }
  const timer = setInterval(() => nodes.forEach(check), 1000);
  nodes.forEach(check);

  function pick() {
    const healthy = nodes.filter((n) => n.up);
    if (!healthy.length) return null;
    const n = healthy[next % healthy.length];
    next++;
    return n;
  }

  // Transmet la requête au serveur choisi et renvoie sa réponse telle quelle
  function proxy(req, res) {
    const n = pick();
    if (!n) {
      res.writeHead(503, { "content-type": "application/json; charset=utf-8" });
      return res.end(JSON.stringify({ error: "Aucun serveur disponible" }));
    }
    n.count++;
    if (!quiet) console.log(`  ${color("orange", "[LB]")} ${req.method} ${req.url} ${color("dim", "→")} ${color("bold", n.name)}`);
    const up = http.request(
      { host: "127.0.0.1", port: n.port, method: req.method, path: req.url, headers: { ...req.headers, "x-forwarded-by": "load-balancer" } },
      (r) => {
        res.writeHead(r.statusCode, { ...r.headers, "x-served-by": n.name });
        r.pipe(res);
      },
    );
    up.on("error", () => {
      n.up = false;
      if (!res.headersSent) res.writeHead(502, { "content-type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ error: `${n.name} ne répond pas` }));
    });
    req.pipe(up);
  }

  // Attend que tous les serveurs lancés répondent au health check (max 6 s)
  async function waitHealthy(timeout = 6000) {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      nodes.forEach(check);
      await new Promise((r) => setTimeout(r, 150));
      if (nodes.every((n) => !n.proc || n.up)) return true;
    }
    return false;
  }

  const state = () => nodes.map(({ name, color: c, port, up, count, proc }) => ({ name, color: c, port, up, alive: !!proc, count }));
  const resetCounts = () => nodes.forEach((n) => (n.count = 0));

  function shutdown() {
    clearInterval(timer);
    nodes.forEach((_, i) => stop(i));
  }
  process.on("SIGINT", () => { shutdown(); process.exit(0); });
  process.on("exit", shutdown);

  nodes.forEach((_, i) => start(i));
  return { proxy, state, start, stop, restartAll, waitHealthy, resetCounts, env: () => currentEnv };
}
