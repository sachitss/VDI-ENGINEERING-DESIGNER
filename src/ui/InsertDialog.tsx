import { optionsFor } from '../products/choice';
import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { assignProduct, INSERTABLE } from '../core/edit';
import { fullName, type Kind, type Mount } from '../core/model';
import { fmt, KIND } from '../i18n';
import { snapshotOf } from '../products/kit';
import { partName, usualMount } from '../products/registry';
import type { DbProduct } from '../products/types';
import { useApp } from './context';
import { DetailSwitch } from './DetailSwitch';
import { Pick, Row } from './fields';
import { ProductData } from './ProductData';
import { ProductCanvas } from './ProductView';
import { placementBox } from './solids';

const LIMIT = 200;
/** Parts whose products sit in a pipe, and parts that can be the generator of the plant. */
const INLINE = [2, 4, 17];
const GENERATOR = [3, 22];

const idOf = (p: DbProduct) => `${p.source.productId}-${p.source.variant}-${p.key}`;

/** Product browser by VDI 3805 part: manufacturer and range, variant, picture, then placing. */
export function InsertDialog({ part, setPart, onClose }: { part: number; setPart: (p: number) => void; onClose: () => void }) {
  const { products: db, choice, lang, t, place, change, project, select } = useApp();
  const k = lang === 'de' ? 0 : 1;
  const [maker, setMaker] = useState(choice.maker);
  const [file, setFile] = useState(choice.file);
  const [series, setSeries] = useState('');
  const [text, setText] = useState('');
  const [picked, setPicked] = useState<DbProduct | null>(null);
  const [as, setAs] = useState('');
  const [wish, setWish] = useState('');
  const [hold, setHold] = useState<Mount | null>(null);
  const mount = hold ?? usualMount(part);
  const q = useDeferredValue(text);
  const parts = useMemo(() => [...new Set(db!.products.map((p) => p.part))].sort((a, b) => a - b), [db]);
  const all = useMemo(() => db!.products.filter((p) => p.part === part), [db, part]);
  const makers = useMemo(() => [...new Set(all.map((p) => p.manufacturer))].sort((a, b) => a.localeCompare(b)), [all]);
  const now = makers.includes(maker) ? maker : makers[0] ?? '';
  const files = useMemo(() => optionsFor(all, { maker: now, file: '', part }).files, [all, now, part]);
  const from = files.some(([f]) => f === file) ? file : '';
  const found = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return all.filter((p) => p.manufacturer === now && (!from || p.source.file === from) && words.every((w) => p.haystack.includes(w)));
  }, [all, now, from, q]);
  const ranges = useMemo(() => { const m = new Map<string, number>(); for (const p of found) m.set(p.series, (m.get(p.series) ?? 0) + 1); return [...m]; }, [found]);
  const list = series && ranges.some(([s]) => s === series) ? found.filter((p) => p.series === series) : found;
  const variant = picked && list.includes(picked) ? picked : list[0] ?? null;
  const length = variant?.lengths.includes(Number(wish)) ? Number(wish) : variant?.lengths[0];
  const product = useMemo(() => variant && snapshotOf(variant, db!, length), [variant, db, length]);
  const space = useMemo(() => product && placementBox(product), [product]);
  const drawn = [product?.shape?.coarse, product?.shape?.fine].some((l) => l?.solids.length) && space?.basis !== 'dimensions';
  useEffect(() => { setHold(null); }, [part]);
  useEffect(() => { setAs(''); }, [variant?.series, part]);
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; addEventListener('keydown', h); return () => removeEventListener('keydown', h); }, [onClose]);

  const own = variant?.kinds[0];
  const uses: [string, string][] = [
    ...(GENERATOR.includes(part) ? [['generator', t('Als Wärmeerzeuger der Anlage', 'As the generator of the plant')] as [string, string]] : []),
    ...(INLINE.includes(part) ? INSERTABLE.map((x) => [x, `${t('In Leitung', 'In a pipe')}: ${KIND[x][k]}${x === own ? t(' (laut Hersteller)', ' (per manufacturer)') : ''}`] as [string, string]) : []),
    ['room', t('Frei im Raum, ohne Rohranschluss', 'Free in the room, without pipe connection')],
  ];
  const use = as || (own && uses.some(([x]) => x === own) ? own : 'room');
  const insert = () => {
    if (!product || !space) return;
    if (use === 'generator') { change(assignProduct(project.design, 'gen', product)); select('gen'); }
    else if (use === 'room') {
      const top = Math.max(0, project.design.room.height - (space.box.max[2] - space.box.min[2]) / 1000);
      place({ mode: 'room', product, ...space, turns: 0, mount, z: mount === 'floor' ? 0 : mount === 'ceiling' ? top : Math.min(top, part === 6 ? 0.1 : 1.2) });
    }
    else place({ mode: 'pipe', kind: use as Kind, product });
    onClose();
  };
  return (
    <div className="modal" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="dialog insert" role="dialog" aria-modal aria-label={t('Produkt einfügen', 'Insert product')}>
        <header><h2>{t('Produkt einfügen', 'Insert product')}</h2>
          <select aria-label={t('Blatt', 'Part')} value={part} onChange={(e) => { setPart(Number(e.target.value)); setSeries(''); }}>{parts.map((p) => <option key={p} value={p}>{t('Blatt', 'Part')} {p}: {partName(p, lang)}</option>)}</select>
          <select aria-label={t('Hersteller', 'Manufacturer')} value={now} onChange={(e) => { setMaker(e.target.value); setSeries(''); }}>{makers.map((m) => <option key={m}>{m}</option>)}</select>
          {files.length > 1 && <select aria-label={t('Katalog', 'Catalogue')} value={from} onChange={(e) => { setFile(e.target.value); setSeries(''); }}><option value="">{t('Alle Kataloge', 'All catalogues')}</option>{files.map(([f]) => <option key={f}>{f}</option>)}</select>}
          <input className="search" type="search" autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder={t('Produkt, Artikelnummer, EAN', 'Product, article number, EAN')} aria-label={t('Suche', 'Search')} />
          <button onClick={onClose}>{t('Schließen', 'Close')}</button></header>
        <div className="ibody">
          <ul className="tree scroll" aria-label={t('Baureihen', 'Ranges')}>
            <li><button className={list === found ? 'on' : ''} onClick={() => setSeries('')}><b>{t('Alle Baureihen', 'All ranges')}</b><span>{found.length.toLocaleString(lang)} {t('Varianten', 'variants')}</span></button></li>
            {ranges.map(([s, n]) => <li key={s}><button className={list !== found && s === series ? 'on' : ''} onClick={() => setSeries(s)}><b>{s || '–'}</b><span>{n.toLocaleString(lang)}</span></button></li>)}
          </ul>
          <ul className="tree scroll" aria-label={t('Varianten', 'Variants')}>
            {list.slice(0, LIMIT).map((p) => <li key={idOf(p)}><button className={p === variant ? 'on' : ''} aria-pressed={p === variant} onClick={() => setPicked(p)} onDoubleClick={insert}><b>{p.name}</b>
              <span className="chips">{p.articleNo && <i>{p.articleNo}</i>}{p.part === 6 && <i>{p.fields.find((f) => f.name === 'Typ')?.value}</i>}{p.part === 6 && p.props.height && p.props.width && <i>{t('H', 'H')} {p.props.height.value} × {t('T', 'D')} {p.props.width.value} mm</i>}{p.props.dn && <i>DN {p.props.dn.value}</i>}{p.props.kvs && <i>kvs {fmt(lang, p.props.kvs.value, 2)}</i>}{!p.lengths.length && p.levels.coarse && <i className="lod">{t('Grob', 'Coarse')}</i>}{!p.lengths.length && p.levels.fine && <i className="lod">{t('Fein', 'Fine')}</i>}</span></button></li>)}
            {list.length > LIMIT && <li className="empty">{t(`Die ersten ${LIMIT} von ${list.length.toLocaleString(lang)}. Suche eingrenzen.`, `First ${LIMIT} of ${list.length.toLocaleString(lang)}. Narrow the search.`)}</li>}
            {!list.length && <li className="empty">{t('Keine Treffer', 'No results')}</li>}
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
              <Pick label={t('Einbauen als', 'Insert as')} value={use} options={uses} onChange={setAs} />
              {use === 'room' && <Pick label={t('Befestigung', 'Mounting')} value={mount} options={[['floor', t('Auf dem Boden', 'On the floor')], ['wall', t('An der Wand', 'On the wall')], ['ceiling', t('An der Decke', 'On the ceiling')]]} onChange={(v) => setHold(v as Mount)} />}
              {use === 'room' && <p className="muted">{t('Steht in 3D, Aufstellplan, Stückliste, IFC und Kollisionsprüfung, aber nicht in der Berechnung.', 'Appears in 3D, plan, bill of materials, IFC and clash check, but not in the calculation.')}</p>}
              <button className="primary" onClick={insert}>{t('Einfügen', 'Insert')}</button>
            </section>}
            {product && <ProductData key={product.key} product={product} />}
          </div>
        </div>
      </div>
    </div>
  );
}
