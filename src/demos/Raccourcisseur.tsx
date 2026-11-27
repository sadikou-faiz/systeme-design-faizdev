import { useEffect, useRef, useState } from "react";
import { Copy, Database, Server, Split, Users, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DemoLayout } from "@/components/DemoLayout";
import { FlowCanvas, flowWait, useFlow, type FlowEdge, type FlowNode } from "@/components/flow";
import { api, formatMs, usePoll } from "@/lib/api";
import { cn } from "@/lib/utils";

type Mode = "probleme" | "solution";
type ServerState = { name: string; up: boolean; alive: boolean };
type State = { mode: Mode; servers: ServerState[]; base: number; copie: number; cache: string[]; lecturesBase: number };
type Last =
  | { kind: "create"; ms: number; short: string }
  | { kind: "open"; ms: number; source: "cache" | "base" }
  | { kind: "error"; status: number };

const API = "/api/liens";
const LONG_URL = "monsite.fr/blog/2026/article/un-lien-tres-long";
const TARGET_MS = 50; // besoin : une redirection en moins de 50 ms

const TABS = [
  { value: "probleme", label: "Problème", route: "raccourcisseur/probleme" },
  { value: "solution", label: "Solution", route: "raccourcisseur/solution" },
];

export function Raccourcisseur({ mode }: { mode: Mode }) {
  const flow = useFlow();
  const [state, setState] = useState<State | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState<string | null>(null);
  const [last, setLast] = useState<Last | null>(null);
  const solution = mode === "solution";
  const generation = useRef(0); // change à chaque onglet : arrête les boucles en cours

  // À chaque onglet : on remet la démo à zéro dans le bon mode
  useEffect(() => {
    let live = true;
    generation.current++;
    setReady(false); setBusy(false); setCode(null); setLast(null);
    api(`${API}/_lb/mode`, { method: "POST", body: { mode } }).then(() => live && setReady(true));
    return () => { live = false; };
  }, [mode]);

  usePoll(async () => setState((await api<State>(`${API}/_lb/state`)).data), 400);

  // L'entrée du système : le load balancer (solution) ou directement le serveur (problème)
  const entry = solution ? "lb" : "s1";
  async function goIn(label: string) {
    await flow.send("users", entry, { label });
  }
  async function goToServer(server: string) {
    if (solution) await flow.send("lb", server);
  }
  async function goOut(server: string, color: "good" | "bad", label: string) {
    if (solution) {
      await flow.send(server, "lb", { color, label });
      await flow.send("lb", "users", { color });
    } else {
      await flow.send(server, "users", { color, label });
    }
  }
  async function failed(status: number) {
    flow.flash(entry, "bad");
    await flow.send(entry, "users", { color: "bad", label: String(status) });
    setLast({ kind: "error", status });
  }
  const serverId = (name: string) => (name === "Serveur 2" ? "s2" : "s1");

  // POST /liens → 201 Created + sho.rt/xxxxx
  async function create() {
    const g = generation.current;
    setBusy(true);
    await goIn("POST /liens");
    const t = performance.now();
    const r = await api<{ server: string; code: string; short: string }>(`${API}/liens`, { method: "POST", body: { url: LONG_URL } });
    const ms = performance.now() - t;
    if (r.status !== 201) { await failed(r.status); setBusy(false); return; }
    const s = serverId(r.data.server);
    await goToServer(s);
    await flow.send(s, "base", { label: "INSERT" });
    flow.flash("base");
    await flow.send("base", s, { color: "good", dur: 350 });
    if (solution) flow.send("base", "copie", { color: "info", label: "copie" }).then(() => flow.flash("copie", "info"));
    await goOut(s, "good", "201");
    if (generation.current !== g) return;
    setCode(r.data.code);
    setLast({ kind: "create", ms, short: r.data.short });
    setBusy(false);
  }

  // GET /xxxxx → 301 vers l'URL longue
  async function open() {
    if (!code) return;
    const g = generation.current;
    await goIn(`GET /${code}`);
    const t = performance.now();
    const res = await fetch(`${API}/${code}`, { headers: { "x-demo": "1" } });
    const ms = performance.now() - t;
    const data = (await res.json().catch(() => ({}))) as { server?: string; source?: "cache" | "base" };
    if (!res.ok || !data.server) { if (generation.current === g) await failed(res.status); return; }
    const s = serverId(data.server);
    await goToServer(s);
    if (solution) {
      await flow.send(s, "cache", { color: "info", dur: 350 });
      if (data.source === "cache") {
        flow.flash("cache");
        await flow.send("cache", s, { color: "good", label: "HIT", dur: 350 });
      } else {
        flow.flash("cache", "bad");
        await flow.send("cache", s, { color: "bad", label: "MISS", dur: 350 });
        await flow.send(s, "base", { label: "SELECT" });
        flow.flash("base");
        await flow.send("base", s, { color: "good", dur: 350 });
        await flow.send(s, "cache", { label: "SET", dur: 350 });
      }
    } else {
      await flow.send(s, "base", { label: "SELECT" });
      flow.flash("base");
      await flow.send("base", s, { color: "good", dur: 350 });
    }
    await goOut(s, ms < TARGET_MS ? "good" : "bad", "301");
    if (generation.current !== g) return; // on a changé d'onglet entre-temps
    setLast({ kind: "open", ms, source: data.source ?? "base" });
  }

  async function openOnce() {
    setBusy(true);
    await open();
    setBusy(false);
  }

  async function openMany() {
    const g = generation.current;
    setBusy(true);
    for (let k = 0; k < 10 && generation.current === g; k++) { await open(); await flowWait(100); }
    if (generation.current === g) setBusy(false);
  }

  async function toggle(i: number) {
    const s = state?.servers[i];
    if (!s) return;
    await api(`${API}/_lb/${s.alive ? "stop" : "start"}/${i}`, { method: "POST" });
  }

  // ----- le bloc Utilisateurs affiche le dernier résultat -----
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
        <div className="text-sm text-muted-foreground">{last.status === 404 ? "lien inconnu" : "le service est tombé"}</div>
      </div>
    );
  }

  const servers = state?.servers ?? [];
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
      content: (
        <span className="font-mono text-sm text-muted-foreground">
          {state?.cache.length ? `${state.cache[state.cache.length - 1]} → URL longue` : "vide"}
        </span>
      ),
    },
    {
      id: "base", x: solution ? 860 : 760, y: solution ? 360 : 250, w: 220, h: 100, title: "Base", icon: Database,
      content: (
        <span className="text-sm text-muted-foreground">
          {state ? `${state.base} lien${state.base > 1 ? "s" : ""} · ${state.lecturesBase} lecture${state.lecturesBase > 1 ? "s" : ""}` : ""}
        </span>
      ),
    },
    {
      id: "copie", x: 1110, y: 360, w: 170, h: 100, title: "Copie", icon: Copy, hidden: !solution,
      content: <span className="text-sm text-muted-foreground">{state ? `${state.copie} lien${state.copie > 1 ? "s" : ""}` : ""}</span>,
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
        <Button size="lg" className="h-12 px-6 text-base" onClick={create} disabled={!ready || busy}>
          {ready ? "Créer le lien" : "Démarrage…"}
        </Button>
        <Button size="lg" variant="secondary" className="h-12 px-6 font-mono text-base" onClick={openOnce} disabled={!code || busy}>
          {code ? `Ouvrir sho.rt/${code}` : "Ouvrir le lien"}
        </Button>
        <Button size="lg" variant="secondary" className="h-12 px-6 text-base" onClick={openMany} disabled={!code || busy}>
          Ouvrir 10 fois
        </Button>
        <span className="text-sm text-muted-foreground">
          <span className="font-mono">{LONG_URL}</span> · clique sur un serveur pour le couper
        </span>
      </div>
      <div className="mt-4 min-h-0 w-full flex-1">
        <FlowCanvas nodes={nodes} edges={edges} flow={flow} />
      </div>
    </DemoLayout>
  );
}
