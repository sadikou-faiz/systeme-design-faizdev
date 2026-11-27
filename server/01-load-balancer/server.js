// Un serveur applicatif. Il en tourne 3 copies identiques, seule la couleur change
// pour qu'on voie à l'écran QUI a répondu.
import http from "node:http";
import { json, html, color, exitWithParent } from "../lib/util.js";

exitWithParent();

const PORT = Number(process.env.PORT);
const NAME = process.env.SERVER_NAME;
const COLOR = process.env.SERVER_COLOR;
const TERM = { "Serveur 1": "blue", "Serveur 2": "green", "Serveur 3": "magenta" }[NAME] || "cyan";

http
  .createServer((req, res) => {
    if (req.url === "/health") return json(res, 200, { ok: true });
    console.log(`  ${color(TERM, `[${NAME}]`)} je traite ${req.method} ${req.url}`);
    if (req.url.startsWith("/api/whoami")) return json(res, 200, { server: NAME, color: COLOR, pid: process.pid });
    html(res, `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${NAME}</title>
<style>body{margin:0;height:100vh;display:grid;place-items:center;background:${COLOR};color:#fff;font:700 9vw system-ui,sans-serif;text-align:center}
small{display:block;font-size:2.4vw;font-weight:500;opacity:.85}</style></head>
<body><div>${NAME}<small>Recharge la page (F5) : un autre serveur va répondre</small></div></body></html>`);
  })
  .listen(PORT, "127.0.0.1");
