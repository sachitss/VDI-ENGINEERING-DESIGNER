import { partName } from '../products/registry';
import { useApp } from './context';
import { Pick } from './fields';

/** Manufacturer, catalogue and VDI 3805 part. Used in the ribbon and in the product search; both show the same choice. */
export function ChoiceFields() {
  const { products: db, choice, choices, pickChoice, lang, t } = useApp();
  const n = (x: number) => ` (${x.toLocaleString(lang)})`;
  const first = db ? t('Alle', 'All') : t('Zuerst Datenbank öffnen', 'Open a database first');
  const date = (file: string) => { const d = db?.imports.find((i) => i.file === file)?.dataDate; return d ? `, ${d}` : ''; };
  return (
    <fieldset className="choice" disabled={!db}>
      <Pick label={t('Hersteller', 'Manufacturer')} value={choice.maker} options={[['', first], ...choices.makers.map(([m, k]) => [m, m + n(k)] as const)]} onChange={(maker) => pickChoice({ maker })} />
      <Pick label={t('Katalog', 'Catalogue')} value={choice.file} options={[['', first], ...choices.files.map(([f, k]) => [f, f + date(f) + n(k)] as const)]} onChange={(f) => pickChoice({ file: f })} />
      <Pick label={t('Blatt', 'Part')} value={String(choice.part || '')} options={[['', first], ...choices.parts.map(([p, k]) => [String(p), `${p} ${partName(p, lang)}${n(k)}`] as const)]} onChange={(p) => pickChoice({ part: Number(p) })} />
    </fieldset>
  );
}
