import { optionsFor } from '../products/choice';
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { assignProduct, INSERTABLE, replaceFree } from '../core/edit';
import { fullName, type Kind, type Mount } from '../core/model';
import { fmt, KIND, nameOf } from '../i18n';
import { matches, NO_FILTER, sizes, type Filter } from '../products/filter';
import { sameMaker } from '../products/changes';
import { snapshotOf } from '../products/kit';
import { valuesOf } from '../products/nominal';
import { partName, usualMount } from '../products/registry';
import type { DbProduct } from '../products/types';
import { useApp } from './context';
import { Dialog } from './Dialog';
import { DetailSwitch } from './DetailSwitch';
import { Pick, Row } from './fields';
import { ProductData } from './ProductData';
import { ProductCanvas } from './ProductView';
import { placementBox } from './solids';

const LIMIT = 200;
/** Parts whose products sit in a pipe, and parts that can be the generator of the plant. */
const INLINE = [2, 4, 17];
const GENERATOR = [3, 22];

const ANY = '*';
const idOf = (p: DbProduct) => `${p.src}-${p.source.productId}-${p.source.variant}-${p.key}`;

/** Nominal sizes and pressures; several where a product has several connections. */
export function Sizes({ p }: { p: DbProduct }) {
  const { t } = useApp();
  return <>{([['dn', 'DN'], ['pn', 'PN']] as const).map(([key, label]) => { const l = valuesOf(p, key); return l.length > 0 && <i key={key} title={key === 'dn' && p.more?.drawn ? t('Gezeichnete Anschlüsse des Herstellers', 'Connections as drawn by the manufacturer') : undefined}>{label} {l.slice(0, 5).join(' / ')}{l.length > 5 && ' …'}</i>; })}</>;
}

/** Product browser by VDI 3805 part: manufacturer and range, variant, picture, then placing. */
export function InsertDialog({ part, setPart, targets, onClose }: { part: number; setPart: (p: number) => void; /** Objects that get another product; empty to insert a new one. */ targets: string[]; onClose: () => void }) {
  const { products: db, choice, lang, t, place, change, project, select, sol } = useApp();
  const k = lang === 'de' ? 0 : 1;
  // A replacement starts at the range of the present product.
  const old = project.design.free?.find((x) => x.id === targets[0])?.product ?? project.design.overrides[targets[0] ?? '']?.product;
  const [maker, setMaker] = useState(old?.manufacturer ?? (choice.maker || (targets.length ? ANY : '')));
  const [file, setFile] = useState(old ? '' : choice.file);
  const [series, setSeries] = useState(old?.series ?? '');
  const [filter, setFilterState] = useState<Filter>(NO_FILTER);
  const setFilter = (p: Partial<Filter>) => setFilterState((f) => ({ ...f, ...p }));
  const [picked, setPicked] = useState<DbProduct | null>(null);
  const [as, setAs] = useState('');
  const [wish, setWish] = useState('');
  const [hold, setHold] = useState<Mount | null>(null);
  // The window stays open beside the project, so it can be given other objects.
  const aim = targets.join();
  const last = useRef(aim);
  useEffect(() => {
    if (last.current === aim) return;
    last.current = aim;
    setMaker(old?.manufacturer ?? (targets.length ? ANY : choice.maker)); setFile(''); setSeries(old?.series ?? ''); setFilterState(NO_FILTER); setPicked(null); setWish(''); setAs('');
  }, [aim]);
  const mount = hold ?? usualMount(part);
  const q = useDeferredValue(filter);
  const parts = useMemo(() => [...new Set(db!.products.map((p) => p.part))].sort((a, b) => a - b), [db]);
  const { design } = project;
  const swap = targets.length > 0;
  const free = swap ? design.free?.find((x) => x.id === targets[0]) : undefined;
  const kind = swap && !free ? sol.net.components.get(targets[0]!)?.kind : undefined;
  const whole = useMemo(() => db!.products.filter((p) => p.part === part), [db, part]);
  /** Only products whose texts name the kind of the component. Not possible where none do. */
  const known = useMemo(() => !!kind && whole.some((p) => p.kinds.includes(kind)), [whole, kind]);
  const [strict, setStrict] = useState(true);
  const all = useMemo(() => (known && strict ? whole.filter((p) => p.kinds.includes(kind!)) : whole), [whole, known, strict, kind]);
  const makers = useMemo(() => [...new Set(all.map((p) => p.manufacturer))].sort((a, b) => a.localeCompare(b)), [all]);
  /** '' = all manufacturers. */
  const now = maker === ANY ? '' : makers.includes(maker) ? maker : makers.find((m) => sameMaker(m, maker)) ?? makers[0] ?? '';
  const files = useMemo(() => optionsFor(all, { maker: now, file: '', part }).files, [all, now, part]);
  const from = files.some(([f]) => f === file) ? file : '';
  const base = useMemo(() => all.filter((p) => (!now || p.manufacturer === now) && (!from || p.source.file === from)), [all, now, from]);
  const found = useMemo(() => matches(base, q), [base, q]);
  const [dns, pns] = useMemo(() => [sizes(base, q, 'dn'), sizes(base, q, 'pn')], [base, q]);
  const pipe = kind && targets[0] ? sol.sizes.comps.get(targets[0]) : undefined;
  /** Places outside this selection that have what was searched for. */
  const elsewhere = useMemo(() => {
    const m = new Map<string, { part: number; maker: string; n: number }>();
    // The article number is searched in every part, the other words only at the other manufacturers of this part.
    const words = !found.length && (q.text.trim().length > 1 || q.dn || q.pn) ? matches(whole, q) : [];
    if (!found.length) for (const p of words.length ? words : q.article.trim().length > 2 ? matches(db!.products, { ...NO_FILTER, article: q.article }) : []) { const key = `${p.part} ${p.manufacturer}`; const x = m.get(key); if (x) x.n++; else m.set(key, { part: p.part, maker: p.manufacturer, n: 1 }); }
    return [...m.values()].slice(0, 12);
  }, [db, whole, q, found]);
  const ranges = useMemo(() => { const m = new Map<string, number>(); for (const p of found) m.set(p.series, (m.get(p.series) ?? 0) + 1); return [...m]; }, [found]);
  const list = series && ranges.some(([s]) => s === series) ? found.filter((p) => p.series === series) : found;
  const variant = picked && list.includes(picked) ? picked : list[0] ?? null;
  // A radiator keeps the length it was drawn with, or the nearest one of the range.
  const drawnLength = kind === 'consumer' ? design.circuits.flatMap((c) => c.consumers.map((u) => ({ id: `${c.id}.${u.id}`, u }))).find((x) => x.id === targets[0])?.u.place?.size[0] : free?.product.part === 6 ? free.product.props.length?.value : undefined;
  const nearest = (l: number[], to: number | undefined) => (to ? l.reduce((a, x) => (Math.abs(x - to) < Math.abs(a - to) ? x : a), l[0]!) : l[0]);
  const length = variant?.lengths.includes(Number(wish)) ? Number(wish) : variant?.lengths.length ? nearest(variant.lengths, drawnLength) : undefined;
  const product = useMemo(() => variant && snapshotOf(variant, db!, length), [variant, db, length]);
  const space = useMemo(() => product && placementBox(product), [product]);
  const drawn = [product?.shape?.coarse, product?.shape?.fine].some((l) => l?.solids.length) && space?.basis !== 'dimensions';
  useEffect(() => { setHold(null); }, [part]);
  useEffect(() => { setAs(''); }, [variant?.series, part]);

  const own = variant?.kinds[0];
  const uses: [string, string][] = [
    ...(GENERATOR.includes(part) ? [['generator', t('Als Wärmeerzeuger der Anlage', 'As the generator of the plant')] as [string, string]] : []),
    ...(INLINE.includes(part) ? INSERTABLE.map((x) => [x, `${t('In Leitung', 'In a pipe')}: ${KIND[x][k]}${x === own ? t(' (laut Hersteller)', ' (per manufacturer)') : ''}`] as [string, string]) : []),
    ['room', t('Frei im Raum, ohne Rohranschluss', 'Free in the room, without pipe connection')],
  ];
  const replace = () => {
    if (!product || !space) return;
    change(targets.reduce((d, id) => (d.free?.some((x) => x.id === id) ? replaceFree(d, id, product, space) : assignProduct(d, id, product)), design));
    onClose();
  };
  const use = as || (own && uses.some(([x]) => x === own) ? own : 'room');
  const insert = () => {
    if (swap) { replace(); return; }
    if (!product || !space) return;
    if (use === 'generator') { change(assignProduct(project.design, 'gen', product)); select('gen'); }
    else if (use === 'room') {
      const top = Math.max(0, project.design.room.height - (space.box.max[2] - space.box.min[2]) / 1000);
      place({ mode: 'room', product, ...space, turns: 0, mount, z: mount === 'floor' ? 0 : mount === 'ceiling' ? top : Math.min(top, part === 6 ? 0.1 : 1.2) });
    }
    else place({ mode: 'pipe', kind: use as Kind, product });
    onClose();
  };
  const named = targets.length > 1 ? t(`${targets.length} Objekte`, `${targets.length} objects`) : swap ? (free ? fullName(free.product) : nameOf(sol, targets[0]!, lang)) : '';
  const title = !swap ? t('Produkt einfügen', 'Insert product') : old ? `${t('Produkt tauschen', 'Replace product')}: ${named}` : `${t('Produkt zuordnen', 'Assign product')}: ${named}`;
  return (
    <Dialog id="insert" title={title} cls="insert" free onClose={onClose} header={<>
          <select aria-label={t('Blatt', 'Part')} value={part} onChange={(e) => { setPart(Number(e.target.value)); setSeries(''); }}>{parts.map((p) => <option key={p} value={p}>{t('Blatt', 'Part')} {p}: {partName(p, lang)}</option>)}</select>
          <select aria-label={t('Hersteller', 'Manufacturer')} value={now || ANY} onChange={(e) => { setMaker(e.target.value); setSeries(''); }}>{makers.length > 1 && <option value={ANY}>{t('Alle Hersteller', 'All manufacturers')}</option>}{makers.map((m) => <option key={m}>{m}</option>)}</select>
          {files.length > 1 && <select aria-label={t('Katalog', 'Catalogue')} value={from} onChange={(e) => { setFile(e.target.value); setSeries(''); }}><option value="">{t('Alle Kataloge', 'All catalogues')}</option>{files.map(([f]) => <option key={f}>{f}</option>)}</select>}
          <input className="search" type="search" data-first value={filter.text} onChange={(e) => setFilter({ text: e.target.value })} placeholder={t('Produkt, Baureihe, EAN', 'Product, range, EAN')} aria-label={t('Suche', 'Search')} />
        </>}>
        <div className="ifilter" role="search" aria-label={t('Filter', 'Filter')}>
          <label>{t('Artikelnummer', 'Article number')} <input className="search" type="search" aria-label={t('Artikelnummer', 'Article number')} value={filter.article} onChange={(e) => setFilter({ article: e.target.value })} placeholder={t('auch nur ein Teil', 'a part is enough')} /></label>
          {([['dn', 'DN', dns], ['pn', 'PN', pns]] as const).map(([key, label, o]) => <label key={key}>{label} <select aria-label={label} value={filter[key]} disabled={!o.values.length} title={o.values.length ? undefined : t(`Keine ${label}-Angaben in diesen Daten`, `No ${label} values in these data`)} onChange={(e) => setFilter({ [key]: e.target.value })}><option value="">{t('Alle', 'All')}</option>{o.values.map(([v, n]) => <option key={v} value={v}>{label} {fmt(lang, v, Number.isInteger(v) ? 0 : 1)} ({n.toLocaleString(lang)}){key === 'dn' && v === pipe ? t(', wie die Leitung', ', like the pipe') : ''}</option>)}</select></label>)}
          {known && <label className="check"><input type="checkbox" checked={strict} onChange={(e) => setStrict(e.target.checked)} /> {t('Nur', 'Only')} {KIND[kind!][k]}</label>}
          <button disabled={!Object.values(filter).some(Boolean)} onClick={() => setFilterState(NO_FILTER)}>{t('Filter aufheben', 'Clear filters')}</button>
          <span className="muted">{([['DN', filter.dn, dns], ['PN', filter.pn, pns]] as const).filter(([, v, o]) => v && o.without).map(([label, , o]) => t(`${o.without.toLocaleString(lang)} ohne ${label}-Angabe ausgeblendet`, `${o.without.toLocaleString(lang)} without a ${label} value hidden`)).join(', ')}</span>
        </div>
        <div className="ibody">
          <ul className="tree scroll" aria-label={t('Baureihen', 'Ranges')}>
            <li><button className={list === found ? 'on' : ''} onClick={() => setSeries('')}><b>{t('Alle Baureihen', 'All ranges')}</b><span>{found.length.toLocaleString(lang)} {t('Varianten', 'variants')}</span></button></li>
            {ranges.map(([s, n]) => <li key={s}><button className={list !== found && s === series ? 'on' : ''} onClick={() => setSeries(s)}><b>{s || '–'}</b><span>{n.toLocaleString(lang)}</span></button></li>)}
          </ul>
          <ul className="tree scroll" aria-label={t('Varianten', 'Variants')}>
            {list.slice(0, LIMIT).map((p) => <li key={idOf(p)}><button className={p === variant ? 'on' : ''} aria-pressed={p === variant} onClick={() => setPicked(p)} onDoubleClick={insert}><b>{p.name}</b>
              <span className="chips">{!now && <i>{p.manufacturer}</i>}{p.articleNo && <i>{p.articleNo}</i>}{p.part === 6 && <i>{p.type}</i>}{p.part === 6 && p.props.height && p.props.width && <i>{t('H', 'H')} {p.props.height.value} × {t('T', 'D')} {p.props.width.value} mm</i>}<Sizes p={p} />{p.props.kvs && <i>kvs {fmt(lang, p.props.kvs.value, 2)}</i>}{!p.lengths.length && p.levels.coarse && <i className="lod">{t('Grob', 'Coarse')}</i>}{!p.lengths.length && p.levels.fine && <i className="lod">{t('Fein', 'Fine')}</i>}</span></button></li>)}
            {list.length > LIMIT && <li className="empty">{t(`Die ersten ${LIMIT} von ${list.length.toLocaleString(lang)}. Suche eingrenzen.`, `First ${LIMIT} of ${list.length.toLocaleString(lang)}. Narrow the search.`)}</li>}
            {!list.length && <li className="empty">{t('Keine Treffer', 'No results')}</li>}
            {elsewhere.map((x) => <li key={`${x.part} ${x.maker}`}><button onClick={() => { setPart(x.part); setMaker(x.maker); setFile(''); setSeries(''); if (x.part !== part) setFilterState({ ...NO_FILTER, article: filter.article }); }}><b>{t('Gefunden bei', 'Found at')} {x.maker}</b><span>{t('Blatt', 'Part')} {x.part}: {partName(x.part, lang)}, {x.n} {t('Varianten', 'variants')}</span></button></li>)}
          </ul>
          <div className="iview">
            {product && drawn ? <><ProductCanvas product={product} /><DetailSwitch shape={product.shape} /></> : <p className="empty">{space?.basis === 'dimensions' ? t('Die genaue Form gibt der Hersteller nur als Formel an. Eingefügt wird ein Hüllkörper mit den richtigen Maßen.', 'The manufacturer gives the exact shape only as formulas. A box with the correct dimensions is inserted.')
              : product && t('Keine zeichenbare Geometrie für diese Variante. Frei im Raum steht dafür ein Platzhalter von 200 mm.', 'No drawable geometry for this variant. Free in the room, a 200 mm placeholder stands for it.')}</p>}
            {variant && product && <section>
              <h3>{fullName(product)}</h3>
              <Row label={t('Artikelnummer', 'Article number')}>{variant.articleNo || '–'}</Row>
              {space && space.basis !== 'placeholder' && <Row label={t('Hüllmaß', 'Envelope')}>{space.box.max.map((v, i) => fmt(lang, v - space.box.min[i]!, 0)).join(' × ')} mm</Row>}
              {variant.lengths.length > 0 && <Pick label={t('Baulänge', 'Length')} value={String(length)} options={variant.lengths.map((x) => [String(x), `${x} mm`] as const)} onChange={setWish} />}
              <Row label={t('Quelle', 'Source')}>{variant.source.file}, {variant.source.dataDate}</Row>
              {swap && old && <Row label={t('Bisher', 'Until now')}>{fullName(old)}</Row>}
              {!swap && <Pick label={t('Einbauen als', 'Insert as')} value={use} options={uses} onChange={setAs} />}
              {!swap && use === 'room' && <Pick label={t('Befestigung', 'Mounting')} value={mount} options={[['floor', t('Auf dem Boden', 'On the floor')], ['wall', t('An der Wand', 'On the wall')], ['ceiling', t('An der Decke', 'On the ceiling')]]} onChange={(v) => setHold(v as Mount)} />}
              {swap && <p className="muted">{t('Platz und alle übrigen Einstellungen bleiben. Rückgängig mit Strg+Z.', 'The place and all other settings stay. Undo with Ctrl+Z.')}</p>}
              {!swap && use === 'room' && <p className="muted">{t('Steht in 3D, Aufstellplan, Stückliste, IFC und Kollisionsprüfung, aber nicht in der Berechnung.', 'Appears in 3D, plan, bill of materials, IFC and clash check, but not in the calculation.')}</p>}
              <button className="primary" onClick={insert}>{!swap ? t('Einfügen', 'Insert') : old ? t('Tauschen', 'Replace') : t('Zuordnen', 'Assign')}</button>
            </section>}
            {product && <ProductData key={product.key} product={product} />}
          </div>
        </div>
    </Dialog>
  );
}
