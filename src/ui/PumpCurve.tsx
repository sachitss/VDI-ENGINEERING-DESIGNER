import { fmt } from '../i18n';
import { useApp } from './context';

/** Catalogue curve, system curve through the duty point, and full-speed operating point. */
export function PumpCurve({ curve, duty, op }: { curve: [number, number][]; duty: [number, number]; op?: { volume: number; headM: number; sufficient: boolean } | undefined }) {
  const { t, lang } = useApp();
  const [W, H, L, B] = [300, 180, 34, 26];
  const xm = Math.max(...curve.map((p) => p[0]), duty[0]) * 1.08;
  const ym = Math.max(...curve.map((p) => p[1]), duty[1]) * 1.12;
  const X = (v: number) => L + (v / xm) * (W - L - 8);
  const Y = (h: number) => H - B - (h / ym) * (H - B - 8);
  const sys = Array.from({ length: 31 }, (_, i) => (i / 30) * xm).map((v) => [v, duty[1] * (v / duty[0]) ** 2] as const).filter((p) => p[1] <= ym);
  const ticks = (m: number) => { const s = 10 ** Math.floor(Math.log10(m / 3)); const k = [1, 2, 5, 10].map((x) => x * s).find((x) => m / x <= 5)!; return Array.from({ length: Math.floor(m / k) + 1 }, (_, i) => i * k); };
  const digits = (m: number) => (m < 3 ? 1 : 0);
  return (
    <figure className="curve">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t('Pumpenkennlinie', 'Pump curve')}>
        {ticks(ym).map((v) => <g key={v}><line x1={L} x2={W - 8} y1={Y(v)} y2={Y(v)} className="gridline" /><text x={L - 5} y={Y(v) + 3} textAnchor="end">{fmt(lang, v, digits(ym))}</text></g>)}
        {ticks(xm).map((v) => <text key={v} x={X(v)} y={H - B + 13} textAnchor="middle">{fmt(lang, v, digits(xm))}</text>)}
        <polyline points={sys.map((p) => `${X(p[0])},${Y(p[1])}`).join(' ')} className="sysline" />
        <polyline points={[...curve].sort((a, b) => a[0] - b[0]).map((p) => `${X(p[0])},${Y(p[1])}`).join(' ')} className="pumpline" />
        <circle cx={X(duty[0])} cy={Y(duty[1])} r={4} className="duty" />
        {op && <circle cx={X(op.volume)} cy={Y(op.headM)} r={4} className="op" />}
        <text x={W - 8} y={H - 2} textAnchor="end">m³/h</text><text x={2} y={9}>m</text>
      </svg>
      <figcaption><i className="k duty" /> {t('Bedarf', 'Required')} {op && <><i className="k op" /> {t('Betriebspunkt bei voller Drehzahl', 'Full-speed operating point')}: {fmt(lang, op.volume, 2)} m³/h, {fmt(lang, op.headM)} m</>}</figcaption>
    </figure>
  );
}
