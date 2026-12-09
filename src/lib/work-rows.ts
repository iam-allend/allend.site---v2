// Splits the /portfolio list into rows that each hold one kind, in sort order: whatever comes
// next decides the row. A web row takes the next two web cards; a design row takes the next
// three designs, reaching past web cards in between so the row is full. The skipped cards
// start the following rows, so web and design rows alternate instead of forming two blocks.

export const ROW_SIZE = { web: 2, design: 3 } as const;

export type WorkItem<W, D> = { kind: 'web'; key: string; item: W } | { kind: 'design'; key: string; item: D };
export type WorkRow<W, D> = { kind: 'web'; key: string; items: W[] } | { kind: 'design'; key: string; items: D[] };

export function workRows<W, D>(list: WorkItem<W, D>[]): WorkRow<W, D>[] {
  const used = new Array<boolean>(list.length).fill(false);
  const rows: WorkRow<W, D>[] = [];

  for (let i = 0; i < list.length; i++) {
    if (used[i]) continue;
    const kind = list[i].kind;
    const picked: number[] = [];
    for (let j = i; j < list.length && picked.length < ROW_SIZE[kind]; j++) {
      if (!used[j] && list[j].kind === kind) {
        used[j] = true;
        picked.push(j);
      }
    }
    const items = picked.map((j) => list[j].item);
    rows.push(kind === 'web'
      ? { kind, key: list[i].key, items: items as W[] }
      : { kind, key: list[i].key, items: items as D[] });
  }
  return rows;
}
