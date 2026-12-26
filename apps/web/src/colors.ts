// A source or country keeps its colour for as long as the page is open, whatever a filter does to its rank.
const taken: Record<string, Map<string, number>> = {
  source: new Map([["Google", 1], ["GitHub", 2], ["LinkedIn", 3], ["Reddit", 4], ["Hacker News", 5]]),
  country: new Map(),
};

/** The colour slot for each key: 1 to 5, with no two keys in `keys` sharing one. */
export function slots(kind: "source" | "country", keys: string[]): number[] {
  const memory = taken[kind]!;
  const used = new Set<number>();
  return keys.map((key) => {
    let slot = memory.get(key);
    if (!slot || used.has(slot)) slot = [1, 2, 3, 4, 5].find((n) => !used.has(n)) ?? 0;
    used.add(slot);
    memory.set(key, slot);
    return slot;
  });
}
