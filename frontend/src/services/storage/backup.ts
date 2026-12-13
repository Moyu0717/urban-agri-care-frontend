import AsyncStorage from '@react-native-async-storage/async-storage';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import type { LocalData } from '../../types/models';
import { backupJson, backupName, backupSummary, parseBackup } from './backupFormat';

export { backupJson, backupName, parseBackup } from './backupFormat';

/**
 * Backups are kept inside the app's own storage (the same storage as the plants), newest first, so Restore
 * always has them on every phone and on the web. The last few are kept so storage does not fill up.
 */
const KEY = 'urban-agri-care:backups:v1';
const KEEP = 5;
type StoredBackup = { id?: string; name: string; createdAt: string; json: string };
/** A key that is never shared by two backups, even old ones saved in the same minute. */
const idOf = (item: StoredBackup, index: number) => item.id ?? `${item.createdAt}-${index}`;
export type SavedBackup = { id: string; name: string; createdAt: string; summary: string };

async function stored(): Promise<StoredBackup[]> {
  try { const value: unknown = JSON.parse((await AsyncStorage.getItem(KEY)) ?? '[]'); return Array.isArray(value) ? value as StoredBackup[] : []; }
  catch { return []; }
}

/** Saves a backup inside the app. With `share`, it is also handed out: the browser downloads it, a phone opens the share sheet. */
export async function exportBackup(data: LocalData, share = true): Promise<{ id: string; name: string; json: string }> {
  const now = new Date();
  const name = backupName(now);
  const json = backupJson(data, now);
  keepPhotos(data);
  const id = `${now.getTime()}-${Math.random().toString(36).slice(2, 8)}`;
  await AsyncStorage.setItem(KEY, JSON.stringify([{ id, name, createdAt: now.toISOString(), json }, ...(await stored())].slice(0, KEEP)));
  if (share) await shareBackupFile(name, json).catch(() => undefined);
  return { id, name, json };
}

/** Hands a backup file out: the browser downloads it, a phone opens the share sheet (Drive, Files, email...). */
export async function shareBackupFile(name: string, json: string): Promise<void> {
  if (typeof document !== 'undefined') {
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const link = document.createElement('a'); link.href = url; link.download = name; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return;
  }
  const file = new File(Paths.cache, name);
  if (!file.exists) file.create();
  file.write(json);
  if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: 'Save your Urban Agri-Care backup', UTI: 'public.json' });
}

/** Backups saved inside the app, newest first. */
export async function listBackups(): Promise<SavedBackup[]> {
  return (await stored()).map((item, index) => {
    let summary = 'Unreadable backup';
    try { summary = backupSummary(parseBackup(item.json).data); } catch { /* keep the label */ }
    return { id: idOf(item, index), name: item.name, createdAt: item.createdAt, summary };
  });
}

/** The data inside one saved backup. */
export async function readBackup(id: string): Promise<LocalData> {
  const item = (await stored()).find((backup, index) => idOf(backup, index) === id);
  if (!item) throw new Error('Backup not found.');
  return parseBackup(item.json).data;
}

/** Removes one saved backup from the app. */
export async function deleteBackup(id: string): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify((await stored()).filter((backup, index) => idOf(backup, index) !== id)));
}

/** Web only: lets the user pick a backup file they downloaded earlier. Resolves null if they cancel. */
export function pickBackupFileOnWeb(): Promise<LocalData | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input'); input.type = 'file'; input.accept = 'application/json,.json';
    input.onchange = () => {
      const file = input.files?.[0]; if (!file) return resolve(null);
      file.text().then((text) => resolve(parseBackup(text).data)).catch(reject);
    };
    input.click();
  });
}

/** Every photo file the data shows (scans, journal photos, comparisons). Web photos live inside the data, so none there. */
function photoFiles(data: LocalData): string[] {
  const uris = new Set<string>();
  data.diagnoses.forEach((item) => { if (item.photoUri) uris.add(item.photoUri); });
  data.journal.forEach((entry) => { if (entry.photoUri) uris.add(entry.photoUri); entry.photos?.forEach((uri) => uris.add(uri)); });
  return [...uris].filter((uri) => uri.startsWith('file:'));
}
const photoBackupDir = () => { const dir = new Directory(Paths.document, 'backup-photos'); dir.create({ idempotent: true }); return dir; };
const nameOf = (uri: string) => decodeURIComponent(uri.split('/').pop() ?? '');

/** Copies the photos into the app's backup folder, which Clear all data does not empty, so Restore can bring them back. */
function keepPhotos(data: LocalData) {
  if (typeof document !== 'undefined') return;
  try {
    const dir = photoBackupDir();
    photoFiles(data).forEach((uri) => {
      try { const source = new File(uri); const copy = new File(dir, nameOf(uri)); if (source.exists && !copy.exists) source.copy(copy); } catch { /* skip this photo */ }
    });
  } catch { /* photos are optional in a backup */ }
}

/**
 * Puts the backed-up photos back where the restored data expects them. If the app's folder moved (for example after
 * reinstalling), the photo is placed in today's photo folder and the data is pointed at it.
 */
export function restorePhotos(data: LocalData): LocalData {
  if (typeof document !== 'undefined') return data;
  const moved = new Map<string, string>();
  try {
    const saved = photoBackupDir();
    const photos = new Directory(Paths.document, 'plant-photos'); photos.create({ idempotent: true });
    photoFiles(data).forEach((uri) => {
      try {
        if (new File(uri).exists) return;
        const copy = new File(saved, nameOf(uri)); if (!copy.exists) return;
        const target = new File(photos, nameOf(uri));
        if (!target.exists) copy.copy(target);
        if (target.uri !== uri) moved.set(uri, target.uri);
      } catch { /* leave this photo as it is */ }
    });
  } catch { return data; }
  if (!moved.size) return data;
  const fix = (uri?: string) => (uri && moved.get(uri)) || uri;
  return {
    ...data,
    diagnoses: data.diagnoses.map((item) => ({ ...item, photoUri: fix(item.photoUri) })),
    journal: data.journal.map((entry) => ({ ...entry, photoUri: fix(entry.photoUri), photos: entry.photos?.map((uri) => fix(uri) ?? uri) })),
  };
}
