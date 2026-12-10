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

/** Delete one scan everywhere: History, Gallery and the plant timeline all read the same record. Care plans stay. */
export const removeScan = (old: LocalData, id: string): LocalData => ({
  ...old,
  diagnoses: old.diagnoses.filter((item) => item.id !== id),
  guidance: old.guidance.filter((item) => item.diagnosisId !== id),
  journal: old.journal.filter((item) => item.diagnosisId !== id),
});

/** Delete one journal photo (Gallery and the plant timeline read the same entry). */
export const removeJournalEntry = (old: LocalData, id: string): LocalData => ({ ...old, journal: old.journal.filter((item) => item.id !== id) });
