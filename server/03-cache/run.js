// Démo Cache (port 8082). La "base" met 500 ms ; le cache garde la réponse 30 s (TTL).
//   GET  /produits/:id  → { produit, source: "base" | "cache" }
//   GET  /_cache/state  → { on, entries: [{ key, ttl }] }
//   GET  /_cache/peek/:id → { hit } : le produit est-il en cache en ce moment ? (ne lit pas la base)
//   POST /_cache/mode   → { on: true | false }
import http from "node:http";
import { json, readBody, sleep, color } from "../lib/util.js";

const PORT = 8082;
const DB_DELAY = 500;
const TTL = 30_000; // assez long pour laisser le temps aux animations

const db = new Map([["42", { id: 42, nom: "Clavier mécanique", prix: 89.99 }]]);
let cacheOn = false;
const cache = new Map(); // clé → { value, expires }

http
  .createServer(async (req, res) => {
    if (req.url === "/_cache/state") {
      const now = Date.now();
      const entries = [...cache.entries()].filter(([, e]) => e.expires > now).map(([key, e]) => ({ key, ttl: e.expires - now }));
      return json(res, 200, { on: cacheOn, entries, ttl: TTL, dbDelay: DB_DELAY });
    }
    const peek = req.url.match(/^\/_cache\/peek\/(\d+)$/);
    if (peek) {
      const e = cache.get(`produit:${peek[1]}`);
      return json(res, 200, { hit: cacheOn && !!e && e.expires > Date.now() });
    }
    if (req.url === "/_cache/mode" && req.method === "POST") {
      cacheOn = !!(await readBody(req)).on;
      cache.clear();
      console.log(color("orange", `\n  Cache ${cacheOn ? "ACTIVÉ" : "DÉSACTIVÉ"}\n`));
      return json(res, 200, { on: cacheOn });
    }

    const m = req.url.match(/^\/produits\/(\d+)$/);
    if (m) {
      const key = `produit:${m[1]}`;
      const t = performance.now();
      const e = cache.get(key);
      if (cacheOn && e && e.expires > Date.now()) {
        console.log(`  ${color("green", "[Cache] HIT ")} ${key}`);
        return json(res, 200, { produit: e.value, source: "cache" });
      }
      await sleep(DB_DELAY); // une vraie requête SQL qui prend du temps
      const produit = db.get(m[1]);
      if (!produit) return json(res, 404, { error: "Produit introuvable" });
      if (cacheOn) cache.set(key, { value: produit, expires: Date.now() + TTL });
      console.log(`  ${color("red", cacheOn ? "[Cache] MISS" : "[Base]      ")} ${key} ${color("dim", `${Math.round(performance.now() - t)} ms`)}`);
      return json(res, 200, { produit, source: "base" });
    }
    json(res, 404, { error: "introuvable" });
  })
  .listen(PORT, "127.0.0.1");
