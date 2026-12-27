import type { Item } from "./types";

export type Block = { item: Item; top: number; bottom: number; column: number; columns: number };

/** Shortest height a block is drawn at, in minutes, so its title stays readable. */
const MIN_MINUTES = 28;

/** Places timed items side by side when they overlap. */
export function layoutDay(items: Item[]): Block[] {
  const blocks = items
    .flatMap((item) => {
      if (item.start === null || item.end === null) return [];
      const top = Math.min(item.start, 1440 - MIN_MINUTES);
      return [{ item, top, bottom: Math.max(item.end, top + MIN_MINUTES), column: 0, columns: 1 }];
    })
    .sort((a, b) => a.top - b.top || b.bottom - a.bottom);

  let cluster: Block[] = [];
  let clusterEnd = -1;
  const close = () => {
    const columns = Math.max(0, ...cluster.map((b) => b.column + 1));
    for (const b of cluster) b.columns = columns;
    cluster = [];
  };
  for (const block of blocks) {
    if (block.top >= clusterEnd) close();
    const taken = new Set(cluster.filter((b) => b.bottom > block.top).map((b) => b.column));
    while (taken.has(block.column)) block.column++;
    clusterEnd = cluster.length ? Math.max(clusterEnd, block.bottom) : block.bottom;
    cluster.push(block);
  }
  close();
  return blocks;
}
