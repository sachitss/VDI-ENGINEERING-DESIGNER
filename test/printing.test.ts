import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { isPdfPrinter } from '../src/ui/print';

/** The print part of the desktop program without Electron. */
function part(): { options: (job: Record<string, unknown>, known: string[]) => Record<string, unknown>; micron: (mm: unknown) => number } {
  const module = { exports: {} as never };
  const need = createRequire(import.meta.url);
  new Function('module', 'require', readFileSync(new URL('../desktop/printing.cjs', import.meta.url), 'utf8'))(module, (n: string) => (n === 'electron' ? {} : need(n)));
  return module.exports;
}
const { options, micron } = part();

describe('printing', () => {
  it('gives the paper upright and turns it for wide sheets', () => {
    expect(options({ paper: [420, 297], duplex: true }, [])).toMatchObject({ landscape: true, duplexMode: 'shortEdge', pageSize: { width: 297000, height: 420000 }, silent: true, copies: 1, color: true });
    expect(options({ paper: [210, 297], duplex: true, ask: true, colour: false }, [])).toMatchObject({ landscape: false, duplexMode: 'longEdge', silent: false, color: false });
  });
  it('uses the default printer unless a known one is named', () => {
    expect(options({}, ['A'])).not.toHaveProperty('deviceName');
    expect(options({ printer: 'A' }, ['A'])).toHaveProperty('deviceName', 'A');
    expect(() => options({ printer: 'B' }, ['A'])).toThrow('Printer not found');
  });
  it('keeps numbers inside what printers know', () => {
    expect([options({ copies: 5000 }, []).copies, options({ copies: -3 }, []).copies, options({ copies: 'x' }, []).copies]).toEqual([99, 1, 1]);
    expect([micron('x'), micron(1e9)]).toEqual([50000, 5000000]);
  });
  it('knows printers that write a PDF', () => {
    expect(['Microsoft Print to PDF', 'PDFCreator', 'Canon GX7100 series'].map(isPdfPrinter)).toEqual([true, true, false]);
  });
});
