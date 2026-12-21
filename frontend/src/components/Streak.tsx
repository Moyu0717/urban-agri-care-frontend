import { dateLocale, t } from '../i18n';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { PopIn } from './Motion';
import { Icon } from './Ui';
import type { ScheduleDay } from '../services/routine/streak';
import { font, theme, type, themed } from '../theme';

export const FLAME = '#D9822B';

/** Streak count plus one flame per day: filled when the day is done, outline otherwise. */
export default function StreakRow({ days, streak, right }: { days: ScheduleDay[]; streak: number; right?: ReactNode }) {
  const now = new Date(); const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return <View style={s.row}>
    <View style={s.headRow}><View style={s.head}><Icon name={streak ? 'flame' : 'flame-outline'} size={18} color={FLAME} /><Text style={s.count}>{t('{n}-day streak', { n: streak })}</Text></View>{right}</View>
    <View style={s.flames}>{days.map((day) => { const d = new Date(`${day.date}T00:00:00`); return <View key={day.date} style={[s.day, day.state === 'future' && { opacity: 0.4 }]} accessibilityLabel={`${d.toDateString()}: ${day.state}`}>
      <PopIn key={day.state}><Icon name={day.state === 'done' ? 'flame' : 'flame-outline'} size={20} color={day.state === 'missed' ? theme.border : FLAME} /></PopIn>
      <Text style={[s.label, day.date === todayIso && { color: theme.text, fontFamily: font.bold }]}>{day.date === todayIso ? t('Today') : d.toLocaleDateString(dateLocale(), { weekday: 'short' })}</Text>
    </View>; })}</View>
  </View>;
}

/** Up to 7 scheduled days around today, for a compact week view. */
export function weekWindow(days: ScheduleDay[], today: string) {
  const d = new Date(`${today}T00:00:00`); d.setDate(d.getDate() - 3);
  const from = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return days.filter((day) => day.date >= from).slice(0, 7);
}

const s = themed(() => StyleSheet.create({
  row: { gap: 8 },
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  count: { fontFamily: font.semibold, fontSize: type.body, color: theme.text },
  flames: { flexDirection: 'row', justifyContent: 'space-around', gap: 4 },
  day: { alignItems: 'center', gap: 2, minWidth: 30 },
  label: { fontFamily: font.regular, fontSize: type.caption, color: theme.muted },
}));
