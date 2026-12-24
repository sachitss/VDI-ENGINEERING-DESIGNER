import { useState } from 'react';
import type { Issue } from '../core/checks';
import { fixOf } from '../core/fixes';
import { useApp } from './context';

/** Remedy the user can start from a finding; one undo step. */
export function FixButton({ issue }: { issue: Issue }) {
  const { sol, t, change } = useApp();
  const [failed, setFailed] = useState<unknown>(null);
  const fix = fixOf(sol, issue);
  if (!fix) return null;
  if (failed === sol) return <i className="muted">{t('Keine freie Stelle im Raum gefunden. Raum vergrößern.', 'No free place found in the room. Enlarge the room.')}</i>;
  return <button className="fix" onClick={() => { const next = fix.run(); if (next) change(next); else setFailed(sol); }}>{t(...fix.label)}</button>;
}
