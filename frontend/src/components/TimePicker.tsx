import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, type StyleProp, type TextStyle } from 'react-native';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Icon } from './Ui';
import { formatTime } from '../services/routine/schedule';
import { font, theme, type, themed } from '../theme';

const toDate = (minutes: number) => { const d = new Date(); d.setHours(Math.floor(minutes / 60) % 24, minutes % 60, 0, 0); return d; };
const toMinutes = (d: Date) => d.getHours() * 60 + d.getMinutes();

/**
 * A time you tap to change, like an alarm clock: Android opens the system clock dialog, iOS shows a wheel under it.
 * The web build has no native picker, so it keeps small −/+ buttons (15 minutes).
 */
export default function TimePicker({ value, onChange, label, textStyle }: { value: number; onChange: (minutes: number) => void; label: string; textStyle?: StyleProp<TextStyle> }) {
  const [open, setOpen] = useState(false);
  if (Platform.OS === 'web') {
    const step = (delta: number) => onChange((((value + delta) % 1440) + 1440) % 1440);
    return <View style={s.webRow}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label} earlier`} onPress={() => step(-15)} style={s.webBtn} hitSlop={6}><Icon name="remove" size={16} color={theme.text} /></Pressable>
      <Text style={[s.value, textStyle]}>{formatTime(value)}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label} later`} onPress={() => step(15)} style={s.webBtn} hitSlop={6}><Icon name="add" size={16} color={theme.text} /></Pressable>
    </View>;
  }
  const press = () => {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({ value: toDate(value), mode: 'time', is24Hour: true, onChange: (event, date) => { if (event.type === 'set' && date) onChange(toMinutes(date)); } });
    } else setOpen((v) => !v);
  };
  return <View>
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}, ${formatTime(value)}. Change time`} onPress={press} hitSlop={6} style={({ pressed }) => [s.chip, pressed && { opacity: 0.6 }]}>
      <Icon name="time-outline" size={15} color={theme.primary} />
      <Text style={[s.value, textStyle]}>{formatTime(value)}</Text>
    </Pressable>
    {open && Platform.OS === 'ios' ? <DateTimePicker value={toDate(value)} mode="time" display="spinner" is24Hour onChange={(_, date) => { if (date) onChange(toMinutes(date)); }} /> : null}
  </View>;
}

const s = themed(() => StyleSheet.create({
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, height: 34, borderRadius: 10, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.surface },
  value: { fontFamily: font.semibold, fontSize: type.body, color: theme.primaryDark, minWidth: 44, textAlign: 'center' },
  webRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  webBtn: { width: 28, height: 28, borderRadius: 9, borderWidth: 1, borderColor: theme.border, alignItems: 'center', justifyContent: 'center' },
}));
