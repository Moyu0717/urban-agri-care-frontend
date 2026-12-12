import { Directory, Paths } from 'expo-file-system';
import { syncSlotReminders } from '../reminders/local';
import type { LocalData } from '../../types/models';
export { clearedData } from './cleared';

/** Cancels every care reminder and deletes the saved photo files. Web photos live inside the data itself. */
export async function clearRemindersAndPhotos(data: LocalData): Promise<void> {
  await Promise.all(data.plans.map((plan) => plan.schedule?.notificationIds?.length
    ? syncSlotReminders('', [], false, plan.schedule.notificationIds).catch(() => [])
    : Promise.resolve([])));
  if (typeof document !== 'undefined') return;
  try { const dir = new Directory(Paths.document, 'plant-photos'); if (dir.exists) dir.delete(); } catch { /* nothing to delete */ }
}
