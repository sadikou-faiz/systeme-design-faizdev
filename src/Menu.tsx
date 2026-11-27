import { useEffect } from "react";
import { ArrowRight } from "lucide-react";
import { ALL_SCHEMAS, SECTIONS } from "@/demos";

export function Menu() {
  // Raccourci : touches 1 à 9 (et 0 pour le dixième) = ouvrir le schéma correspondant
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const n = e.key === "0" ? 10 : Number(e.key); // 0 = dixième schéma
      if (n >= 1 && n <= ALL_SCHEMAS.length) window.location.hash = "/" + ALL_SCHEMAS[n - 1].route;
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  let n = 0;
  return (
    <main className="mx-auto max-w-2xl px-6 py-16">
      <h1 className="text-4xl font-semibold tracking-tight">Démos</h1>
      <p className="mt-2 text-muted-foreground">Choisis le schéma que tu viens d'expliquer.</p>

      <div className="mt-12 space-y-10">
        {SECTIONS.map((section) => (
          <section key={section.number}>
            <h2 className="mb-3 text-sm font-medium text-muted-foreground">
              {section.number}. {section.name}
            </h2>
            <div className="divide-y rounded-xl border bg-card">
              {section.schemas.map((schema) => {
                n++;
                return (
                  <a
                    key={schema.route}
                    href={`#/${schema.route}`}
                    className="group flex items-center gap-4 px-5 py-4 transition-colors first:rounded-t-xl last:rounded-b-xl hover:bg-accent"
                  >
                    <span className="flex size-7 items-center justify-center rounded-md border text-xs text-muted-foreground tabular-nums">
                      {n}
                    </span>
                    <span className="flex-1 text-lg">{schema.title}</span>
                    <ArrowRight className="size-5 text-muted-foreground transition-transform group-hover:translate-x-1 group-hover:text-primary" />
                  </a>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </main>
  );
}
