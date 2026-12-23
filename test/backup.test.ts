import { describe, expect, it } from 'vitest';
import type { Project } from '../src/core/model';
import { newProject } from '../src/core/template';
import { expired, fileName, newFrom, type Backup } from '../src/store/backup';

const now = new Date('2026-12-23T12:00:00');
const row = (id: number, minutesAgo: number, reason: Backup['reason'] = 'auto', project = 'p'): Backup => ({ id, project, name: 'P', at: new Date(now.getTime() - minutesAgo * 60_000).toISOString(), reason, bytes: 1 });

describe('backups', () => {
  it('keeps the newest 20, the last of each day and everything made by hand', () => {
    const today = Array.from({ length: 25 }, (_, i) => row(i + 1, i));
    expect(expired(today, now)).toEqual([21, 22, 23, 24, 25]);
    const day = 1440;
    const older = [row(30, 2 * day), row(31, 2 * day + 5), row(32, 20 * day), row(33, 30 * day, 'manual')];
    expect(expired([...today, ...older], now)).toEqual([21, 22, 23, 24, 25, 31, 32]);
    expect(expired(today.map((b, i) => ({ ...b, project: i % 2 ? 'a' : 'b' })), now)).toEqual([]);
  });
  it('names files by project and day, and by time when made by hand', () => {
    const p = { id: 'p12345abcde', name: 'Haus 1/2: Süd' };
    expect(fileName(p, now, 'auto')).toBe('Haus_1_2_Süd_abcde_2026-12-23.ved.json');
    expect(fileName(p, now, 'manual')).toBe('Haus_1_2_Süd_abcde_2026-12-23_120000.ved.json');
  });
  it('reads an archive without overwriting', () => {
    const [a, b] = [{ ...newProject('A', 'de'), id: 'a' }, { ...newProject('B', 'de'), id: 'b' }] as [Project, Project];
    const archive = { format: 'ved-archive', version: 1, at: '', projects: [a, b] };
    const got = newFrom(archive, [a, { ...b, name: 'changed' }], (n) => `${n} 2`, () => 'new');
    expect(got.map((p) => [p.id, p.name])).toEqual([['new', 'B 2']]);
    expect(newFrom(archive, [], String, () => 'x')).toHaveLength(2);
    expect(() => newFrom(a, [], String, () => 'x')).toThrow();
  });
});
