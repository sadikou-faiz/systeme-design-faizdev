import { useEffect, useRef } from "react";
import { Check, Circle, Cog, Inbox, Loader2, Monitor, Server } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DemoLayout } from "@/components/DemoLayout";
import { FlowCanvas, type FlowEdge, type FlowNode } from "@/components/flow";
import { Player, useTimeline, type Step, type Timeline } from "@/components/timeline";
import { formatMs } from "@/lib/api";
import { cn } from "@/lib/utils";

type Mode = "sync" | "async";
type S = { elapsed: number | null; confirmed: boolean; apiDone: number; queue: number[]; workerDone: number; job: number | null };
const START: S = { elapsed: null, confirmed: false, apiDone: 0, queue: [], workerDone: 0, job: null };

// Les tâches après une commande, avec leur durée réelle
const TASKS = [
  { label: "Vérifier le stock", verb: "vérifier le stock", s: 1 },
  { label: "Envoyer l'e-mail", verb: "envoyer l'e-mail", s: 3 },
  { label: "Générer la facture PDF", verb: "générer la facture PDF", s: 4 },
];
const SAVE_S = 0.2; // enregistrer la commande

const TABS = [
  { value: "sync", label: "Problème", route: "async/sync" },
  { value: "async", label: "Solution", route: "async/async" },
];

/** La liste des 3 tâches : faite, en cours, à faire. */
function Tasks({ tl, who, done, active }: { tl: Timeline; who: "api" | "w"; done: number; active: boolean }) {
  if (!active) return <span className="text-sm text-muted-foreground">en attente de travail</span>;
  return (
    <div className="space-y-1 text-sm">
      {TASKS.map((t, i) => {
        const doing = tl.step?.effect === `${who}-${i}` && tl.progress < 1;
        const state = i < done ? "done" : doing ? "doing" : "todo";
        return (
          <div key={t.label} className={cn("flex items-center gap-2", state === "todo" && "text-muted-foreground")}>
            {state === "done" ? <Check className="size-4 text-primary" /> : state === "doing" ? <Loader2 className="size-4 animate-spin" /> : <Circle className="size-4" />}
            {t.label}
          </div>
        );
      })}
    </div>
  );
}

export function Async({ mode }: { mode: Mode }) {
  const tl = useTimeline<S>(START);
  const orders = useRef(0);
  const sync = mode === "sync";

  useEffect(() => {
    orders.current = 0;
    tl.reset(START);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  function order() {
    const id = ++orders.current;
    const steps: Step<S>[] = [
      { from: "client", to: "api", label: "POST /commandes", caption: `Le client passe la commande n°${id}.`, set: { elapsed: 0, confirmed: false, apiDone: 0, workerDone: 0, job: id } },
    ];
    if (sync) {
      let t = SAVE_S;
      TASKS.forEach((task, i) => {
        t += task.s;
        steps.push({
          to: "api", effect: `api-${i}`, dur: 1400,
          caption: `Le serveur doit d'abord ${task.verb} (${task.s} s). Le client attend.`,
          set: { apiDone: i + 1, elapsed: t },
        });
      });
      steps.push({ from: "api", to: "client", tone: "bad", label: "201", caption: `Enfin la réponse : le client a attendu ${formatMs(t * 1000)}.`, set: { confirmed: true } });
    } else {
      steps.push({ from: "api", to: "queue", label: `#${id}`, caption: "Le serveur enregistre la commande et la pose dans la file d'attente.", set: { queue: [id] } });
      steps.push({ from: "api", to: "client", tone: "good", label: "201", caption: `Il répond tout de suite : ${formatMs(SAVE_S * 1000)}. Le client peut continuer.`, set: { elapsed: SAVE_S, confirmed: true } });
      steps.push({ from: "queue", to: "worker", tone: "info", label: `#${id}`, caption: "Le worker prend la commande dans la file.", set: { queue: [] } });
      TASKS.forEach((task, i) => {
        steps.push({
          to: "worker", effect: `w-${i}`, dur: 1400, tone: "info",
          caption: i < TASKS.length - 1 ? `En arrière-plan, le worker va ${task.verb}.` : `Il finit par ${task.verb} : tout est fait, sans faire attendre le client.`,
          set: { workerDone: i + 1 },
        });
      });
    }
    tl.load(steps, START);
  }

  const st = tl.state;
  const waiting = st.elapsed !== null && !st.confirmed;
  const nodes: FlowNode[] = [
    {
      id: "client", x: 110, y: 250, w: 190, h: 130, title: "Client", icon: Monitor,
      content: (
        <div>
          <div className={cn("text-4xl font-semibold tabular-nums", st.confirmed && (st.elapsed! > 2 ? "text-destructive" : "text-primary"))}>
            {st.elapsed === null ? "–" : formatMs(st.elapsed * 1000)}
          </div>
          <div className="text-sm text-muted-foreground">{waiting ? "attend…" : st.confirmed ? "commande confirmée" : ""}</div>
        </div>
      ),
    },
    {
      id: "api", x: sync ? 520 : 370, y: 250, w: sync ? 260 : 170, h: sync ? 150 : 86, title: "Serveur API", icon: Server,
      content: sync ? <Tasks tl={tl} who="api" done={st.apiDone} active={st.job !== null} /> : undefined,
    },
    {
      id: "queue", x: 620, y: 250, w: 180, h: 110, title: "File d'attente", icon: Inbox, hidden: sync,
      content: (
        <div className="flex flex-wrap gap-1.5">
          {st.queue.length === 0 && <span className="text-sm text-muted-foreground">vide</span>}
          {st.queue.map((id) => (
            <span key={id} className="rounded-md bg-sky-400/15 px-2 py-0.5 text-sm font-medium text-sky-400 tabular-nums animate-in zoom-in-50">#{id}</span>
          ))}
        </div>
      ),
    },
    {
      id: "worker", x: 875, y: 250, w: 240, h: 150, title: "Worker", icon: Cog, hidden: sync,
      content: <Tasks tl={tl} who="w" done={st.workerDone} active={st.queue.length === 0 && st.confirmed && st.job !== null} />,
    },
  ];
  const edges: FlowEdge[] = [
    { from: "client", to: "api" },
    { from: "api", to: "queue", hidden: sync },
    { from: "queue", to: "worker", hidden: sync },
  ];

  return (
    <DemoLayout title={sync ? "8 secondes pour commander" : "La file d'attente"} tabs={TABS} active={mode}>
      <Button size="lg" className="h-12 px-6 text-base" onClick={order}>Commander</Button>
      <div className="mt-4 min-h-0 w-full flex-1">
        <FlowCanvas nodes={nodes} edges={edges} packet={tl.packet} lit={tl.lit} />
      </div>
      <Player tl={tl} idle="Passe une commande pour commencer." />
    </DemoLayout>
  );
}
