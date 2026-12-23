import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { shaded, stl } from './mesh';
import { build, FAMILIES, fit, flangedJoint, jointPrims, options, type FamilyId, type Params, type Prim, type Tone } from './parts';

type Lang = 'de' | 'en';
const TONES: Record<Tone, number> = { steel: 0x9aa7ad, dark: 0x4a5359, thread: 0x7f8b91, seal: 0x2c7a5b, body: 0x4f7285, accent: 0xb4532f };

function Viewer({ prims, view, label }: { prims: Prim[]; view: string; label: string }) {
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<{ show: (p: Prim[], fresh: boolean) => void } | null>(null);
  const last = useRef('');
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const el = host.current!;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); } catch { setFailed(true); return; }
    renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8fa0a6, 2.4));
    const camera = new THREE.PerspectiveCamera(32, 1, 1, 50_000);
    const sun = new THREE.DirectionalLight(0xffffff, 2.2);
    camera.add(sun); sun.position.set(-0.6, 1, 0.8); scene.add(camera);
    const controls = new OrbitControls(camera, renderer.domElement);
    let group = new THREE.Group();
    let queued = 0;
    const render = () => { queued ||= requestAnimationFrame(() => { queued = 0; renderer.render(scene, camera); }); };
    controls.addEventListener('change', render);
    const ro = new ResizeObserver(() => { renderer.setSize(el.clientWidth, el.clientHeight); camera.aspect = el.clientWidth / Math.max(1, el.clientHeight); camera.updateProjectionMatrix(); render(); });
    ro.observe(el);
    const clear = () => { scene.remove(group); group.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material | undefined)?.dispose?.(); }); };
    api.current = { show: (list, fresh) => {
      clear();
      group = new THREE.Group();
      for (const p of list) {
        const g = shaded(p);
        group.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: TONES[p.tone], roughness: 0.5, metalness: 0.25 })));
        group.add(new THREE.LineSegments(new THREE.EdgesGeometry(g, 28), new THREE.LineBasicMaterial({ color: 0x223036, transparent: true, opacity: 0.45 })));
      }
      group.rotation.x = -Math.PI / 2; // parts are z-up
      scene.add(group);
      if (fresh) {
        const s = new THREE.Box3().setFromObject(group).getBoundingSphere(new THREE.Sphere());
        const d = s.radius / Math.sin((16 * Math.PI) / 180) / Math.min(1, camera.aspect);
        camera.position.copy(s.center).add(new THREE.Vector3(0.75, 0.62, 0.9).normalize().multiplyScalar(d));
        camera.near = d / 100; camera.far = d * 10; camera.updateProjectionMatrix();
        controls.target.copy(s.center); controls.update();
      }
      render();
    } };
    return () => { ro.disconnect(); cancelAnimationFrame(queued); clear(); controls.dispose(); renderer.dispose(); renderer.domElement.remove(); api.current = null; };
  }, []);
  useEffect(() => { api.current?.show(prims, last.current !== view); last.current = view; }, [prims, view]);
  return <>{failed ? <div className="empty">WebGL ✕</div> : null}<div ref={host} className="three" role="img" aria-label={label} /></>;
}

const save = (name: string, data: BlobPart, type: string) => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
};

export function PartsApp() {
  const [lang, setLang] = useState<Lang>(() => (navigator.language.startsWith('de') ? 'de' : 'en'));
  const [family, setFamily] = useState<FamilyId>('joint');
  const [params, setParams] = useState<Params>({ dn: 80, pn: 16, dn2: 50, d: 16, L: 65, din: false });
  const [blind, setBlind] = useState(false);
  const [washers, setWashers] = useState(true);
  const [exploded, setExploded] = useState(false);
  const t = (de: string, en: string) => (lang === 'de' ? de : en);
  const n = (x: number) => x.toLocaleString(lang, { maximumFractionDigits: 2 });
  useEffect(() => { document.documentElement.lang = lang; document.title = `${t('Normteile', 'Standard parts')} – VDI Engineering Designer`; }, [lang]);

  const o = options(family, params);
  const set = (p: Partial<Params>) => setParams((q) => fit(family, { ...q, ...p }));
  const choose = (id: FamilyId) => { setFamily(id); setParams((q) => fit(id, q)); };
  const joint = useMemo(() => {
    if (family !== 'joint') return null;
    const opt = { din: params.din, washers: washers ? 2 as const : 0 as const, blind };
    try { return { data: flangedJoint(params.dn, params.pn, opt), prims: jointPrims(params.dn, params.pn, opt, exploded ? params.dn * 0.35 + 45 : 0) }; } catch { return { data: null, prims: [] as Prim[] }; }
  }, [family, params, washers, blind, exploded]);
  const part = useMemo(() => (family === 'joint' ? null : build(family, params)), [family, params]);
  const prims = joint?.prims ?? part!.prims;
  const title = part?.designation ?? t(`Flanschverbindung DN ${params.dn} PN ${params.pn}`, `Flanged joint DN ${params.dn} PN ${params.pn}`);
  const id = part?.id ?? `Flanschverbindung_DN${params.dn}_PN${params.pn}`;

  const csv = () => {
    const rows = joint?.data
      ? [[t('Menge', 'Quantity'), t('Bezeichnung', 'Designation'), t('Norm', 'Standard')], ...joint.data.items.map((i) => [String(i.qty), i.part.designation, i.part.standard])]
      : [[t('Maß', 'Symbol'), t('Benennung', 'Name'), t('Wert', 'Value'), t('Einheit', 'Unit')], ...part!.dims.map((d) => [d.key, d[lang], n(d.value), d.unit ?? 'mm'])];
    save(`${id}.csv`, `\ufeff${rows.map((r) => r.map((c) => `"${c.replaceAll('"', '""')}"`).join(';')).join('\r\n')}`, 'text/csv');
  };
  const pick = (label: string, list: number[] | undefined, value: number, on: (v: number) => void, pre = '') => list && (
    <label>{label}<select value={value} onChange={(e) => on(Number(e.target.value))}>{list.map((v) => <option key={v} value={v}>{pre}{v}</option>)}</select></label>
  );

  return (
    <div className="papp">
      <header className="top">
        <strong className="brand">{t('Normteile', 'Standard parts')}</strong>
        <span className="spacer" />
        <button onClick={() => setLang(lang === 'de' ? 'en' : 'de')} aria-label={t('Switch to English', 'Auf Deutsch umschalten')}>{lang === 'de' ? 'EN' : 'DE'}</button>
      </header>
      <nav className="left" aria-label={t('Bauteile', 'Parts')}><div className="scroll">
        {FAMILIES.map((g) => <div key={g.group.en}><h3>{g.group[lang]}</h3><ul className="tree">{g.items.map((i) => <li key={i.id}><button className={i.id === family ? 'on' : ''} aria-current={i.id === family} onClick={() => choose(i.id)}>{i[lang]}</button></li>)}</ul></div>)}
      </div></nav>
      <main>
        <div className="sizes">
          {pick('DN', o.dn, params.dn, (dn) => set({ dn }))}
          {pick(t('auf DN', 'to DN'), o.dn2, params.dn2, (dn2) => set({ dn2 }))}
          {pick('PN', o.pn, params.pn, (pn) => set({ pn: pn as Params['pn'] }))}
          {pick(t('Gewinde', 'Thread'), o.d, params.d, (d) => set({ d }), 'M')}
          {pick(t('Länge', 'Length'), o.L, params.L, (L) => set({ L }))}
          {o.din && <label>{t('Reihe', 'Series')}<select value={params.din ? 'din' : 'iso'} onChange={(e) => set({ din: e.target.value === 'din' })}><option value="iso">ISO</option><option value="din">{t('DIN (alt)', 'DIN (former)')}</option></select></label>}
          {family === 'joint' && <>
            <label className="tick"><input type="checkbox" checked={blind} onChange={(e) => setBlind(e.target.checked)} />{t('Blindflansch', 'Blind flange')}</label>
            <label className="tick"><input type="checkbox" checked={washers} onChange={(e) => setWashers(e.target.checked)} />{t('Scheiben', 'Washers')}</label>
            <label className="tick"><input type="checkbox" checked={exploded} onChange={(e) => setExploded(e.target.checked)} />{t('Explosionsansicht', 'Exploded view')}</label>
          </>}
        </div>
        <div className="canvas-wrap"><Viewer prims={prims} view={`${id}|${exploded}|${blind}`} label={title} /></div>
      </main>
      <aside className="right"><div className="scroll">
        <section>
          <h2>{title}</h2>
          {part && <p className="muted">{part.standard}</p>}
          {joint?.data && <table><thead><tr><th>{t('Bezeichnung', 'Designation')}</th><th className="n">{t('Menge', 'Qty')}</th></tr></thead><tbody>{joint.data.items.map((i) => <tr key={i.part.id}><td>{i.part.designation}</td><td className="n">{i.qty}</td></tr>)}</tbody></table>}
          {joint && !joint.data && <div className="note warning">{t('Für diese Kombination ist keine bestätigte Blindflanschdicke oder Schraubenlänge hinterlegt.', 'No confirmed blind flange thickness or bolt length is stored for this combination.')}</div>}
          {part && <table><tbody>{part.dims.map((d) => <tr key={d.key}><td className="sym">{d.key}</td><td>{d[lang]}</td><td className="n">{n(d.value)}{d.unit === '' ? '' : ' mm'}</td></tr>)}</tbody></table>}
          <div className="addrow"><button className="primary" disabled={!prims.length} onClick={() => save(`${id}.stl`, stl(prims), 'model/stl')}>{t('STL speichern', 'Save STL')}</button><button disabled={!prims.length} onClick={csv}>{joint ? t('Stückliste CSV', 'Parts list CSV') : t('Maße CSV', 'Dimensions CSV')}</button></div>
        </section>
        <section>
          {joint?.data && <div className="note"><b>{t('Schraubenlänge', 'Bolt length')}</b>{t(
            `Klemmlänge ${n(joint.data.grip)} mm; mit ${joint.data.washers ? 'Scheiben, ' : ''}Mutter und einem Gewindegang mindestens ${n(joint.data.required)} mm. Gewählt: ${joint.data.bolt.L} mm. Festigkeit und Anziehmoment sind nicht berechnet.`,
            `Grip ${n(joint.data.grip)} mm; with ${joint.data.washers ? 'washers, ' : ''}nut and one thread pitch at least ${n(joint.data.required)} mm. Selected: ${joint.data.bolt.L} mm. Strength and tightening torque are not calculated.`)}</div>}
          {(part?.schematic ?? []).map((s) => <div className="note" key={s.en}>{s[lang]}</div>)}
          <p className="muted">{t('Maße aus öffentlichen Tabellen abgeglichen, nicht gegen die Originalnormen geprüft. Vor Bestellung oder Fertigung mit der gültigen Norm vergleichen.', 'Dimensions cross-checked against public tables, not against the original standards. Compare with the current standard before ordering or manufacture.')}</p>
        </section>
      </div></aside>
    </div>
  );
}
