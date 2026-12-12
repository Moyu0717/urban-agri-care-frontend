import { useCallback } from 'react';
import { useToast } from '../../components/Motion';
import type { LocalData } from '../../types/models';
import { useLocalStore } from './LocalStore';
import { deleteFileIfUnused } from './photoLibrary';
import { removeScan } from './planUpdates';
import { cancelCheckIn, syncSlotReminders } from '../reminders/local';

/** How long Undo is offered. Photo files are only removed from the phone after this, so Undo can bring them back. */
const UNDO_MS = 6000;

/**
 * Applies a delete, then shows a toast with Undo for a few seconds. Undo puts the saved data back as it was
 * just before the delete; `onUndo` can redo side effects such as reminders.
 */
export function useUndoableDelete() {
  const { update } = useLocalStore();
  const toast = useToast();
  return useCallback(async (message: string, change: (data: LocalData) => LocalData, options: { photos?: (string | undefined)[]; onUndo?: (restored: LocalData) => Promise<void> | void } = {}) => {
    let before: LocalData | null = null;
    await update((old) => { before = old; return change(old); });
    let undone = false;
    toast(message, 'trash', {
      label: 'Undo',
      onPress: () => {
        undone = true;
        const restored = before;
        if (!restored) return;
        void update(() => restored).then(() => options.onUndo?.(restored)).then(() => toast('Restored', 'arrow-undo')).catch(() => toast('Could not undo', 'alert-circle'));
      },
    });
    const photos = (options.photos ?? []).filter((uri): uri is string => !!uri);
    if (photos.length) setTimeout(() => {
      if (undone) return;
      // Read the latest data without changing it, then free files nothing shows any more.
      void update((current) => { photos.forEach((uri) => deleteFileIfUnused(current, uri)); return current; }).catch(() => undefined);
    }, UNDO_MS + 500);
  }, [update, toast]);
}

/**
 * Deletes one scan with Undo. Its care plan and schedule steps go with it, so their reminders are cancelled;
 * Undo brings the plan back and sets its reminders again.
 */
export function useDeleteScan() {
  const { data, update } = useLocalStore();
  const undoableDelete = useUndoableDelete();
  return useCallback(async (diagnosisId: string, photoUri?: string) => {
    const plans = data.plans.filter((plan) => plan.diagnosisId === diagnosisId);
    const plantName = (plantId: string) => data.plants.find((plant) => plant.id === plantId)?.name ?? 'Your plant';
    await Promise.all(plans.map(async (plan) => {
      await cancelCheckIn(plan.reminderId).catch(() => undefined);
      if (plan.schedule?.notificationIds?.length) await syncSlotReminders(plantName(plan.plantId), [], false, plan.schedule.notificationIds).catch(() => []);
    }));
    const message = plans.some((plan) => plan.schedule?.slots.length) ? 'Diagnosis and its schedule deleted' : 'Diagnosis deleted';
    await undoableDelete(message, (old) => removeScan(old, diagnosisId), {
      photos: [photoUri],
      onUndo: async (restored) => {
        for (const plan of restored.plans.filter((item) => item.diagnosisId === diagnosisId && item.schedule?.remind)) {
          const ids = await syncSlotReminders(plantName(plan.plantId), plan.schedule!.slots, true, []).catch(() => [] as string[]);
          await update((old) => ({ ...old, plans: old.plans.map((item) => item.id === plan.id && item.schedule ? { ...item, schedule: { ...item.schedule, notificationIds: ids } } : item) }));
        }
      },
    });
  }, [data, update, undoableDelete]);
}
