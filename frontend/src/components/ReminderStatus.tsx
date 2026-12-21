import { useEffect, useState } from 'react';
import { Text } from 'react-native';
import { listScheduledReminders, type ScheduledReminder } from '../services/reminders/local';
import { font, lineHeight, theme, type } from '../theme';
import { LOCALE } from '../utils/dates';

/**
 * What this phone will really remind about for one plan: the count and the next reminder, read from the
 * system's list of scheduled notifications. Shows plainly when none are set, so a silent schedule is visible.
 */
export default function ReminderStatus({ ids, on }: { ids?: string[]; on: boolean }) {
  const [list, setList] = useState<ScheduledReminder[] | null>(null);
  const key = (ids ?? []).join(',');
  useEffect(() => {
    if (!on) return;
    let active = true;
    void listScheduledReminders(key ? key.split(',') : []).then((items) => { if (active) setList(items); });
    return () => { active = false; };
  }, [key, on]);
  if (!on || !list) return null;
  const next = list[0];
  const when = next?.at ? new Date(next.at).toLocaleString(LOCALE, { weekday: 'short', hour: 'numeric', minute: '2-digit' }) : '';
  const text = !list.length
    ? 'No reminders are set on this phone. Steps that are done or already past do not remind. Edit a step to a later time, then tap Save.'
    : `${list.length} ${list.length === 1 ? 'reminder' : 'reminders'} set on this phone${next ? ` · next${when ? ` ${when}` : ''}: ${next.body}` : ''}`;
  return <Text numberOfLines={3} style={{ fontFamily: font.regular, fontSize: type.small, lineHeight: lineHeight(type.small), color: list.length ? theme.muted : theme.danger, marginBottom: 8 }}>{text}</Text>;
}
