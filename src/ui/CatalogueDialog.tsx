import { useEffect, useMemo, useRef, useState } from 'react';
import { distinct, repeated, type Stored } from '../products/catalogue';
import { groupOf, partName, PRODUCT_GROUPS } from '../products/registry';
import type { ProductDb } from '../products/types';
import { useApp } from './context';

const MB = (n: number, lang: string) => `${(n / 1e6).toLocaleString(lang, { maximumFractionDigits: 1 })} MB`;

/** Main database: product groups the project loads, and the kit databases behind them. */
export function CatalogueDialog({ dbs, parts, inUse, setGroups, single, kept, busy, unpacking, add, remove, save, back, onClose }: {
  dbs: Stored[]; /** VDI 3805 parts this project loads. */ parts: ReadonlySet<number>; /** Parts of its assigned products, separated by commas. */ inUse: string;
  setGroups: (ids: string[]) => void;
  /** Database that was opened on its own and hides the main database. */ single: ProductDb | null;
  /** false: this browser stores nothing, so the main database is gone when the window closes. */ kept: boolean;
  /** Text while files are read. */ busy: string; unpacking: boolean;
  add: (f: File[]) => void; remove: (file: string) => void; save: (list: Stored[]) => void; back: () => void; onClose: () => void;
}) {
  const { lang, t } = useApp();
  const input = useRef<HTMLInputElement>(null);
  const [sure, setSure] = useState('');
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; addEventListener('keydown', h); return () => removeEventListener('keydown', h); }, [onClose]);
  const n = (x: number) => x.toLocaleString(lang);
  const all = useMemo(() => distinct(dbs), [dbs]);
  const twice = useMemo(() => repeated(dbs), [dbs]);
  const rows = useMemo(() => [...PRODUCT_GROUPS, { id: 'other', no: 0, de: 'Weitere', en: 'Other' }].map((g) => {
    const held = all.filter((h) => groupOf(h.part) === g.id);
    return { ...g, parts: [...new Set(held.map((h) => h.part))].sort((a, b) => a - b), catalogues: held.length, makers: new Set(held.map((h) => h.maker)).size, variants: held.reduce((a, h) => a + h.n, 0) };
  }).filter((g) => g.variants), [all]);
  const used = new Set(inUse.split(',').filter(Boolean).map((x) => groupOf(Number(x))));
  const on = rows.filter((g) => g.parts.some((x) => parts.has(x)));
  const ids = on.map((g) => g.id);
  const some = dbs.filter((d) => d.catalogues.some((h) => parts.has(h.part)));
  const sum = (l: { variants: number }[]) => l.reduce((a, g) => a + g.variants, 0);
  const name = (g: { de: string; en: string }) => t(g.de, g.en);
  return (
    <div className="modal" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="dialog backup" role="dialog" aria-modal aria-label={t('Hauptdatenbank', 'Main database')}>
        <header><h2>{t('Hauptdatenbank', 'Main database')}</h2><button autoFocus onClick={onClose}>{t('Schließen', 'Close')}</button></header>
        <div className="scroll">
          {single && <section><p>{t(`Zurzeit wird nur ${single.file} benutzt.`, `Only ${single.file} is in use at the moment.`)}</p>{dbs.length > 0 && <div className="addrow"><button onClick={back}>{t('Schließen und Hauptdatenbank nutzen', 'Close it and use the main database')}</button></div>}</section>}
          {rows.length > 0 && <section>
            <h3>{t('Produktgruppen in diesem Projekt', 'Product groups in this project')}</h3>
            <p className="muted">{t('Nur angehakte Gruppen werden geladen und durchsucht. Die Auswahl gehört zum Projekt. Gruppen mit zugeordneten Produkten bleiben eingeschaltet.', 'Only ticked groups are loaded and searched. The choice belongs to the project. Groups with assigned products stay on.')}</p>
            <div className="addrow">
              <button disabled={ids.length === rows.length} onClick={() => setGroups(rows.map((g) => g.id))}>{t('Alle', 'All')}</button>
              <button disabled={ids.every((x) => used.has(x))} onClick={() => setGroups([...used])}>{t('Nur verwendete', 'Only those in use')}</button>
              <span className="fname" role="status">{unpacking ? t('Wird geladen …', 'Loading …') : t(`${n(sum(on))} von ${n(sum(rows))} Varianten geladen`, `${n(sum(on))} of ${n(sum(rows))} variants loaded`)}</span>
            </div>
            <table className="blist groups"><thead><tr><th>{t('Produktgruppe', 'Product group')}</th><th>{t('VDI 3805 Blatt', 'VDI 3805 part')}</th><th className="n">{t('Hersteller', 'Manufacturers')}</th><th className="n">{t('Kataloge', 'Catalogues')}</th><th className="n">{t('Varianten', 'Variants')}</th></tr></thead>
              <tbody>{rows.map((g) => <tr key={g.id}>
                <td><label className="check"><input type="checkbox" checked={ids.includes(g.id)} disabled={used.has(g.id)} onChange={(e) => setGroups(e.target.checked ? [...ids, g.id] : ids.filter((x) => x !== g.id))} /> {name(g)}{used.has(g.id) && <span className="muted"> {t('(verwendet)', '(in use)')}</span>}</label></td>
                <td title={g.parts.map((x) => `${x} ${partName(x, lang)}`).join('\n')}>{g.parts.join(', ')}</td><td className="n">{n(g.makers)}</td><td className="n">{n(g.catalogues)}</td><td className="n">{n(g.variants)}</td></tr>)}</tbody></table>
          </section>}
          <section>
            <h3>{t('Kit-Datenbanken', 'Kit databases')}</h3>
            {!dbs.length && <p>{t('Noch leer. Mehrere Datenbanken des VDI DMS Kit oder eine Hauptdatenbank-Datei (.vedcat) hinzufügen.', 'Still empty. Add several databases of the VDI DMS Kit or a main database file (.vedcat).')}</p>}
            <p className="muted">{t('Eine Access-Datei fasst höchstens 2 GB, deshalb verteilt das Kit große Kataloge auf mehrere Datenbanken. Hier sind sie eine. Die Access-Dateien werden nur gelesen; nach einem neuen Import im Kit die Datenbank einfach noch einmal hinzufügen.', 'An Access file holds 2 GB at most, so the kit keeps large catalogues in several databases. Here they are one. The Access files are only read; after a new import in the kit simply add that database again.')}</p>
            <div className="addrow">
              <button className={dbs.length ? '' : 'primary'} disabled={!!busy} onClick={() => input.current!.click()}>{t('Datenbanken hinzufügen', 'Add databases')}</button>
              <button disabled={!dbs.length || !!busy} onClick={() => save(dbs)}>{t('Alles als Datei speichern', 'Save everything as a file')}</button>
              {some.length > 0 && some.length < dbs.length && <button disabled={!!busy} onClick={() => save(some)}>{t('Nur Projektgruppen speichern', 'Save only the project groups')} ({MB(some.reduce((a, d) => a + d.part.length, 0), lang)})</button>}
            </div>
            {busy && <p role="status">{busy}</p>}
            {!kept && dbs.length > 0 && <p className="bad">{t('Dieser Browser speichert sie nicht. Vor dem Schließen als Datei speichern.', 'This browser does not keep it. Save it as a file before closing.')}</p>}
            {dbs.length > 0 && <table className="blist"><thead><tr><th>{t('Datenbank', 'Database')}</th><th className="n">{t('Kataloge', 'Catalogues')}</th><th className="n">{t('Varianten', 'Variants')}</th><th className="n">{t('Größe hier', 'Size here')}</th><th /></tr></thead>
              <tbody>{dbs.map((d) => <tr key={d.file}><td>{d.file}</td><td className="n">{n(d.catalogues.length)}</td><td className="n">{n(d.catalogues.reduce((a, h) => a + h.n, 0))}</td><td className="n">{MB(d.part.length, lang)}</td>
                <td>{sure === d.file ? <><button onClick={() => { setSure(''); remove(d.file); }}>{t('Ja, herausnehmen', 'Yes, take out')}</button> <button onClick={() => setSure('')}>{t('Nein', 'No')}</button></> : <button disabled={!!busy} onClick={() => setSure(d.file)}>{t('Herausnehmen', 'Take out')}</button>}</td></tr>)}</tbody></table>}
            {twice.length > 0 && <details><summary>{t(`${n(twice.length)} Kataloge sind in mehreren Datenbanken und zählen nur einmal`, `${n(twice.length)} catalogues are in several databases and count only once`)}</summary><ul className="plain">{twice.map((f) => <li key={f}>{f}</li>)}</ul></details>}
          </section>
        </div>
        <input ref={input} type="file" hidden multiple accept=".accdb,.mdb,.vedcat" onChange={(e) => { const f = [...e.target.files ?? []]; e.target.value = ''; if (f.length) add(f); }} />
      </div>
    </div>
  );
}
