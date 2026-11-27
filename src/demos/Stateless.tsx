import { useEffect, useState } from "react";
import { Check, Database, KeyRound, Server, Split, User, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DemoLayout } from "@/components/DemoLayout";
import { FlowCanvas, type FlowEdge, type FlowNode } from "@/components/flow";
import { Player, useTimeline, type Step } from "@/components/timeline";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

type Mode = "memoire" | "partage";
type S = { session: number | "redis" | null; results: boolean[] };
const START: S = { session: null, results: [] };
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
  const tl = useTimeline<S>(START);
  const [ready, setReady] = useState(false);
  const shared = mode === "partage";

  // À chaque onglet : on relance les serveurs dans le bon mode
  useEffect(() => {
    let live = true;
    setReady(false);
    tl.reset(START);
    api(`${API}/_lb/mode`, { method: "POST", body: { mode } }).then(() => live && setReady(true));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  const serverIndex = (name: string) => Number(name.slice(-1)) - 1;

  async function login() {
    const { status, data } = await api<{ server: string }>(`${API}/login`, { method: "POST", body: { user: "Alice" } });
    if (status !== 200) return;
    const i = serverIndex(data.server);
    const name = `Serveur ${i + 1}`;
    const steps: Step<S>[] = [
      { from: "alice", to: "lb", label: "connexion", caption: "Alice se connecte : sa requête arrive au Load Balancer." },
      { from: "lb", to: IDS[i], caption: `Le Load Balancer l'envoie au ${name}.` },
    ];
    if (shared) {
      steps.push({ from: IDS[i], to: "redis", label: "SET", caption: `Le ${name} range la session d'Alice dans Redis, le stockage partagé.`, set: { session: "redis" } });
      steps.push({ from: "redis", to: IDS[i], tone: "good", caption: "Redis confirme : la session est enregistrée." });
    } else {
      steps.push({ to: IDS[i], caption: `Le ${name} garde la session d'Alice dans sa propre mémoire.`, set: { session: i } });
    }
    steps.push({ from: IDS[i], to: "lb", tone: "good", label: "200", caption: "La connexion a réussi." });
    steps.push({ from: "lb", to: "alice", tone: "good", caption: "Alice est connectée." });
    tl.load(steps, START);
  }

  async function reload() {
    const steps: Step<S>[] = [];
    let results: boolean[] = [];
    for (let k = 1; k <= 3; k++) {
      const r = await api<{ server?: string }>(`${API}/me`);
      steps.push({ from: "alice", to: "lb", label: "GET /profil", caption: `Alice recharge la page (${k}/3) : la requête arrive au Load Balancer.` });
      if (!r.data.server) {
        steps.push({ from: "lb", to: "alice", tone: "bad", label: "503", caption: "Aucun serveur disponible." });
        continue;
      }
      const i = serverIndex(r.data.server);
      const name = `Serveur ${i + 1}`;
      const ok = r.status === 200;
      steps.push({ from: "lb", to: IDS[i], caption: `Cette fois, le Load Balancer l'envoie au ${name}.` });
      if (shared) {
        steps.push({ from: IDS[i], to: "redis", tone: "info", label: "GET", caption: `Le ${name} ne garde rien : il demande la session à Redis.` });
        steps.push({ from: "redis", to: IDS[i], tone: "info", caption: "Redis lui renvoie la session d'Alice." });
      }
      results = [...results, ok];
      steps.push(
        ok
          ? { from: IDS[i], to: "lb", tone: "good", label: "200", caption: `Le ${name} reconnaît Alice.` }
          : { from: IDS[i], to: "lb", tone: "bad", label: "401", caption: `Le ${name} ne connaît pas cette session : pour lui, Alice n'est pas connectée.` },
      );
      steps.push({ from: "lb", to: "alice", tone: ok ? "good" : "bad", caption: ok ? "Alice voit sa page." : "Alice est déconnectée.", set: { results } });
    }
    tl.load(steps, { ...tl.state, results: [] });
  }

  const { session, results } = tl.state;
  const last = results[results.length - 1];
  const nodes: FlowNode[] = [
    {
      id: "alice", x: 110, y: 250, w: 190, h: 120, title: "Alice", icon: User,
      content: (
        <div className="space-y-2">
          <div className={cn("text-sm", last === undefined ? "text-muted-foreground" : last ? "text-primary" : "text-destructive")}>
            {last === undefined ? (session !== null ? "Connectée" : "Pas connectée") : last ? "Bonjour Alice" : "Qui es-tu ?"}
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
      id, x: shared ? 650 : 760, y: 95 + i * 155, h: 110, title: `Serveur ${i + 1}`, icon: Server,
      content: session === i ? <SessionChip /> : <span className="text-sm text-muted-foreground">{shared ? "ne garde rien" : "aucune session"}</span>,
    })),
    {
      id: "redis", x: 890, y: 250, w: 170, h: 120, title: "Redis", icon: Database, hidden: !shared,
      content: session === "redis" ? <SessionChip /> : <span className="text-sm text-muted-foreground">vide</span>,
    },
  ];
  const edges: FlowEdge[] = [
    { from: "alice", to: "lb" },
    ...IDS.map((id) => ({ from: "lb", to: id })),
    ...IDS.map((id) => ({ from: id, to: "redis", muted: true, hidden: !shared })),
  ];

  return (
    <DemoLayout title={shared ? "Les sessions partagées" : "Alice se fait déconnecter"} tabs={TABS} active={mode}>
      <div className="flex flex-wrap gap-3">
        <Button size="lg" className="h-12 px-6 text-base" onClick={login} disabled={!ready}>
          {ready ? "Se connecter" : "Redémarrage…"}
        </Button>
        <Button size="lg" variant="secondary" className="h-12 px-6 text-base" onClick={reload} disabled={!ready || session === null}>
          Recharger la page 3 fois
        </Button>
      </div>
      <div className="mt-4 min-h-0 w-full flex-1">
        <FlowCanvas nodes={nodes} edges={edges} packet={tl.packet} lit={tl.lit} />
      </div>
      <Player tl={tl} idle="Alice n'est pas encore connectée." />
    </DemoLayout>
  );
}
