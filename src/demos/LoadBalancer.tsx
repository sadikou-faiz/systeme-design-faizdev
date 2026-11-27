import { useState } from "react";
import { Server, Split, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DemoLayout } from "@/components/DemoLayout";
import { FlowCanvas, type FlowEdge, type FlowNode } from "@/components/flow";
import { Player, useTimeline, type Step } from "@/components/timeline";
import { api, usePoll } from "@/lib/api";

type ServerState = { name: string; up: boolean; alive: boolean };
type S = { counts: number[] };
const LB = "/api/lb";
const IDS = ["s1", "s2", "s3"];

export function LoadBalancer() {
  const tl = useTimeline<S>({ counts: [0, 0, 0] });
  const [servers, setServers] = useState<ServerState[]>([]);

  usePoll(async () => setServers((await api<ServerState[]>(`${LB}/_lb/state`)).data), 500);

  // Les vraies requêtes partent d'abord ; les étapes racontent ensuite ce qui s'est passé
  async function whoami() {
    const { data } = await api<{ server?: string }>(`${LB}/api/whoami`);
    return data.server ? Number(data.server.slice(-1)) - 1 : null;
  }

  async function oneRequest() {
    const i = await whoami();
    if (i === null) {
      tl.load([
        { from: "users", to: "lb", label: "GET /", caption: "La requête de l'utilisateur arrive au Load Balancer." },
        { from: "lb", to: "users", tone: "bad", label: "503", caption: "Aucun serveur n'est en ligne : le Load Balancer répond 503." },
      ]);
      return;
    }
    const name = `Serveur ${i + 1}`;
    const counts = tl.state.counts.map((v, j) => (j === i ? v + 1 : v));
    tl.load([
      { from: "users", to: "lb", label: "GET /", caption: "La requête de l'utilisateur arrive au Load Balancer." },
      { from: "lb", to: IDS[i], caption: `Le Load Balancer l'envoie au ${name} : chacun son tour.`, set: { counts } },
      { from: IDS[i], to: "lb", tone: "good", label: "200", caption: `Le ${name} traite la requête et répond.` },
      { from: "lb", to: "users", tone: "good", caption: "La réponse revient à l'utilisateur." },
    ]);
  }

  async function severalRequests() {
    const steps: Step<S>[] = [];
    let counts = [0, 0, 0];
    for (let k = 1; k <= 3; k++) {
      const i = await whoami();
      steps.push({ from: "users", to: "lb", label: `#${k}`, caption: `Requête ${k} : elle arrive au Load Balancer.` });
      if (i === null) {
        steps.push({ from: "lb", to: "users", tone: "bad", label: "503", caption: `Requête ${k} : aucun serveur disponible.` });
        continue;
      }
      counts = counts.map((v, j) => (j === i ? v + 1 : v));
      steps.push({ from: "lb", to: IDS[i], label: `#${k}`, caption: `Requête ${k} : le Load Balancer l'envoie au Serveur ${i + 1}.`, set: { counts } });
    }
    tl.load(steps, { counts: [0, 0, 0] });
  }

  async function toggle(i: number) {
    const s = servers[i];
    if (!s) return;
    await api(`${LB}/_lb/${s.alive ? "stop" : "start"}/${i}`, { method: "POST" });
  }

  const nodes: FlowNode[] = [
    { id: "users", x: 110, y: 250, title: "Utilisateurs", icon: Users },
    { id: "lb", x: 450, y: 250, title: "Load Balancer", icon: Split, w: 190 },
    ...IDS.map((id, i) => ({
      id,
      x: 830,
      y: 95 + i * 155,
      h: 110,
      title: `Serveur ${i + 1}`,
      icon: Server,
      down: servers[i] ? !servers[i].up : false,
      onClick: () => toggle(i),
      content: <div className="text-4xl font-semibold tabular-nums">{tl.state.counts[i]}</div>,
    })),
  ];
  const edges: FlowEdge[] = [
    { from: "users", to: "lb" },
    ...IDS.map((id, i) => ({ from: "lb", to: id, muted: servers[i] ? !servers[i].up : false })),
  ];

  return (
    <DemoLayout title="Le Load Balancer">
      <div className="flex flex-wrap items-center gap-4">
        <Button size="lg" className="h-12 px-6 text-base" onClick={oneRequest}>1 requête</Button>
        <Button size="lg" variant="secondary" className="h-12 px-6 text-base" onClick={severalRequests}>3 requêtes</Button>
        <span className="text-sm text-muted-foreground">Clique sur un serveur pour le couper ou le relancer.</span>
      </div>
      <div className="mt-4 min-h-0 w-full flex-1">
        <FlowCanvas nodes={nodes} edges={edges} packet={tl.packet} lit={tl.lit} />
      </div>
      <Player tl={tl} idle="Envoie une requête pour commencer." />
    </DemoLayout>
  );
}
