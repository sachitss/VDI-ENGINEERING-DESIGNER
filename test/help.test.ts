import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { chapters, search } from '../src/help/parse';
import { TIPS, tipFor } from '../src/ui/tips';

const all = chapters(readFileSync(new URL('../src/help/manual.md', import.meta.url), 'utf8'));

describe('manual', () => {
  it('has unique chapters, and every table row has as many cells as its head', () => {
    expect(new Set(all.map((c) => c.id)).size).toBe(all.length);
    for (const c of all) for (const b of c.blocks) if (b.kind === 'table') for (const r of b.rows) expect(r.length, `${c.title}: ${r.join(' | ')}`).toBe(b.head.length);
  });
  it('has a chapter for the tabs of the ribbon', () => {
    for (const id of ['home', 'insert', 'building', 'roof', 'electric', 'curves', 'modify', 'vdi', 'io', 'drawings', 'sheets', 'present', 'measure', 'view', 'help']) expect(all.some((c) => c.id === id), id).toBe(true);
  });
  it('leaves no Markdown in the text', () => {
    for (const c of all) for (const b of c.blocks) if (b.kind === 'text') expect(b.text).not.toMatch(/^[#>|!-]/);
  });
  it('finds sections by all words, headings first', () => {
    expect(search(all, 'radiator supply temperature')[0]!.chapter).toBe('heating');
    expect(search(all, 'glossary')[0]!.title).toBe('Glossary');
    expect(search(all, 'zzzz')).toEqual([]);
  });
});

describe('tooltips', () => {
  it('exist in both languages', () => {
    for (const [k, x] of Object.entries(TIPS)) { expect(x.every(Boolean), k).toBe(true); expect(x[1]).not.toBe(x[2]); }
  });
  it('are found by the shown name and tab', () => {
    expect(tipFor('modify', 'Punkt auf Punkt', 'de')).toContain('Ziel');
    expect(tipFor('measure', 'Point to point', 'en')).toContain('axis');
    expect(tipFor('start', 'Undo', 'en')).toContain('100');
  });
});
