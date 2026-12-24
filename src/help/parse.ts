/** Reads the manual. It is a small part of Markdown: chapters `# Title {#id}`, sections `## `, lists, tables in `| a | b |`, pictures and notes `> Tip: `. */
/** Words that begin a note, English and German, with the kind of the note. */
export const NOTES = { Tip: 'tip', Careful: 'careful', Do: 'do', "Don't": 'dont', Tipp: 'tip', Achtung: 'careful', Richtig: 'do', Falsch: 'dont' } as const;
export type Block =
  | { kind: 'head' | 'text'; text: string }
  | { kind: 'list'; ordered: boolean; items: string[] }
  | { kind: 'table'; head: string[]; rows: string[][] }
  | { kind: 'picture'; text: string; name: string }
  | { kind: 'note'; label: keyof typeof NOTES; text: string };
export interface Chapter { id: string; title: string; blocks: Block[] }

const cells = (line: string) => line.slice(1, line.trimEnd().lastIndexOf('|')).split('|').map((x) => x.trim());

export function chapters(source: string): Chapter[] {
  const out: Chapter[] = [];
  for (const line of source.split(/\r?\n/)) {
    if (!line.trim()) { out.at(-1)?.blocks.push({ kind: 'text', text: '' }); continue; }
    let m = /^# (.+?) \{#([\w-]+)\}$/.exec(line);
    if (m) { out.push({ id: m[2]!, title: m[1]!, blocks: [] }); continue; }
    const blocks = out.at(-1)!.blocks;
    const last = blocks.at(-1);
    if (line.startsWith('## ')) blocks.push({ kind: 'head', text: line.slice(3) });
    else if ((m = /^!\[(.+?)\]\(([\w-]+)\)$/.exec(line))) blocks.push({ kind: 'picture', text: m[1]!, name: m[2]! });
    else if ((m = /^> ([\w']+): (.+)$/.exec(line)) && m[1]! in NOTES) blocks.push({ kind: 'note', label: m[1] as keyof typeof NOTES, text: m[2]! });
    else if ((m = /^(-|\d+\.) (.+)$/.exec(line))) {
      const ordered = m[1] !== '-';
      if (last?.kind === 'list' && last.ordered === ordered) last.items.push(m[2]!); else blocks.push({ kind: 'list', ordered, items: [m[2]!] });
    } else if (line.startsWith('|')) {
      if (last?.kind === 'table') last.rows.push(cells(line)); else blocks.push({ kind: 'table', head: cells(line), rows: [] });
    } else blocks.push({ kind: 'text', text: line });
  }
  return out.map((c) => ({ ...c, blocks: c.blocks.filter((b) => b.kind !== 'text' || b.text) }));
}

/** Bold parts of a line, as [text, bold]. */
export const inline = (text: string): [string, boolean][] => text.split('**').map((x, i): [string, boolean] => [x, i % 2 === 1]).filter(([x]) => x);

const plain = (b: Block) => ('text' in b ? b.text : b.kind === 'list' ? b.items.join(' ') : b.kind === 'table' ? [b.head, ...b.rows].flat().join(' ') : '').replaceAll('**', '');

export interface Hit { chapter: string; title: string; /** Index of the section heading, -1 = start of the chapter. */ at: number; section: string; text: string }
/** Sections that contain all words. Words in a heading count more. */
export function search(all: Chapter[], query: string): Hit[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const hits: (Hit & { score: number })[] = [];
  for (const c of all) {
    let at = -1, section = '', body: string[] = [];
    const flush = () => {
      const text = body.join(' '), low = `${c.title} ${section} ${text}`.toLowerCase(), head = `${section || c.title}`.toLowerCase();
      if (words.every((w) => low.includes(w)) && (body.length || section)) {
        const i = Math.max(0, text.toLowerCase().indexOf(words.find((w) => text.toLowerCase().includes(w)) ?? '\u0000'));
        const from = i > 40 ? text.lastIndexOf(' ', i - 30) + 1 : 0;
        hits.push({ chapter: c.id, title: c.title, at, section, text: `${from ? '… ' : ''}${text.slice(from, from + 130)}`, score: words.filter((w) => head.includes(w)).length });
      }
      body = [];
    };
    c.blocks.forEach((b, i) => { if (b.kind === 'head') { flush(); at = i; section = b.text; } else body.push(plain(b)); });
    flush();
  }
  return hits.sort((a, b) => b.score - a.score);
}
