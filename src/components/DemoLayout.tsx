import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

type Tab = { value: string; label: string; route: string };

/** Mise en page commune : retour au menu, titre du schéma, onglets éventuels, contenu centré. */
export function DemoLayout({
  title,
  tabs,
  active,
  children,
}: {
  title: string;
  tabs?: Tab[];
  active?: string;
  children: ReactNode;
}) {
  return (
    // toute la hauteur de l'écran : le schéma prend la place qui reste, et s'y centre
    <main className="mx-auto flex h-screen max-w-7xl flex-col px-6 py-6">
      <div className="flex items-center justify-between gap-4">
        <Button variant="ghost" size="sm" asChild>
          <a href="#/"><ArrowLeft /> Menu</a>
        </Button>
        {tabs && (
          <Tabs value={active} onValueChange={(v) => { window.location.hash = "/" + tabs.find((t) => t.value === v)!.route; }}>
            <TabsList>
              {tabs.map((t) => <TabsTrigger key={t.value} value={t.value}>{t.label}</TabsTrigger>)}
            </TabsList>
          </Tabs>
        )}
      </div>
      <h1 className="mt-6 text-4xl font-semibold tracking-tight">{title}</h1>
      <div className="mt-6 flex min-h-0 flex-1 flex-col items-start">{children}</div>
    </main>
  );
}

/** Le grand chiffre au centre de chaque démo. */
export function BigNumber({ value, tone = "default", label }: { value: string; tone?: "default" | "good" | "bad"; label?: string }) {
  const color = tone === "good" ? "text-primary" : tone === "bad" ? "text-destructive" : "text-foreground";
  return (
    <div>
      <div className={`text-7xl font-semibold tracking-tight tabular-nums ${color}`}>{value}</div>
      {label && <div className="mt-2 text-muted-foreground">{label}</div>}
    </div>
  );
}
