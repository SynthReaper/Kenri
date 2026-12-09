export type RegionGroup =
  | "Africa"
  | "Americas"
  | "Asia"
  | "Europe"
  | "Oceania"
  | "Global"
  | "Other";

interface RegionDefinition {
  name: string;
  group: RegionGroup;
  aliases: string[];
}

const REGION_DEFINITIONS: RegionDefinition[] = [
  {
    name: "India",
    group: "Asia",
    aliases: ["IN", "IND", "Bharat", "Bhārat", "भारत", "Republic of India"],
  },
  {
    name: "United States",
    group: "Americas",
    aliases: ["US", "USA", "U.S.", "U.S.A.", "United States of America"],
  },
  {
    name: "Canada",
    group: "Americas",
    aliases: ["CA", "CAN"],
  },
  {
    name: "Brazil",
    group: "Americas",
    aliases: ["BR", "BRA", "Brasil"],
  },
  {
    name: "South Africa",
    group: "Africa",
    aliases: ["ZA", "ZAF", "RSA", "Republic of South Africa", "Suid-Afrika"],
  },
  {
    name: "Singapore",
    group: "Asia",
    aliases: ["SG", "SGP", "Singapura"],
  },
  {
    name: "Australia",
    group: "Oceania",
    aliases: ["AU", "AUS", "Commonwealth of Australia"],
  },
  {
    name: "United Kingdom",
    group: "Europe",
    aliases: ["GB", "GBR", "UK", "U.K.", "Great Britain", "Britain"],
  },
  {
    name: "European Union",
    group: "Europe",
    aliases: ["EU", "European Community"],
  },
];

const GROUP_ORDER: RegionGroup[] = [
  "Africa",
  "Americas",
  "Asia",
  "Europe",
  "Oceania",
  "Global",
  "Other",
];

export function normalizeRegionSearch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function definitionFor(region: string): RegionDefinition | undefined {
  const normalized = normalizeRegionSearch(region);

  if (!normalized) return undefined;


  return REGION_DEFINITIONS.find((definition) =>
    [definition.name, ...definition.aliases].some(
      (alias) => normalizeRegionSearch(alias) === normalized,
    ),
  );
}

export function matchesRegionSearch(region: string, query: string): boolean {
  const normalizedQuery = normalizeRegionSearch(query);
  if (!query.trim()) return true;
  if (!normalizedQuery) return false;

  const definition = definitionFor(region);
  if (!definition) {
    return normalizeRegionSearch(region).includes(normalizedQuery);
  }

  return [definition.name, ...definition.aliases].some((alias) => {
    const normalizedAlias = normalizeRegionSearch(alias);
    return (
      normalizedAlias === normalizedQuery ||
      normalizedAlias.includes(normalizedQuery)
    );
  });
}

export function groupRegions(
  regions: readonly string[],
): Array<{ group: RegionGroup; regions: string[] }> {
  const grouped = new Map<RegionGroup, string[]>();

  for (const region of [...new Set(regions)].sort((a, b) =>
    a.localeCompare(b),
  )) {
    const definition = definitionFor(region);
    const group =
      region.trim().toLowerCase() === "global"
        ? "Global"
        : definition?.group ?? "Other";

    const entries = grouped.get(group) ?? [];
    entries.push(region);
    grouped.set(group, entries);
  }

  return GROUP_ORDER
    .filter((group) => grouped.has(group))
    .map((group) => ({
      group,
      regions: grouped.get(group)!,
    }));
}