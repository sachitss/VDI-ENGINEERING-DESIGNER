/** Revit stores its models in a closed format. Only the version is readable, which tells the user what can open the file. */
export async function revitVersion(file: Blob): Promise<number | null> {
  const size = 4 << 20;
  // The version stands in a small text part, two bytes per letter, usually near the start or the end of the file.
  const starts = new Set<number>();
  for (let at = 0; at < file.size; at += size - 512) starts.add(at);
  for (const at of starts) {
    const b = new Uint8Array(await file.slice(at, at + size).arrayBuffer());
    for (const shift of [0, 1]) {
      const text = new TextDecoder('utf-16le').decode(b.subarray(shift, shift + ((b.length - shift) & ~1)));
      const m = /Format: ?(20\d\d)/.exec(text) ?? /Autodesk Revit [A-Za-z ]*(20\d\d)/.exec(text);
      if (m) return Number(m[1]);
    }
  }
  return null;
}
export const isRevit = (name: string): boolean => /\.(rvt|rfa|rte|rft)$/i.test(name);
