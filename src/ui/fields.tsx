import { useEffect, useId, useState, type ReactNode } from 'react';
import type { Quality } from '../core/model';
import { QUALITY } from '../i18n';
import { useApp } from './context';

export const Badge = ({ q }: { q: Quality }) => { const { lang } = useApp(); return <span className={`badge q-${q}`}>{QUALITY[q][lang === 'de' ? 0 : 1]}</span>; };

export function Row({ label, children }: { label: string; children: ReactNode }) {
  return <div className="row"><span>{label}</span><span className="val">{children}</span></div>;
}

/** Number input that accepts comma and point and commits on blur or Enter. Empty = null when allowed. */
export function Num({ label, unit, value, min = 0, max = 1e6, nullable, onChange, placeholder }: {
  label: string; unit?: string; value: number | null | undefined; min?: number; max?: number; nullable?: boolean; onChange: (v: number | null) => void; placeholder?: string;
}) {
  const { lang } = useApp();
  const id = useId();
  const show = (v: number | null | undefined) => (v === null || v === undefined ? '' : lang === 'de' ? String(v).replace('.', ',') : String(v));
  const [text, setText] = useState(show(value));
  const [bad, setBad] = useState(false);
  useEffect(() => { setText(show(value)); setBad(false); }, [value, lang]);
  const commit = () => {
    if (!text.trim()) { if (nullable) { if (value !== null && value !== undefined) onChange(null); } else setText(show(value)); setBad(false); return; }
    const v = Number(text.replace(',', '.'));
    if (!Number.isFinite(v) || v < min || v > max) { setBad(true); return; }
    setBad(false);
    if (v !== value) onChange(v);
  };
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <span className={`inp${bad ? ' bad' : ''}`}><input id={id} data-clean={text === show(value)} inputMode="decimal" value={text} placeholder={placeholder} aria-invalid={bad} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && commit()} />{unit && <em>{unit}</em>}</span>
      {bad && <small className="err">{min} – {max}</small>}
    </div>
  );
}

export function Text({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const id = useId();
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const commit = () => text !== value && onChange(text);
  return <div className="field"><label htmlFor={id}>{label}</label><span className="inp"><input id={id} data-clean={text === value} value={text} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && commit()} /></span></div>;
}

export function Pick<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void }) {
  const id = useId();
  return <div className="field"><label htmlFor={id}>{label}</label><select id={id} value={value} onChange={(e) => onChange(e.target.value as T)}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>;
}

export function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return <label className="check"><input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} /> {label}</label>;
}
