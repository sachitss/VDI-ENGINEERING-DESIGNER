import { useEffect, useRef, useState } from 'react';
import type { ProductDb } from '../products/types';
import { useApp } from './context';

const MB = (n: number, lang: string) => `${(n / 1e6).toLocaleString(lang, { maximumFractionDigits: 1 })} MB`;

/** Main database: which kit databases it holds, adding, taking out and saving as a file. */
export function CatalogueDialog({ dbs, main, twice, single, kept, busy, add, remove, save, back, onClose }: {
  dbs: ProductDb[]; main: ProductDb | null; /** Catalogues that several databases hold. */ twice: string[];
  /** Database that was opened on its own and hides the main database. */ single: ProductDb | null;
  /** false: this browser stores nothing, so the main database is gone when the window closes. */ kept: boolean;
  /** Text while files are read. */ busy: string;
  add: (f: File[]) => void; remove: (file: string) => void; save: () => void; back: () => void; onClose: () => void;
}) {
  const { lang, t } = useApp();
  const input = useRef<HTMLInputElement>(null);
  const [sure, setSure] = useState('');
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; addEventListener('keydown', h); return () => removeEventListener('keydown', h); }, [onClose]);
  const n = (x: number) => x.toLocaleString(lang);
  const makers = main ? new Set(main.products.map((p) => p.manufacturer)).size : 0;
  return (
    <div className="modal" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="dialog backup" role="dialog" aria-modal aria-label={t('Hauptdatenbank', 'Main database')}>
        <header><h2>{t('Hauptdatenbank', 'Main database')}</h2><button autoFocus onClick={onClose}>{t('Schließen', 'Close')}</button></header>
        <div className="scroll">
          <section>
            {main ? <p><b>{t(`${n(main.products.length)} Produktvarianten`, `${n(main.products.length)} product variants`)}</b>, {t(`${n(main.imports.length)} Kataloge, ${n(makers)} Hersteller, ${n(dbs.length)} Kit-Datenbanken`, `${n(main.imports.length)} catalogues, ${n(makers)} manufacturers, ${n(dbs.length)} kit databases`)}</p>
              : <p>{t('Noch leer. Mehrere Datenbanken des VDI DMS Kit oder eine Hauptdatenbank-Datei (.vedcat) hinzufügen.', 'Still empty. Add several databases of the VDI DMS Kit or a main database file (.vedcat).')}</p>}
            <p className="muted">{t('Eine Access-Datei fasst höchstens 2 GB, deshalb verteilt das Kit große Kataloge auf mehrere Datenbanken. Hier sind sie eine. Die Access-Dateien werden nur gelesen; nach einem neuen Import im Kit die Datenbank einfach noch einmal hinzufügen.', 'An Access file holds 2 GB at most, so the kit keeps large catalogues in several databases. Here they are one. The Access files are only read; after a new import in the kit simply add that database again.')}</p>
            <div className="addrow">
              <button className={main ? '' : 'primary'} disabled={!!busy} onClick={() => input.current!.click()}>{t('Datenbanken hinzufügen', 'Add databases')}</button>
              <button disabled={!main || !!busy} onClick={save}>{t('Als Datei speichern', 'Save as file')}</button>
              {single && main && <button onClick={back}>{t(`${single.file} schließen, Hauptdatenbank nutzen`, `Close ${single.file}, use the main database`)}</button>}
            </div>
            {busy && <p role="status">{busy}</p>}
            {!kept && main && <p className="bad">{t('Dieser Browser speichert sie nicht. Vor dem Schließen als Datei speichern.', 'This browser does not keep it. Save it as a file before closing.')}</p>}
          </section>
          {main && <section>
            <table className="blist"><thead><tr><th>{t('Datenbank', 'Database')}</th><th className="n">{t('Kataloge', 'Catalogues')}</th><th className="n">{t('Varianten', 'Variants')}</th><th className="n">{t('Größe hier', 'Size here')}</th><th /></tr></thead>
              <tbody>{dbs.map((d) => <tr key={d.file}><td>{d.file}</td><td className="n">{n(d.imports.length)}</td><td className="n">{n(d.products.length)}</td><td className="n">{MB(d.sources[0]!.part?.length ?? 0, lang)}</td>
                <td>{sure === d.file ? <><button onClick={() => { setSure(''); remove(d.file); }}>{t('Ja, herausnehmen', 'Yes, take out')}</button> <button onClick={() => setSure('')}>{t('Nein', 'No')}</button></> : <button disabled={!!busy} onClick={() => setSure(d.file)}>{t('Herausnehmen', 'Take out')}</button>}</td></tr>)}</tbody></table>
            {twice.length > 0 && <details><summary>{t(`${n(twice.length)} Kataloge sind in mehreren Datenbanken und zählen nur einmal`, `${n(twice.length)} catalogues are in several databases and count only once`)}</summary><ul className="plain">{twice.map((f) => <li key={f}>{f}</li>)}</ul></details>}
          </section>}
        </div>
        <input ref={input} type="file" hidden multiple accept=".accdb,.mdb,.vedcat" onChange={(e) => { const f = [...e.target.files ?? []]; e.target.value = ''; if (f.length) add(f); }} />
      </div>
    </div>
  );
}
