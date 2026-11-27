import { useEffect, useState } from "react";
import { Menu } from "@/Menu";
import { resetClock, useFlowKeys } from "@/components/flow";
import { LoadBalancer } from "@/demos/LoadBalancer";
import { Stateless } from "@/demos/Stateless";
import { Cache } from "@/demos/Cache";
import { Async } from "@/demos/Async";
import { IndexDemo } from "@/demos/IndexDemo";
import { Raccourcisseur } from "@/demos/Raccourcisseur";

// Navigation par l'adresse : #/  (menu)  ·  #/cache/on  ·  #/stateless/memoire …
const readRoute = () => window.location.hash.replace(/^#\/?/, "");

export default function App() {
  const [route, setRoute] = useState(readRoute);
  useFlowKeys(); // Espace = pause, → = étape suivante, ↓/↑ = ralenti
  useEffect(resetClock, [route]); // chaque page démarre en lecture normale

  useEffect(() => {
    const onHash = () => setRoute(readRoute());
    // Échap : retour au menu
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") window.location.hash = "/"; };
    window.addEventListener("hashchange", onHash);
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("hashchange", onHash); window.removeEventListener("keydown", onKey); };
  }, []);

  const [page, mode] = route.split("/");
  switch (page) {
    case "lb": return <LoadBalancer />;
    case "stateless": return <Stateless mode={mode === "partage" ? "partage" : "memoire"} />;
    case "cache": return <Cache on={mode === "on"} />;
    case "async": return <Async mode={mode === "async" ? "async" : "sync"} />;
    case "index": return <IndexDemo />;
    case "raccourcisseur": return <Raccourcisseur mode={mode === "solution" ? "solution" : "probleme"} />;
    default: return <Menu />;
  }
}
