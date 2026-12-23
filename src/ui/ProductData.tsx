import { useMemo, useState, type ReactNode } from 'react';
import type { DataField, DataGroup, ProductSnapshot } from '../core/model';
import { snapshotOf } from '../products/kit';
import { useApp } from './context';
import { Row } from './fields';

const UNNAMED = /^Feld \d+/;
/** Decimal comma for plain numbers; all other texts stay as the manufacturer wrote them. */
const show = (v: string, lang: string) => (lang === 'de' && /^-?\d+\.\d+$/.test(v) ? v.replace('.', ',') : v);

/** Unit after a value, kept on its line. The kit writes some as a power of ten, e.g. "10⁵ Pa". */
const unit = (u?: string) => (u ? `\u00a0${/^10[⁰-⁹²³]/.test(u) ? '× ' : ''}${u}` : '');

/** Foldable section of a panel. This computer remembers whether it is open. */
const opened = new Map<string, boolean>();
try { for (const [k, v] of Object.entries(JSON.parse(localStorage.getItem('ved-folds') ?? '{}') as Record<string, boolean>)) opened.set(k, v); } catch { /* storage is blocked or damaged */ }
export function Fold({ id, title, note, open = false, children }: { id: string; title: string; note?: string; open?: boolean; children: ReactNode }) {
  const [on, setOn] = useState(opened.get(id) ?? open);
  const flip = () => { opened.set(id, !on); setOn(!on); try { localStorage.setItem('ved-folds', JSON.stringify(Object.fromEntries(opened))); } catch { /* storage is blocked */ } };
  return (
    <section className="fold" data-id={id}>
      <h3><button aria-expanded={on} onClick={flip}><span>{title}</span>{note && <i>{note}</i>}</button></h3>
      {on && children}
    </section>
  );
}

function Group({ group: g, columns }: { group: DataGroup; columns: number[] }) {
  const { lang, t } = useApp();
  const name = (f: DataField) => (lang === 'en' && f.en) || f.de.replace(UNNAMED, (x) => (lang === 'en' ? x.replace('Feld', 'Field') : x));
  const value = (f: DataField, v: string) => (f.yesNo && /^[01]$/.test(v) ? (v === '1' ? t('ja', 'yes') : t('nein', 'no')) : show(v, lang));
  if (g.rows.length === 1) return <>{columns.map((i) => g.rows[0]![i] && <Row key={i} label={name(g.fields[i]!)}>{value(g.fields[i]!, g.rows[0]![i]!)}{unit(g.fields[i]!.unit)}</Row>)}</>;
  // A column that never changes is stated once above the table.
  const fixed = columns.filter((i) => g.rows.every((r) => r[i] === g.rows[0]![i]));
  const moving = columns.filter((i) => !fixed.includes(i));
  return (
    <>
      {fixed.map((i) => <Row key={i} label={name(g.fields[i]!)}>{value(g.fields[i]!, g.rows[0]![i]!)}{unit(g.fields[i]!.unit)}</Row>)}
      {moving.length > 0 && <div className="dtable" tabIndex={0}><table>
        <thead><tr>{moving.map((i) => <th key={i}>{name(g.fields[i]!)}{g.fields[i]!.unit && <small> {g.fields[i]!.unit}</small>}</th>)}</tr></thead>
        <tbody>{g.rows.map((r, k) => <tr key={k}>{moving.map((i) => <td key={i}>{value(g.fields[i]!, r[i]!)}</td>)}</tr>)}</tbody>
      </table></div>}
      {g.more && <p className="muted">{t(`${g.more} weitere Zeilen stehen im VDI DMS Kit.`, `${g.more} more rows are in the VDI DMS Kit.`)}</p>}
    </>
  );
}

/** All technical data the kit has for a product, as separate foldable sections. */
export function ProductData({ product: saved }: { product: ProductSnapshot }) {
  const { products, lang, t } = useApp();
  // Projects saved before version 0.3.2 hold no data; they are looked up while the same database is open.
  const p = useMemo(() => {
    if (saved.data || !products) return saved;
    const live = products.products.find((x) => x.source.productId === saved.source.productId && x.source.variant === saved.source.variant && x.source.file === saved.source.file && x.key === saved.key);
    return live ? { ...saved, ...(({ data, design, ean }) => ({ data, design, ean }))(snapshotOf(live, products)) } : saved;
  }, [saved, products]);
  if (!p.data) return <section><p className="muted">{t('Für weitere technische Daten die Produktdatenbank öffnen.', 'Open the product database to see more technical data.')}</p></section>;
  // Values with a row of their own in the product section are not repeated.
  const taken = new Set(Object.values(p.props).map((x) => x.field));
  const split = (want: (f: DataField) => boolean) => p.data!.map((group) => ({ group, columns: group.fields.flatMap((f, i) => (want(f) && !(group.rows.length === 1 && taken.has(f.code)) ? [i] : [])) })).filter((x) => x.columns.length);
  const named = split((f) => !UNNAMED.test(f.de));
  const bare = split((f) => UNNAMED.test(f.de));
  const title = (g: DataGroup) => (g.title ? g.title.replace(/^Techn\. /, 'Technische ') : g.record === '700' ? t('Technische Grunddaten', 'Basic technical data') : g.record === '740' ? t('Normen und Zulassungen', 'Standards and approvals') : `${t('Satz', 'Record')} ${g.record}`);
  const rows = (g: DataGroup, n: number) => (g.rows.length > 1 ? `${g.rows.length + (g.more ?? 0)} ${t('Zeilen', 'rows')}` : `${n}`);
  const ports = p.shape?.ports ?? [];
  const axis = (d: readonly number[]) => { const i = d.findIndex((v) => Math.abs(v) > 0.99); return i < 0 ? d.map((v) => show(v.toFixed(2), lang)).join(' / ') : `${d[i]! > 0 ? '+' : '−'}${'xyz'[i]}`; };
  const mm = (v: number) => v.toLocaleString(lang, { maximumFractionDigits: 1 });
  return (
    <>
      {!!p.design?.length && <Fold id="design" title={t('Ausführung', 'Design')} note={`${p.design.length}`} open>
        {p.design.map((x) => <Row key={x.record} label={x.title && !/^(Produktvariante|Variantenart) /.test(x.title) ? x.title : `${t('Merkmal', 'Feature')} ${x.record}`}>{x.text}</Row>)}
      </Fold>}
      {named.map(({ group: g, columns }) => <Fold key={g.record} id={`n${g.record}`} title={title(g)} note={rows(g, columns.length)} open={g.record === '700'}><Group group={g} columns={columns} />{g.record === '700' && columns.some((i) => !g.fields[i]!.unit && !g.fields[i]!.yesNo && /^\d+$/.test(g.rows[0]![i]!)) && <p className="muted">{t('Zahlen ohne Einheit können Schlüssel nach VDI 3805 sein.', 'Numbers without a unit may be codes defined in VDI 3805.')}</p>}</Fold>)}
      {ports.length > 0 && <Fold id="ports" title={t('Anschlüsse', 'Connections')} note={`${ports.length}`}>
        <div className="dtable" tabIndex={0}><table>
          <thead><tr><th>{t('Nr.', 'No.')}</th><th>x <small>mm</small></th><th>y <small>mm</small></th><th>z <small>mm</small></th><th>{t('Richtung', 'Direction')}</th><th>{t('Fluss', 'Flow')}</th></tr></thead>
          <tbody>{ports.map((c, i) => <tr key={i}><td>{i + 1}</td>{c.o.map((v, k) => <td key={k}>{mm(v)}</td>)}<td>{axis(c.d)}</td><td>{{ in: t('Eintritt', 'inlet'), out: t('Austritt', 'outlet'), '': '–' }[c.flow]}</td></tr>)}</tbody>
        </table></div>
        <p className="muted">{t('Lage im Koordinatensystem des Herstellers.', 'Positions in the manufacturer’s coordinate system.')}</p>
      </Fold>}
      {bare.length > 0 && <Fold id="bare" title={t('Werte ohne Feldnamen', 'Values without field names')} note={`${bare.reduce((n, x) => n + x.columns.length, 0)}`}>
        <p className="muted">{t(`Das VDI DMS Kit kennt für diese Felder von Blatt ${p.part} keinen Namen. Die Werte sind unverändert; ihre Bedeutung steht in VDI 3805 Blatt ${p.part}.`, `The VDI DMS Kit has no names for these fields of part ${p.part}. The values are unchanged; VDI 3805 part ${p.part} explains them.`)}</p>
        {bare.map(({ group: g, columns }) => <div key={g.record}><h4>{t('Satz', 'Record')} {g.record}{g.title && `: ${g.title}`}</h4><Group group={g} columns={columns} /></div>)}
      </Fold>}
    </>
  );
}
