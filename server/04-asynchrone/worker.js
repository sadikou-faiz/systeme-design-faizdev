// Le worker : il prend les tâches dans la file d'attente, une par une, à son rythme.
// À lancer dans un deuxième terminal : npm run worker
import { sleep, color, time } from "../lib/util.js";

const API = "http://localhost:8083";
const post = (path, body) => fetch(API + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

console.log("");
console.log(color("magenta", color("bold", "  Worker démarré")) + color("dim", ` · j'écoute la file d'attente de ${API}`));
console.log(color("dim", "  Ctrl+C pour arrêter"));
console.log("");

let offline = false;
for (;;) {
  let res;
  try {
    res = await fetch(`${API}/_queue/next`);
    if (offline) console.log(color("green", "  Connecté à l'API"));
    offline = false;
  } catch {
    if (!offline) console.log(color("red", "  L'API ne répond pas (lance npm run async). Je réessaie…"));
    offline = true;
    await sleep(1000);
    continue;
  }
  if (res.status === 204) { await sleep(300); continue; } // file vide : on attend

  const job = await res.json();
  console.log(`  ${color("magenta", "[Worker]")} ${color("dim", time())} ${color("bold", `Commande #${job.id}`)} prise dans la file`);
  for (const s of job.steps) {
    await post("/_queue/progress", { id: job.id, key: s.key, state: "doing" });
    process.stdout.write(`  ${color("magenta", "[Worker]")}   ${s.label}… `);
    // pendant la tâche, on signale qu'on est toujours vivant
    const ping = setInterval(() => fetch(`${API}/_queue/ping`).catch(() => {}), 500);
    await sleep(s.ms);
    clearInterval(ping);
    await post("/_queue/progress", { id: job.id, key: s.key, state: "done" });
    console.log(color("green", "fait"));
  }
  console.log(`  ${color("magenta", "[Worker]")} ${color("green", `Commande #${job.id} terminée`)}\n`);
}
