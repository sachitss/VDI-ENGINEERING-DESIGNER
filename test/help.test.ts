import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { chapters, search } from '../src/help/parse';
import { TIPS, tipFor } from '../src/ui/tips';

const read = (name: string) => chapters(readFileSync(new URL(`../src/help/${name}`, import.meta.url), 'utf8'));
const english = read('manual.md'), german = read('manual.de.md');

it('German and English manual have the same chapters and pictures', () => {
  const pictures = (list: typeof english) => list.map((c) => [c.id, ...c.blocks.flatMap((b) => (b.kind === 'picture' ? [b.name] : []))]);
  expect(pictures(german)).toEqual(pictures(english));
});

describe.each([['English', english], ['German', german]])('%s manual', (_, all) => {
  it('has unique chapters, and every table row has as many cells as its head', () => {
    expect(new Set(all.map((c) => c.id)).size).toBe(all.length);
    for (const c of all) for (const b of c.blocks) if (b.kind === 'table') for (const r of b.rows) expect(r.length, `${c.title}: ${r.join(' | ')}`).toBe(b.head.length);
  });
  it('has a chapter for the tabs of the ribbon', () => {
    for (const id of ['home', 'insert', 'building', 'roof', 'electric', 'hvac', 'trays', 'firesafe', 'curves', 'modify', 'vdi', 'io', 'drawings', 'sheets', 'present', 'measure', 'view', 'help']) expect(all.some((c) => c.id === id), id).toBe(true);
  });
  it('leaves no Markdown in the text', () => {
    for (const c of all) for (const b of c.blocks) if (b.kind === 'text') expect(b.text).not.toMatch(/^[#>|!-]/);
  });
  it('uses only the notes of its own language', () => {
    const labels = new Set(all.flatMap((c) => c.blocks.flatMap((b) => (b.kind === 'note' ? [b.label] : []))));
    expect([...labels].sort()).toEqual(all === german ? ['Achtung', 'Falsch', 'Richtig', 'Tipp'] : ['Careful', 'Do', "Don't", 'Tip']);
  });
});

it('finds sections by all words, headings first', () => {
  expect(search(english, 'radiator supply temperature')[0]!.chapter).toBe('heating');
  expect(search(english, 'glossary')[0]!.title).toBe('Glossary');
  expect(search(english, 'zzzz')).toEqual([]);
  expect(search(german, 'Heizkörper Vorlauftemperatur')[0]!.chapter).toBe('heating');
  expect(search(german, 'Kollisionsprüfung')[0]!.section).toContain('Kollisionsprüfung');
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
