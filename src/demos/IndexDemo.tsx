import { useEffect, useState } from "react";
import { Database, Monitor, Server } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { DemoLayout } from "@/components/DemoLayout";
import { animate, FlowCanvas, flowWait, useFlow, type FlowEdge, type FlowNode } from "@/components/flow";
import { api, formatMs } from "@/lib/api";
import { cn } from "@/lib/utils";

type Etat = { index: boolean; total: number; sql: string };
const API = "/api/index";

// La table dessinée : 24 × 14 cases, qui représentent le million de lignes
const COLS = 24;
const CELLS = COLS * 14;
const MATCHES = new Set([17, 58, 101, 139, 176, 205, 241, 263, 298, 322]);
const SCAN_MS = 3000; // durée de l'animation du parcours complet

export function IndexDemo() {
  const flow = useFlow();
  const [etat, setEtat] = useState<Etat | null>(null);
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  const [scan, setScan] = useState(-1); // nombre de cases déjà lues (-1 = rien)
  const [jump, setJump] = useState(false); // l'index pointe directement sur les bonnes lignes
  const [last, setLast] = useState<{ ms: number; index: boolean } | null>(null);

  useEffect(() => { api<Etat>(`${API}/etat`).then((r) => setEtat(r.data)); }, []);

  async function toggleIndex(on: boolean) {
    setBusy(true);
    setCreating(on);
    await api(`${API}/index`, { method: on ? "POST" : "DELETE" });
    setEtat((e) => e && { ...e, index: on });
    setCreating(false);
    setScan(-1); setJump(false);
    setBusy(false);
  }

  // le parcours de toute la table, case par case (suit la pause et le ralenti)
  const animateScan = () => animate(SCAN_MS, (p) => setScan(Math.round(p * CELLS)));

  async function search() {
    if (!etat) return;
    setBusy(true);
    setScan(-1); setJump(false);
    await flow.send("client", "server", { label: "SELECT" });
    await flow.send("server", "db", { dur: 350 });
    // la vraie requête SQL : le temps affiché est celui mesuré par la base
    const { data } = await api<{ ms: number; index: boolean }>(`${API}/recherche`);
    if (data.index) { setJump(true); await flowWait(500); } else { await animateScan(); }
    flow.flash("db", data.index ? "good" : "bad");
    await flow.send("db", "server", { dur: 350, color: data.index ? "good" : "bad" });
    await flow.send("server", "client", { color: data.index ? "good" : "bad" });
    flow.flash("client", data.index ? "good" : "bad");
    setLast({ ms: data.ms, index: data.index });
    setBusy(false);
  }

  const table = (
    <div className="flex gap-3">
      {etat?.index && (
        <div className="flex w-14 flex-col gap-[3px]">
          <div className="mb-1 text-xs text-muted-foreground">Index</div>
          {["a", "b", "c", "d", "e", "f", "g"].map((l, k) => (
            <div key={l} className={cn("rounded-sm px-1 text-xs transition-colors", k === 0 && jump ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>
              {k === 0 ? "alice" : l + "…"}
            </div>
          ))}
        </div>
      )}
      <div className="grid flex-1 gap-[3px]" style={{ gridTemplateColumns: `repeat(${COLS}, minmax(0, 1fr))` }}>
        {Array.from({ length: CELLS }, (_, k) => {
          const match = MATCHES.has(k);
          const found = match && (jump || (scan >= 0 && k < scan));
          const read = !jump && scan >= 0 && k < scan;
          const cursor = !jump && k === scan;
          return (
            <div
              key={k}
              className={cn(
                "aspect-square rounded-[3px]",
                found ? "bg-primary" : cursor ? "bg-foreground" : read ? "bg-destructive/40" : "bg-muted",
              )}
            />
          );
        })}
      </div>
    </div>
  );

  const nodes: FlowNode[] = [
    {
      id: "client", x: 110, y: 250, w: 200, h: 130, title: "Client", icon: Monitor,
      content: last ? (
        <div>
          <div className={cn("text-4xl font-semibold tabular-nums", last.index ? "text-primary" : "text-destructive")}>{formatMs(last.ms)}</div>
          <div className="text-sm text-muted-foreground">{last.index ? "10 lignes lues" : `${etat?.total.toLocaleString("fr-FR")} lignes lues`}</div>
        </div>
      ) : <div className="text-4xl font-semibold text-muted-foreground">–</div>,
    },
    { id: "server", x: 360, y: 250, title: "Serveur", icon: Server, w: 150 },
    {
      id: "db", x: 735, y: 250, w: 500, h: 420, title: creating ? "Création de l'index…" : `Base de données · ${etat ? etat.total.toLocaleString("fr-FR") : "…"} lignes`, icon: Database,
      content: table,
    },
  ];
  const edges: FlowEdge[] = [{ from: "client", to: "server" }, { from: "server", to: "db" }];

  return (
    <DemoLayout title="La base de données : l'index">
      <div className="flex flex-wrap items-center gap-6">
        <Button size="lg" className="h-12 px-6 text-base" onClick={search} disabled={busy || !etat}>Chercher les commandes d'Alice</Button>
        {/* pas de <label> autour : il renverrait le clic à l'interrupteur (double bascule) */}
        <div className="flex items-center gap-3">
          <Switch checked={!!etat?.index} onCheckedChange={toggleIndex} disabled={busy || !etat} />
          <span>Index sur <code className="font-mono">client_email</code></span>
        </div>
      </div>
      <div className="mt-4 min-h-0 w-full flex-1">
        <FlowCanvas nodes={nodes} edges={edges} flow={flow} />
      </div>
    </DemoLayout>
  );
}
