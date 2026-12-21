import type { LocalData } from '../../types/models';

export function togglePlanTask(data: LocalData, planId: string, taskId: string, at: string, eventId: string): LocalData {
  const plan = data.plans.find((item) => item.id === planId);
  const task = plan?.tasks.find((item) => item.id === taskId);
  if (!plan || !task) return data;
  const done = !task.done;
  return {
    ...data,
    plans: data.plans.map((item) => item.id === planId ? {
      ...item,
      tasks: item.tasks.map((entry) => entry.id === taskId ? { ...entry, done, completedAt: done ? at : undefined } : entry),
    } : item),
    journal: done
      ? [...data.journal, { id: eventId, plantId: plan.plantId, kind: 'task', text: `Completed: ${task.text}`, createdAt: at, taskId, diagnosisId: plan.diagnosisId }]
      : data.journal.filter((entry) => entry.taskId !== taskId),
  };
}

/**
 * Delete one scan everywhere: History, Gallery and the plant timeline all read the same record. The care plan
 * made from that scan goes too, with its schedule steps, so no step is left for a scan that no longer exists.
 */
export const removeScan = (old: LocalData, id: string): LocalData => ({
  ...old,
  plans: old.plans.filter((plan) => plan.diagnosisId !== id),
  diagnoses: old.diagnoses.filter((item) => item.id !== id),
  guidance: old.guidance.filter((item) => item.diagnosisId !== id),
  journal: old.journal.filter((item) => item.diagnosisId !== id),
});

/** Delete one journal photo (Gallery and the plant timeline read the same entry). */
export const removeJournalEntry = (old: LocalData, id: string): LocalData => ({ ...old, journal: old.journal.filter((item) => item.id !== id) });

/** Plans whose plant still exists. A plan left behind by a deleted plant must not show steps anywhere. */
export const livePlans = (data: LocalData) => data.plans.filter((plan) => data.plants.some((plant) => plant.id === plan.plantId));

/** Delete one schedule step; the rest of the plan's schedule stays. */
export const removeSlot = (old: LocalData, planId: string, slotId: string, notificationIds?: string[]): LocalData => ({
  ...old,
  plans: old.plans.map((plan) => plan.id === planId && plan.schedule
    ? { ...plan, schedule: { ...plan.schedule, slots: plan.schedule.slots.filter((slot) => slot.id !== slotId), ...(notificationIds ? { notificationIds } : {}) } }
    : plan),
});

/** Delete a plan's whole schedule (and its check-in); the care plan itself stays. */
export const removeSchedule = (old: LocalData, planId: string): LocalData => ({
  ...old,
  plans: old.plans.map((plan) => plan.id === planId ? { ...plan, schedule: undefined, checkInAt: undefined, reminderId: undefined } : plan),
});

/** The scans saved for a plant, which go with it when the plant is deleted. */
export const plantScanIds = (data: LocalData, plantId: string) => new Set(data.diagnoses.filter((item) => item.plantId === plantId).map((item) => item.id));

/**
 * Delete a plant with everything that belongs to it: its scans (History and Gallery), their guidance, its care
 * plans and schedules, and its journal. Nothing of it is left behind elsewhere in the app.
 */
export const removePlantData = (old: LocalData, plantId: string): LocalData => {
  const scans = plantScanIds(old, plantId);
  return {
    ...old,
    plants: old.plants.filter((item) => item.id !== plantId),
    plans: old.plans.filter((item) => item.plantId !== plantId && !scans.has(item.diagnosisId)),
    journal: old.journal.filter((item) => item.plantId !== plantId && !(item.diagnosisId && scans.has(item.diagnosisId))),
    diagnoses: old.diagnoses.filter((item) => !scans.has(item.id)),
    guidance: old.guidance.filter((item) => !scans.has(item.diagnosisId)),
  };
};
