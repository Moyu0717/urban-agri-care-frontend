import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Card, Icon, Info, Page, type IconName } from '../components/Ui';
import { HourRow, useForecast, weatherView } from '../components/WeatherCard';
import { describeCode, RAIN_SKIP_MM, type Forecast } from '../services/weather/advice';
import type { ScheduleSlot } from '../types/models';
import { askLocation, getForecast } from '../services/weather/forecast';
import { dayTags, todayAdvice } from '../services/weather/todayAdvice';
import { useToast } from '../components/Motion';
import { livePlans } from '../services/storage/planUpdates';
import { useLocalStore } from '../services/storage/LocalStore';
import { font, shadow, theme, type, themed } from '../theme';
import { useThemeVersion } from '../useThemeVersion';
import { dateLocale, t } from '../i18n';

const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/** Full weather: now, the next 24 hours, the next 7 days and what it means for the plants (short tags). */
export default function Weather() {
  useThemeVersion();
  const { data } = useLocalStore();
  const base = useForecast();
  const [fresh, setFresh] = useState<Forecast | null>(null);
  const [locating, setLocating] = useState(false);
  const toast = useToast();
  const forecast = fresh ?? base;
  const locateMe = async () => {
    setLocating(true);
    try {
      if (!(await askLocation())) { toast(t('Location is off.'), 'location-outline'); return; }
      const { forecast: next } = await getForecast(true);
      if (next) setFresh(next);
      if (!next || next.approximate) toast(t('Could not find your location. Try again.'), 'location-outline');
    } finally { setLocating(false); }
  };
  const today = todayIso();
  // Today's care steps, so the advice can say which planned step to change.
  const todayTasks = livePlans(data).flatMap((plan) => (plan.schedule?.slots ?? []).filter((slot) => slot.date === today).map((slot) => ({ task: slot.task, time: slot.time, kind: slot.kind, done: slot.done, plant: data.plants.find((p) => p.id === plan.plantId)?.name ?? t('your plant') })));
  const plantNames = [...new Set(livePlans(data).filter((plan) => plan.schedule?.slots.length).map((plan) => data.plants.find((p) => p.id === plan.plantId)?.name).filter((name): name is string => !!name))];
  const view = weatherView(forecast, today, plantNames, 24);
  if (!view) return <Page title="Weather" back><Info>{t('Loading weather…')}</Info></Page>;
  const { day, temp, label, columns } = view;
  const place = view.forecast.approximate ? t('{place} (location off)', { place: t(view.forecast.place) }) : t(view.forecast.place);
  const now = view.forecast.now;
  const lines = todayAdvice(day, now?.hours ?? [], todayTasks);
  // Every care step by date, so each forecast day can say what its weather means for that day's steps.
  const stepsByDate = new Map<string, { kind: ScheduleSlot['kind']; done?: boolean; time: number }[]>();
  for (const slot of livePlans(data).flatMap((plan) => plan.schedule?.slots ?? [])) stepsByDate.set(slot.date, [...(stepsByDate.get(slot.date) ?? []), slot]);
  const week = view.forecast.days.filter((item) => item.date >= day.date).slice(0, 7);
  const tagsOf = (item: (typeof week)[number]) => dayTags(item, stepsByDate.get(item.date) ?? [], item.date === day.date ? now?.hours ?? [] : []);
  // One legend entry per hint that appears this week.
  const legend = [...new Map(week.flatMap(tagsOf).map((tag) => [tag.text, tag])).values()];
  const humidity = Math.round(now ? now.humidity : day.humidity);

  return <Page title="Weather" back>
    {/* Centred header; the degree sign hangs off the number so the digits sit in the middle. */}
    <View style={s.hero}>
      <Text style={s.place} numberOfLines={1}>{place}</Text>
      {view.forecast.approximate ? <Pressable accessibilityRole="button" disabled={locating} onPress={() => void locateMe()} style={({ pressed }) => [s.locate, (pressed || locating) && { opacity: 0.6 }]}>
        <Icon name="locate-outline" size={14} color={theme.primary} /><Text style={s.locateText}>{t(locating ? 'Finding you…' : 'Use my location')}</Text>
      </Pressable> : null}
      <View style={s.tempRow}><Text style={s.temp}>{temp}</Text><Text style={s.deg}>°</Text></View>
      <Text style={s.range}>{label}</Text>
    </View>
    <View style={s.stats}>{[
      { icon: 'arrow-up-outline' as IconName, label: 'High', value: `${Math.round(day.tempMax)}°` },
      ...(day.tempMin !== undefined ? [{ icon: 'arrow-down-outline' as IconName, label: 'Low', value: `${Math.round(day.tempMin)}°` }] : []),
      { icon: 'water-outline' as IconName, label: 'Humidity', value: `${humidity}%` },
    ].map((stat) => <View key={stat.label} style={s.stat}>
      <Icon name={stat.icon} size={15} color={theme.primary} />
      <Text style={s.statValue}>{stat.value}</Text>
      <Text style={s.statLabel} numberOfLines={1}>{t(stat.label)}</Text>
    </View>)}</View>

    <Card style={s.card}>
      {lines.map((line) => <View key={line.text} style={s.line}>
        <Icon name={line.icon} size={16} color={line.warn ? theme.danger : theme.primary} />
        <Text style={s.lineText}>{line.text}</Text>
      </View>)}
      <View style={s.divider} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.hours}><HourRow columns={columns} showRain /></ScrollView>
    </Card>

    <Card style={s.card}>
      <View style={s.row}><Icon name="calendar-outline" size={16} color={theme.muted} /><Text style={s.summary}>{t('Next days')}</Text></View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.days}>{week.map((item) => {
        const sky = describeCode(item.code, item.rainMm >= RAIN_SKIP_MM ? item.rainMm : 0);
        const date = new Date(`${item.date}T00:00:00`);
        const tags = tagsOf(item);
        return <View key={item.date} style={s.dayCol}>
          <Text style={s.dayName}>{item.date === day.date ? t('Today') : date.toLocaleDateString(dateLocale(), { weekday: 'short' })}</Text>
          <Text style={s.dayDate}>{date.toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short' })}</Text>
          <Icon name={skyIcons[sky.icon]} size={22} color={theme.primary} />
          <Text style={s.dayRain}>{item.rainChance >= 30 ? `${Math.round(item.rainChance)}%` : ' '}</Text>
          <Text style={s.dayHi}>{Math.round(item.tempMax)}°</Text>
          {item.tempMin !== undefined ? <Text style={s.dayLo}>{Math.round(item.tempMin)}°</Text> : null}
          {/* That day's care hints as small icons (always the same height, so the columns line up); legend below. */}
          <View style={s.hints}>{tags.map((tag) => <View key={tag.text} accessibilityLabel={t(tag.text)} style={[s.hint, tag.warn && s.hintWarn]}><Icon name={hintIcons[tag.text] ?? 'leaf-outline'} size={13} color={tag.warn ? theme.danger : theme.primary} /></View>)}</View>
        </View>;
      })}</ScrollView>
      {legend.length ? <View style={s.legend}>{legend.map((tag) => <View key={tag.text} style={s.legendItem}>
        <View style={[s.hint, tag.warn && s.hintWarn]}><Icon name={hintIcons[tag.text] ?? 'leaf-outline'} size={13} color={tag.warn ? theme.danger : theme.primary} /></View>
        <Text style={s.legendText}>{t(tag.text)}</Text>
      </View>)}</View> : null}
    </Card>
    <Text style={s.source}>Open-Meteo</Text>
  </Page>;
}

const hintIcons: Record<string, IconName> = { 'No watering': 'mci:water-off-outline', 'Water early': 'sunny-outline', 'Treat when dry': 'medkit-outline', 'Check spots': 'eye-outline' };
const skyIcons: Record<ReturnType<typeof describeCode>['icon'], IconName> = { rainy: 'rainy-outline', sunny: 'sunny-outline', cloudy: 'cloudy-outline', thunder: 'thunderstorm-outline' };

const s = themed(() => StyleSheet.create({
  hero: { alignItems: 'center', paddingBottom: 10 },
  tempRow: { flexDirection: 'row', justifyContent: 'center' },
  deg: { position: 'absolute', right: -18, top: 0, fontFamily: font.bold, fontSize: 40, lineHeight: 52, color: theme.text },
  place: { fontFamily: font.medium, fontSize: type.small, color: theme.muted, textAlign: 'center' },
  temp: { fontFamily: font.bold, fontSize: 52, color: theme.text, lineHeight: 62 },
  range: { fontFamily: font.semibold, fontSize: type.body, color: theme.text },
  stats: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  stat: { flex: 1, backgroundColor: theme.surface, borderRadius: 14, paddingVertical: 10, alignItems: 'center', gap: 2, ...shadow },
  statValue: { fontFamily: font.bold, fontSize: type.title, color: theme.text },
  statLabel: { fontFamily: font.regular, fontSize: type.caption, color: theme.muted },
  sky: { fontFamily: font.regular, fontSize: type.small, color: theme.muted, marginTop: 2, textAlign: 'center' },
  locate: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: theme.primarySoft },
  locateText: { fontFamily: font.semibold, fontSize: type.caption, color: theme.primary },
  card: { ...shadow, marginBottom: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: theme.border },
  summary: { flex: 1, fontFamily: font.semibold, fontSize: type.small, color: theme.text },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingVertical: 3 },
  lineText: { flex: 1, fontFamily: font.regular, fontSize: type.small, color: theme.text, lineHeight: 19 },
  divider: { height: 1, backgroundColor: theme.border, marginTop: 8 },
  hours: { paddingTop: 10, gap: 2 },
  days: { paddingTop: 10, gap: 4 },
  dayCol: { width: 66, alignItems: 'center', gap: 3 },
  dayName: { fontFamily: font.semibold, fontSize: type.small, color: theme.text },
  dayDate: { fontFamily: font.regular, fontSize: type.caption, color: theme.muted },
  dayRain: { fontFamily: font.medium, fontSize: type.caption, color: theme.primary },
  dayHi: { fontFamily: font.semibold, fontSize: type.small, color: theme.text },
  dayLo: { fontFamily: font.regular, fontSize: type.caption, color: theme.muted },
  hints: { flexDirection: 'row', gap: 4, height: 24, alignItems: 'center', marginTop: 2 },
  hint: { width: 22, height: 22, borderRadius: 11, backgroundColor: theme.primarySoft, alignItems: 'center', justifyContent: 'center' },
  hintWarn: { backgroundColor: theme.dangerSoft },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 10, paddingTop: 8, borderTopWidth: 1, borderTopColor: theme.border },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendText: { fontFamily: font.regular, fontSize: type.caption, color: theme.muted },
  source: { textAlign: 'center', fontFamily: font.regular, fontSize: type.caption, color: theme.muted, marginTop: 4 },
}));
