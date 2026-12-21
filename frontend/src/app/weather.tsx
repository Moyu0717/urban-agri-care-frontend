import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Card, Icon, Info, Page, type IconName } from '../components/Ui';
import { HourRow, useForecast, weatherView } from '../components/WeatherCard';
import type { Forecast } from '../services/weather/advice';
import { askLocation, getForecast } from '../services/weather/forecast';
import { todayAdvice } from '../services/weather/todayAdvice';
import { useToast } from '../components/Motion';
import { livePlans } from '../services/storage/planUpdates';
import { useLocalStore } from '../services/storage/LocalStore';
import { font, shadow, theme, type, themed } from '../theme';
import { useThemeVersion } from '../useThemeVersion';
import { t } from '../i18n';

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
  // Only what matters to plants: temperature, humidity and rain.
  const tiles: { icon: IconName; label: string; value: string }[] = [
    { icon: 'thermometer-outline', label: 'Temperature', value: day.tempMin !== undefined ? `${Math.round(day.tempMin)}–${Math.round(day.tempMax)}°` : `${Math.round(day.tempMax)}°` },
    { icon: 'water-outline', label: 'Humidity', value: `${Math.round(now ? now.humidity : day.humidity)}%` },
    { icon: 'rainy-outline', label: 'Rain today', value: `${Math.round(day.rainMm)} mm · ${Math.round(day.rainChance)}%` },
  ];
  const lines = todayAdvice(day, now?.hours ?? [], todayTasks);

  return <Page title="Weather" back>
    <View style={s.hero}>
      <Text style={s.place}>{place}</Text>
      {view.forecast.approximate ? <Pressable accessibilityRole="button" disabled={locating} onPress={() => void locateMe()} style={({ pressed }) => [s.locate, (pressed || locating) && { opacity: 0.6 }]}>
        <Icon name="locate-outline" size={14} color={theme.primary} /><Text style={s.locateText}>{t(locating ? 'Finding you…' : 'Use my location')}</Text>
      </Pressable> : null}
      <Text style={s.temp}>{temp}°</Text>
      <Text style={s.range}>{label}</Text>
    </View>

    <View style={s.tiles}>{tiles.map((tile) => <View key={tile.label} style={s.tile}>
      <Icon name={tile.icon} size={16} color={theme.primary} />
      <Text style={s.tileValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{tile.value}</Text>
      <Text style={s.tileLabel} numberOfLines={1}>{t(tile.label)}</Text>
    </View>)}</View>

    <Card style={s.card}>
      <View style={s.row}><Icon name="leaf-outline" size={16} color={theme.primary} /><Text style={s.summary}>{t('Today for your plants')}</Text></View>
      {lines.map((line) => <View key={line.text} style={s.line}>
        <Icon name={line.icon} size={16} color={line.warn ? theme.danger : theme.primary} />
        <Text style={s.lineText}>{line.text}</Text>
      </View>)}
    </Card>

    <Card style={s.card}>
      <View style={s.row}><Icon name="time-outline" size={16} color={theme.muted} /><Text style={s.summary}>{t('Next hours')}</Text></View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.hours}><HourRow columns={columns} showRain /></ScrollView>
    </Card>
    <Text style={s.source}>Open-Meteo</Text>
  </Page>;
}

const s = themed(() => StyleSheet.create({
  hero: { alignItems: 'center', paddingVertical: 12 },
  place: { fontFamily: font.medium, fontSize: type.small, color: theme.muted },
  temp: { fontFamily: font.bold, fontSize: 64, color: theme.text, lineHeight: 76 },
  range: { fontFamily: font.medium, fontSize: type.body, color: theme.text },
  card: { ...shadow, marginBottom: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: theme.border },
  summary: { flex: 1, fontFamily: font.semibold, fontSize: type.small, color: theme.text },
  hours: { paddingTop: 10, gap: 2 },
  locate: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: theme.primarySoft },
  locateText: { fontFamily: font.semibold, fontSize: type.caption, color: theme.primary },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  tile: { width: '31.5%', flexGrow: 1, backgroundColor: theme.surface, borderRadius: 14, paddingVertical: 10, alignItems: 'center', gap: 2, ...shadow },
  tileValue: { fontFamily: font.semibold, fontSize: type.body, color: theme.text },
  tileLabel: { fontFamily: font.regular, fontSize: type.caption, color: theme.muted },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingTop: 8 },
  lineText: { flex: 1, fontFamily: font.regular, fontSize: type.small, color: theme.text, lineHeight: 19 },
  source: { textAlign: 'center', fontFamily: font.regular, fontSize: type.caption, color: theme.muted, marginTop: 4 },
}));
