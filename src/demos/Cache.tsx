import { useEffect, useState } from "react";
import { Database, Loader2, Monitor, Server, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DemoLayout } from "@/components/DemoLayout";
import { FlowCanvas, useFlow, type FlowEdge, type FlowNode } from "@/components/flow";
import { api, formatMs, usePoll } from "@/lib/api";
import { cn } from "@/lib/utils";

const API = "/api/cache";
const TABS = [
  { value: "off", label: "Problème", route: "cache/off" },
  { value: "on", label: "Solution", route: "cache/on" },
];

export function Cache({ on }: { on: boolean }) {
  const flow = useFlow();
  const [last, setLast] = useState<{ ms: number; hit: boolean } | null>(null);
  const [ttl, setTtl] = useState<number | null>(null);
  const [dbBusy, setDbBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  // le cache n'affiche le produit qu'une fois que le SET est arrivé à l'écran
  const [shown, setShown] = useState(false);

  useEffect(() => {
    setLast(null);
    setShown(false);
    api(`${API}/_cache/mode`, { method: "POST", body: { on } });
  }, [on]);

  usePoll(async () => {
    const { data } = await api<{ entries: { ttl: number }[] }>(`${API}/_cache/state`);
    const t = data.entries[0]?.ttl ?? null;
    setTtl(t);
    if (t === null) setShown(false); // le TTL a expiré : le cache est vide
  }, 200);

  // La vraie requête HTTP, chronométrée
  async function fetchProduct() {
    const t = performance.now();
    const { data } = await api<{ source: string }>(`${API}/produits/42`);
    return { ms: performance.now() - t, hit: data.source === "cache" };
  }

  async function readDb() {
    await flow.send("server", "db", { dur: 350 });
    setDbBusy(true);
    const res = await fetchProduct(); // ← les 500 ms se passent ici, pendant que la base « lit »
    setDbBusy(false);
    flow.flash("db");
    await flow.send("db", "server", { color: "good", dur: 350 });
    return res;
  }

  async function ask() {
    setBusy(true);
    await flow.send("client", "server", { label: "GET /produits/42" });
    let res;
    if (!on) {
      res = await readDb();
    } else {
      await flow.send("server", "cache", { color: "info", dur: 350 });
      // on regarde vraiment dans le cache, au moment où la requête y arrive
      const { data: peek } = await api<{ hit: boolean }>(`${API}/_cache/peek/42`);
      if (peek.hit) {
        res = await fetchProduct();
        flow.flash("cache");
        await flow.send("cache", "server", { color: "good", label: "HIT", dur: 350 });
      } else {
        flow.flash("cache", "bad");
        await flow.send("cache", "server", { color: "bad", label: "MISS", dur: 350 });
        res = await readDb();
        await flow.send("server", "cache", { label: "SET", dur: 350 });
        setShown(true);
        flow.flash("cache");
      }
    }
    await flow.send("server", "client", { color: res.hit ? "good" : "bad" });
    flow.flash("client", res.hit ? "good" : "bad");
    setLast(res);
    setBusy(false);
  }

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
      content: <span className="text-sm text-muted-foreground">{shown && ttl !== null ? `produit 42 · expire dans ${Math.ceil(ttl / 1000)} s` : "vide"}</span>,
    },
    {
      id: "db", x: 820, y: on ? 400 : 250, w: 230, h: 100, title: "Base de données", icon: Database,
      content: dbBusy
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
      <Button size="lg" className="h-12 px-6 font-mono text-base" onClick={ask} disabled={busy}>GET /produits/42</Button>
      <div className="mt-4 min-h-0 w-full flex-1">
        <FlowCanvas nodes={nodes} edges={edges} flow={flow} />
      </div>
    </DemoLayout>
  );
}
