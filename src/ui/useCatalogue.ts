import { useEffect, useMemo, useRef, useState } from 'react';
import { distinct, join, pieces, type Stored } from '../products/catalogue';
import { openKit } from '../products/open';
import { groupOf } from '../products/registry';
import type { ProductDb } from '../products/types';

/**
 * The main database as one project sees it: only databases with chosen product groups are unpacked, all
 * others stay compressed. `inUse` lists the parts of assigned products; their groups are always loaded.
 *
 * The unpacked databases sit in a ref on purpose. Closures of older renders would otherwise keep
 * databases in memory that the project has let go.
 */
export function useCatalogue(groups: string[] | undefined, inUse: string, name: string, failed: (e: unknown) => void) {
  const [dbs, setDbs] = useState<Stored[]>([]);
  const loaded = useRef(new Map<Stored, ProductDb>());
  const [version, setVersion] = useState(0);
  const [broken, setBroken] = useState(false);
  /** Parts of the main database with their number of variants. */
  const held = useMemo(() => { const m = new Map<number, number>(); for (const h of distinct(dbs)) m.set(h.part, (m.get(h.part) ?? 0) + h.n); return m; }, [dbs]);
  const key = useMemo(() => {
    const used = new Set(inUse.split(',').filter(Boolean).map((x) => groupOf(Number(x))));
    return [...held.keys()].filter((no) => !groups || groups.includes(groupOf(no)) || used.has(groupOf(no))).sort((a, b) => a - b).join();
  }, [held, groups, inUse]);
  /** Parts this project loads. */
  const active = useMemo(() => new Set(key.split(',').filter(Boolean).map(Number)), [key]);
  const need = useMemo(() => dbs.filter((d) => d.catalogues.some((h) => active.has(h.part))), [dbs, active]);
  const main = useMemo(() => {
    const d = join(need.flatMap((x) => loaded.current.get(x) ?? []), name, active);
    return d.products.length ? d : null;
  }, [need, active, version, name]);
  const unpacking = !broken && need.some((d) => !loaded.current.has(d));
  useEffect(() => {
    for (const d of [...loaded.current.keys()]) if (!need.includes(d)) loaded.current.delete(d);
    const missing = need.filter((d) => !loaded.current.has(d));
    setBroken(false);
    if (!missing.length) return;
    let stop = false;
    openKit({ file: new Blob(pieces(missing.map((d) => d.part))), name: '', mode: 'load' })
      .then((x) => { if (!stop) { missing.forEach((d, i) => loaded.current.set(d, x.dbs[i]!)); setVersion((n) => n + 1); } })
      .catch((e: unknown) => { if (!stop) { setBroken(true); failed(e); } });
    return () => { stop = true; };
  }, [need]);
  return { dbs, setDbs, held, active, main, unpacking };
}
