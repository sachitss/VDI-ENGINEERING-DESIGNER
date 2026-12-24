import { curveCircuits, curveOf, operation, reliefsOf } from '../core/curves';
import type { Solution } from '../core/engine';
import type { CircuitInput } from '../core/model';
import { fmt, nameOf, type Lang } from '../i18n';
import type { Table } from './report';

/** Heating curve and part-load operation of one circuit as a list. */
export function curveTable(s: Solution, c: CircuitInput, lang: Lang): Table {
  const t = (de: string, en: string) => (lang === 'de' ? de : en);
  const f = (x: number | null, d = 1) => (x === null ? '' : fmt(lang, x, d));
  const k = curveOf(c);
  return {
    title: `${t('Heizkurve', 'Heating curve')} ${c.name}: ${t('Steigung', 'slope')} ${f(k.slope, 2)}, ${t('Niveau', 'level')} ${f(k.level)} K, ${t('Raum', 'room')} ${f(k.room)} °C, n = ${f(k.n, 2)}`, numeric: [0, 1, 2, 3, 4, 5, 6, 7, 8],
    head: [t('Außen °C', 'Outdoor °C'), t('Last %', 'Load %'), t('Vorlauf nötig °C', 'Supply needed °C'), t('Vorlauf °C', 'Supply °C'), t('Rücklauf °C', 'Return °C'), t('Durchfluss %', 'Flow %'), t('Pumpe m³/h', 'Pump m³/h'), t('Pumpe kPa', 'Pump kPa'), t('Mischer Hub %', 'Mixer lift %')],
    rows: operation(s, c).map((l) => [f(l.outdoor, 0), f(l.load * 100, 0), f(l.need), f(l.supply), f(l.ret), f(l.flow * 100, 0), f(l.volume, 2), f(l.head), l.lift === null ? '' : f(l.lift * 100, 0)]),
  };
}
export const curveTables = (s: Solution, lang: Lang): Table[] => [...curveCircuits(s.design).map((c) => curveTable(s, c, lang)), ...reliefTable(s, lang)];

function reliefTable(s: Solution, lang: Lang): Table[] {
  const t = (de: string, en: string) => (lang === 'de' ? de : en);
  const f = (x: number | null | undefined, d = 1) => (x === null || x === undefined ? '' : fmt(lang, x, d));
  const list = reliefsOf(s);
  return list.length ? [{
    title: t('Überströmventile', 'Differential pressure relief valves'), numeric: [1, 2, 3, 4],
    head: [t('Ventil', 'Valve'), t('Öffnungsdruck kPa', 'Opening pressure kPa'), t('ganz offen bei kPa', 'fully open at kPa'), 'kvs m³/h', t('Pumpe Auslegung kPa', 'Pump design kPa'), t('Einstellbereich kPa', 'Range kPa')],
    rows: list.map((r) => [nameOf(s, r.id, lang), f(r.open), f(r.open + r.band), f(r.kvs, 2), f(s.hyd.pumps.get(r.pump)?.dp.value), r.range ? `${f(r.range[0], 0)} – ${f(r.range[1], 0)}` : '']),
  }] : [];
}
