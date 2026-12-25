import { useEffect, useMemo, useRef, useState } from 'react';
import type { Vec3 } from '../core/geometry';
import { frameOf } from '../core/building';
import { likeBelow, bestSecond, MANY_ROOMS, outsidePose, poseAt, RATE, roomIn, WALK, walkOf, type Pose, type Take, type Walk } from '../core/walk';
import { BRANDING, type Branding } from '../io/sheet';
import { fmt } from '../i18n';
import { Dialog } from './Dialog';
import { Check, Pick } from './fields';
import { useApp } from './context';
import { record, wayFor, type Film } from './film';
import { kept, keep } from './print';
import { Stage, STAGE, type Light } from './stage';

interface FilmSet {
  light: Light; ground: boolean;
  /** Size of a still picture and of the film: height in points. */
  still: string; size: string; fps: string; speed: string; short: boolean;
  look: boolean; captions: boolean; cards: boolean; logo: boolean;
}
const FILM: FilmSet = { ...STAGE, still: '2160', size: '1080', fps: '30', speed: '1.1', look: true, short: true, captions: true, cards: true, logo: true };
const [CARD, END, FADE] = [3, 2.5, 0.5];
type Scene = { kind: 'card' | 'end'; seconds: number } | { kind: 'take'; take: Take; seconds: number };

/** Still pictures and a film through the house. */
export function FilmDialog({ start, onClose, save, keepFilm }: { start: 'picture' | 'film'; onClose: () => void; save: (name: string, data: ArrayBuffer | Blob, type: string) => void; /** Kept for the presentation. */ keepFilm: (f: Film) => void }) {
  const { t, lang, sol, project, vis } = useApp();
  const [tab, setTab] = useState(start);
  const [set, setSet0] = useState<FilmSet>(() => kept('ved-film', FILM));
  const change = (x: Partial<FilmSet>) => { const n = { ...set, ...x }; setSet0(n); keep('ved-film', n); };
  const brand = useMemo(() => kept<Branding>('ved-branding', BRANDING), []);
  const [stage, setStage] = useState<Stage | null>(null);
  const [failed, setFailed] = useState(false);
  const house = sol.design.building;
  // Storeys that repeat another one start switched off, or the film of an office building lasts hours.
  const [off, setOff] = useState<string[]>(() => (house ? [...likeBelow(house).keys()].map((i) => `storey${i}`) : []));
  const many = !!house?.storeys.some((s) => s.rooms.length >= MANY_ROOMS);
  const [own, setOwn] = useState<Take | null>(null);
  const [now, setNow] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [free, setFree] = useState(false);
  const [taping, setTaping] = useState(false);
  const [busy, setBusy] = useState<number | null>(null);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const [type, setType] = useState<'mp4' | 'webm' | null | undefined>(undefined);
  const view = useRef<HTMLCanvasElement>(null);
  const stop = useRef<AbortController | null>(null);
  const logo = useRef<HTMLImageElement | null>(null);

  const roomName = (id: string | null) => house?.storeys.flatMap((s) => s.rooms).find((r) => r.id === id);

  useEffect(() => {
    let s: Stage | null = null;
    // The window opens first; building the scene takes a moment.
    const h = setTimeout(() => { try { s = new Stage(sol, vis, { light: set.light, ground: set.ground }); setStage(s); } catch { setFailed(true); } }, 30);
    return () => { clearTimeout(h); s?.dispose(); setStage(null); };
  }, [sol]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!brand.logo) return; const i = new Image(); i.onload = () => { logo.current = i; }; i.src = brand.logo; }, [brand]);
  useEffect(() => { const h = Number(set.size); void wayFor((h * 16) / 9, h, Number(set.fps)).then((w) => setType(w?.type ?? null)); }, [set.size, set.fps]);
  useEffect(() => () => stop.current?.abort(), []);

  const walk = useMemo((): Walk => (stage ? walkOf(sol, stage.box, { ...WALK, speed: Number(set.speed), look: set.look, short: set.short }) : { takes: [], missed: [] }), [stage, sol, set.speed, set.look, set.short]);
  const takeName = (x: Take) => (x.id === 'own' ? t('Eigener Weg', 'Own walk') : x.kind === 'outside' ? t('Flug um das Haus', 'Flight round the house') : x.kind === 'services' ? t('Technik im durchsichtigen Haus', 'Services in the see-through house') : `${t('Rundgang', 'Walk')} ${house!.storeys[x.storey!]!.name}`);
  const offered = own ? [...walk.takes, own] : walk.takes;
  const takes = offered.filter((x) => !off.includes(x.id));
  const scenes: Scene[] = [...(set.cards ? [{ kind: 'card', seconds: CARD } as Scene] : []), ...takes.map((take): Scene => ({ kind: 'take', take, seconds: take.seconds })), ...(set.cards ? [{ kind: 'end', seconds: END } as Scene] : [])];
  const total = scenes.reduce((a, x) => a + x.seconds, 0);

  // ---- Still pictures ----
  const poses = useMemo(() => {
    if (!stage) return [];
    const frame = house && frameOf(house);
    // The front lies towards larger y, the right side towards larger x.
    const around = (id: string, name: string, a: number, up: number, kind: Take['kind'] = 'outside') => ({ id, name, kind, doors: [] as string[], pose: outsidePose(stage.box, a, up) });
    return [
      around('fr', t('Vorne rechts', 'Front right'), Math.PI * 0.32, 0.3), around('fl', t('Vorne links', 'Front left'), Math.PI * 0.68, 0.3), around('br', t('Hinten rechts', 'Back right'), -Math.PI * 0.32, 0.3), around('bl', t('Hinten links', 'Back left'), -Math.PI * 0.68, 0.3),
      around('top', t('Von oben', 'From above'), Math.PI * 0.4, 1.05), around('eye', t('Von der Straße', 'From the street'), Math.PI * 0.4, 0.06), around('sv', t('Technik im durchsichtigen Haus', 'Services in the see-through house'), Math.PI * 0.32, 0.3, 'services'),
      ...walk.takes.filter((x) => x.kind === 'storey').flatMap((x) => {
        const seen = new Set<string>();
        return x.rooms.flatMap((q, i) => { const end = x.rooms[i + 1]?.from ?? x.seconds; if (seen.has(q.room) || end - q.from < 3) return []; seen.add(q.room); return [{ id: `r${q.room}`, name: `${roomName(q.room)?.name ?? ''} (${house!.storeys[x.storey!]!.name})`, kind: x.kind, doors: x.doors, pose: poseAt(x, roomName(q.room) ? bestSecond(x, roomName(q.room)!, frame!.ox, frame!.oy, q.from, end) : q.from + (end - q.from) * 0.55) }]; });
      }),
    ];
  }, [stage, walk, lang]); // eslint-disable-line react-hooks/exhaustive-deps
  const [picked, setPicked] = useState('fr');
  const shot = poses.find((x) => x.id === picked) ?? poses[0];
  /** What the mouse made of the chosen view. */
  const [turned, setTurned] = useState<Pose | null>(null);
  useEffect(() => setTurned(null), [picked, poses]);
  const pose = turned ?? shot?.pose;

  // ---- Drawing ----
  const text = (c: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, bold = false, align: CanvasTextAlign = 'left') => { c.font = `${bold ? 700 : 400} ${size}px Inter, "Segoe UI", Arial, sans-serif`; c.textAlign = align; c.fillText(s, x, y); };
  const badge = (c: CanvasRenderingContext2D, W: number, x: number, y: number, h: number, right = true) => {
    const i = logo.current;
    if (!i) return;
    const w = (i.naturalWidth / i.naturalHeight) * h;
    c.fillStyle = 'rgb(255 255 255 / .82)';
    const pad = h * 0.25;
    const left = right ? W - x - w : x;
    c.fillRect(left - pad, y - pad, w + 2 * pad, h + 2 * pad);
    c.drawImage(i, left, y, w, h);
  };
  const card = (c: CanvasRenderingContext2D, W: number, H: number, end: boolean) => {
    const u = H / 1080;
    c.fillStyle = '#f5f7f8'; c.fillRect(0, 0, W, H);
    c.fillStyle = brand.colour; c.fillRect(0, H * 0.62, W, 8 * u);
    const i = logo.current;
    if (i) { const h = 120 * u; c.drawImage(i, 120 * u, 110 * u, (i.naturalWidth / i.naturalHeight) * h, h); }
    c.fillStyle = '#16232a';
    const title = project.sheet?.title || project.name;
    let size = 84 * u;
    c.font = `700 ${size}px Inter, "Segoe UI", Arial, sans-serif`;
    size *= Math.min(1, (W - 240 * u) / c.measureText(title).width);
    text(c, title, 120 * u, H * 0.52, size, true);
    c.fillStyle = '#50636c';
    const second = end ? t('Vorläufige Auslegung, vor der Ausführung fachlich prüfen', 'Preliminary design, to be reviewed before construction') : [project.sheet?.subtitle, project.sheet?.site].filter(Boolean).join(', ') || t('Rundgang durch Haus und Technik', 'Walk through the house and its services');
    text(c, second, 120 * u, H * 0.585, 34 * u);
    text(c, [brand.company, project.sheet?.client && `${t('für', 'for')} ${project.sheet.client}`].filter(Boolean).join(', '), 120 * u, H * 0.7, 30 * u);
  };
  /** Name, size and heating of the room, in the lower left corner. */
  const caption = (c: CanvasRenderingContext2D, H: number, x: Take, second: number) => {
    const u = H / 1080;
    const r = roomName(roomIn(x, second));
    const [head, sub] = r ? [r.name, [`${fmt(lang, r.l * r.w, 1)} m²`, ...heatOf(r.id)].join('  ·  ')] : [takeName(x), project.name];
    c.font = `700 ${40 * u}px Inter, "Segoe UI", Arial, sans-serif`;
    const w1 = c.measureText(head).width;
    c.font = `400 ${27 * u}px Inter, "Segoe UI", Arial, sans-serif`;
    const w = Math.max(w1, c.measureText(sub).width) + 60 * u;
    c.fillStyle = 'rgb(16 28 34 / .72)'; c.fillRect(48 * u, H - 172 * u, w, 118 * u);
    c.fillStyle = brand.colour; c.fillRect(48 * u, H - 172 * u, 8 * u, 118 * u);
    c.fillStyle = '#fff'; text(c, head, 76 * u, H - 118 * u, 40 * u, true);
    c.fillStyle = '#d5e0e4'; text(c, sub, 76 * u, H - 76 * u, 27 * u);
  };
  const heatOf = (room: string): string[] => {
    const q = roomName(room)!;
    const st = house!.storeys.find((x) => x.rooms.includes(q))!;
    const list = sol.design.circuits.flatMap((k) => k.consumers.filter((u) => u.place && u.place.storey === st.id && u.place.x >= q.x && u.place.x <= q.x + q.l && u.place.y >= q.y && u.place.y <= q.y + q.w).map((u) => ({ k, u })));
    const rads = list.filter((x) => x.k.type === 'radiator');
    const floor = list.filter((x) => x.k.type === 'floor');
    return [...(rads.length ? [`${rads.length} ${rads.length === 1 ? t('Heizkörper', 'radiator') : t('Heizkörper', 'radiators')} ${fmt(lang, rads.reduce((a, x) => a + x.u.loadKw, 0) * 1000, 0)} W`] : []), ...(floor.length ? [`${t('Fußbodenheizung', 'floor heating')} ${fmt(lang, floor.reduce((a, x) => a + x.u.loadKw, 0) * 1000, 0)} W`] : [])];
  };
  const film = (canvas: HTMLCanvasElement, second: number) => {
    const c = canvas.getContext('2d')!;
    const [W, H] = [canvas.width, canvas.height];
    let at = Math.min(second, total - 1e-3);
    const scene = scenes.find((x) => { if (at < x.seconds) return true; at -= x.seconds; return false; });
    if (!scene || !stage) return;
    if (scene.kind !== 'take') card(c, W, H, scene.kind === 'end');
    else {
      stage.resize(W, H);
      stage.draw(poseAt(scene.take, at), scene.take);
      c.drawImage(stage.canvas, 0, 0);
      if (set.captions) caption(c, H, scene.take, at);
      if (set.logo) badge(c, W, 48 * (H / 1080), 44 * (H / 1080), 58 * (H / 1080));
    }
    // Every scene comes out of white and goes back into it.
    // The first picture stays clear: players show it as the cover of the film.
    const fade = Math.max(0, scene === scenes[0] ? 0 : 1 - at / FADE, 1 - (scene.seconds - at) / FADE);
    if (fade > 0 && scenes.length > 1) { c.fillStyle = `rgb(255 255 255 / ${Math.min(1, fade)})`; c.fillRect(0, 0, W, H); }
  };
  const still = (canvas: HTMLCanvasElement) => {
    if (!stage || !shot || !pose) return;
    stage.resize(canvas.width, canvas.height);
    stage.draw(pose, shot);
    canvas.getContext('2d')!.drawImage(stage.canvas, 0, 0);
  };
  const walker = useRef<Pose>({ eye: [0, 0, 1.6], yaw: 0, pitch: 0 });
  const tape = useRef<Pose[]>([]);
  const keys = useRef(new Set<string>());
  /** Doors stand open for a free walk. */
  const everyDoor = useMemo(() => house?.storeys.flatMap((s) => s.openings.filter((o) => o.kind === 'door').map((o) => o.id)) ?? [], [house]);
  const storeyTake = { kind: 'storey' as const, doors: everyDoor };
  const drawFree = () => { const el = view.current; if (!el || !stage) return; stage.resize(el.width, el.height); stage.draw(walker.current, storeyTake); el.getContext('2d')!.drawImage(stage.canvas, 0, 0); };

  // The preview: small, so that it moves smoothly also on simple graphics cards.
  useEffect(() => { stage?.set({ light: set.light, ground: set.ground }); }, [stage, set.light, set.ground]);
  useEffect(() => {
    const el = view.current;
    if (!stage || !el || busy !== null || free) return;
    if (tab === 'picture') still(el); else film(el, now);
  });
  const clock = useRef(0);
  useEffect(() => {
    if (!playing || !stage) return;
    let frame = 0;
    clock.current = performance.now() - now * 1000;
    const step = () => { const s = (performance.now() - clock.current) / 1000; if (s >= total) { setNow(0); setPlaying(false); return; } setNow(s); frame = requestAnimationFrame(step); };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [playing, stage, total]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- Own walk ----
  useEffect(() => {
    if (!free || !stage) return;
    const el = view.current!;
    el.focus();
    let frame = 0;
    let last = performance.now();
    let rest = 0;
    let before: Pose = { ...walker.current, eye: [...walker.current.eye] };
    const step = () => {
      const at = performance.now();
      // A pause of the computer is no step; a slow graphics card still walks at true speed.
      const dt = Math.min(0.5, (at - last) / 1000);
      last = at;
      const k = keys.current;
      const p = walker.current;
      const on = (...x: string[]) => (x.some((q) => k.has(q)) ? 1 : 0);
      const [go, side, turn, lift] = [on('w', 'arrowup') - on('s', 'arrowdown'), on('d') - on('a'), on('arrowright', 'e') - on('arrowleft', 'q'), on('pageup') - on('pagedown')];
      const v = Number(set.speed) * 1.4 * (k.has('shift') ? 2.5 : 1) * dt;
      p.yaw += turn * 1.4 * dt;
      p.eye = [p.eye[0] + (Math.cos(p.yaw) * go - Math.sin(p.yaw) * side) * v, p.eye[1] + (Math.sin(p.yaw) * go + Math.cos(p.yaw) * side) * v, p.eye[2] + lift * v];
      drawFree();
      rest += dt;
      // Equal steps of time on the tape, also between two slow pictures.
      while (rest >= 1 / RATE) {
        rest -= 1 / RATE;
        const f = Math.min(1, Math.max(0, 1 - rest / dt));
        const mix = (a: number, b: number) => a + (b - a) * f;
        if (taping) tape.current.push({ eye: p.eye.map((q, i) => mix(before.eye[i]!, q)) as Vec3, yaw: mix(before.yaw, p.yaw), pitch: mix(before.pitch, p.pitch) });
      }
      before = { eye: [...p.eye], yaw: p.yaw, pitch: p.pitch };
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(frame); keys.current.clear(); };
  }, [free, stage, taping]); // eslint-disable-line react-hooks/exhaustive-deps
  const beginFree = () => {
    // Starts where the preview stands, or in the first room.
    setPlaying(false);
    let at = now;
    const scene = scenes.find((x) => { if (at < x.seconds) return true; at -= x.seconds; return false; });
    const here = scene?.kind === 'take' && scene.take.kind === 'storey' ? poseAt(scene.take, at) : walk.takes.find((x) => x.kind === 'storey') ? poseAt(walk.takes.find((x) => x.kind === 'storey')!, 1) : walk.takes[0]!.poses[0]!;
    walker.current = { ...here, eye: [...here.eye] };
    setFree(true);
  };
  /** Ends the recording and the walking, so that the film can be made at once. */
  const endTape = () => {
    setTaping(false); setFree(false);
    const poses = tape.current;
    tape.current = [];
    if (poses.length < RATE) { setNote({ text: t('Der Weg ist kürzer als eine Sekunde und wurde nicht behalten.', 'The walk is shorter than a second and was not kept.') }); return; }
    setOwn({ id: 'own', kind: 'storey', seconds: (poses.length - 1) / RATE, poses, rooms: [], doors: everyDoor });
    setNote({ text: t('Der eigene Weg steht jetzt in der Liste der Szenen.', 'Your own walk is now in the list of scenes.') });
  };

  // ---- Mouse in the preview ----
  const drag = useRef<{ x: number; y: number } | null>(null);
  const move = (dx: number, dy: number) => {
    const a = 0.0045;
    if (free) { const p = walker.current; p.yaw -= dx * a; p.pitch = Math.max(-1.3, Math.min(1.3, p.pitch + dy * a)); return; }
    if (tab !== 'picture' || !shot || !pose || !stage) return;
    if (shot.kind === 'storey') { setTurned({ ...pose, yaw: pose.yaw - dx * a, pitch: Math.max(-1.3, Math.min(1.3, pose.pitch + dy * a)) }); return; }
    const { min, max } = stage.box;
    const mid = min.map((v, k) => (v + max[k]!) / 2) as Vec3;
    const d = pose.eye.map((v, k) => v - mid[k]!) as Vec3;
    const r = Math.hypot(...d);
    const [yaw, up] = [Math.atan2(d[1], d[0]) + dx * a, Math.max(-0.1, Math.min(1.5, Math.asin(d[2] / r) + dy * a))];
    setTurned({ eye: [mid[0] + r * Math.cos(yaw) * Math.cos(up), mid[1] + r * Math.sin(yaw) * Math.cos(up), mid[2] + r * Math.sin(up)], yaw: yaw + Math.PI, pitch: -up });
  };
  const nearer = (k: number) => {
    if (tab !== 'picture' || !shot || !pose || !stage || free) return;
    if (shot.kind === 'storey') { setTurned({ ...pose, eye: [pose.eye[0] + Math.cos(pose.yaw) * k * 0.3, pose.eye[1] + Math.sin(pose.yaw) * k * 0.3, pose.eye[2]] }); return; }
    const { min, max } = stage.box;
    const mid = min.map((v, i) => (v + max[i]!) / 2) as Vec3;
    setTurned({ ...pose, eye: pose.eye.map((v, i) => mid[i]! + (v - mid[i]!) * (1 - k * 0.08)) as Vec3 });
  };
  useEffect(() => { const el = view.current; if (!el) return; const h = (e: WheelEvent) => { e.preventDefault(); wheel.current(e.deltaY < 0 ? 1 : -1); }; el.addEventListener('wheel', h, { passive: false }); return () => el.removeEventListener('wheel', h); }, []);
  const wheel = useRef(nearer);
  wheel.current = nearer;

  // ---- Files ----
  const snap = async () => {
    const h = Number(set.still);
    const c = document.createElement('canvas');
    [c.width, c.height] = [Math.round((h * 16) / 9), h];
    still(c);
    if (set.logo) badge(c.getContext('2d')!, c.width, 48 * (h / 1080), 44 * (h / 1080), 58 * (h / 1080));
    const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/png'));
    if (blob) save(`_${shot!.name.replace(/[^\p{L}\p{N}]+/gu, '_')}.png`, blob, 'image/png'); else setNote({ text: t('Das Bild ist für diese Grafikkarte zu groß.', 'The picture is too large for this graphics card.'), bad: true });
    setTurned((x) => (x ? { ...x } : x));
  };
  const make = async () => {
    setPlaying(false); setFree(false); setNote(null); setBusy(0);
    stop.current = new AbortController();
    const h = Number(set.size);
    const c = document.createElement('canvas');
    [c.width, c.height] = [(h * 16) / 9, h];
    try {
      const f = await record({ canvas: c, seconds: total, fps: Number(set.fps), signal: stop.current.signal, progress: (p) => setBusy(p), draw: (s) => film(c, s) });
      save(`_${t('Rundgang', 'walkthrough')}.${f.type}`, f.data, `video/${f.type}`);
      keepFilm(f);
      setNote({ text: t(`Film gespeichert: ${clockOf(f.seconds)}, ${f.width} × ${f.height}, ${fmt(lang, f.data.byteLength / 1e6, 1)} MB.`, `Film saved: ${clockOf(f.seconds)}, ${f.width} × ${f.height}, ${fmt(lang, f.data.byteLength / 1e6, 1)} MB.`) });
    } catch (e) {
      if (!stop.current.signal.aborted) setNote({ bad: true, text: `${t('Der Film konnte nicht aufgenommen werden', 'The film could not be recorded')}: ${e instanceof Error ? e.message : String(e)}` });
    }
    setBusy(null);
  };
  const clockOf = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s) % 60).padStart(2, '0')} min`;

  const lights: [Light, string][] = [['noon', t('Mittag', 'Noon')], ['morning', t('Morgen', 'Morning')], ['evening', t('Abend', 'Evening')], ['cloudy', t('Bewölkt', 'Cloudy')]];
  const common = <>
    <Pick label={t('Licht', 'Light')} value={set.light} options={lights} onChange={(light) => change({ light })} />
    <Check label={t('Gelände zeigen', 'Show the ground')} checked={set.ground} onChange={(ground) => change({ ground })} />
    <Check label={t('Firmenlogo oben rechts', 'Company logo in the upper right corner')} checked={set.logo} onChange={(logo) => change({ logo })} />
  </>;
  const missed = walk.missed.map((m) => roomName(m.room)?.name).filter(Boolean);
  return (
    <Dialog id="film" title={t('Rendering und Rundgang', 'Rendering and walk-through')} cls="sheets film" free onClose={onClose}>
      <div className="sheets-body">
        <div className="sheets-form">
          <nav className="tabs" role="tablist">{([['picture', t('Bild', 'Picture')], ['film', t('Film', 'Film')]] as const).map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} disabled={busy !== null} onClick={() => { setTab(k); setPlaying(false); setFree(false); }}>{l}</button>)}</nav>
          {tab === 'picture' ? <>
            <h3>{t('Blick', 'View')}</h3>
            <Pick label={t('Standort', 'Viewpoint')} value={shot?.id ?? ''} options={poses.map((x) => [x.id, x.name] as const)} onChange={setPicked} />
            <p className="quiet">{t('Mit der Maus im Bild ziehen, um den Blick zu drehen. Das Mausrad geht näher heran oder weiter weg.', 'Drag in the picture to turn the view. The mouse wheel moves nearer or further away.')}</p>
            {turned && <button onClick={() => setTurned(null)}>{t('Blick zurücksetzen', 'Reset the view')}</button>}
            <h3>{t('Aussehen', 'Look')}</h3>
            {common}
            <Pick label={t('Bildgröße', 'Picture size')} value={set.still} options={[['1080', '1920 × 1080'], ['1440', '2560 × 1440'], ['2160', '3840 × 2160 (4K)']]} onChange={(still) => change({ still })} />
          </> : <>
            <h3>{t('Szenen', 'Scenes')}</h3>
            {offered.map((x) => <Check key={x.id} label={`${takeName(x)}, ${clockOf(x.seconds)}`} checked={!off.includes(x.id)} onChange={(on) => { setOff(on ? off.filter((k) => k !== x.id) : [...off, x.id]); setNow(0); }} />)}
            {missed.length > 0 && <p className="quiet">{t('Ohne freien Weg und daher nicht im Rundgang', 'Without a free way and therefore not in the walk')}: {missed.join(', ')}</p>}
            <Pick label={t('Gehgeschwindigkeit', 'Walking speed')} value={set.speed} options={[['0.7', t('langsam', 'slow')], ['1.1', t('normal', 'normal')], ['1.8', t('schnell', 'fast')]]} onChange={(speed) => { change({ speed }); setNow(0); }} />
            {many && <Check label={t('Von gleichen Räumen nur einen besuchen', 'Visit only one of several equal rooms')} checked={set.short} onChange={(short) => { change({ short }); setNow(0); }} />}
            <Check label={t('In jedem Raum einmal umsehen', 'Look round once in every room')} checked={set.look} onChange={(look) => { change({ look }); setNow(0); }} />
            <Check label={t('Raumname, Fläche und Heizung einblenden', 'Show room name, area and heating')} checked={set.captions} onChange={(captions) => change({ captions })} />
            <Check label={t('Titel am Anfang und am Ende', 'Title at the start and at the end')} checked={set.cards} onChange={(cards) => { change({ cards }); setNow(0); }} />
            <h3>{t('Eigener Weg', 'Own walk')}</h3>
            <p className="quiet">{t('Selbst durch das Haus gehen: W A S D oder Pfeiltasten, ziehen zum Umsehen, Bild auf und Bild ab für die Höhe, Umschalt für schneller. Wände halten dabei nicht auf.', 'Walk through the house yourself: W A S D or arrow keys, drag to look round, Page Up and Page Down for the height, Shift to go faster. Walls do not stop you.')}</p>
            <div className="row">
              <button aria-pressed={free} disabled={!stage || busy !== null} onClick={() => (free ? (taping ? endTape() : setFree(false)) : beginFree())}>{free ? t('Beenden', 'Stop walking') : t('Selbst gehen', 'Walk yourself')}</button>
              {free && <button aria-pressed={taping} onClick={() => { if (taping) endTape(); else { tape.current = []; setTaping(true); } view.current?.focus(); }}>{taping ? t('Weg fertig', 'Finish recording the walk') : t('Weg aufzeichnen', 'Record the walk')}</button>}
            </div>
            <h3>{t('Aussehen und Datei', 'Look and file')}</h3>
            {common}
            <Pick label={t('Filmgröße', 'Film size')} value={set.size} options={[['720', '1280 × 720'], ['1080', '1920 × 1080 (Full HD)'], ['2160', '3840 × 2160 (4K)']]} onChange={(size) => change({ size })} />
            <Pick label={t('Bilder je Sekunde', 'Pictures per second')} value={set.fps} options={[['25', '25'], ['30', '30'], ['60', '60']]} onChange={(fps) => change({ fps })} />
            {type === null && <div className="note warning">{t('Dieses Programm kann hier keine Filme schreiben. Bitte das Windows-Programm, Microsoft Edge oder Google Chrome in aktueller Version nutzen.', 'This program cannot write films here. Please use the Windows program, Microsoft Edge or Google Chrome in a current version.')}</div>}
            {type === 'webm' && <div className="note">{t('Dieser Computer bietet kein H.264. Der Film wird eine WebM-Datei, die PowerPoint nicht einbetten kann.', 'This computer offers no H.264. The film becomes a WebM file, which PowerPoint cannot embed.')}</div>}
          </>}
        </div>
        <div className="sheets-view film-view">
          {failed ? <p>{t('Die 3D-Darstellung wird von dieser Grafikkarte nicht unterstützt.', 'This graphics card does not support the 3D display.')}</p>
            : <canvas ref={view} width={1280} height={720} tabIndex={0} aria-label={t('Vorschau', 'Preview')} className={tab === 'picture' || free ? 'turns' : ''}
              onKeyDown={(e) => { if (!free) return; if (e.key === 'Escape') { e.preventDefault(); e.nativeEvent.stopImmediatePropagation(); if (taping) endTape(); else setFree(false); return; } keys.current.add(e.key.toLowerCase()); if (e.key !== 'Tab') { e.preventDefault(); e.stopPropagation(); } }} onKeyUp={(e) => keys.current.delete(e.key.toLowerCase())} onBlur={() => keys.current.clear()}
              onPointerDown={(e) => { drag.current = { x: e.clientX, y: e.clientY }; e.currentTarget.setPointerCapture(e.pointerId); }}
              onPointerMove={(e) => { const d = drag.current; if (!d) return; const k = 1000 / e.currentTarget.clientWidth; move((e.clientX - d.x) * k, (e.clientY - d.y) * k); drag.current = { x: e.clientX, y: e.clientY }; }} onPointerUp={() => { drag.current = null; }} />}
          {!stage && !failed && <p className="quiet">{t('Das Modell wird aufgebaut …', 'Building the model …')}</p>}
          {tab === 'film' && <div className="sheet-nav film-bar"><button disabled={!stage || busy !== null || free} onClick={() => setPlaying(!playing)}>{playing ? t('Pause', 'Pause') : t('Abspielen', 'Play')}</button>
            <input type="range" aria-label={t('Stelle im Film', 'Position in the film')} min={0} max={total} step={0.1} value={Math.min(now, total)} disabled={busy !== null || free} onChange={(e) => { setPlaying(false); setNow(Number(e.target.value)); }} /><span>{clockOf(now)} / {clockOf(total)}</span></div>}
        </div>
      </div>
      {note && <div className={`note${note.bad ? ' warning' : ''}`} role="status">{note.text}</div>}
      <footer className="sheets-foot">
        {busy !== null ? <><progress value={busy} max={1} /><small>{t('Der Film wird Bild für Bild aufgenommen', 'The film is recorded picture by picture')}: {Math.round(busy * 100)} %</small><button onClick={() => stop.current?.abort()}>{t('Abbrechen', 'Cancel')}</button></>
          : <><small>{t('Farben und Licht sind eine Darstellung, keine Lichtberechnung.', 'Colours and light are an illustration, not a lighting calculation.')}</small>
            {tab === 'picture' ? <button className="primary" disabled={!stage || !shot} onClick={() => void snap()}>{t('Bild speichern', 'Save picture')}</button>
              : <button className="primary" disabled={!stage || !takes.length || !type || free} onClick={() => void make()}>{t('Film aufnehmen', 'Record film')}</button>}</>}
      </footer>
    </Dialog>
  );
}
