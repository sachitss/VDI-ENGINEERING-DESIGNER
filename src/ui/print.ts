/** What the desktop program offers beside the page: printers of the computer and printing without a window. Missing in the browser. */
export interface PrinterInfo { name: string; label: string; standard: boolean }
export interface PrintJob { html: string; printer: string; copies: number; colour: boolean; duplex: boolean; /** Paper, mm, as it lies in the printer. */ paper: [number, number]; /** Window of the system with all options before printing. */ ask: boolean }
interface Desktop {
  printers(): Promise<PrinterInfo[]>;
  print(job: PrintJob): Promise<{ ok: boolean; error?: string }>;
  pdf(html: string): Promise<Uint8Array>;
}
export const desktop: Desktop | undefined = (globalThis as unknown as { designerDesktop?: Desktop }).designerDesktop;

/** Printers and paper. They belong to the computer, not to the project. */
export interface PrintSettings {
  /** Name of the printer; empty = standard printer of the system. */
  printer: string;
  /** 'file' = the program writes the PDF itself; otherwise name of a printer that makes PDF files. */
  pdf: 'file' | string;
  paper: 'sheet' | 'A4' | 'A3';
  copies: number; colour: boolean; duplex: boolean; ask: boolean;
}
export const PRINT: PrintSettings = { printer: '', pdf: 'file', paper: 'sheet', copies: 1, colour: true, duplex: false, ask: false };

/** Settings kept on this computer. Damaged or old entries fall back to the start values. */
export function kept<T extends object>(key: string, start: T): T {
  try {
    const x = JSON.parse(localStorage.getItem(key) ?? '{}') as Partial<T>;
    const out = { ...start };
    for (const k of Object.keys(start) as (keyof T)[]) if (x[k] !== undefined && (typeof x[k] === typeof start[k] || start[k] === null)) out[k] = x[k]!;
    return out;
  } catch { return start; }
}
export const keep = (key: string, x: object): boolean => { try { localStorage.setItem(key, JSON.stringify(x)); return true; } catch { return false; } };

/** Printers that write a file instead of paper, by the names they usually have. */
export const isPdfPrinter = (name: string): boolean => /pdf|xps/i.test(name);

/** Prints a page with the window of the browser. */
export function printPage(html: string): Promise<void> {
  return new Promise((done) => {
    const f = document.createElement('iframe');
    f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
    f.onload = () => {
      const w = f.contentWindow!;
      const end = () => { setTimeout(() => f.remove(), 500); done(); };
      w.addEventListener('afterprint', end, { once: true });
      w.focus();
      w.print();
      // Some browsers never tell that printing is over.
      setTimeout(done, 1500);
    };
    f.srcdoc = html;
    document.body.appendChild(f);
  });
}
