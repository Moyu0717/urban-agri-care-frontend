import { useEffect, useRef, useState } from 'react';
import { router } from 'expo-router';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon, type IconName } from './Ui';
import { font, shadow, theme, type, themed } from '../theme';
import { adviceFor, dayOf, describeCode, type Forecast } from '../services/weather/advice';
import { getForecast } from '../services/weather/forecast';
import { syncSlotReminders } from '../services/reminders/local';
import { livePlans } from '../services/storage/planUpdates';
import { useLocalStore } from '../services/storage/LocalStore';
import { t } from '../i18n';

const skyIcons: Record<ReturnType<typeof describeCode>['icon'], IconName> = { rainy: 'rainy-outline', sunny: 'sunny-outline', cloudy: 'cloudy-outline', thunder: 'thunderstorm-outline' };
const icons: Record<ReturnType<typeof adviceFor>['icon'], IconName> = { rainy: 'rainy-outline', water: 'water-outline', sunny: 'sunny-outline', cloudy: 'cloudy-outline' };

/** Hook: today's forecast (Open-Meteo). A freshly downloaded forecast also re-sets the plans' reminders. */
export function useForecast(): Forecast | null {
  const { data, update } = useLocalStore();
  const [forecast, setForecast] = useState<Forecast | null>(null);
  const latest = useRef(data);
  useEffect(() => { latest.current = data; }, [data]);
  useEffect(() => {
    let active = true;
    const load = () => void getForecast().then(async ({ forecast: next, fresh }) => {
      if (!active) return;
      // A reading older than 3 hours (phone offline) is no longer "now": the card shows today's forecast instead.
      const stale = next ? Date.now() - new Date(next.fetchedAt).getTime() > 3 * 60 * 60 * 1000 : false;
      setForecast(next && stale ? { ...next, now: undefined } : next);
      if (!fresh || !next) return;
      // New weather: rainy days drop their watering reminders, humid days get a fungus warning.
      for (const plan of livePlans(latest.current).filter((item) => item.schedule?.remind)) {
        const name = latest.current.plants.find((plant) => plant.id === plan.plantId)?.name ?? 'Your plant';
        const ids = await syncSlotReminders(name, plan.schedule!.slots, true, plan.schedule!.notificationIds).catch(() => null);
        if (ids) await update((old) => ({ ...old, plans: old.plans.map((item) => item.id === plan.id && item.schedule ? { ...item, schedule: { ...item.schedule, notificationIds: ids } } : item) })).catch(() => undefined);
      }
    });
    load();
    // Home stays open in the background, so the weather is checked again each time the app comes back (cached for 30 min).
    const watch = AppState.addEventListener('change', (state) => { if (state === 'active') load(); });
    return () => { active = false; watch.remove(); };
  }, [update]);
  return forecast;
}

/** What the card and the weather page show: today, the sky now, the one-line summary and the hour columns. */
export function weatherView(forecast: Forecast | null, today: string, plantNames: string[], hourCount: number) {
  // "Today" is the forecast place's own date (Open-Meteo answers in its time zone), which can differ from the phone's.
  const placeToday = forecast?.now?.time.slice(0, 10) || today;
  const day = dayOf(forecast, placeToday) ?? dayOf(forecast, today);
  if (!forecast || !day) return null;
  const advice = adviceFor(day, plantNames);
  const now = forecast.now;
  const sky = now ? describeCode(now.code, now.rainingMm) : null;
  const icon: IconName = sky ? skyIcons[sky.icon] : icons[advice.icon];
  const temp = Math.round(now ? now.temp : day.tempMax);
  const raw = sky ? sky.label : describeCode(day.code).label;
  const label = t(raw === 'Cloudy, not raining' ? 'Cloudy' : raw);
  // One short line, like a phone weather widget: the sky now and what to do today.
  const summary = [label, ...advice.tags.map((tag) => t(tag))].join(' · ');
  const hours = (now?.hours ?? []).filter((h) => !now || h.time > now.time).slice(0, hourCount);
  const columns = [
    { key: 'now', label: t('Now'), icon, temp, rain: now && now.rainChanceSoon >= 30 ? Math.round(now.rainChanceSoon) : 0 },
    ...hours.map((h) => ({ key: h.time, label: hourLabel(h.time), icon: skyIcons[describeCode(h.code).icon], temp: Math.round(h.temp), rain: h.rainChance >= 30 ? Math.round(h.rainChance) : 0 })),
  ];
  return { day, advice, temp, label, summary, columns, forecast };
}

/** One row of hour columns: time, icon, temperature (and rain chance when it is likely). */
export function HourRow({ columns, showRain }: { columns: NonNullable<ReturnType<typeof weatherView>>['columns']; showRain?: boolean }) {
  return <>{columns.map((col) => <View key={col.key} style={showRain ? s.hourWide : s.hour}>
    <Text style={s.hourLabel}>{col.label}</Text>
    <Icon name={col.icon} size={20} color={theme.primary} />
    {showRain ? <Text style={s.hourRain}>{col.rain ? `${col.rain}%` : ' '}</Text> : null}
    <Text style={s.hourTemp}>{col.temp}°</Text>
  </View>)}</>;
}

/** Home: the weather as a small widget (one short line, now + next 4 hours). Tap for the full weather page. */
export default function WeatherCard({ forecast, today, plantNames }: { forecast: Forecast | null; today: string; plantNames: string[] }) {
  const view = weatherView(forecast, today, plantNames, 4);
  if (!view) return null;
  const { advice, temp, summary, columns } = view;
  return <Pressable accessibilityRole="button" accessibilityLabel={`${t('Weather')}. ${temp}°C. ${summary}`} onPress={() => router.push('/weather')} style={({ pressed }) => [s.card, pressed && { opacity: 0.85 }]}>
    <View style={s.row}>
      <Icon name={advice.warn ? 'alert-circle-outline' : 'notifications-outline'} size={16} color={advice.warn ? theme.danger : theme.muted} />
      <Text style={[s.summary, advice.warn && { color: theme.danger }]} numberOfLines={1}>{summary}</Text>
      <Icon name="chevron-forward" size={14} color={theme.muted} />
    </View>
    <View style={s.hours}><HourRow columns={columns} /></View>
  </Pressable>;
}

/** "2 AM" from Open-Meteo's local "2026-12-22T02:00". */
export const hourLabel = (time: string) => { const h = Number(time.slice(11, 13)); return `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`; };

const s = themed(() => StyleSheet.create({
  card: { backgroundColor: theme.surface, borderRadius: 16, paddingVertical: 10, paddingHorizontal: 12, marginBottom: 10, ...shadow },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: theme.border },
  summary: { flex: 1, fontFamily: font.medium, fontSize: type.small, color: theme.text },
  hours: { flexDirection: 'row', justifyContent: 'space-between', paddingTop: 8 },
  hour: { flex: 1, alignItems: 'center', gap: 4 },
  hourLabel: { fontFamily: font.medium, fontSize: type.caption, color: theme.muted },
  hourTemp: { fontFamily: font.semibold, fontSize: type.small, color: theme.text },
  hourWide: { width: 56, alignItems: 'center', gap: 4 },
  hourRain: { fontFamily: font.medium, fontSize: type.caption, color: theme.primary },
}));
