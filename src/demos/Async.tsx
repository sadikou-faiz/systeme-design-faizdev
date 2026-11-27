import { useEffect, useRef, useState } from "react";
import { Check, Circle, Cog, Inbox, Loader2, Monitor, Server } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DemoLayout } from "@/components/DemoLayout";
import { FlowCanvas, useFlow, type FlowEdge, type FlowNode } from "@/components/flow";
import { api, formatMs, usePoll } from "@/lib/api";
import { cn } from "@/lib/utils";

type Mode = "sync" | "async";
type Step = { key: string; label: string; state: "todo" | "doing" | "done" };
type Job = { id: number; steps: Step[]; by: "api" | "worker" | null };
type State = { worker: boolean; queue: number[]; jobs: Job[] };
const API = "/api/async";

const TABS = [
  { value: "sync", label: "8 secondes pour commander", route: "async/sync" },
  { value: "async", label: "La file d'attente", route: "async/async" },
];

const icon = {
  todo: <Circle className="size-4 text-muted-foreground" />,
  doing: <Loader2 className="size-4 animate-spin" />,
  done: <Check className="size-4 text-primary" />,
};

function Steps({ job }: { job?: Job }) {
  if (!job) return <span className="text-sm text-muted-foreground">en attente de travail</span>;
  return (
    <div className="space-y-1 text-sm">
      {job.steps.map((s) => (
        <div key={s.key} className={cn("flex items-center gap-2", s.state === "todo" && "text-muted-foreground")}>
          {icon[s.state]} {s.label}
        </div>
      ))}
    </div>
  );
}

export function Async({ mode }: { mode: Mode }) {
  const flow = useFlow();
  const [state, setState] = useState<State>({ worker: false, queue: [], jobs: [] });
  const [elapsed, setElapsed] = useState<number | null>(null);
  const [waiting, setWaiting] = useState(false);
  const prevQueue = useRef<number[]>([]);
  const finished = useRef(new Set<number>());

  useEffect(() => {
    setElapsed(null);
    prevQueue.current = [];
    finished.current = new Set();
    api(`${API}/_mode`, { method: "POST", body: { mode } });
  }, [mode]);

  usePoll(async () => {
    const { data } = await api<State>(`${API}/_state`);
    // une commande a quitté la file → le worker vient de la prendre
    const taken = prevQueue.current.filter((id) => !data.queue.includes(id));
    if (taken.length) flow.send("queue", "worker", { label: `#${taken[0]}` }).then(() => flow.flash("worker", "info"));
    prevQueue.current = data.queue;
    // une commande terminée par le worker
    for (const j of data.jobs) {
      if (j.by === "worker" && j.steps.every((s) => s.state === "done") && !finished.current.has(j.id)) {
        finished.current.add(j.id);
        flow.flash("worker");
      }
    }
    setState(data);
  }, 250);

  async function order() {
    setWaiting(true);
    setElapsed(0);
    await flow.send("client", "api", { label: "POST /commandes" });
    // le chrono mesure le temps de réponse du serveur (pas l'animation)
    const start = performance.now();
    const timer = window.setInterval(() => setElapsed(performance.now() - start), 50);
    const { data } = await api<{ id: number }>(`${API}/commandes`, { method: "POST" });
    clearInterval(timer);
    setElapsed(performance.now() - start);
    setWaiting(false);
    if (mode === "async") {
      flow.send("api", "queue", { label: `#${data.id}` }).then(() => flow.flash("queue", "info"));
    }
    await flow.send("api", "client", { label: "201", color: mode === "sync" ? "bad" : "good" });
    flow.flash("client", mode === "sync" ? "bad" : "good");
  }

  const apiJob = state.jobs.find((j) => j.by === "api" && j.steps.some((s) => s.state !== "done"));
  const workerJob = state.jobs.find((j) => j.by === "worker" && j.steps.some((s) => s.state !== "done"));
  const tone = elapsed === null || waiting ? "" : elapsed > 2000 ? "text-destructive" : "text-primary";

  const nodes: FlowNode[] = [
    {
      id: "client", x: 110, y: 250, w: 190, h: 130, title: "Client", icon: Monitor,
      content: (
        <div>
          <div className={cn("text-4xl font-semibold tabular-nums", tone)}>{elapsed === null ? "–" : formatMs(elapsed)}</div>
          <div className="text-sm text-muted-foreground">{waiting ? "attend…" : elapsed !== null ? "commande confirmée" : ""}</div>
        </div>
      ),
    },
    {
      id: "api", x: mode === "sync" ? 520 : 370, y: 250, w: mode === "sync" ? 260 : 170, h: mode === "sync" ? 150 : 86, title: "Serveur API", icon: Server,
      content: mode === "sync" ? <Steps job={apiJob} /> : undefined,
    },
    {
      id: "queue", x: 620, y: 250, w: 180, h: 110, title: "File d'attente", icon: Inbox, hidden: mode === "sync",
      content: (
        <div className="flex flex-wrap gap-1.5">
          {state.queue.length === 0 && <span className="text-sm text-muted-foreground">vide</span>}
          {state.queue.map((id) => (
            <span key={id} className="rounded-md bg-sky-400/15 px-2 py-0.5 text-sm font-medium text-sky-400 tabular-nums animate-in zoom-in-50">#{id}</span>
          ))}
        </div>
      ),
    },
    {
      id: "worker", x: 875, y: 250, w: 220, h: 150, title: "Worker", icon: Cog, hidden: mode === "sync", down: !state.worker,
      content: state.worker ? <Steps job={workerJob} /> : <span className="text-sm">éteint · <code>npm run worker</code></span>,
    },
  ];
  const edges: FlowEdge[] = [
    { from: "client", to: "api" },
    { from: "api", to: "queue", hidden: mode === "sync" },
    { from: "queue", to: "worker", hidden: mode === "sync", muted: !state.worker },
  ];

  return (
    <DemoLayout title={mode === "sync" ? "8 secondes pour commander" : "La file d'attente"} tabs={TABS} active={mode}>
      <Button size="lg" className="h-12 px-6 text-base" onClick={order} disabled={waiting && mode === "sync"}>Commander</Button>
      <div className="mt-4 min-h-0 w-full flex-1">
        <FlowCanvas nodes={nodes} edges={edges} flow={flow} />
      </div>
    </DemoLayout>
  );
}
