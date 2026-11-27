// Un serveur API REST du raccourcisseur. Il ne garde rien en mémoire (stateless) :
// tout est rangé dans le stockage commun (cache, base, copie) tenu par run.js.
//   POST /liens   → 201 Created + le lien court
//   GET  /:code   → 301 vers l'URL longue
//                   (avec l'en-tête x-demo, on répond en JSON pour que l'app puisse lire le détail)
import http from "node:http";
import { json, readBody, color, exitWithParent } from "../lib/util.js";

exitWithParent();
const PORT = Number(process.env.PORT);
const NAME = process.env.SERVER_NAME;
const STORE = `http://127.0.0.1:${process.env.STORE_PORT}`;
const TERM = NAME === "Serveur 1" ? "blue" : "green";
const log = (msg) => console.log(`  ${color(TERM, `[${NAME}]`)} ${msg}`);

const call = async (path, body) => {
  const r = await fetch(STORE + path, body ? { method: "POST", body: JSON.stringify(body) } : undefined);
  return r.json();
};

http
  .createServer(async (req, res) => {
    if (req.url === "/health") return json(res, 200, { ok: true });

    if (req.url === "/liens" && req.method === "POST") {
      const { url } = await readBody(req);
      const { code } = await call("/create", { url });
      log(`POST /liens → 201 Created, sho.rt/${code}`);
      return json(res, 201, { server: NAME, code, short: `sho.rt/${code}`, url });
    }

    const m = req.url.match(/^\/([A-Za-z0-9]{5})$/);
    if (m && req.method === "GET") {
      const found = await call(`/resolve/${m[1]}`);
      if (!found.url) return json(res, 404, { server: NAME, error: "Lien inconnu" });
      log(`GET /${m[1]} → 301 (${found.source})`);
      if (req.headers["x-demo"]) return json(res, 200, { server: NAME, status: 301, location: found.url, source: found.source });
      res.writeHead(301, { location: `https://${found.url}` });
      return res.end();
    }

    json(res, 404, { server: NAME, error: "introuvable" });
  })
  .listen(PORT, "127.0.0.1");
