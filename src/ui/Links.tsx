import { editLink, jointsOf, linksOf, PLAIN_DN, reliefOfBypass, removeLinks } from '../core/links';
import type { Link } from '../core/model';
import { PIPE_SIZES } from '../core/pipes';
import { SYSTEMS, system } from '../core/systems';
import { fmt, nameOf } from '../i18n';
import { useApp } from './context';
import { Pick, Row, Text } from './fields';

/** Properties of a pipe that joins two selected components. */
export function LinkProps({ id }: { id: string }) {
  const { sol, lang, t, change, select } = useApp();
  const d = sol.design;
  const l = d.links!.find((x) => x.id === id)!;
  const r = linksOf(d, sol.net, sol.geo, sol.sizes).find((x) => x.link.id === id);
  const set = (p: Partial<Link>) => change(editLink(d, id, p));
  const k = lang === 'de' ? 0 : 1;
  const flow = { in: t('Eintritt', 'inlet'), out: t('Austritt', 'outlet'), '': '' };
  const end = (side: 'a' | 'b') => {
    const e = l[side];
    const list = jointsOf(d, sol.net, sol.geo, e.id);
    const known = list.some((j) => j.port === e.port);
    const label = side === 'a' ? t('Von', 'From') : t('Nach', 'To');
    return <>
      <Row label={label}><button className="link" onClick={() => select(e.id)}>{nameOf(sol, e.id, lang)}</button></Row>
      {(list.length > 1 || (list.length > 0 && !known)) && <Pick label={`${t('Anschluss', 'Connection')}, ${label}`} value={e.port} options={[...(known ? [] : [[e.port, e.port.startsWith('t:') ? t('Abzweig auf der Leitung', 'Branch on the pipe') : t('angenommen', 'assumed')] as const]), ...list.map((j) => [j.port, j.no ? `${j.no}${j.flow ? `, ${flow[j.flow]}` : ''}, ${t('Höhe', 'height')} ${fmt(lang, j.at[2], 2)} m` : flow[j.flow]] as const)]} onChange={(port) => set({ [side]: { ...e, port } })} />}
    </>;
  };
  return <div className="scroll"><section><h2>{l.name}</h2>
    {!r && <div className="note error"><b>{t('Ein Ende fehlt', 'One end is missing')}</b>{t('Das Bauteil oder sein Anschluss gibt es nicht mehr. Verbindung löschen oder neu verbinden.', 'The component or its connection no longer exists. Delete the pipe or connect again.')}</div>}
    {r?.assumed && <div className="note"><b>{t('Anschlusspunkt angenommen', 'Connection point assumed')}</b>{t('Das Produkt hat dort keine passenden Anschlussdaten. Der Punkt liegt auf der Hülle.', 'The product has no suitable connection data there. The point lies on its envelope.')}</div>}
    <Text label={t('Name', 'Name')} value={l.name} onChange={(name) => name.trim() && set({ name })} />
    {end('a')}{end('b')}
    <div className="addrow"><button onClick={() => set({ a: l.b, b: l.a })}>{t('Fließrichtung umkehren', 'Reverse the flow')}</button></div>
    <Pick label="System" value={l.sys} options={SYSTEMS.filter((x) => x.trade !== 'elec').map((x) => [x.id, `${system(d.library, x.id).code} ${x.name[k]}`] as const)} onChange={(sys) => set({ sys })} />
    <Pick label={t('Nennweite', 'Nominal size')} value={l.dn === null ? '' : String(l.dn)} options={[['', `${t('automatisch', 'automatic')}${r ? `: DN ${r.dn}` : ''}`], ...PIPE_SIZES[d.rules.material].map((s) => [String(s.dn), `DN ${s.dn}`] as const)]} onChange={(v) => set({ dn: v ? Number(v) : null })} />
    {r?.guessed && <p className="muted">{t(`Kein Produkt nennt eine Anschlussgröße. DN ${PLAIN_DN} ist eine Annahme.`, `No product states a connection size. DN ${PLAIN_DN} is an assumption.`)}</p>}
    {r && <><Row label={t('Länge', 'Length')}>{fmt(lang, r.length, 2)} m</Row><Row label={t('Bögen', 'Elbows')}>{r.elbows}</Row></>}
    <p className="muted">{t('Die Leitung folgt, wenn ein Bauteil bewegt wird. Sie steht in 3D, Grundriss, Kollisionsprüfung, Stückliste und CAD-Dateien. Volumenstrom und Druckverlust sind nicht berechnet.', 'The pipe follows when a component is moved. It is in 3D, floor plan, clash test, bill of materials and CAD files. Flow and pressure loss are not calculated.')}</p>
    <button className="danger" onClick={() => { change(removeLinks(d, [id])); select(null); }}>{t('Verbindung löschen', 'Delete connection')}</button>
  </section></div>;
}

/** Properties of the pipe between a relief valve and the other side of its circuit. */
export function BypassProps({ id }: { id: string }) {
  const { sol, lang, t, select } = useApp();
  const r = linksOf(sol.design, sol.net, sol.geo, sol.sizes).find((x) => x.link.id === id);
  if (!r) return null;
  const valve = reliefOfBypass(id)!;
  const s = system(sol.design.library, r.link.sys);
  return <div className="scroll"><section><h2>{nameOf(sol, id, lang)}</h2>
    <Row label={t('Von', 'From')}><button className="link" onClick={() => select(valve)}>{nameOf(sol, valve, lang)}</button></Row>
    <Row label={t('Nach', 'To')}><button className="link" onClick={() => select(r.link.b.id)}>{nameOf(sol, r.link.b.id, lang)}</button></Row>
    <Row label="System">{s.code} {s.name[lang === 'de' ? 0 : 1]}</Row>
    <Row label={t('Nennweite', 'Nominal size')}>DN {r.dn}</Row>
    <Row label={t('Länge', 'Length')}>{fmt(lang, r.length, 2)} m</Row><Row label={t('Bögen', 'Elbows')}>{r.elbows}</Row>
    <p className="muted">{t('Das Programm legt diese Leitung selbst. Sie folgt dem Ventil und verschwindet mit ihm. Die Nennweite ist die des Ventils, der Anschlusspunkt am Ventil ist angenommen. Im Auslegungspunkt ist das Ventil geschlossen.', 'The program lays this pipe by itself. It follows the valve and disappears with it. The nominal size is that of the valve; the connection point on the valve is assumed. At the design point the valve is closed.')}</p>
  </section></div>;
}
