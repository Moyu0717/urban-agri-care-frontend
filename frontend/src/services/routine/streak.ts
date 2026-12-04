import type { ScheduleSlot } from '../../types/models';

export type DayState = 'done' | 'missed' | 'today' | 'future';
export type ScheduleDay = { date: string; total: number; done: number; keyTotal: number; keyDone: number; state: DayState };

/** Share of a day's care moments that is enough to keep the streak. */
export const STREAK_RATIO = 0.6;

/** Key (important) steps: marked by the user, or treatment steps by default. */
export const isKeySlot = (slot: Pick<ScheduleSlot, 'important' | 'kind'>) => slot.important ?? slot.kind === 'treat';

/** A day counts for the streak when at least 60% of its steps are ticked, or when every key step is ticked. */
export const dayCounts = (day: Pick<ScheduleDay, 'total' | 'done' | 'keyTotal' | 'keyDone'>) =>
  day.total > 0 && (day.done / day.total >= STREAK_RATIO || (day.keyTotal > 0 && day.keyDone === day.keyTotal));

/**
 * One entry per scheduled day. A day is "done" once it counts for the streak (see dayCounts).
 * Today stays "today" until it counts; earlier days that never counted are "missed".
 */
export function scheduleDays(slots: ScheduleSlot[], today: string): ScheduleDay[] {
  const days = new Map<string, ScheduleDay>();
  slots.forEach((slot) => {
    const day = days.get(slot.date) ?? { date: slot.date, total: 0, done: 0, keyTotal: 0, keyDone: 0, state: 'future' as DayState };
    day.total += 1; if (slot.done) day.done += 1;
    if (isKeySlot(slot)) { day.keyTotal += 1; if (slot.done) day.keyDone += 1; }
    days.set(slot.date, day);
  });
  return [...days.values()].sort((a, b) => a.date.localeCompare(b.date)).map((day) => ({
    ...day,
    state: dayCounts(day) ? 'done' : day.date < today ? 'missed' : day.date === today ? 'today' : 'future',
  }));
}

/** Consecutive finished days ending today (or yesterday, while today is still open). */
export function currentStreak(days: ScheduleDay[], today: string): number {
  let streak = 0;
  for (const day of [...days].reverse()) {
    if (day.date > today) continue;
    if (day.state === 'done') streak += 1;
    else if (day.state === 'today') continue;
    else break;
  }
  return streak;
}
