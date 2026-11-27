// Lance tout en une commande : les 5 serveurs de démo + l'application (menu).
//   npm start             → ouvre http://localhost:5200 dans le navigateur
//   npm start -- --no-open
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const open = !process.argv.includes("--no-open");

await import("./server/05-index/run.js"); // en premier : crée la base au premier lancement
await import("./server/01-load-balancer/run.js");
await import("./server/02-stateless/run.js");
await import("./server/03-cache/run.js");
await import("./server/04-asynchrone/run.js");
await import("./server/06-raccourcisseur/run.js");

const root = fileURLToPath(new URL(".", import.meta.url));
const vite = await createServer({ root, configFile: root + "vite.config.ts", server: { open } });
await vite.listen();

console.log("");
console.log("  \x1b[1m\x1b[32mDémos architecture\x1b[0m  →  \x1b[36mhttp://localhost:5200\x1b[0m");
console.log("  \x1b[2mWorker de la démo asynchrone (autre terminal) : npm run worker\x1b[0m");
console.log("  \x1b[2mCtrl+C pour arrêter\x1b[0m");
console.log("");
