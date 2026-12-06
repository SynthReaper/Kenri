import type { ReactNode } from "react";

const paths = {
  arrow: <path d="M4 12h15m-6-6 6 6-6 6" />,
  external: <path d="M7 17 17 7M7 7h10v10" />,
  back: <path d="M20 12H5m6-6-6 6 6 6" />,
  down: <path d="M12 4v15m-6-6 6 6 6-6" />,
  search: <><circle cx="10.5" cy="10.5" r="5.5" /><path d="m15 15 4 4" /></>,
  shield: <><path d="M12 22s7-3.8 7-10V5l-7-3-7 3v7c0 6.2 7 10 7 10Z" /><path d="m9 12 2 2 4-4" /></>,
  health: <path d="M8 4h8v4h4v8h-4v4H8v-4H4V8h4z" />,
  home: <><path d="m3 11 9-8 9 8M5 10v10h14V10" /><path d="M10 20v-6h4v6" /></>,
  book: <><path d="M12 7a6 6 0 0 0-4-2H3v14h5a5 5 0 0 1 4 2m0-14a6 6 0 0 1 4-2h5v14h-5a5 5 0 0 0-4 2V7" /></>,
  wallet: <><rect x="3" y="6" width="18" height="13" rx="2" /><path d="M3 8V6l14-3v3m4 7h-4" /></>,
  people: <><circle cx="9" cy="8" r="3" /><path d="M3 20v-2a6 6 0 0 1 12 0v2m1-15a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 4v2" /></>,
  layers: <><path d="m12 3 9 5-9 5-9-5Zm-9 9 9 5 9-5m-18 4 9 5 9-5" /></>,
  check: <path d="m5 12 4 4 10-10" />,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof paths;

export function Icon({ name }: { name: IconName }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{paths[name]}</svg>;
}

const categoryIcons: Record<string, IconName> = {
  Health: "health",
  Disability: "health",
  Housing: "home",
  Education: "book",
  "Income & savings": "wallet",
  Work: "wallet",
  Families: "people",
  Carers: "people",
  "Older adults": "people",
};

export function CategoryIcon({ category }: { category: string }) {
  return <span className="category-icon" data-category={category}><Icon name={categoryIcons[category] ?? "layers"} /></span>;
}
