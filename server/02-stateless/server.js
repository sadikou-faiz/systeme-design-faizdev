// Un serveur applicatif avec connexion.
// SESSION_MODE=memoire : la session est gardée DANS ce serveur (stateful)
// SESSION_MODE=partage : la session est gardée dans le stockage commun "Redis" (stateless)
import http from "node:http";
import { randomUUID } from "node:crypto";
import { json, readBody, parseCookies, color, exitWithParent } from "../lib/util.js";

exitWithParent();
const PORT = Number(process.env.PORT);
const NAME = process.env.SERVER_NAME;
const COLOR = process.env.SERVER_COLOR;
const MODE = process.env.SESSION_MODE || "memoire";
const STORE = `http://127.0.0.1:${process.env.STORE_PORT || 6380}`;
const TERM = { "Serveur 1": "blue", "Serveur 2": "green", "Serveur 3": "magenta" }[NAME] || "cyan";
const log = (msg) => console.log(`  ${color(TERM, `[${NAME}]`)} ${msg}`);

// --- les deux façons de ranger une session ---
const local = new Map();
const sessions = {
  async get(sid) {
    if (MODE === "memoire") return local.get(sid) || null;
    const r = await fetch(`${STORE}/get/session:${sid}`);
    return (await r.json()).value || null;
  },
  async set(sid, value) {
    if (MODE === "memoire") return void local.set(sid, value);
    await fetch(`${STORE}/set/session:${sid}`, { method: "POST", body: JSON.stringify({ value }) });
  },
};

http
  .createServer(async (req, res) => {
    if (req.url === "/health") return json(res, 200, { ok: true });
    const base = { server: NAME, color: COLOR, mode: MODE };

    if (req.url === "/login" && req.method === "POST") {
      const { user = "Alice" } = await readBody(req);
      const sid = randomUUID().slice(0, 8);
      await sessions.set(sid, { user });
      log(`${user} se connecte → session ${sid} rangée ${MODE === "memoire" ? "dans MA mémoire" : "dans Redis"}`);
      return json(res, 200, { ...base, user }, { "set-cookie": `sid=${sid}; Path=/; HttpOnly; SameSite=Lax` });
    }

    if (req.url.startsWith("/me")) {
      const sid = parseCookies(req).sid;
      const session = sid ? await sessions.get(sid) : null;
      if (session) log(`session ${sid} trouvée : c'est ${session.user}`);
      else log(color("red", `session ${sid || "?"} inconnue : qui es-tu ?`));
      return json(res, session ? 200 : 401, { ...base, user: session?.user || null });
    }

    json(res, 404, { ...base, error: "introuvable" });
  })
  .listen(PORT, "127.0.0.1");
