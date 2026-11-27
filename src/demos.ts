// Le menu : chaque entrée = un schéma Excalidraw, avec le lien vers sa démo.
// Les numéros et titres reprennent ceux du fichier Excalidraw.

export type Schema = { title: string; route: string };
export type Section = { number: number; name: string; schemas: Schema[] };

export const SECTIONS: Section[] = [
  {
    number: 7,
    name: "Load Balancer",
    schemas: [{ title: "Le Load Balancer", route: "lb" }],
  },
  {
    number: 8,
    name: "Stateless",
    schemas: [
      { title: "Alice se fait déconnecter", route: "stateless/memoire" },
      { title: "Les sessions partagées", route: "stateless/partage" },
    ],
  },
  {
    number: 9,
    name: "Base de données",
    schemas: [{ title: "La base de données : l'index", route: "index" }],
  },
  {
    number: 10,
    name: "Cache",
    schemas: [
      { title: "Toujours la même question", route: "cache/off" },
      { title: "Le cache", route: "cache/on" },
    ],
  },
  {
    number: 12,
    name: "Asynchrone",
    schemas: [
      { title: "8 secondes pour commander", route: "async/sync" },
      { title: "La file d'attente", route: "async/async" },
    ],
  },
  {
    number: 15,
    name: "Mise en pratique",
    schemas: [
      { title: "Construire un raccourcisseur de liens", route: "raccourcisseur/probleme" },
      { title: "Cas pratique : la solution", route: "raccourcisseur/solution" },
    ],
  },
];

export const ALL_SCHEMAS = SECTIONS.flatMap((s) => s.schemas.map((schema) => ({ ...schema, section: s })));
