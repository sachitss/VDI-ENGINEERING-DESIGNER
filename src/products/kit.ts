import type { ProductSnapshot, PropKey, ProductProp } from '../core/model';
import { kindsOf, num, RULES } from './map';
import { textsOf } from './catalogue';
import { complete } from './nominal';
import { boxOf, ENVELOPE_COLUMNS, levelsOf, MATERIAL_COLUMNS, OBJECT_COLUMNS, shapeOf, StoreBuilder } from './bodies';
import { choicesOf, FieldList, packData, pointersFor, tgaChoices } from './data';
import { KitError, type PackedGroup, type DbProduct, type KitField, type ProductDb } from './types';

/** The part of an Access reader this module needs; mdb-reader provides it in browser and Node. */
export interface AccessDb {
  getTableNames(o?: { linkedTables?: boolean }): string[];
  getTable(name: string): { rowCount: number; getColumnNames(): string[]; getData(o?: { columns?: string[]; rowOffset?: number; rowLimit?: number }): Record<string, unknown>[] };
}

const NEEDED = ['T_Hersteller', 'T_Import', 'T_Produkt', 'T_Variante', 'T_VDI_Daten'];
const str = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim());
const day = (v: unknown) => (v instanceof Date && !Number.isNaN(+v) ? v.toISOString().slice(0, 10) : '');
const stamp = (v: unknown) => (v instanceof Date && !Number.isNaN(+v) ? v.toISOString().slice(0, 19) : '');

type Row = Record<string, unknown>;
interface Rec { type: string; index: string; variant: number | null; fields: KitField[]; no: Map<number, KitField> }

/** Reads only the listed columns that exist; older kit versions lack some. */
function rows(db: AccessDb, table: string, columns: string[]): Row[] {
  const t = db.getTable(table);
  const have = new Set(t.getColumnNames());
  return t.getData({ columns: columns.filter((c) => have.has(c)) });
}

const CHUNK = 100_000;
/** Same as rows(), but hands over long tables in pieces so that they never sit in memory as a whole. */
function eachRow(db: AccessDb, table: string, columns: string[], use: (r: Row) => void, done?: () => void): void {
  const t = db.getTable(table);
  const have = new Set(t.getColumnNames());
  const wanted = columns.filter((c) => have.has(c));
  for (let at = 0; at < t.rowCount; at += CHUNK) { for (const r of t.getData({ columns: wanted, rowOffset: at, rowLimit: CHUNK })) use(r); done?.(); }
}

/** Rebuilds the VDI records of each product from the kit's one-row-per-field table. */
function records(data: Row[]): Map<number, Rec[]> {
  const byProduct = new Map<number, Row[]>();
  for (const r of data) {
    const p = r.Produkt_ID as number | null;
    if (!p) continue;
    const l = byProduct.get(p);
    if (l) l.push(r); else byProduct.set(p, [r]);
  }
  const out = new Map<number, Rec[]>();
  for (const [p, l] of byProduct) {
    // Same order as the kit itself: Satz_Pos if set, otherwise the row number.
    const pos = (r: Row) => (r.Satz_Pos as number | null) ?? (r.VDI_Daten_ID as number);
    l.sort((a, b) => pos(a) - pos(b) || (a.VDI_Daten_ID as number) - (b.VDI_Daten_ID as number));
    const recs: Rec[] = [];
    let last: Rec | undefined;
    for (const r of l) {
      const [type, index, variant, no] = [str(r.Satzart), str(r.Satz_Index), (r.Variante_ID as number | null) || null, r.Feld_Nr as number];
      let rec = last && last.type === type && last.index === index && last.variant === variant && !last.no.has(no) ? last : undefined;
      if (!rec) { rec = { type, index, variant, fields: [], no: new Map() }; recs.push(rec); last = rec; }
      const f = { code: str(r.VDI_Parameter_Code), name: str(r.Parameter_Name), value: str(r.Parameter_Wert), unit: str(r.Einheit) };
      rec.fields.push(f);
      rec.no.set(no, f);
    }
    out.set(p, recs);
  }
  return out;
}

export interface Size { length?: number; width?: number; reach?: number }
type V3 = [number, number, number];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const v3 = (r: Row, a: string, b: string, c: string): V3 => [Number(r[a] ?? 0), Number(r[b] ?? 0), Number(r[c] ?? 0)];

/**
 * Installation size of an in-line product from its geometry (record 970): the distance
 * between two opposite connections on one axis, and how far the envelope box reaches from
 * that axis. Angle valves and other shapes return nothing.
 */
export function sizeOf(geometry: Row, connections: Row[]): Size {
  const ends = connections.map((c) => ({ p: v3(c, 'Position_X', 'Position_Y', 'Position_Z'), d: v3(c, 'XAchse_X', 'XAchse_Y', 'XAchse_Z') }));
  for (let i = 0; i < ends.length; i++) for (let j = i + 1; j < ends.length; j++) {
    const [a, b] = [ends[i]!, ends[j]!];
    const v = sub(b.p, a.p);
    const length = Math.sqrt(dot(v, v));
    if (length < 5 || length > 5000) continue;
    const u: V3 = [v[0] / length, v[1] / length, v[2] / length];
    if (dot(a.d, u) > -0.999 || dot(b.d, u) < 0.999) continue;
    const size: Size = { length: Math.round(length * 10) / 10 };
    if (geometry.Env_Form === 'QUAD') {
      const o = v3(geometry, 'Env_X', 'Env_Y', 'Env_Z');
      const x = v3(geometry, 'Env_XX', 'Env_XY', 'Env_XZ');
      const y = v3(geometry, 'Env_YX', 'Env_YY', 'Env_YZ');
      const z: V3 = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
      const dims = v3(geometry, 'Env_P1', 'Env_P2', 'Env_P3');
      const across: number[] = [];
      [x, y, z].forEach((axis, k) => {
        if (Math.abs(dot(axis, u)) > 0.001) return;
        const from = dot(sub(a.p, o), axis);
        across.push(from, dims[k]! - from);
      });
      if (across.length === 4 && across.every((s) => s > 0.5)) {
        size.width = Math.round(2 * Math.min(...across) * 10) / 10;
        size.reach = Math.round(Math.max(...across) * 10) / 10;
      }
    }
    return size;
  }
  return {};
}

/** Reads a VDI DMS Kit back end. Nothing is written; the kit stays the only product database. */
export function readKit(db: AccessDb, file: string): ProductDb {
  const names = db.getTableNames();
  if (NEEDED.some((n) => !names.includes(n))) throw new KitError(db.getTableNames({ linkedTables: true }).includes('T_Produkt') ? 'frontend' : 'notKit');

  const makers = new Map(rows(db, 'T_Hersteller', ['Hersteller_ID', 'Herstellername']).map((r) => [r.Hersteller_ID, str(r.Herstellername)]));
  const imports = new Map(rows(db, 'T_Import', ['Import_ID', 'Dateiname', 'VDI_Blatt', 'VDI_Version', 'Revisionsdatum', 'Importdatum', 'Importstatus', 'QA_Status']).map((r) => [r.Import_ID, r]));
  const products = rows(db, 'T_Produkt', ['Produkt_ID', 'Hersteller_ID', 'Produktnummer', 'Datensatz_Version', 'Produktbezeichnung', 'Produktfamilie', 'Typ', 'Serie', 'VDI_Blatt', 'VDI_Version', 'Status', 'QA_Status', 'Revisionsdatum', 'Quelle_Datei', 'Import_ID', 'Aenderungsdatum']);
  if (!products.length) throw new KitError('empty');
  const variants = new Map<number, Row[]>();
  for (const v of rows(db, 'T_Variante', ['Variante_ID', 'Produkt_ID', 'Variante_Index', 'Bezeichnung', 'Artikelnummer', 'Bestellnummer', 'EAN', 'Geometrie_Index'])) {
    const l = variants.get(v.Produkt_ID as number);
    if (l) l.push(v); else variants.set(v.Produkt_ID as number, [v]);
  }
  const recs = records(rows(db, 'T_VDI_Daten', ['VDI_Daten_ID', 'Produkt_ID', 'Variante_ID', 'Satzart', 'Satz_Index', 'Feld_Nr', 'Parameter_Name', 'Parameter_Wert', 'Einheit', 'VDI_Parameter_Code', 'Satz_Pos']));

  // Geometry is optional: the kit can be set not to import it.
  const sizes = new Map<string, Size>();
  const shapes = new StoreBuilder();
  if (names.includes('T_Geometry') && names.includes('T_Geometry_Object')) {
    const ends = new Map<unknown, Row[]>();
    eachRow(db, 'T_Geometry_Object', OBJECT_COLUMNS, (o) => {
      shapes.addObject(o);
      if (o.Satzart !== '970.01') return;
      const l = ends.get(o.Geometry_ID);
      if (l) l.push(o); else ends.set(o.Geometry_ID, [o]);
    }, () => shapes.pack());
    for (const g of rows(db, 'T_Geometry', ['Geometry_ID', 'Import_ID', 'VDI_Index', 'Env_Form', ...ENVELOPE_COLUMNS])) {
      sizes.set(`${g.Import_ID}|${g.VDI_Index}`, sizeOf(g, ends.get(g.Geometry_ID) ?? []));
      shapes.addGeometry(g);
    }
    if (names.includes('T_Geometry_Material')) for (const m of rows(db, 'T_Geometry_Material', MATERIAL_COLUMNS)) shapes.addMaterial(m);
  }
  const store = shapes.store;
  /** A generator stands on the floor: x is its width along the wall, y its depth, z its height. */
  const standing = (key: string): Partial<Record<'length' | 'width' | 'height', number>> => {
    const e = store.envelopes.get(store.ids.get(key) ?? -1);
    if (!e) return {};
    const { min, max } = boxOf(e);
    const [length, width, height] = [0, 1, 2].map((k) => Math.round((max[k]! - min[k]!) * 10) / 10) as [number, number, number];
    return Math.min(length, width, height) > 1 ? { length, width, height } : {};
  };

  // Names of records and fields. Older kits lack English names or whole tables; the data are then shown without them.
  const titles: Record<string, string> = {};
  if (names.includes('T_VDI_Satzart')) for (const r of rows(db, 'T_VDI_Satzart', ['VDI_Blatt', 'Satzart', 'Bezeichnung'])) titles[`${str(r.VDI_Blatt)}/${str(r.Satzart)}`] = str(r.Bezeichnung);
  const known = new Map<string, { en: string; yesNo: boolean }>();
  if (names.includes('T_VDI_Felddefinition')) for (const r of rows(db, 'T_VDI_Felddefinition', ['VDI_Blatt', 'Satzart', 'Feld_Nr', 'Feldname', 'Feldname_EN', 'Bemerkung'])) known.set(`${str(r.VDI_Blatt)}|${str(r.Satzart)}|${r.Feld_Nr}|${str(r.Feldname)}`, { en: str(r.Feldname_EN), yesNo: /0 = nein, 1 = ja/.test(str(r.Bemerkung)) });
  const dataFields = new FieldList(known);

  const out: DbProduct[] = [];
  const skipped = new Map<PropKey, number>();
  for (const p of products) {
    const imp = imports.get(p.Import_ID);
    const part = Number(str(p.VDI_Blatt)) || 0;
    const all = recs.get(p.Produkt_ID as number) ?? [];
    const own = variants.get(p.Produkt_ID as number) ?? [];
    const texts = [str(p.Produktbezeichnung), str(p.Typ), str(p.Produktfamilie)] as const;
    const base = `${str(p.Produktnummer)} ${texts[0]}`.trim();
    // The kit cuts the manufacturer's text at the first comma, so the type name can sit in the product number.
    const seriesKinds = kindsOf(part, base, texts[1], texts[2]);

    // The kit links parameters to variants for some parts only. Otherwise each record 700 is one variant.
    interface V { index: string; label: string; article: string; ean: string; geometry: string; records: Rec[]; tga: Record<string, string>; /** Set if several orderable products share one record 700. */ order?: string }
    let list: V[] = [];
    let current: V | null = null;
    interface Article { article: string; ean: string; text: string; tga: string; index: string }
    const articles = new Map<string, Article[]>();
    for (const r of all) {
      if (r.type === '800') {
        // Digits 46 to 50 of the TGA number are the index of record 700.
        const tga = r.no.get(3)?.value ?? '';
        const m = /^.{45}(\d{5})/.exec(tga);
        current = null;
        const at = all.indexOf(r) + 1;
        const a = all[at]?.type === '810' ? all[at]!.no : undefined;
        const key = m ? String(Number(m[1])) : '';
        if (key) {
          const x: Article = { article: a?.get(3)?.value ?? '', ean: a?.get(6)?.value ?? '', text: a?.get(8)?.value ?? '', tga, index: r.index };
          const l = articles.get(key);
          if (!l) articles.set(key, [x]);
          else if (!l.some((y) => y.article === x.article && (x.article || y.tga === x.tga))) l.push(x);
        }
      }
      if (r.variant) continue;
      if (r.type === '700') { current = { index: r.index, label: '', article: '', ean: '', geometry: '', records: [r], tga: {} }; list.push(current); }
      else if (/^7/.test(r.type)) current?.records.push(r);
      else current = null;
    }
    for (const v of own) {
      const linked = all.filter((r) => r.variant === v.Variante_ID);
      const twin = linked.length ? undefined : list.find((x) => x.index === str(v.Variante_Index));
      const patch = { article: str(v.Artikelnummer) || str(v.Bestellnummer), ean: str(v.EAN), geometry: str(v.Geometrie_Index) };
      if (twin) Object.assign(twin, patch, { label: twin.label || str(v.Bezeichnung) });
      else list.push({ index: str(v.Variante_Index), label: '', ...patch, records: linked, tga: {} });
    }
    // Each record 800 is a product of its own, e.g. a left-hand and a right-hand version of one size.
    const times = new Map<string, number>();
    for (const v of list) times.set(v.index, (times.get(v.index) ?? 0) + 1);
    list = list.flatMap((v) => {
      const l = articles.get(v.index) ?? [];
      const mine = times.get(v.index)! > 1 && v.article ? l.filter((a) => a.article === v.article) : l;
      if (!mine.length) return [v];
      return mine.map((a) => {
        const tga = tgaChoices(a.tga);
        const several = v.records.filter((r) => r.type === '720').length > 1;
        return {
          ...v, tga, article: a.article || (mine.length === 1 ? v.article : ''), ean: a.ean || (mine.length === 1 ? v.ean : ''), label: a.text || (mine.length === 1 ? v.label : ''),
          geometry: several ? pointersFor(v.records, tga)?.no.get(3)?.value ?? '-' : v.geometry, ...(mine.length > 1 && { order: a.index }),
        };
      });
    });

    const packs = new Map<Rec[], string>();
    const packedOf = (r: Rec[]) => { let x = packs.get(r); if (x === undefined) packs.set(r, x = packData(part, r, dataFields)); return x; };
    for (const v of list) {
      const props: Partial<Record<PropKey, ProductProp>> = {};
      const first = v.records.find((r) => r.type === '700');
      const fields = first?.fields.filter((f) => f.value) ?? [];
      for (const f of fields) for (const r of RULES) {
        if (props[r.prop] || !r.name.test(f.name) || !r.unit.test(f.unit)) continue;
        const x = num(r.prop === 'dn' ? /^(?:G\s?[\d\s/]+\s*\()?DN\s?(\d+)\)?$/i.exec(f.value)?.[1] ?? f.value : f.value);
        if (x !== null && x >= r.min && x <= r.max) props[r.prop] = { value: x, field: f.code };
        else if (x !== 0) skipped.set(r.prop, (skipped.get(r.prop) ?? 0) + 1); // 0 means "not stated"
      }
      const pn = fields.find((f) => f.name === 'Nenndruck');
      if (pn && fields.find((f) => f.name === 'Nenndrucksystem')?.value.toUpperCase() === 'PN') { const x = num(pn.value); if (x) props.pn = { value: x, field: pn.code }; }
      const described = fields.find((f) => /^(Produktbeschreibung|Produktname)$/.test(f.name))?.value;
      const kinds = seriesKinds.length || !described ? seriesKinds : kindsOf(part, described, texts[1], texts[2]);
      const geometry = v.geometry || (v.records.find((r) => r.type === '720')?.no.get(3)?.value ?? '');
      const key = geometry && store.ids.has(`${p.Import_ID}|${geometry}`) ? `${p.Import_ID}|${geometry}` : '';
      const size: Partial<Record<'length' | 'width' | 'height' | 'reach', number>> = kinds[0] === 'generator' ? standing(key) : sizes.get(key) ?? {};
      for (const k of ['length', 'width', 'height', 'reach'] as const) if (size[k]) props[k] = { value: size[k]!, field: `970/${geometry}` };

      const lengths: number[] = [];
      if (part === 6) {
        // Shapes of radiators are mostly formulas, but height, depth and the lengths on offer are plain numbers.
        for (const [k, label] of [['height', 'Bauhöhe'], ['width', 'Bautiefe']] as const) {
          const f = fields.find((x) => x.name === label && x.unit === 'mm');
          const x = num(f?.value);
          if (f && x) props[k] = { value: x, field: f.code };
        }
        for (const r of v.records) if (r.type === '710.01') { const x = num(r.fields.find((f) => f.name === 'Gesamtbaulänge')?.value); if (x) lengths.push(x); }
      }

      // ¶ marks a line break in VDI 3805 texts.
      const name = (described && v.order && v.label && v.label !== described ? `${described}, ${v.label}` : described || v.label || `${base}${props.dn ? ` DN ${props.dn.value}` : ''}`).replace(/\s*¶\s*/g, ' ');
      const source: ProductSnapshot['source'] = {
        database: file, productId: p.Produkt_ID as number, variant: v.index, file: str(imp?.Dateiname) || str(p.Quelle_Datei),
        edition: str(p.VDI_Version), dataDate: day(imp?.Revisionsdatum) || day(p.Revisionsdatum) || day(imp?.Importdatum),
        version: (p.Datensatz_Version as number | null) ?? 1, changedAt: stamp(p.Aenderungsdatum), status: str(p.Status), qa: str(p.QA_Status),
      };
      const manufacturer = makers.get(p.Hersteller_ID) ?? '';
      out.push({
        key: v.article || `${str(p.Produktnummer)}#${v.index}${v.order ? `/${v.order}` : ''}`, manufacturer, part, series: base, name, articleNo: v.article, props, source, kinds, src: 0, ...(part === 6 && { type: fields.find((f) => f.name === 'Typ')?.value ?? '' }), lengths: [...new Set(lengths)], packed: packedOf(v.records), choices: JSON.stringify(choicesOf(all, v.records, v.tga)), ...(v.ean && { ean: v.ean }), geometry: key, levels: levelsOf(store, key),
        haystack: [manufacturer, base, name, v.article, v.ean, texts[1], texts[2], str(p.Serie), part === 6 ? fields.find((f) => f.name === 'Typ')?.value ?? '' : ''].join(' ').toLowerCase(),
      });
    }
  }
  if (!out.length) throw new KitError('empty');
  return complete({
    file, products: out, sources: [{ file, count: out.length, geometry: store, dataFields: dataFields.list, titles }],
    imports: [...imports.values()].map((i) => ({ file: str(i.Dateiname), part: str(i.VDI_Blatt), edition: str(i.VDI_Version), dataDate: day(i.Revisionsdatum) || day(i.Importdatum), status: str(i.Importstatus), qa: str(i.QA_Status) })),
    skipped: [...skipped].map(([reason, n]) => ({ reason: reason as ProductDb['skipped'][number]['reason'], n })),
  }, (_, p) => p.packed);
}

/** The part of a database product that is copied into the project, with its drawable geometry and the length chosen from `lengths`. */
export function snapshotOf(p: DbProduct, db: ProductDb, length?: number): ProductSnapshot {
  const { kinds: _k, lengths: _n, haystack: _h, type: _t, src, at: _a, geometry, levels: _l, packed: _p, choices: _c, more: _m, ...s } = p;
  const from = db.sources[src]!;
  const [packed, choices] = textsOf(from, p);
  const g: PackedGroup[] = JSON.parse(packed);
  const d: [string, string][] = JSON.parse(choices);
  const title = (record: string) => { const x = from.titles[`${p.part}/${record}`] ?? from.titles[`*/${record}`]; return x ? { title: x } : {}; };
  const shape = geometry ? shapeOf(from.geometry, geometry) : undefined;
  const copy = structuredClone(s);
  if (length && p.lengths.includes(length)) copy.props.length = { value: length, field: '710.01-F03' };
  return {
    ...copy, ...(shape && { shape }),
    design: d.map(([record, text]) => ({ record, ...title(record), text })),
    data: g.map(([record, f, rows, more]) => ({ record, ...title(record), fields: f.map((i) => from.dataFields[i]!), rows, ...(more && { more }) })),
  };
}
