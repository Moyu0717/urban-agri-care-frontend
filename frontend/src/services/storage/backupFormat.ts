import type { LocalData } from '../../types/models';
import { parseLocalData } from './parse';

/** File name for a backup made at `date`, e.g. urban-agri-care-backup-2026-12-13-021530.json. */
export const backupName = (date = new Date()) => {
  const p = (n: number) => String(n).padStart(2, '0');
  return `urban-agri-care-backup-${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}-${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}.json`;
};

/** The saved data as readable JSON, with a small header so the file explains itself. */
export const backupJson = (data: LocalData, date = new Date()) => JSON.stringify({ app: 'Urban Agri-Care', exportedAt: date.toISOString(), note: 'Plants, scans, care plans, schedules and journal notes. Photos are kept in the app on this phone; this file holds everything else.', data }, null, 2);

/** Reads a backup file (or plain saved data). Throws a readable error for anything else. */
export function parseBackup(text: string): { data: LocalData; exportedAt?: string } {
  let value: unknown;
  try { value = JSON.parse(text); } catch { throw new Error('This file is not an Urban Agri-Care backup.'); }
  const wrapped = value && typeof value === 'object' && 'data' in value ? value as { data: unknown; exportedAt?: string } : null;
  try {
    const data = parseLocalData(JSON.stringify(wrapped ? wrapped.data : value));
    return { data, exportedAt: typeof wrapped?.exportedAt === 'string' ? wrapped.exportedAt : undefined };
  } catch { throw new Error('This backup is damaged or from another app.'); }
}

/** "3 plants · 5 scans · 2 plans" for a backup list. */
export const backupSummary = (data: LocalData) => {
  const n = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;
  return `${n(data.plants.length, 'plant')} · ${n(data.diagnoses.length, 'scan')} · ${n(data.plans.length, 'plan')}`;
};
