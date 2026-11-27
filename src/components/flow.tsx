// Moteur d'animation des schémas : des blocs, des flèches, et des requêtes
// (des chevrons ›››) qui voyagent d'un bloc à l'autre.
//
//   const flow = useFlow();
//   await flow.send("client", "lb");      // des chevrons partent du client et arrivent au LB
//   flow.flash("lb", "good");             // le bloc s'illumine
//   <FlowCanvas nodes={...} edges={...} flow={flow} />
//
// Les animations se pilotent au clavier (rien n'est affiché à l'écran) :
//   →       mode pas à pas : les chevrons attendent devant chaque bloc ; → les fait repartir
//   Espace  bascule entre le pas à pas (par défaut) et la lecture continue
//   ↓ / ↑   ralentir / accélérer (×0,25 · ×0,5 · ×1)
// En pas à pas, on ne fige jamais un trajet en plein vol : on attend seulement à l'arrivée.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

// ---------------------------------------------------------------------------
// Horloge commune
// ---------------------------------------------------------------------------
const SPEEDS = [0.25, 0.5, 1];
export const clock = { step: true, speed: 1 };
const releasers = new Set<() => void>();
let lastClick = -Infinity; // un clic sur un bouton lance tout de suite le premier trajet

/** Fait repartir tous les chevrons qui attendent devant un bloc. */
function releaseAll() {
  releasers.forEach((r) => r());
}

/** Remet l'horloge à zéro (pas à pas, vitesse normale) : appelé à chaque changement de page. */
export function resetClock() {
  clock.step = true;
  clock.speed = 1;
}

/** Branche les touches →, Espace, ↓, ↑ (à appeler une fois, dans App). */
export function useFlowKeys() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key;
      if (k !== " " && k !== "ArrowRight" && k !== "ArrowUp" && k !== "ArrowDown") return;
      // on empêche le navigateur (défilement, clic du bouton qui a le focus, onglets…)
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat) return;
      if (k === "ArrowRight") releaseAll();
      if (k === " ") {
        clock.step = !clock.step;
        if (!clock.step) releaseAll(); // lecture continue : tout repart
      }
      const i = SPEEDS.indexOf(clock.speed);
      if (k === "ArrowDown") clock.speed = SPEEDS[Math.max(0, i - 1)];
      if (k === "ArrowUp") clock.speed = SPEEDS[Math.min(SPEEDS.length - 1, i + 1)];
    };
    const onPointer = () => { lastClick = performance.now(); };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("pointerdown", onPointer, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("pointerdown", onPointer, true);
    };
  }, []);
}

/** Lance onFrame(progression 0→1) pendant `ms`, en suivant la vitesse choisie. */
export function animate(ms: number, onFrame: (p: number) => void = () => {}) {
  return new Promise<void>((resolve) => {
    let done = 0;
    let last = performance.now();
    const tick = () => {
      const now = performance.now();
      done += (now - last) * clock.speed;
      last = now;
      const p = Math.min(1, done / ms);
      onFrame(p);
      if (p >= 1) resolve();
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}
/** Rythme général des animations : 1,5 = tout va 1,5 fois plus lentement que les durées écrites dans les démos. */
export const PACE = 1.5;

/** Attente qui suit la vitesse choisie et le rythme général. */
export const flowWait = (ms: number) => animate(ms * PACE);

// ---------------------------------------------------------------------------
// Les requêtes en vol
// ---------------------------------------------------------------------------
export type Tone = "good" | "bad" | "info";
export type FlowNode = {
  id: string;
  x: number; // centre
  y: number;
  w?: number;
  h?: number;
  title: string;
  icon?: LucideIcon;
  down?: boolean; // bloc éteint (grisé)
  content?: ReactNode;
  onClick?: () => void;
  hidden?: boolean;
};
export type FlowEdge = { from: string; to: string; muted?: boolean; hidden?: boolean };

type Packet = { id: number; from: string; to: string; color: string; p: number; dur: number; waiting: boolean; label?: string; resolve: () => void };

const COLORS: Record<string, string> = {
  req: "#f08c00", // une requête qui part (orange)
  good: "var(--primary)", // une réponse qui revient bien (vert)
  bad: "var(--destructive)",
  dim: "var(--muted-foreground)",
  info: "#60a5fa",
};

export function useFlow() {
  const packets = useRef<Packet[]>([]);
  const [, setTick] = useState(0);
  const [flashes, setFlashes] = useState<Record<string, { tone: Tone; key: number }>>({});
  const raf = useRef(0);
  const last = useRef(0);
  const nextId = useRef(1);

  const loop = useCallback(() => {
    const now = performance.now();
    const dt = now - last.current;
    last.current = now;
    for (const p of packets.current) if (!p.waiting) p.p += (dt * clock.speed) / p.dur;
    const done = packets.current.filter((p) => p.p >= 1);
    if (done.length) {
      packets.current = packets.current.filter((p) => p.p < 1);
      done.forEach((p) => p.resolve());
    }
    setTick((t) => t + 1);
    // la boucle tourne tant qu'un trajet est en cours ; ceux qui attendent restent immobiles
    raf.current = packets.current.some((p) => !p.waiting) ? requestAnimationFrame(loop) : 0;
  }, []);

  const start = useCallback(() => {
    if (!raf.current && packets.current.some((p) => !p.waiting)) {
      last.current = performance.now();
      raf.current = requestAnimationFrame(loop);
    }
  }, [loop]);

  // → : les chevrons qui attendent repartent
  const release = useCallback(() => {
    packets.current.forEach((p) => (p.waiting = false));
    start();
  }, [start]);

  useEffect(() => {
    releasers.add(release);
    start(); // (re)montage : relance l'animation si des trajets sont en cours
    return () => { releasers.delete(release); cancelAnimationFrame(raf.current); raf.current = 0; };
  }, [release, start]);

  /** Envoie une requête (chevrons) de `from` à `to`. La promesse se résout à l'arrivée. */
  const send = useCallback(
    (from: string, to: string, opts: { color?: keyof typeof COLORS; dur?: number; label?: string } = {}) =>
      new Promise<void>((resolve) => {
        // en pas à pas, le trajet attend →, sauf le tout premier, lancé par un clic
        const waiting = clock.step && performance.now() - lastClick > 500;
        packets.current.push({
          id: nextId.current++, from, to, p: 0, waiting,
          color: COLORS[opts.color ?? "req"],
          dur: (opts.dur ?? 450) * PACE,
          label: opts.label,
          resolve,
        });
        if (waiting) setTick((t) => t + 1); // affiche les chevrons, immobiles, au départ
        else start();
      }),
    [start],
  );

  /** Fait briller un bloc un court instant. */
  const flash = useCallback((id: string, tone: Tone = "good") => {
    const key = Math.random();
    setFlashes((f) => ({ ...f, [id]: { tone, key } }));
    setTimeout(() => setFlashes((f) => (f[id]?.key === key ? (({ [id]: _, ...rest }) => rest)(f) : f)), 800);
  }, []);

  return { packets, flashes, send, flash };
}
export type Flow = ReturnType<typeof useFlow>;

// ---------------------------------------------------------------------------
// Dessin
// ---------------------------------------------------------------------------
const size = (n: FlowNode) => ({ w: n.w ?? 170, h: n.h ?? 86 });

// Point du bord du bloc `n` dans la direction de (tx, ty)
function anchor(n: FlowNode, tx: number, ty: number) {
  const { w, h } = size(n);
  const dx = tx - n.x;
  const dy = ty - n.y;
  const s = Math.min((w / 2 + 6) / Math.abs(dx || 1e-9), (h / 2 + 6) / Math.abs(dy || 1e-9));
  return { x: n.x + dx * s, y: n.y + dy * s };
}
function segment(a: FlowNode, b: FlowNode) {
  return { p: anchor(a, b.x, b.y), q: anchor(b, a.x, a.y) };
}

const PAD = 40; // marge autour du schéma
const CHEVRON_GAP = 14; // écart entre deux chevrons
const MAX_SCALE = 1.35;

/** Le schéma, recadré sur ses blocs visibles et centré dans l'espace disponible. */
export function FlowCanvas({ nodes: allNodes, edges, flow }: { nodes: FlowNode[]; edges: FlowEdge[]; flow: Flow }) {
  const box = useRef<HTMLDivElement>(null);
  const [area, setArea] = useState({ w: 1000, h: 500 });
  useLayoutEffect(() => {
    const el = box.current!;
    const ro = new ResizeObserver(() => setArea({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Cadre englobant des blocs visibles → on décale tout pour coller en haut à gauche
  const visible = allNodes.filter((n) => !n.hidden);
  const x0 = Math.min(...visible.map((n) => n.x - size(n).w / 2)) - PAD;
  const y0 = Math.min(...visible.map((n) => n.y - size(n).h / 2)) - PAD;
  const x1 = Math.max(...visible.map((n) => n.x + size(n).w / 2)) + PAD;
  const y1 = Math.max(...visible.map((n) => n.y + size(n).h / 2)) + PAD;
  const cw = x1 - x0;
  const ch = y1 - y0;
  const nodes = allNodes.map((n) => ({ ...n, x: n.x - x0, y: n.y - y0 }));
  const byId = Object.fromEntries(nodes.map((n) => [n.id, n]));
  const scale = Math.max(0.3, Math.min(MAX_SCALE, area.w / cw, area.h / ch));

  return (
    <div ref={box} className="flex h-full min-h-0 w-full items-center justify-center overflow-hidden">
      <div style={{ width: cw * scale, height: ch * scale }} className="relative shrink-0">
        <div className="absolute left-0 top-0 origin-top-left" style={{ width: cw, height: ch, transform: `scale(${scale})` }}>
          {/* flèches + requêtes */}
          <svg className="absolute inset-0 overflow-visible" width={cw} height={ch}>
            <defs>
              <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M0,0 L10,5 L0,10 z" fill="var(--border)" />
              </marker>
              <filter id="glow" x="-100%" y="-100%" width="300%" height="300%">
                <feGaussianBlur stdDeviation="4" result="b" />
                <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
              </filter>
            </defs>
            {edges.map((e) => {
              const a = byId[e.from], b = byId[e.to];
              if (!a || !b || e.hidden || a.hidden || b.hidden) return null;
              const { p, q } = segment(a, b);
              return (
                <line
                  key={e.from + e.to}
                  x1={p.x} y1={p.y} x2={q.x} y2={q.y}
                  stroke="var(--border)"
                  strokeWidth={2}
                  strokeDasharray={e.muted ? "4 6" : undefined}
                  opacity={e.muted ? 0.5 : 1}
                  markerEnd="url(#arrow)"
                />
              );
            })}
            {flow.packets.current.map((pk) => {
              const a = byId[pk.from], b = byId[pk.to];
              if (!a || !b || a.hidden || b.hidden) return null;
              const { p, q } = segment(a, b);
              const t = Math.min(1, pk.p);
              const e = -(Math.cos(Math.PI * t) - 1) / 2; // démarrage et arrivée en douceur
              const x = p.x + (q.x - p.x) * e;
              const y = p.y + (q.y - p.y) * e;
              const len = Math.hypot(q.x - p.x, q.y - p.y) || 1;
              const ux = (q.x - p.x) / len;
              const uy = (q.y - p.y) / len;
              const angle = (Math.atan2(uy, ux) * 180) / Math.PI;
              return (
                <g key={pk.id}>
                  {/* 3 chevrons ››› orientés dans le sens de la requête, du plus net au plus pâle */}
                  {[0, 1, 2].map((k) => {
                    const back = k * CHEVRON_GAP;
                    if (back > e * len) return null; // ne pas dépasser le bloc de départ
                    const cx = x - ux * back;
                    const cy = y - uy * back;
                    return (
                      <path
                        key={k}
                        d="M -7 -10 L 5 0 L -7 10"
                        transform={`translate(${cx} ${cy}) rotate(${angle})`}
                        fill="none"
                        stroke={pk.color}
                        strokeWidth={4.5}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        opacity={1 - k * 0.3}
                        filter={k === 0 ? "url(#glow)" : undefined}
                      />
                    );
                  })}
                  {pk.label && (
                    <text x={x} y={y - 20} textAnchor="middle" fontSize={14} fontWeight={600} fill={pk.color}>{pk.label}</text>
                  )}
                </g>
              );
            })}
          </svg>

          {/* blocs */}
          {nodes.filter((n) => !n.hidden).map((n) => {
            const { w, h } = size(n);
            const f = flow.flashes[n.id];
            const Icon = n.icon;
            return (
              <div
                key={n.id}
                onClick={n.onClick}
                className={cn(
                  "absolute flex flex-col rounded-2xl border bg-card px-4 py-3 shadow-sm transition-[box-shadow,border-color,opacity] duration-200",
                  n.onClick && "cursor-pointer hover:border-foreground/30",
                  n.down && "opacity-35",
                  f?.tone === "good" && "border-primary ring-4 ring-primary/30",
                  f?.tone === "bad" && "border-destructive ring-4 ring-destructive/30",
                  f?.tone === "info" && "border-sky-400 ring-4 ring-sky-400/30",
                )}
                style={{ left: n.x - w / 2, top: n.y - h / 2, width: w, height: h }}
              >
                <div className="flex items-center gap-2 font-medium">
                  {Icon && <Icon className="size-5 text-muted-foreground" />}
                  <span className={cn("truncate", n.down && "line-through")}>{n.title}</span>
                </div>
                {n.content && <div className="mt-2 min-h-0 flex-1">{n.content}</div>}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
