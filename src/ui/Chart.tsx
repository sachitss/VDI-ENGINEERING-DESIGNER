import { useState, type PointerEvent } from 'react';
import { fmt } from '../i18n';
import { useApp } from './context';

export interface Line { name: string; points: [number, number][]; /** Colour and stroke class c1 … c4 of the style sheet. */ cls: 'c1' | 'c2' | 'c3' | 'c4'; dash?: boolean; steps?: boolean; /** Not in the legend and not read out. */ quiet?: boolean }
export interface Mark { x: number; y: number; label: string; cls?: 'c1' | 'c2' }

const steps = (lo: number, hi: number, most: number): number[] => {
  const raw = (hi - lo) / most;
  const e = 10 ** Math.floor(Math.log10(raw));
  const k = [1, 2, 5, 10].map((x) => x * e).find((x) => x >= raw * 0.999)!;
  const out: number[] = [];
  for (let v = Math.ceil(lo / k - 1e-9) * k; v <= hi + k * 1e-6; v += k) out.push(Number(v.toPrecision(10)));
  return out;
};
const decades = (lo: number, hi: number): number[] => { const out: number[] = []; for (let e = Math.floor(Math.log10(lo)); e <= Math.log10(hi); e++) for (const k of [1, 2, 5]) { const v = k * 10 ** e; if (v >= lo * 0.999 && v <= hi * 1.001) out.push(v); } return out; };
/** Value of a line at x, linear between its points. */
function valueAt(p: [number, number][], x: number): number | null {
  for (let i = 1; i < p.length; i++) { const [a, b] = [p[i - 1]!, p[i]!]; if (x >= Math.min(a[0], b[0]) && x <= Math.max(a[0], b[0])) return b[0] === a[0] ? b[1] : a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]); }
  return null;
}

/** Line chart with a crosshair that reads the values. `log` draws both axes in decades. */
export function Chart({ title, x, y, lines, marks = [], band, log, labels }: {
  title: string; x: { name: string; unit: string; from: number; to: number; digits?: number }; y: { name: string; unit: string; from: number; to: number; digits?: number };
  lines: Line[]; marks?: Mark[]; /** Shaded range of y. */ band?: { from: number; to: number; name: string } | undefined; log?: boolean; /** Text at the end of lines, for many equal lines. */ labels?: { x: number; y: number; text: string; strong?: boolean }[];
}) {
  const { lang } = useApp();
  const [at, setAt] = useState<number | null>(null);
  const [W, H, L, R, T, B] = [560, 300, 48, 14, 20, 38];
  const tr = (v: number) => (log ? Math.log10(v) : v);
  const X = (v: number) => L + ((tr(v) - tr(x.from)) / (tr(x.to) - tr(x.from))) * (W - L - R);
  const Y = (v: number) => H - B - ((tr(v) - tr(y.from)) / (tr(y.to) - tr(y.from))) * (H - T - B);
  const put = (v: number, d?: number) => fmt(lang, v, d ?? Math.min(3, (String(Number(v.toPrecision(3))).split('.')[1] ?? '').length));
  const draw = (l: Line) => l.points.flatMap((p, i) => { const q = l.points[i - 1]; return [...(l.steps && q ? [`${X(p[0])},${Y(q[1])}`] : []), `${X(p[0])},${Y(p[1])}`]; }).join(' ');
  const move = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const f = (((e.clientX - r.left) / r.width) * W - L) / (W - L - R);
    setAt(f < 0 || f > 1 ? null : log ? 10 ** (tr(x.from) + f * (tr(x.to) - tr(x.from))) : x.from + f * (x.to - x.from));
  };
  const named = lines.filter((l) => !l.quiet);
  const id = title.replace(/\W/g, '');
  return (
    <figure className="chart">
      <figcaption><b>{title}</b><span className="keys">{named.map((l) => { const v = at === null ? null : valueAt(l.points, at); return <span key={l.name}><svg width="22" height="8" aria-hidden><line x1="1" x2="21" y1="4" y2="4" className={`ln ${l.cls}${l.dash ? ' dash' : ''}`} /></svg>{l.name}{v !== null && <strong> {put(v, y.digits)} {y.unit}</strong>}</span>; })}{at !== null && <span className="muted">{x.name} {put(at, x.digits ?? (log ? undefined : 1))} {x.unit}</span>}</span></figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={title} onPointerMove={move} onPointerLeave={() => setAt(null)}>
        <clipPath id={id}><rect x={L} y={T} width={W - L - R} height={H - T - B} /></clipPath>
        {(log ? decades(y.from, y.to) : steps(y.from, y.to, 6)).map((v) => <g key={v}><line x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} className="gridline" /><text x={L - 6} y={Y(v) + 4} textAnchor="end">{put(v)}</text></g>)}
        {(log ? decades(x.from, x.to) : steps(x.from, x.to, 8)).map((v) => <g key={v}>{log && <line x1={X(v)} x2={X(v)} y1={T} y2={H - B} className="gridline" />}<text x={X(v)} y={H - B + 15} textAnchor="middle">{put(v)}</text></g>)}
        <text x={W - R} y={H - 5} textAnchor="end">{x.name}{x.unit && `, ${x.unit}`}</text><text x={4} y={12}>{y.name}{y.unit && `, ${y.unit}`}</text>
        <g clipPath={`url(#${id})`}>
          {band && <rect x={L} width={W - L - R} y={Y(Math.min(band.to, y.to))} height={Math.max(0, Y(Math.max(band.from, y.from)) - Y(Math.min(band.to, y.to)))} className="chartband"><title>{band.name}</title></rect>}
          {lines.map((l, i) => <polyline key={`${l.name}${i}`} points={draw(l)} className={`ln ${l.cls}${l.dash ? ' dash' : ''}${l.quiet ? ' quiet' : ''}`} />)}
          {at !== null && <line x1={X(at)} x2={X(at)} y1={T} y2={H - B} className="cross" />}
        </g>
        {labels?.map((l) => <text key={l.text} x={X(l.x)} y={Y(l.y) - 4} textAnchor="middle" className={l.strong ? 'strong' : ''}>{l.text}</text>)}
        {marks.filter((m) => m.x >= x.from && m.x <= x.to && m.y >= y.from && m.y <= y.to).map((m) => <g key={m.label}><circle cx={X(m.x)} cy={Y(m.y)} r="5" className={`dot ${m.cls ?? 'c1'}`} /><text x={X(m.x) + (X(m.x) > W * 0.65 ? -9 : 9)} y={Y(m.y) + (Y(m.y) < T + 18 ? 16 : -8)} textAnchor={X(m.x) > W * 0.65 ? 'end' : 'start'} className="strong">{m.label}</text></g>)}
      </svg>
    </figure>
  );
}
