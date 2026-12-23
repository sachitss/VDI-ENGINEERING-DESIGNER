import type { ProductShape } from '../core/model';
import { useApp } from './context';
import type { Detail } from './solids';

/** Symbol / coarse 970.02 / fine 970.03. With a shape, levels the manufacturer does not supply are disabled. */
export function DetailSwitch({ shape }: { shape?: ProductShape }) {
  const { t, vis, setVis } = useApp();
  const all: [Detail, string, string][] = [['envelope', t('Symbol', 'Symbol'), t('Vereinfachte Körper ohne Herstellergeometrie', 'Simplified bodies without manufacturer geometry')], ['coarse', t('Grob', 'Coarse'), 'VDI 3805, 970.02 (G)'], ['fine', t('Fein', 'Fine'), 'VDI 3805, 970.03 (D)']];
  const list = shape ? all.slice(1) : all;
  const only = shape && (!shape.fine ? 'coarse' : !shape.coarse ? 'fine' : null);
  const now = only ?? (shape && vis.detail === 'envelope' ? 'coarse' : vis.detail);
  return (
    <div className="seg" role="group" aria-label={t('Darstellung nach VDI 3805', 'VDI 3805 level of detail')}>
      {list.map(([k, l, tip]) => <button key={k} aria-pressed={now === k} title={shape && only && only !== k ? t('Vom Hersteller nicht geliefert', 'Not supplied by the manufacturer') : tip} disabled={!!only && only !== k} onClick={() => setVis({ detail: k })}>{l}</button>)}
    </div>
  );
}
