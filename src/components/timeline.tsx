// Le déroulé d'une démo, étape par étape (à la manière de VisuAlgo).
//
// Une action (« 1 requête », « Se connecter »…) interroge d'abord les vrais serveurs,
// puis construit la liste des étapes qui raconte ce qui s'est passé :
//
//   tl.load([
//     { from: "users", to: "lb", caption: "La requête arrive au Load Balancer." },
//     { from: "lb", to: "s2", caption: "Il l'envoie au Serveur 2.", set: { counts: [0, 1, 0] } },
//   ]);
//
// On avance (→), on recule (←), on lance la lecture (Espace). Le lecteur visible (phrase,
// boutons, progression) s'active depuis le menu ; les touches marchent toujours. Chaque étape peut modifier
// l'état affiché (`set`) : en reculant, on retrouve exactement l'état de l'étape précédente.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Pause, Play, SkipBack, SkipForward } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Packet, Tone } from "@/components/flow";
import { useShowPlayer } from "@/lib/settings";
import { cn } from "@/lib/utils";

export type Step<S> = {
  from?: string; // sans `from`, l'étape se passe dans un bloc (pas de trajet)
  to: string;
  tone?: Tone; // couleur de la flèche et du bloc (orange par défaut)
  label?: string; // petit texte au-dessus de la flèche
  caption: string; // la phrase affichée en bas
  set?: Partial<S>; // ce qui change à l'écran une fois l'étape terminée
  dur?: number; // durée de l'étape en ms
  effect?: string; // animation propre à la démo pendant l'étape (ex. : parcours de la table)
};

const STEP_MS = 800; // durée d'un trajet
const HOLD_MS = 900; // pause entre deux étapes en lecture automatique
const SPEEDS = [0.5, 1, 1.5, 2];

export function useTimeline<S extends object>(initial: S) {
  const [steps, setSteps] = useState<Step<S>[]>([]);
  const [base, setBase] = useState<S>(initial);
  const [index, setIndex] = useState(-1); // -1 : rien n'a encore commencé
  const [progress, setProgress] = useState(1); // 0 → 1 pendant l'étape en cours
  const [playing, setPlaying] = useState(false);
  const speed = useRef(1);

  // L'état après chaque étape
  const states = useMemo(() => {
    let s = base;
    return steps.map((st) => (s = { ...s, ...st.set }));
  }, [steps, base]);

  const step = index >= 0 ? steps[index] : undefined;
  const before = index > 0 ? states[index - 1] : base;
  const state: S = index < 0 ? base : progress < 1 ? before : states[index];

  // Animation de l'étape en cours
  useEffect(() => {
    if (!step || progress >= 1) return;
    let raf = 0;
    let last = performance.now();
    const tick = () => {
      const now = performance.now();
      const dt = now - last;
      last = now;
      setProgress((p) => {
        const next = Math.min(1, p + (dt * speed.current) / (step.dur ?? STEP_MS));
        if (next < 1) raf = requestAnimationFrame(tick);
        return next;
      });
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // on ne relance l'animation qu'au changement d'étape
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, steps, progress >= 1]);

  // Lecture automatique : une étape après l'autre
  useEffect(() => {
    if (!playing || progress < 1) return;
    if (index >= steps.length - 1) { setPlaying(false); return; }
    const t = setTimeout(() => { setIndex((i) => i + 1); setProgress(0); }, HOLD_MS / speed.current);
    return () => clearTimeout(t);
  }, [playing, progress, index, steps.length]);

  const next = useCallback(() => {
    if (progress < 1) { setProgress(1); return; } // termine l'étape en cours
    if (index < steps.length - 1) { setIndex(index + 1); setProgress(0); }
  }, [index, progress, steps.length]);

  const prev = useCallback(() => {
    setPlaying(false);
    if (index >= 0) { setIndex(index - 1); setProgress(1); }
  }, [index]);

  const goto = useCallback((i: number) => {
    setPlaying(false);
    setIndex(Math.max(-1, Math.min(steps.length - 1, i)));
    setProgress(1);
  }, [steps.length]);

  const togglePlay = useCallback(() => {
    if (!steps.length) return;
    if (!playing && index >= steps.length - 1 && progress >= 1) { setIndex(0); setProgress(0); } // relire depuis le début
    setPlaying(!playing);
  }, [playing, index, progress, steps.length]);

  /** Charge un nouveau scénario, en partant de l'état affiché à l'écran (ou de `from`). Le premier trajet démarre tout de suite. */
  const load = useCallback((newSteps: Step<S>[], from?: S) => {
    setBase(from ?? state);
    setSteps(newSteps);
    setIndex(newSteps.length ? 0 : -1);
    setProgress(newSteps.length ? 0 : 1);
  }, [state]);

  /** Repart de zéro (changement d'onglet…). */
  const reset = useCallback((s: S) => {
    setBase(s);
    setSteps([]);
    setIndex(-1);
    setProgress(1);
    setPlaying(false);
  }, []);

  const changeSpeed = useCallback((dir: 1 | -1) => {
    const i = SPEEDS.indexOf(speed.current);
    speed.current = SPEEDS[Math.max(0, Math.min(SPEEDS.length - 1, i + dir))];
  }, []);

  // Ce que dessine le schéma
  const packet: Packet | null = step?.from
    ? { from: step.from, to: step.to, tone: step.tone ?? "req", label: step.label, progress }
    : null;
  const lit: Record<string, Tone> = !step
    ? {}
    : progress < 1 && step.from
      ? { [step.from]: step.tone ?? "req" } // l'eau part de ce bloc
      : { [step.to]: step.tone ?? "req" }; // elle est arrivée : le bloc prend sa couleur

  return {
    state, steps, index, progress, playing, step, packet, lit,
    busy: progress < 1 || playing,
    next, prev, goto, togglePlay, load, reset, changeSpeed,
  };
}
export type Timeline = ReturnType<typeof useTimeline<any>>;

/** Le lecteur : les touches → ← Espace Début Fin ↑ ↓, et la barre du bas si elle est activée dans le menu. */
export function Player({ tl, idle }: { tl: Timeline; idle: string }) {
  const ref = useRef(tl);
  ref.current = tl;
  const [show] = useShowPlayer();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const t = ref.current;
      const actions: Record<string, () => void> = {
        ArrowRight: t.next,
        ArrowLeft: t.prev,
        " ": t.togglePlay,
        Home: () => t.goto(0),
        End: () => t.goto(t.steps.length - 1),
        ArrowUp: () => t.changeSpeed(1),
        ArrowDown: () => t.changeSpeed(-1),
      };
      const fn = actions[e.key];
      if (!fn) return;
      // on empêche le navigateur (défilement, clic du bouton qui a le focus, onglets…)
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat || e.key.startsWith("Arrow")) fn();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  if (!show) return null;

  const n = tl.steps.length;
  return (
    <div className="w-full shrink-0 pt-4">
      <p className="min-h-8 text-xl">{tl.step ? tl.step.caption : <span className="text-muted-foreground">{idle}</span>}</p>
      <div className="mt-3 flex items-center gap-1">
        <Button variant="ghost" size="icon" onClick={() => tl.goto(0)} disabled={!n} aria-label="Début"><SkipBack /></Button>
        <Button variant="ghost" size="icon" onClick={tl.prev} disabled={tl.index < 0} aria-label="Étape précédente"><ChevronLeft /></Button>
        <Button variant="ghost" size="icon" onClick={tl.togglePlay} disabled={!n} aria-label={tl.playing ? "Pause" : "Lecture"}>
          {tl.playing ? <Pause /> : <Play />}
        </Button>
        <Button variant="ghost" size="icon" onClick={tl.next} disabled={!n || (tl.index >= n - 1 && tl.progress >= 1)} aria-label="Étape suivante"><ChevronRight /></Button>
        <Button variant="ghost" size="icon" onClick={() => tl.goto(n - 1)} disabled={!n} aria-label="Fin"><SkipForward /></Button>
        <div className="mx-3 flex h-6 flex-1 items-center gap-1">
          {tl.steps.map((_, i) => (
            <button
              key={i}
              onClick={() => tl.goto(i)}
              aria-label={`Étape ${i + 1}`}
              className={cn(
                "h-1.5 flex-1 rounded-full transition-colors",
                i < tl.index || (i === tl.index && tl.progress >= 1) ? "bg-primary" : i === tl.index ? "bg-primary/50" : "bg-muted",
              )}
            />
          ))}
        </div>
        <span className="w-16 text-right text-sm text-muted-foreground tabular-nums">{n ? `${tl.index + 1} / ${n}` : ""}</span>
      </div>
    </div>
  );
}
