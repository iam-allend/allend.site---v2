// Packs the /portfolio grid into rows so web cards and design tiles share rows without gaps.
// A web card takes the nearest unused design beside it; designs otherwise run three across;
// web cards with no design left pair up two across. Order is kept apart from those pulls.

export type RowKind = 'wd' | 'ww' | 'ddd';
export type Row<W, D> = { kind: RowKind; key: string; web: W[]; designs: D[] };

export type Cell<W, D> = { wide: true; key: string; item: W } | { wide: false; key: string; item: D };

export function packRows<W, D>(cells: Cell<W, D>[]): Row<W, D>[] {
  const used = new Array<boolean>(cells.length).fill(false);
  const take = (from: number, wide: boolean) => {
    for (let j = from; j < cells.length; j++) {
      if (!used[j] && cells[j].wide === wide) {
        used[j] = true;
        return cells[j];
      }
    }
    return null;
  };

  const rows: Row<W, D>[] = [];
  for (let i = 0; i < cells.length; i++) {
    if (used[i]) continue;
    used[i] = true;
    const cell = cells[i];
    if (cell.wide) {
      const design = take(i + 1, false);
      if (design) {
        rows.push({ kind: 'wd', key: cell.key, web: [cell.item], designs: [design.item as D] });
        continue;
      }
      const other = take(i + 1, true);
      rows.push({ kind: 'ww', key: cell.key, web: other ? [cell.item, other.item as W] : [cell.item], designs: [] });
    } else {
      const designs = [cell.item];
      for (let n = 0; n < 2; n++) {
        const more = take(i + 1, false);
        if (!more) break;
        designs.push(more.item as D);
      }
      rows.push({ kind: 'ddd', key: cell.key, web: [], designs });
    }
  }
  return rows;
}
