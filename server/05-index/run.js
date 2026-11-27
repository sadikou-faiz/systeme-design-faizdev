// Démo Index (port 8084) : une vraie base SQLite (intégrée à Node) d'un million de commandes.
//   GET    /etat       → { index, total }
//   GET    /recherche  → { ms, found, index }
//   POST   /index      → crée l'index    DELETE /index → le supprime
import http from "node:http";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { json, readBody, color } from "../lib/util.js";

const PORT = 8084;
const ROWS = 1_000_000;
const FILE = fileURLToPath(new URL("./commandes.db", import.meta.url));
const SEARCH = "alice@exemple.fr";
const SQL = `SELECT * FROM commandes WHERE client_email = '${SEARCH}'`;

const fresh = !existsSync(FILE);
const db = new DatabaseSync(FILE);
if (fresh) {
  console.log(color("orange", `  Index · première fois : je crée ${ROWS.toLocaleString("fr-FR")} commandes…`));
  const t = performance.now();
  db.exec(`CREATE TABLE commandes (id INTEGER PRIMARY KEY, client_email TEXT, montant REAL, date TEXT)`);
  const ins = db.prepare(`INSERT INTO commandes (client_email, montant, date) VALUES (?, ?, ?)`);
  db.exec("BEGIN");
  for (let i = 0; i < ROWS; i++) {
    const email = i % 100_000 === 4242 ? SEARCH : `client${Math.floor(Math.random() * 100_000)}@exemple.fr`;
    const d = new Date(Date.UTC(2024, 0, 1) + Math.floor(Math.random() * 700) * 86_400_000).toISOString().slice(0, 10);
    ins.run(email, Math.round(Math.random() * 30_000) / 100, d);
  }
  db.exec("COMMIT");
  console.log(color("green", `  Base créée en ${((performance.now() - t) / 1000).toFixed(1)} s`));
}

const hasIndex = () => !!db.prepare(`SELECT 1 FROM sqlite_master WHERE type='index' AND name='idx_email'`).get();
const total = db.prepare("SELECT COUNT(*) AS n FROM commandes").get().n;

http
  .createServer(async (req, res) => {
    if (req.url === "/etat") return json(res, 200, { index: hasIndex(), total, sql: SQL });
    if (req.url === "/recherche") {
      const t = performance.now();
      const rows = db.prepare(SQL).all();
      const ms = performance.now() - t;
      console.log(`  ${color(hasIndex() ? "green" : "red", hasIndex() ? "[Avec index]" : "[Sans index]")} ${rows.length} trouvées en ${ms.toFixed(1)} ms`);
      return json(res, 200, { ms, found: rows.length, index: hasIndex() });
    }
    if (req.url === "/index" && req.method === "POST") {
      await readBody(req);
      const t = performance.now();
      db.exec("CREATE INDEX IF NOT EXISTS idx_email ON commandes(client_email)");
      console.log(color("orange", `  CREATE INDEX idx_email ON commandes(client_email)`));
      return json(res, 200, { ms: performance.now() - t });
    }
    if (req.url === "/index" && req.method === "DELETE") {
      db.exec("DROP INDEX IF EXISTS idx_email");
      console.log(color("orange", "  DROP INDEX idx_email"));
      return json(res, 200, { ok: true });
    }
    json(res, 404, { error: "introuvable" });
  })
  .listen(PORT, "127.0.0.1");
