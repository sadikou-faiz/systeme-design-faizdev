import { useEffect, useState } from "react";
import { Copy, Database, Server, Split, Users, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DemoLayout } from "@/components/DemoLayout";
import { FlowCanvas, type FlowEdge, type FlowNode } from "@/components/flow";
import { Player, useTimeline, type Step } from "@/components/timeline";
import { api, formatMs, usePoll } from "@/lib/api";
import { cn } from "@/lib/utils";

type Mode = "probleme" | "solution";
type ServerState = { name: string; up: boolean; alive: boolean };
type Last =
  | { kind: "create"; short: string }
  | { kind: "open"; ms: number }
  | { kind: "error"; status: number };
type S = { code: string | null; links: number; copies: number; cached: string | null; reads: number; last: Last | null };
const START: S = { code: null, links: 0, copies: 0, cached: null, reads: 0, last: null };

const API = "/api/liens";
const LONG_URL = "monsite.fr/blog/2026/article/un-lien-tres-long";
const TARGET_MS = 50; // besoin : une redirection en moins de 50 ms

const TABS = [
  { value: "probleme", label: "Problème", route: "raccourcisseur/probleme" },
  { value: "solution", label: "Solution", route: "raccourcisseur/solution" },
];

export function Raccourcisseur({ mode }: { mode: Mode }) {
  const tl = useTimeline<S>(START);
  const [servers, setServers] = useState<ServerState[]>([]);
  const [ready, setReady] = useState(false);
  const solution = mode === "solution";

  // À chaque onglet : on remet la démo à zéro dans le bon mode
  useEffect(() => {
    let live = true;
    setReady(false);
    tl.reset(START);
    api(`${API}/_lb/mode`, { method: "POST", body: { mode } }).then(() => live && setReady(true));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  usePoll(async () => setServers((await api<{ servers: ServerState[] }>(`${API}/_lb/state`)).data.servers ?? []), 500);

  // L'entrée du système : le load balancer (solution) ou directement le serveur (problème)
  const entry = solution ? "lb" : "s1";
  const serverId = (name: string) => (name === "Serveur 2" ? "s2" : "s1");
  const serverName = (id: string) => (id === "s2" ? "Serveur 2" : "Serveur 1");

  /** Le chemin vers le serveur choisi */
  function goIn(s: string, label: string, caption: string): Step<S>[] {
    return solution
      ? [
          { from: "users", to: "lb", label, caption },
          { from: "lb", to: s, caption: `Le Load Balancer l'envoie au ${serverName(s)}.` },
        ]
      : [{ from: "users", to: s, label, caption }];
  }
  /** Le chemin du retour vers l'utilisateur */
  function goOut(s: string, tone: "good" | "bad", label: string, caption: string, set: Partial<S>): Step<S>[] {
    return solution
      ? [
          { from: s, to: "lb", tone, label, caption },
          { from: "lb", to: "users", tone, caption: "La réponse revient à l'utilisateur.", set },
        ]
      : [{ from: s, to: "users", tone, label, caption, set }];
  }
  function down(label: string, status: number): Step<S>[] {
    return [
      { from: "users", to: entry, label, caption: "L'utilisateur envoie sa requête." },
      { from: entry, to: "users", tone: "bad", label: String(status), caption: "Aucun serveur ne répond : le service est tombé.", set: { last: { kind: "error", status } } },
    ];
  }

  // POST /liens → 201 Created + sho.rt/xxxxx
  async function create() {
    const r = await api<{ server: string; code: string; short: string }>(`${API}/liens`, { method: "POST", body: { url: LONG_URL } });
    if (r.status !== 201) { tl.load(down("POST /liens", r.status)); return; }
    const s = serverId(r.data.server);
    const st = tl.state;
    const steps: Step<S>[] = [
      ...goIn(s, "POST /liens", "L'utilisateur demande un lien court pour son URL longue."),
      { from: s, to: "base", label: "INSERT", caption: `Le ${serverName(s)} génère le code ${r.data.code} et l'enregistre dans la base.`, set: { links: st.links + 1 } },
      { from: "base", to: s, tone: "good", caption: "La base confirme l'écriture." },
    ];
    if (solution) steps.push({ from: "base", to: "copie", tone: "info", label: "copie", caption: "La base recopie le lien dans sa copie : si elle tombe, rien n'est perdu.", set: { copies: st.copies + 1 } });
    steps.push(...goOut(s, "good", "201", `Le ${serverName(s)} répond 201 Created avec ${r.data.short}.`, { code: r.data.code, last: { kind: "create", short: r.data.short } }));
    tl.load(steps);
  }

  // GET /xxxxx → 301 vers l'URL longue
  async function fetchOpen(code: string) {
    const t = performance.now();
    const res = await fetch(`${API}/${code}`, { headers: { "x-demo": "1" } });
    const ms = performance.now() - t;
    const data = (await res.json().catch(() => ({}))) as { server?: string; source?: "cache" | "base" };
    return { ok: res.ok && !!data.server, status: res.status, ms, server: data.server, source: data.source };
  }

  function openSteps(code: string, r: Awaited<ReturnType<typeof fetchOpen>>, st: S, k?: number): { steps: Step<S>[]; st: S } {
    const label = `GET /${code}`;
    if (!r.ok || !r.server) return { steps: down(label, r.status), st };
    const s = serverId(r.server);
    const n = k ? ` (${k}/3)` : "";
    const steps: Step<S>[] = [...goIn(s, label, `Quelqu'un clique sur sho.rt/${code}${n}.`)];
    let next = { ...st };
    const readBase = (): Step<S>[] => {
      next = { ...next, reads: next.reads + 1 };
      return [
        { from: s, to: "base", label: "SELECT", caption: "Le serveur va chercher l'URL longue dans la base.", set: { reads: next.reads } },
        { from: "base", to: s, tone: "good", caption: "La base renvoie l'URL longue." },
      ];
    };
    if (solution) {
      steps.push({ from: s, to: "cache", tone: "info", label: "GET", caption: "Le serveur regarde d'abord dans le cache." });
      if (r.source === "cache") {
        steps.push({ from: "cache", to: s, tone: "good", label: "HIT", caption: `Le cache connaît ${code} : pas besoin de la base.` });
      } else {
        steps.push({ from: "cache", to: s, tone: "bad", label: "MISS", caption: "Le cache ne connaît pas encore ce lien." });
        steps.push(...readBase());
        next = { ...next, cached: code };
        steps.push({ from: s, to: "cache", label: "SET", caption: "Le serveur garde le lien dans le cache pour les prochains clics.", set: { cached: code } });
      }
    } else {
      steps.push(...readBase());
    }
    const fast = r.ms < TARGET_MS;
    next = { ...next, last: { kind: "open", ms: r.ms } };
    steps.push(...goOut(s, fast ? "good" : "bad", "301",
      `Redirection 301 en ${formatMs(r.ms)} : ${fast ? "sous" : "au-dessus de"} l'objectif de ${TARGET_MS} ms.`,
      { last: next.last }));
    return { steps, st: next };
  }

  async function open(times: number) {
    const code = tl.state.code;
    if (!code) return;
    let st = tl.state;
    const all: Step<S>[] = [];
    for (let k = 1; k <= times; k++) {
      const r = await fetchOpen(code);
      const res = openSteps(code, r, st, times > 1 ? k : undefined);
      all.push(...res.steps);
      st = res.st;
    }
    tl.load(all);
  }

  async function toggle(i: number) {
    const s = servers[i];
    if (!s) return;
    await api(`${API}/_lb/${s.alive ? "stop" : "start"}/${i}`, { method: "POST" });
  }

  // ----- le bloc Utilisateurs affiche le dernier résultat -----
  const { last, code } = tl.state;
  let result = <div className="text-4xl font-semibold text-muted-foreground">–</div>;
  if (last?.kind === "create") {
    result = (
      <div>
        <div className="text-sm text-primary">201 Created</div>
        <div className="font-mono text-xl font-semibold">{last.short}</div>
      </div>
    );
  } else if (last?.kind === "open") {
    const ok = last.ms < TARGET_MS;
    result = (
      <div>
        <div className={cn("text-4xl font-semibold tabular-nums", ok ? "text-primary" : "text-destructive")}>{formatMs(last.ms)}</div>
        <div className="text-sm text-muted-foreground">objectif : moins de {TARGET_MS} ms</div>
      </div>
    );
  } else if (last?.kind === "error") {
    result = (
      <div>
        <div className="text-4xl font-semibold text-destructive">{last.status}</div>
        <div className="text-sm text-muted-foreground">le service est tombé</div>
      </div>
    );
  }

  const st = tl.state;
  const plural = (n: number, w: string) => `${n} ${w}${n > 1 ? "s" : ""}`;
  const nodes: FlowNode[] = [
    { id: "users", x: 100, y: 250, w: 210, h: 130, title: "Utilisateurs", icon: Users, content: result },
    { id: "lb", x: 360, y: 250, w: 180, title: "Load Balancer", icon: Split, hidden: !solution },
    ...[0, 1].map((i) => ({
      id: `s${i + 1}`,
      x: solution ? 600 : 430,
      y: solution ? 140 + i * 220 : 250,
      w: 170,
      h: 90,
      title: `Serveur ${i + 1}`,
      icon: Server,
      hidden: !solution && i === 1,
      down: servers[i] ? !servers[i].up : false,
      onClick: () => toggle(i),
      content: <span className="text-sm text-muted-foreground">API REST</span>,
    })),
    {
      id: "cache", x: 860, y: 140, w: 220, h: 100, title: "Cache", icon: Zap, hidden: !solution,
      content: <span className="font-mono text-sm text-muted-foreground">{st.cached ? `${st.cached} → URL longue` : "vide"}</span>,
    },
    {
      id: "base", x: solution ? 860 : 760, y: solution ? 360 : 250, w: 220, h: 100, title: "Base", icon: Database,
      content: <span className="text-sm text-muted-foreground">{plural(st.links, "lien")} · {plural(st.reads, "lecture")}</span>,
    },
    {
      id: "copie", x: 1110, y: 360, w: 170, h: 100, title: "Copie", icon: Copy, hidden: !solution,
      content: <span className="text-sm text-muted-foreground">{plural(st.copies, "lien")}</span>,
    },
  ];
  const edges: FlowEdge[] = [
    { from: "users", to: "s1", hidden: solution },
    { from: "s1", to: "base", hidden: solution },
    { from: "users", to: "lb", hidden: !solution },
    ...["s1", "s2"].flatMap((s) => [
      { from: "lb", to: s, hidden: !solution },
      { from: s, to: "cache", hidden: !solution },
      { from: s, to: "base", hidden: !solution },
    ]),
    { from: "base", to: "copie", hidden: !solution, muted: true },
  ];

  return (
    <DemoLayout title={solution ? "Cas pratique : la solution" : "Construire un raccourcisseur de liens"} tabs={TABS} active={mode}>
      <div className="flex flex-wrap items-center gap-3">
        <Button size="lg" className="h-12 px-6 text-base" onClick={create} disabled={!ready}>
          {ready ? "Créer le lien" : "Démarrage…"}
        </Button>
        <Button size="lg" variant="secondary" className="h-12 px-6 font-mono text-base" onClick={() => open(1)} disabled={!code}>
          {code ? `Ouvrir sho.rt/${code}` : "Ouvrir le lien"}
        </Button>
        <Button size="lg" variant="secondary" className="h-12 px-6 text-base" onClick={() => open(3)} disabled={!code}>
          Ouvrir 3 fois
        </Button>
        <span className="text-sm text-muted-foreground">
          <span className="font-mono">{LONG_URL}</span> · clique sur un serveur pour le couper
        </span>
      </div>
      <div className="mt-4 min-h-0 w-full flex-1">
        <FlowCanvas nodes={nodes} edges={edges} packet={tl.packet} lit={tl.lit} />
      </div>
      <Player tl={tl} idle="Crée un lien court pour commencer." />
    </DemoLayout>
  );
}
