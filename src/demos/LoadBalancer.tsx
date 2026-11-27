import { useState } from "react";
import { Server, Split, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DemoLayout } from "@/components/DemoLayout";
import { FlowCanvas, flowWait, useFlow, type FlowEdge, type FlowNode } from "@/components/flow";
import { api, usePoll } from "@/lib/api";

type ServerState = { name: string; up: boolean; alive: boolean };
const LB = "/api/lb";
const IDS = ["s1", "s2", "s3"];

export function LoadBalancer() {
  const flow = useFlow();
  const [servers, setServers] = useState<ServerState[]>([]);
  const [counts, setCounts] = useState([0, 0, 0]);
  const [busy, setBusy] = useState(false);

  usePoll(async () => setServers((await api<ServerState[]>(`${LB}/_lb/state`)).data), 400);

  // Une requête : utilisateur → LB → serveur choisi → retour
  async function request() {
    await flow.send("client", "lb");
    flow.flash("lb", "info");
    const { data } = await api<{ server?: string }>(`${LB}/api/whoami`);
    if (!data.server) {
      flow.flash("lb", "bad");
      await flow.send("lb", "client", { color: "bad", label: "503" });
      return;
    }
    const i = Number(data.server.slice(-1)) - 1;
    await flow.send("lb", IDS[i]);
    flow.flash(IDS[i]);
    setCounts((c) => c.map((v, j) => (j === i ? v + 1 : v)));
    await flow.send(IDS[i], "lb", { color: "good", dur: 300 });
    await flow.send("lb", "client", { color: "good", dur: 300 });
  }

  async function burst() {
    setBusy(true);
    setCounts([0, 0, 0]);
    const all: Promise<void>[] = [];
    for (let k = 0; k < 12; k++) {
      all.push(request());
      await flowWait(220);
    }
    await Promise.all(all);
    setBusy(false);
  }

  async function toggle(i: number) {
    const s = servers[i];
    if (!s) return;
    await api(`${LB}/_lb/${s.alive ? "stop" : "start"}/${i}`, { method: "POST" });
  }

  const nodes: FlowNode[] = [
    { id: "client", x: 110, y: 250, title: "Utilisateurs", icon: Users },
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
      content: <div className="text-4xl font-semibold tabular-nums">{counts[i]}</div>,
    })),
  ];
  const edges: FlowEdge[] = [
    { from: "client", to: "lb" },
    ...IDS.map((id, i) => ({ from: "lb", to: id, muted: servers[i] ? !servers[i].up : false })),
  ];

  return (
    <DemoLayout title="Le Load Balancer">
      <div className="flex flex-wrap items-center gap-4">
        <Button size="lg" className="h-12 px-6 text-base" onClick={burst} disabled={busy}>Envoyer 12 requêtes</Button>
        <Button size="lg" variant="secondary" className="h-12 px-6 text-base" onClick={request}>1 requête</Button>
        <span className="text-sm text-muted-foreground">Clique sur un serveur pour le couper ou le relancer.</span>
      </div>
      <div className="mt-4 min-h-0 w-full flex-1">
        <FlowCanvas nodes={nodes} edges={edges} flow={flow} />
      </div>
    </DemoLayout>
  );
}
