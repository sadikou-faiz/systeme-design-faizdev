import { useEffect, useState } from "react";
import { Check, Database, KeyRound, Server, Split, User, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DemoLayout } from "@/components/DemoLayout";
import { FlowCanvas, flowWait, useFlow, type FlowEdge, type FlowNode } from "@/components/flow";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

type Mode = "memoire" | "partage";
const API = "/api/stateless";
const IDS = ["s1", "s2", "s3"];

const TABS = [
  { value: "memoire", label: "Problème", route: "stateless/memoire" },
  { value: "partage", label: "Solution", route: "stateless/partage" },
];

const SessionChip = () => (
  <span className="inline-flex items-center gap-1.5 rounded-md bg-primary/15 px-2 py-1 text-sm text-primary animate-in zoom-in-50">
    <KeyRound className="size-3.5" /> Alice
  </span>
);

export function Stateless({ mode }: { mode: Mode }) {
  const flow = useFlow();
  const [ready, setReady] = useState(false);
  const [sessionOn, setSessionOn] = useState<number | "redis" | null>(null);
  const [results, setResults] = useState<boolean[]>([]);
  const [busy, setBusy] = useState(false);

  // À chaque changement d'onglet : on relance les serveurs dans le bon mode
  useEffect(() => {
    let live = true;
    setReady(false); setSessionOn(null); setResults([]);
    api(`${API}/_lb/mode`, { method: "POST", body: { mode } }).then(() => live && setReady(true));
    return () => { live = false; };
  }, [mode]);

  const serverIndex = (name: string) => Number(name.slice(-1)) - 1;

  async function login() {
    setBusy(true);
    setResults([]);
    setSessionOn(null);
    await flow.send("alice", "lb", { label: "connexion" });
    const { status, data } = await api<{ server: string }>(`${API}/login`, { method: "POST", body: { user: "Alice" } });
    if (status !== 200) { setBusy(false); return; }
    const i = serverIndex(data.server);
    await flow.send("lb", IDS[i]);
    if (mode === "partage") {
      await flow.send(IDS[i], "redis", { label: "SET" });
      flow.flash("redis");
      setSessionOn("redis");
    } else {
      flow.flash(IDS[i]);
      setSessionOn(i);
    }
    await flow.send(IDS[i], "lb", { color: "good", dur: 300 });
    await flow.send("lb", "alice", { color: "good", dur: 300 });
    setBusy(false);
  }

  async function visit() {
    await flow.send("alice", "lb", { label: "GET /profil" });
    const r = await api<{ server?: string }>(`${API}/me`);
    if (!r.data.server) {
      // aucun serveur disponible (ils redémarrent)
      flow.flash("lb", "bad");
      await flow.send("lb", "alice", { color: "bad", label: "503" });
      return;
    }
    const i = serverIndex(r.data.server);
    const ok = r.status === 200;
    await flow.send("lb", IDS[i]);
    if (mode === "partage") {
      await flow.send(IDS[i], "redis", { color: "info", dur: 300 });
      flow.flash("redis", "info");
      await flow.send("redis", IDS[i], { color: "info", dur: 300 });
    }
    flow.flash(IDS[i], ok ? "good" : "bad");
    await flow.send(IDS[i], "lb", { color: ok ? "good" : "bad", label: ok ? "200" : "401", dur: 350 });
    await flow.send("lb", "alice", { color: ok ? "good" : "bad", dur: 350 });
    flow.flash("alice", ok ? "good" : "bad");
    setResults((list) => [...list, ok]);
  }

  async function reload() {
    setBusy(true);
    setResults([]);
    for (let k = 0; k < 6; k++) { await visit(); await flowWait(150); }
    setBusy(false);
  }

  const last = results[results.length - 1];
  const nodes: FlowNode[] = [
    {
      id: "alice", x: 110, y: 250, w: 190, h: 120, title: "Alice", icon: User,
      content: (
        <div className="space-y-2">
          <div className={cn("text-sm", last === undefined ? "text-muted-foreground" : last ? "text-primary" : "text-destructive")}>
            {last === undefined ? (sessionOn !== null ? "Connectée" : "Pas connectée") : last ? "Bonjour Alice !" : "Qui es-tu ?"}
          </div>
          <div className="flex gap-1">
            {results.map((ok, k) =>
              ok ? <Check key={k} className="size-4 text-primary" /> : <X key={k} className="size-4 text-destructive" />,
            )}
          </div>
        </div>
      ),
    },
    { id: "lb", x: 400, y: 250, title: "Load Balancer", icon: Split, w: 190 },
    ...IDS.map((id, i) => ({
      id, x: mode === "partage" ? 650 : 760, y: 95 + i * 155, h: 110, title: `Serveur ${i + 1}`, icon: Server,
      content: sessionOn === i ? <SessionChip /> : <span className="text-sm text-muted-foreground">{mode === "memoire" ? "aucune session" : "ne garde rien"}</span>,
    })),
    {
      id: "redis", x: 890, y: 250, w: 170, h: 120, title: "Redis", icon: Database, hidden: mode !== "partage",
      content: sessionOn === "redis" ? <SessionChip /> : <span className="text-sm text-muted-foreground">vide</span>,
    },
  ];
  const edges: FlowEdge[] = [
    { from: "alice", to: "lb" },
    ...IDS.map((id) => ({ from: "lb", to: id })),
    ...IDS.map((id) => ({ from: id, to: "redis", muted: true, hidden: mode !== "partage" })),
  ];

  return (
    <DemoLayout title={mode === "memoire" ? "Alice se fait déconnecter" : "Les sessions partagées"} tabs={TABS} active={mode}>
      <div className="flex flex-wrap gap-3">
        <Button size="lg" className="h-12 px-6 text-base" onClick={login} disabled={!ready || busy}>
          {ready ? "Se connecter" : "Redémarrage…"}
        </Button>
        <Button size="lg" variant="secondary" className="h-12 px-6 text-base" onClick={reload} disabled={sessionOn === null || busy}>
          Recharger la page 6 fois
        </Button>
      </div>
      <div className="mt-4 min-h-0 w-full flex-1">
        <FlowCanvas nodes={nodes} edges={edges} flow={flow} />
      </div>
    </DemoLayout>
  );
}
