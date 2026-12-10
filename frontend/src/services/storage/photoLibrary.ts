import { File } from 'expo-file-system';
import type { LocalData } from '../../types/models';

/**
 * One photo can show up in several places: the Gallery, a scan in History, a journal entry and a
 * Compare observation. These helpers keep one rule everywhere: deleting a photo removes it from all
 * of them, while the scan result and the notes stay.
 */
export type PhotoItem = { uri: string; createdAt: string; plantId?: string; diagnosisId?: string; journalId?: string };

/** Every saved photo once, newest first (a scan photo that is also in the journal is listed once). */
export function allPhotos(data: LocalData): PhotoItem[] {
  const byUri = new Map<string, PhotoItem>();
  data.diagnoses.forEach((item) => { if (item.photoUri) byUri.set(item.photoUri, { uri: item.photoUri, createdAt: item.createdAt, plantId: item.plantId, diagnosisId: item.id }); });
  data.journal.forEach((entry) => {
    if (!entry.photoUri) return;
    const known = byUri.get(entry.photoUri);
    byUri.set(entry.photoUri, { uri: entry.photoUri, createdAt: known?.createdAt ?? entry.createdAt, plantId: known?.plantId ?? entry.plantId, diagnosisId: known?.diagnosisId, journalId: entry.id });
  });
  return [...byUri.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** The data with this photo taken out everywhere: photo-only journal entries go, scans and notes keep their text. */
export function withoutPhoto(data: LocalData, uri: string): LocalData {
  return {
    ...data,
    diagnoses: data.diagnoses.map((item) => item.photoUri === uri ? { ...item, photoUri: undefined } : item),
    journal: data.journal
      .filter((entry) => !(entry.kind === 'photo' && entry.photoUri === uri))
      .map((entry) => entry.photoUri === uri || entry.photos?.includes(uri)
        ? { ...entry, photoUri: entry.photoUri === uri ? undefined : entry.photoUri, photos: entry.photos?.filter((p) => p !== uri) }
        : entry),
  };
}

const isUsed = (data: LocalData, uri: string) =>
  data.diagnoses.some((item) => item.photoUri === uri) || data.journal.some((entry) => entry.photoUri === uri || !!entry.photos?.includes(uri));

/** Frees the photo file once nothing in the app shows it any more. Web photos live in the data itself. */
export function deleteFileIfUnused(data: LocalData, uri?: string) {
  if (!uri || !uri.startsWith('file:') || isUsed(data, uri)) return;
  try { new File(uri).delete(); } catch { /* already gone */ }
}
