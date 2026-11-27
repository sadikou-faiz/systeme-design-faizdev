// Démo Asynchrone (port 8083).
// Mode "sync"  : le serveur fait tout (stock, e-mail, PDF) AVANT de répondre → ~8 s
// Mode "async" : il enregistre la commande, la pose dans la file et répond tout de suite.
//                Le worker (autre terminal : npm run worker) traite la file à son rythme.
import http from "node:http";
import { json, readBody, sleep, color, time } from "../lib/util.js";
import { STEPS } from "./steps.js";

const PORT = 8083;
const SAVE_MS = 200;

let mode = "sync";
let nextId = 1;
const queue = [];
const jobs = [];
let workerSeen = 0;

const newJob = () => {
  const job = { id: nextId++, steps: STEPS.map((s) => ({ ...s, state: "todo" })), by: null };
  jobs.unshift(job);
  jobs.length = Math.min(jobs.length, 5);
  return job;
};
const log = (msg) => console.log(`  ${color("orange", "[API]")} ${color("dim", time())} ${msg}`);

http
  .createServer(async (req, res) => {
    if (req.url === "/_state") return json(res, 200, { mode, worker: Date.now() - workerSeen < 1500, queue: queue.map((j) => j.id), jobs });
    if (req.url === "/_mode" && req.method === "POST") {
      mode = (await readBody(req)).mode === "async" ? "async" : "sync";
      queue.length = 0;
      jobs.length = 0;
      nextId = 1;
      console.log(color("orange", `\n  Asynchrone · mode : ${mode === "async" ? "file d'attente + worker" : "tout avant de répondre"}\n`));
      return json(res, 200, { mode });
    }

    // ----- la route du client -----
    if (req.url === "/commandes" && req.method === "POST") {
      const job = newJob();
      log(`POST /commandes → commande #${job.id} enregistrée`);
      await sleep(SAVE_MS);
      if (mode === "sync") {
        job.by = "api";
        for (const s of job.steps) {
          s.state = "doing";
          log(`#${job.id} ${s.label}… ${color("dim", "(le client attend)")}`);
          await sleep(s.ms);
          s.state = "done";
        }
        log(color("green", `#${job.id} → 201 Created`));
      } else {
        queue.push(job);
        log(`#${job.id} posée dans la file → ${color("green", "201 Created tout de suite")}`);
      }
      return json(res, 201, { id: job.id, mode });
    }

    // ----- les routes du worker -----
    if (req.url === "/_queue/next") {
      workerSeen = Date.now();
      const job = queue.shift();
      if (!job) { res.writeHead(204); return res.end(); }
      job.by = "worker";
      return json(res, 200, { id: job.id, steps: job.steps.map(({ key, label, ms }) => ({ key, label, ms })) });
    }
    if (req.url === "/_queue/progress" && req.method === "POST") {
      workerSeen = Date.now();
      const { id, key, state } = await readBody(req);
      const step = jobs.find((j) => j.id === id)?.steps.find((s) => s.key === key);
      if (step) step.state = state;
      return json(res, 200, { ok: true });
    }
    if (req.url === "/_queue/ping") { workerSeen = Date.now(); return json(res, 200, { ok: true }); }
    json(res, 404, { error: "introuvable" });
  })
  .listen(PORT, "127.0.0.1");
