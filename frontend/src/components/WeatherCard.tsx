import { useEffect, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon, type IconName } from './Ui';
import { font, shadow, theme, type, themed, lineHeight } from '../theme';
import { adviceFor, dayOf, describeCode, type Forecast } from '../services/weather/advice';
import { getForecast } from '../services/weather/forecast';
import { syncSlotReminders } from '../services/reminders/local';
import { livePlans } from '../services/storage/planUpdates';
import { useLocalStore } from '../services/storage/LocalStore';
import { dateLocale, t } from '../i18n';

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

/** Home: today's weather and what it means for the plants. Hidden until a forecast is available. */
export default function WeatherCard({ forecast, today, plantNames }: { forecast: Forecast | null; today: string; plantNames: string[] }) {
  const [open, setOpen] = useState(false);
  // "Today" is the forecast place's own date (Open-Meteo answers in its time zone), which can differ from the phone's.
  const placeToday = forecast?.now?.time.slice(0, 10) || today;
  const day = dayOf(forecast, placeToday) ?? dayOf(forecast, today);
  if (!forecast || !day) return null;
  const advice = adviceFor(day, plantNames);
  // The icon and the first line are the weather right now; the advice below is today's forecast.
  const now = forecast.now;
  const sky = now ? describeCode(now.code, now.rainingMm) : null;
  const icon: IconName = sky ? skyIcons[sky.icon] : icons[advice.icon];
  const next = forecast.days.filter((item) => item.date > day.date).slice(0, 3);
  return <Pressable accessibilityRole="button" accessibilityLabel={`${t('Weather')}. ${advice.text}`} onPress={() => setOpen((on) => !on)} style={[s.card, advice.warn && s.warn]}>
    <View style={s.row}>
      <View style={[s.icon, advice.warn && { backgroundColor: theme.surface }]}><Icon name={icon} size={22} color={advice.warn ? theme.danger : theme.primary} /></View>
      <View style={{ flex: 1 }}>
        {now && sky ? <>
          <Text style={s.title}>{t('Now: {temp}°C · {humidity}% humid · {sky}', { temp: Math.round(now.temp), humidity: Math.round(now.humidity), sky: t(sky.label) })}</Text>
          {now.rainingMm <= 0 && now.rainChanceSoon >= 30 ? <Text style={s.soon}>{t('Chance of rain in the next 3 hours: {pct}%', { pct: Math.round(now.rainChanceSoon) })}</Text> : null}
        </> : <Text style={s.title}>{t('Today: up to {temp}°C · {rain} mm rain · {humidity}% humid', { temp: Math.round(day.tempMax), rain: Math.round(day.rainMm), humidity: Math.round(day.humidity) })}</Text>}
        <Text style={s.text}>{advice.text}</Text>
      </View>
    </View>
    {open ? <View style={s.days}>{next.map((item) => <View key={item.date} style={s.day}>
      <Text style={s.dayName}>{new Date(`${item.date}T00:00:00`).toLocaleDateString(dateLocale(), { weekday: 'short' })}</Text>
      <Icon name={item.rainMm >= 5 ? 'rainy-outline' : item.rainChance >= 50 ? 'cloudy-outline' : 'sunny-outline'} size={16} color={theme.muted} />
      <Text style={s.dayText}>{Math.round(item.rainMm)} mm</Text>
    </View>)}</View> : null}
    <Text style={s.source}>{forecast.approximate ? t('{place} (location off)', { place: t(forecast.place) }) : t(forecast.place)} · Open-Meteo{open ? '' : ` · ${t('tap for 3 days')}`}</Text>
  </Pressable>;
}

const s = themed(() => StyleSheet.create({
  card: { backgroundColor: theme.surface, borderRadius: 16, padding: 12, marginBottom: 10, ...shadow },
  warn: { backgroundColor: theme.primarySoft },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  icon: { width: 40, height: 40, borderRadius: 12, backgroundColor: theme.primarySoft, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: font.semibold, fontSize: type.small, color: theme.text },
  soon: { fontFamily: font.medium, fontSize: type.small, color: theme.primary, marginTop: 2 },
  text: { fontFamily: font.regular, fontSize: type.small, color: theme.text, marginTop: 2, lineHeight: lineHeight(type.small) },
  days: { flexDirection: 'row', justifyContent: 'space-around', marginTop: 10, paddingTop: 8, borderTopWidth: 1, borderTopColor: theme.border },
  day: { alignItems: 'center', gap: 2 },
  dayName: { fontFamily: font.semibold, fontSize: type.caption, color: theme.muted },
  dayText: { fontFamily: font.regular, fontSize: type.caption, color: theme.muted },
  source: { fontFamily: font.regular, fontSize: type.caption, color: theme.muted, marginTop: 6 },
}));
