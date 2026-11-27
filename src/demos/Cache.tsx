import { useEffect, useState } from "react";
import { Database, Loader2, Monitor, Server, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DemoLayout } from "@/components/DemoLayout";
import { FlowCanvas, type FlowEdge, type FlowNode } from "@/components/flow";
import { Player, useTimeline, type Step } from "@/components/timeline";
import { api, formatMs, usePoll } from "@/lib/api";
import { cn } from "@/lib/utils";

type S = { cached: boolean; last: { ms: number; hit: boolean } | null };
const START: S = { cached: false, last: null };
const API = "/api/cache";
const TABS = [
  { value: "off", label: "Problème", route: "cache/off" },
  { value: "on", label: "Solution", route: "cache/on" },
];

export function Cache({ on }: { on: boolean }) {
  const tl = useTimeline<S>(START);
  const [ttl, setTtl] = useState<number | null>(null);

  useEffect(() => {
    tl.reset(START);
    api(`${API}/_cache/mode`, { method: "POST", body: { on } });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on]);

  usePoll(async () => {
    const { data } = await api<{ entries: { ttl: number }[] }>(`${API}/_cache/state`);
    setTtl(data.entries[0]?.ttl ?? null);
  }, 300);

  async function ask() {
    // La vraie requête d'abord, chronométrée ; ensuite on raconte ce qui s'est passé
    const t = performance.now();
    const { data } = await api<{ source: string }>(`${API}/produits/42`);
    const ms = performance.now() - t;
    const hit = data.source === "cache";
    const last = { ms, hit };

    const steps: Step<S>[] = [{ from: "client", to: "server", label: "GET /produits/42", caption: "Le client demande le produit 42 au serveur." }];
    const readDb: Step<S>[] = [
      { from: "server", to: "db", label: "SELECT", caption: "Le serveur interroge la base de données." },
      { to: "db", dur: 1400, caption: "La base cherche le produit : 500 ms à chaque fois." },
      { from: "db", to: "server", tone: "good", caption: "La base renvoie le produit au serveur." },
    ];
    if (!on) {
      steps.push(...readDb);
      steps.push({ from: "server", to: "client", tone: "bad", caption: `Réponse en ${formatMs(ms)}. Et la prochaine fois, on recommence tout.`, set: { last } });
    } else if (hit) {
      steps.push({ from: "server", to: "cache", tone: "info", label: "GET", caption: "Le serveur regarde d'abord dans le cache." });
      steps.push({ from: "cache", to: "server", tone: "good", label: "HIT", caption: "Le cache a déjà la réponse : pas besoin de la base." });
      steps.push({ from: "server", to: "client", tone: "good", caption: `Réponse en ${formatMs(ms)}.`, set: { last } });
    } else {
      steps.push({ from: "server", to: "cache", tone: "info", label: "GET", caption: "Le serveur regarde d'abord dans le cache." });
      steps.push({ from: "cache", to: "server", tone: "bad", label: "MISS", caption: "Le cache n'a pas encore ce produit." });
      steps.push(...readDb);
      steps.push({ from: "server", to: "cache", label: "SET", caption: "Le serveur garde la réponse dans le cache, pour 30 secondes.", set: { cached: true } });
      steps.push({ from: "server", to: "client", tone: "bad", caption: `Réponse en ${formatMs(ms)}. La prochaine fois, ce sera le cache.`, set: { last } });
    }
    tl.load(steps);
  }

  const { cached, last } = tl.state;
  const dbReading = tl.step && !tl.step.from && tl.step.to === "db" && tl.progress < 1;
  const nodes: FlowNode[] = [
    {
      id: "client", x: 130, y: 250, w: 220, h: 130, title: "Client", icon: Monitor,
      content: last ? (
        <div>
          <div className={cn("text-4xl font-semibold tabular-nums", last.hit ? "text-primary" : "text-destructive")}>{formatMs(last.ms)}</div>
          <div className="text-sm text-muted-foreground">{last.hit ? "depuis le cache" : "depuis la base"}</div>
        </div>
      ) : <div className="text-4xl font-semibold text-muted-foreground">–</div>,
    },
    { id: "server", x: 480, y: 250, title: "Serveur", icon: Server },
    {
      id: "cache", x: 820, y: 100, w: 230, h: 100, title: "Cache", icon: Zap, hidden: !on,
      content: <span className="text-sm text-muted-foreground">{cached && ttl !== null ? `produit 42 · expire dans ${Math.ceil(ttl / 1000)} s` : "vide"}</span>,
    },
    {
      id: "db", x: 820, y: on ? 400 : 250, w: 230, h: 100, title: "Base de données", icon: Database,
      content: dbReading
        ? <span className="flex items-center gap-2 text-sm"><Loader2 className="size-4 animate-spin" /> lecture… 500 ms</span>
        : <span className="text-sm text-muted-foreground">lente : 500 ms</span>,
    },
  ];
  const edges: FlowEdge[] = [
    { from: "client", to: "server" },
    { from: "server", to: "cache", hidden: !on },
    { from: "server", to: "db" },
  ];

  return (
    <DemoLayout title={on ? "Le cache" : "Toujours la même question"} tabs={TABS} active={on ? "on" : "off"}>
      <Button size="lg" className="h-12 px-6 font-mono text-base" onClick={ask}>GET /produits/42</Button>
      <div className="mt-4 min-h-0 w-full flex-1">
        <FlowCanvas nodes={nodes} edges={edges} packet={tl.packet} lit={tl.lit} />
      </div>
      <Player tl={tl} idle="Demande le produit 42 pour commencer." />
    </DemoLayout>
  );
}
