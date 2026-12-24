import { ACadVersion, CadDocument, DwgWriter, DxfReader, UnitsType, type Entity, type Layer, type TextEntity } from '@node-projects/acad-ts';
import './cad';

/**
 * Turns one of our own DXF drawings into a DWG file. Both hold the same lines, letters and layers.
 * The lines move into a fresh document, because an R12 drawing lacks the styles a DWG must have.
 * AutoCAD 2000 format: every CAD program since then opens it, and large 3D models are written in seconds.
 */
export function toDwg(dxf: string): Uint8Array<ArrayBuffer> {
  const from = new DxfReader(new TextEncoder().encode(dxf)).read();
  const doc = new CadDocument(ACadVersion.AC1015);
  doc.header!.insUnits = UnitsType.Millimeters;
  doc.header!.splineType = 6;
  const layers = new Map<string, Layer>([...doc.layers!].map((l) => [l.name, l]));
  for (const l of from.layers!) if (!layers.has(l.name)) { const copy = l.clone() as Layer; doc.layers!.add(copy); layers.set(l.name, copy); }
  const style = [...doc.textStyles!][0]!;
  for (const e of from.entities!) {
    const copy = e.clone() as Entity;
    copy.layer = layers.get(e.layer?.name ?? '0') ?? layers.get('0')!;
    if ('style' in copy) (copy as TextEntity).style = style;
    doc.entities!.add(copy);
  }
  return new Uint8Array(DwgWriter.writeToBuffer(doc));
}
