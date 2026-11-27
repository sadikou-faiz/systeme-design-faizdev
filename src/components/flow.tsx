// Dessin des schémas : des blocs reliés par des flèches. À chaque étape, la flèche
// empruntée se remplit de couleur comme de l'eau qui coule, et le bloc d'arrivée
// prend la même couleur.
//
// Le déroulé (étapes, avant / arrière, lecture) est dans timeline.tsx.
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** req : requête (orange) · good : réponse réussie (vert) · bad : échec (rouge) · info : consultation (bleu) */
export type Tone = "req" | "good" | "bad" | "info";

export const TONE_COLOR: Record<Tone, string> = {
  req: "#f08c00",
  good: "var(--primary)",
  bad: "var(--destructive)",
  info: "#60a5fa",
};

const TONE_CLASS: Record<Tone, string> = {
  req: "border-[#f08c00] bg-[#f08c00]/15 ring-4 ring-[#f08c00]/25",
  good: "border-primary bg-primary/15 ring-4 ring-primary/25",
  bad: "border-destructive bg-destructive/15 ring-4 ring-destructive/25",
  info: "border-sky-400 bg-sky-400/15 ring-4 ring-sky-400/25",
};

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

/** La flèche de l'étape en cours. progress : 0 = vide, 1 = remplie jusqu'au bloc d'arrivée. */
export type Packet = { from: string; to: string; tone: Tone; label?: string; progress: number };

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
const MAX_SCALE = 1.35;
const HEAD_LEN = 14; // longueur de la pointe de la flèche d'action
const HEAD_WIDTH = 14; // largeur de sa base

/** Le schéma, recadré sur ses blocs visibles et centré dans l'espace disponible. */
export function FlowCanvas({
  nodes: allNodes,
  edges,
  packet,
  lit = {},
}: {
  nodes: FlowNode[];
  edges: FlowEdge[];
  packet?: Packet | null;
  lit?: Record<string, Tone>;
}) {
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

  // L'étape en cours : la flèche se remplit de couleur, comme de l'eau qui coule
  // du bloc de départ vers le bloc d'arrivée. Une fois arrivée, elle reste colorée.
  let flowing: ReactNode = null;
  const a = packet && byId[packet.from];
  const b = packet && byId[packet.to];
  if (packet && a && b && !a.hidden && !b.hidden) {
    const { p, q } = segment(a, b);
    const t = Math.min(1, Math.max(0, packet.progress));
    const e = -(Math.cos(Math.PI * t) - 1) / 2; // démarrage et arrivée en douceur
    const x = p.x + (q.x - p.x) * e;
    const y = p.y + (q.y - p.y) * e;
    const color = TONE_COLOR[packet.tone];
    // La pointe avance avec le front de l'eau ; le trait s'arrête juste à sa base
    const len = Math.hypot(q.x - p.x, q.y - p.y) || 1;
    const ux = (q.x - p.x) / len;
    const uy = (q.y - p.y) / len;
    const head = Math.min(HEAD_LEN, e * len); // la pointe ne dépasse jamais le départ
    const bx = x - ux * head;
    const by = y - uy * head;
    const half = (head / HEAD_LEN) * (HEAD_WIDTH / 2);
    flowing = (
      <g>
        {/* l'eau : la partie déjà remplie de la flèche, en couleur douce */}
        <line x1={p.x} y1={p.y} x2={bx} y2={by} stroke={color} strokeOpacity={0.35} strokeWidth={7} filter="url(#glow)" />
        {/* le courant : des traits de la même couleur, bien nets, qui avancent dans le sens du flux */}
        <line x1={p.x} y1={p.y} x2={bx} y2={by} stroke={color} strokeWidth={4} strokeDasharray="10 8">
          <animate attributeName="stroke-dashoffset" from="36" to="0" dur="0.5s" repeatCount="indefinite" />
        </line>
        {/* la pointe, au bout exact du trait */}
        {head > 2 && (
          <polygon
            points={`${x},${y} ${bx - uy * half},${by + ux * half} ${bx + uy * half},${by - ux * half}`}
            fill={color}
            strokeLinejoin="round"
            stroke={color}
            strokeWidth={2}
          />
        )}
        {packet.label && (
          <text x={(p.x + q.x) / 2} y={(p.y + q.y) / 2 - 14} textAnchor="middle" fontSize={14} fontWeight={600} fill={color} opacity={Math.min(1, e * 3)}>
            {packet.label}
          </text>
        )}
      </g>
    );
  }

  return (
    <div ref={box} className="flex h-full min-h-0 w-full items-center justify-center overflow-hidden">
      <div style={{ width: cw * scale, height: ch * scale }} className="relative shrink-0">
        <div className="absolute left-0 top-0 origin-top-left" style={{ width: cw, height: ch, transform: `scale(${scale})` }}>
          <svg className="absolute inset-0 overflow-visible" width={cw} height={ch}>
            <defs>
              <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M0,0 L10,5 L0,10 z" fill="var(--border)" />
              </marker>
              {/* coordonnées absolues : sinon le halo efface les traits parfaitement horizontaux ou verticaux */}
              <filter id="glow" filterUnits="userSpaceOnUse" x={-200} y={-200} width={cw + 400} height={ch + 400}>
                <feGaussianBlur stdDeviation="4" result="b" />
                <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
              </filter>
            </defs>
            {edges.map((e) => {
              const from = byId[e.from], to = byId[e.to];
              if (!from || !to || e.hidden || from.hidden || to.hidden) return null;
              const active = packet && ((packet.from === e.from && packet.to === e.to) || (packet.from === e.to && packet.to === e.from));
              if (active) return null; // la flèche d'action la remplace
              const { p, q } = segment(from, to);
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
            {flowing}
          </svg>

          {nodes.filter((n) => !n.hidden).map((n) => {
            const { w, h } = size(n);
            const tone = lit[n.id];
            const Icon = n.icon;
            return (
              <div
                key={n.id}
                onClick={n.onClick}
                className={cn(
                  "absolute flex flex-col rounded-2xl border bg-card px-4 py-3 shadow-sm transition-[box-shadow,border-color,background-color,opacity] duration-300",
                  n.onClick && "cursor-pointer hover:border-foreground/30",
                  n.down && "opacity-35",
                  tone && TONE_CLASS[tone],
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
