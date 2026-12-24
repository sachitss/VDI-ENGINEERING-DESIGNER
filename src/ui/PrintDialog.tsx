import { useEffect, useMemo, useState } from 'react';
import { Dialog } from './Dialog';
import { Check, Num, Pick } from './fields';
import { useApp } from './context';
import { desktop, isPdfPrinter, keep, kept, PRINT, printPage, type PrinterInfo, type PrintSettings } from './print';

/** Something that can be printed. `size` is its own paper, mm. */
export interface Printable { id: string; name: string; html: () => string; size: [number, number]; /** Flows over pages instead of being one fixed sheet. */ text?: boolean }

const PAPER: Record<'A4' | 'A3', [number, number]> = { A4: [210, 297], A3: [297, 420] };

/** Prints reports and drawings, and keeps the printers of this computer. */
export function PrintDialog({ list, first, onClose, save }: { list: Printable[]; first?: string; onClose: () => void; save: (name: string, data: Uint8Array) => void }) {
  const { t } = useApp();
  const [set, setSet0] = useState<PrintSettings>(() => kept('ved-print', PRINT));
  const [printers, setPrinters] = useState<PrinterInfo[] | null>(null);
  const [id, setId] = useState(first ?? list[0]!.id);
  const [state, setState] = useState<{ text: string; bad?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const change = (x: Partial<PrintSettings>) => { const n = { ...set, ...x }; setSet0(n); keep('ved-print', n); };
  const look = () => { void desktop?.printers().then(setPrinters, () => setPrinters([])); };
  useEffect(look, []);
  const doc = list.find((x) => x.id === id) ?? list[0]!;

  const standard = printers?.find((p) => p.standard);
  const missing = (name: string) => !!name && !!printers && !printers.some((p) => p.name === name);
  const paper = useMemo((): [number, number] => {
    if (set.paper === 'sheet') return doc.size;
    const [a, b] = PAPER[set.paper];
    return doc.size[0] > doc.size[1] ? [b, a] : [a, b];
  }, [set.paper, doc]);
  const shrunk = set.paper !== 'sheet' && !doc.text && (paper[0] < doc.size[0] - 1 || paper[1] < doc.size[1] - 1);
  /** The page in the chosen paper size; fixed sheets are made smaller, text flows anew. */
  const page = () => {
    const html = doc.html();
    if (set.paper === 'sheet' || (paper[0] === doc.size[0] && paper[1] === doc.size[1])) return html;
    const rule = doc.text ? `@page{size:${paper[0]}mm ${paper[1]}mm;margin:12mm}` : `@page{size:${paper[0]}mm ${paper[1]}mm !important;margin:0}body>div{page:auto !important;width:${paper[0]}mm !important;height:${paper[1] - 0.1}mm !important}body>div>svg{width:100%;height:100%}`;
    return html.replace('</style>', `${rule}</style>`);
  };
  const run = async (f: () => Promise<{ text: string; bad?: boolean } | null>) => {
    setBusy(true); setState(null);
    await new Promise((r) => setTimeout(r, 30));
    try { setState(await f()); } catch (e) { setState({ text: `${t('Das hat nicht geklappt', 'That did not work')}: ${e instanceof Error ? e.message : String(e)}`, bad: true }); }
    setBusy(false);
  };
  const send = (printer: string, ask: boolean) => run(async () => {
    if (!desktop) { await printPage(page()); return null; }
    const r = await desktop.print({ html: page(), printer, copies: set.copies, colour: set.colour, duplex: set.duplex, paper, ask });
    const name = printers?.find((p) => p.name === printer)?.label ?? standard?.label ?? t('Standarddrucker', 'default printer');
    if (r.ok) return { text: ask ? t('An den Drucker übergeben.', 'Passed to the printer.') : t(`An „${name}“ übergeben.`, `Passed to “${name}”.`) };
    return r.error === 'cancelled' ? null : { text: t(`Der Druck wurde nicht angenommen: ${r.error}`, `The print job was not accepted: ${r.error}`), bad: true };
  });
  const pdf = () => (desktop && set.pdf === 'file' ? run(async () => { save(`_${doc.name}.pdf`, await desktop!.pdf(page())); return null; }) : send(set.pdf, false));

  const choices = (only?: boolean) => (printers ?? []).filter((p) => !only || isPdfPrinter(p.name)).map((p) => [p.name, p.label] as const);
  return (
    <Dialog id="print" title={t('Drucken und Drucker', 'Print and printers')} cls="print" free onClose={onClose}>
      <h3>{t('Dokument', 'Document')}</h3>
      <Pick label={t('Was', 'What')} value={doc.id} options={list.map((x) => [x.id, x.name] as const)} onChange={setId} />
      <Pick label={t('Papier', 'Paper')} value={set.paper} options={[['sheet', `${t('wie das Dokument', 'as the document')} (${Math.round(doc.size[0])} × ${Math.round(doc.size[1])} mm)`], ['A4', 'A4'], ['A3', 'A3']]} onChange={(p) => change({ paper: p })} />
      {shrunk && <div className="note warning">{t('Das Blatt wird verkleinert. Der Maßstab im Schriftfeld stimmt dann nicht mehr auf dem Papier.', 'The sheet is made smaller. The scale in the title block is then no longer true on paper.')}</div>}
      {desktop ? <>
        <h3>{t('Drucker dieses Computers', 'Printers of this computer')} <button className="link" onClick={look}>{t('Neu suchen', 'Search again')}</button></h3>
        {!printers && <p className="quiet">{t('Drucker werden gesucht …', 'Looking for printers …')}</p>}
        {printers && <>
          <Pick label={t('Standarddrucker', 'Default printer')} value={set.printer} options={[['', `${t('Standard von Windows', 'Standard of Windows')}${standard ? ` (${standard.label})` : ''}`], ...choices(), ...(missing(set.printer) ? [[set.printer, `${set.printer} (${t('nicht gefunden', 'not found')})`] as const] : [])]} onChange={(printer) => change({ printer })} />
          <Pick label={t('PDF-Drucker', 'PDF printer')} value={set.pdf} options={[['file', t('eingebaut, speichert die Datei direkt', 'built in, saves the file directly')], ...choices(true), ...(set.pdf !== 'file' && missing(set.pdf) ? [[set.pdf, `${set.pdf} (${t('nicht gefunden', 'not found')})`] as const] : [])]} onChange={(x) => change({ pdf: x })} />
          {set.pdf !== 'file' && <p className="quiet">{t('Der PDF-Drucker von Windows fragt selbst nach dem Dateinamen.', 'The PDF printer of Windows asks for the file name itself.')}</p>}
        </>}
        <Num label={t('Exemplare', 'Copies')} value={set.copies} min={1} max={99} onChange={(v) => change({ copies: Math.round(v ?? 1) })} />
        <Check label={t('Farbe', 'Colour')} checked={set.colour} onChange={(colour) => change({ colour })} />
        <Check label={t('Beidseitig', 'Both sides')} checked={set.duplex} onChange={(duplex) => change({ duplex })} />
        <Check label={t('Vor dem Drucken das Druckfenster von Windows zeigen', 'Show the print window of Windows before printing')} checked={set.ask} onChange={(ask) => change({ ask })} />
      </> : <div className="note">{t('Im Browser öffnet sich dessen Druckfenster. Drucker und „Als PDF speichern“ werden dort gewählt, denn eine Webseite darf die Drucker nicht lesen. Feste Drucker lassen sich im installierten Windows-Programm einstellen.', 'In the browser, its own print window opens. Choose the printer or “Save as PDF” there, because a web page may not read the printers. Fixed printers can be set in the installed Windows program.')}</div>}
      {state && <div className={`note${state.bad ? ' warning' : ''}`} role="status">{state.text}</div>}
      <footer className="sheets-foot"><small />
        {desktop && <button disabled={busy} onClick={() => void pdf()}>{t('Als PDF', 'As PDF')}</button>}
        <button className="primary" disabled={busy || (!!desktop && missing(set.printer) && !set.ask)} onClick={() => void send(set.printer, set.ask)}>{busy ? t('Wird vorbereitet …', 'Preparing …') : set.ask || !desktop ? t('Drucken …', 'Print …') : t('Drucken', 'Print')}</button>
      </footer>
    </Dialog>
  );
}
