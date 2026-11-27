import { useEffect, useState } from "react";
import { Database, Monitor, Server } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { DemoLayout } from "@/components/DemoLayout";
import { FlowCanvas, type FlowEdge, type FlowNode } from "@/components/flow";
import { Player, useTimeline, type Step } from "@/components/timeline";
import { api, formatMs } from "@/lib/api";
import { cn } from "@/lib/utils";

type Etat = { index: boolean; total: number; sql: string };
type S = { effect: "none" | "scan" | "jump"; last: { ms: number; index: boolean } | null };
const START: S = { effect: "none", last: null };
const API = "/api/index";

// La table dessinée : 24 × 14 cases, qui représentent le million de lignes
const COLS = 24;
const CELLS = COLS * 14;
const MATCHES = new Set([17, 58, 101, 139, 176, 205, 241, 263, 298, 322]);

export function IndexDemo() {
  const tl = useTimeline<S>(START);
  const [etat, setEtat] = useState<Etat | null>(null);
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);

  useEffect(() => { api<Etat>(`${API}/etat`).then((r) => setEtat(r.data)); }, []);

  async function toggleIndex(on: boolean) {
    setBusy(true);
    setCreating(on);
    await api(`${API}/index`, { method: on ? "POST" : "DELETE" });
    setEtat((e) => e && { ...e, index: on });
    setCreating(false);
    tl.reset({ ...START, last: tl.state.last });
    setBusy(false);
  }

  async function search() {
    if (!etat) return;
    // La vraie requête SQL d'abord : le temps affiché est celui mesuré par la base
    const { data } = await api<{ ms: number; index: boolean }>(`${API}/recherche`);
    const last = { ms: data.ms, index: data.index };
    const total = etat.total.toLocaleString("fr-FR");
    const steps: Step<S>[] = [
      { from: "client", to: "server", label: "SELECT", caption: "Le client cherche les commandes d'Alice." },
      { from: "server", to: "db", caption: "Le serveur envoie la requête SQL à la base de données." },
    ];
    if (data.index) {
      steps.push({ to: "db", effect: "jump", dur: 1400, tone: "good", caption: "Avec l'index, la base trouve « alice » dans la liste triée et saute directement aux bonnes lignes.", set: { effect: "jump" } });
      steps.push({ from: "db", to: "server", tone: "good", caption: "Elle a lu seulement 10 lignes." });
      steps.push({ from: "server", to: "client", tone: "good", caption: `Réponse en ${formatMs(data.ms)}.`, set: { last } });
    } else {
      steps.push({ to: "db", effect: "scan", dur: 3000, tone: "bad", caption: `Sans index, la base lit les ${total} lignes, une par une.`, set: { effect: "scan" } });
      steps.push({ from: "db", to: "server", tone: "bad", caption: "Elle a trouvé les 10 commandes, mais après avoir tout lu." });
      steps.push({ from: "server", to: "client", tone: "bad", caption: `Réponse en ${formatMs(data.ms)}.`, set: { last } });
    }
    tl.load(steps, { ...START, last: tl.state.last });
  }

  // Où en est l'animation de la table ?
  const cur = tl.step;
  const during = (e: string) => cur?.effect === e && tl.progress < 1;
  const scan = during("scan") ? Math.round(tl.progress * CELLS) : tl.state.effect === "scan" ? CELLS : -1;
  const jump = during("jump") || tl.state.effect === "jump";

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
              className={cn("aspect-square rounded-[3px]", found ? "bg-primary" : cursor ? "bg-foreground" : read ? "bg-destructive/40" : "bg-muted")}
            />
          );
        })}
      </div>
    </div>
  );

  const last = tl.state.last;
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
        <FlowCanvas nodes={nodes} edges={edges} packet={tl.packet} lit={tl.lit} />
      </div>
      <Player tl={tl} idle="Lance une recherche pour commencer." />
    </DemoLayout>
  );
}
