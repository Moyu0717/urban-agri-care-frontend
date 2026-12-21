import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Card, Icon, Info, Page, type IconName } from '../components/Ui';
import { HourRow, useForecast, weatherView } from '../components/WeatherCard';
import { describeCode, type Forecast } from '../services/weather/advice';
import { askLocation, getForecast } from '../services/weather/forecast';
import { useToast } from '../components/Motion';
import { livePlans } from '../services/storage/planUpdates';
import { useLocalStore } from '../services/storage/LocalStore';
import { font, shadow, theme, type, themed } from '../theme';
import { useThemeVersion } from '../useThemeVersion';
import { dateLocale, t } from '../i18n';

const skyIcons: Record<ReturnType<typeof describeCode>['icon'], IconName> = { rainy: 'rainy-outline', sunny: 'sunny-outline', cloudy: 'cloudy-outline', thunder: 'thunderstorm-outline' };
/** "7:12 AM" from Open-Meteo's local "2026-12-22T07:12". */
const hourMinute = (iso: string) => { const h = Number(iso.slice(11, 13)); return `${h % 12 || 12}:${iso.slice(14, 16)} ${h < 12 ? 'AM' : 'PM'}`; };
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
    } finally { setLocating(false); }
  };
  const plantNames = [...new Set(livePlans(data).filter((plan) => plan.schedule?.slots.length).map((plan) => data.plants.find((p) => p.id === plan.plantId)?.name).filter((name): name is string => !!name))];
  const view = weatherView(forecast, todayIso(), plantNames, 24);
  if (!view) return <Page title="Weather" back><Info>{t('Loading weather…')}</Info></Page>;
  const { day, advice, temp, label, summary, columns } = view;
  const place = view.forecast.approximate ? t('{place} (location off)', { place: t(view.forecast.place) }) : t(view.forecast.place);
  const now = view.forecast.now;
  const hhmm = (iso?: string) => iso ? hourMinute(iso) : '–';
  const tiles: { icon: IconName; label: string; value: string }[] = [
    ...(now?.feels !== undefined ? [{ icon: 'thermometer-outline' as IconName, label: 'Feels like', value: `${Math.round(now.feels)}°` }] : []),
    { icon: 'water-outline', label: 'Humidity', value: `${Math.round(now ? now.humidity : day.humidity)}%` },
    { icon: 'rainy-outline', label: 'Rain today', value: `${Math.round(day.rainMm)} mm` },
    ...(now?.wind !== undefined ? [{ icon: 'flag-outline' as IconName, label: 'Wind', value: `${Math.round(now.wind)} km/h` }] : []),
    ...(day.uv !== undefined ? [{ icon: 'sunny-outline' as IconName, label: 'UV', value: `${Math.round(day.uv)}` }] : []),
    ...(day.sunrise || day.sunset ? [{ icon: 'partly-sunny-outline' as IconName, label: 'Sun', value: `${hhmm(day.sunrise)} – ${hhmm(day.sunset)}` }] : []),
  ];
  const week = view.forecast.days.filter((item) => item.date >= day.date).slice(0, 7);

  return <Page title="Weather" back>
    <View style={s.hero}>
      <Text style={s.place}>{place}</Text>
      {view.forecast.approximate ? <Pressable accessibilityRole="button" disabled={locating} onPress={() => void locateMe()} style={({ pressed }) => [s.locate, (pressed || locating) && { opacity: 0.6 }]}>
        <Icon name="locate-outline" size={14} color={theme.primary} /><Text style={s.locateText}>{t(locating ? 'Finding you…' : 'Use my location')}</Text>
      </Pressable> : null}
      <Text style={s.temp}>{temp}°</Text>
      <Text style={s.range}>{day.tempMin !== undefined ? t('High {hi}° · Low {lo}°', { hi: Math.round(day.tempMax), lo: Math.round(day.tempMin) }) : t('High {hi}°', { hi: Math.round(day.tempMax) })} · {label}</Text>
    </View>

    <Card style={s.card}>
      <View style={s.row}>
        <Icon name={advice.warn ? 'alert-circle-outline' : 'notifications-outline'} size={16} color={advice.warn ? theme.danger : theme.muted} />
        <Text style={[s.summary, advice.warn && { color: theme.danger }]}>{summary}</Text>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.hours}><HourRow columns={columns} showRain /></ScrollView>
    </Card>

    <View style={s.tiles}>{tiles.map((tile) => <View key={tile.label} style={s.tile}>
      <Icon name={tile.icon} size={16} color={theme.primary} />
      <Text style={s.tileValue} numberOfLines={1}>{tile.value}</Text>
      <Text style={s.tileLabel} numberOfLines={1}>{t(tile.label)}</Text>
    </View>)}</View>

    <Card style={s.card}>
      <View style={s.row}><Icon name="calendar-outline" size={16} color={theme.muted} /><Text style={s.summary}>{t('Next 7 days')}</Text></View>
      {week.map((item) => {
        const sky = describeCode(item.code);
        const name = item.date === day.date ? t('Today') : new Date(`${item.date}T00:00:00`).toLocaleDateString(dateLocale(), { weekday: 'short', day: 'numeric', month: 'short' });
        return <View key={item.date} style={s.dayRow}>
          <Text style={s.dayName} numberOfLines={1}>{name}</Text>
          <Icon name={skyIcons[sky.icon]} size={20} color={theme.primary} />
          <Text style={s.dayRain}>{item.rainChance >= 30 ? `${Math.round(item.rainChance)}%` : ''}</Text>
          <Text style={s.dayTemp}>{Math.round(item.tempMax)}°{item.tempMin !== undefined ? <Text style={s.dayMin}> / {Math.round(item.tempMin)}°</Text> : null}</Text>
        </View>;
      })}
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
  dayRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border },
  dayName: { flex: 1, fontFamily: font.medium, fontSize: type.small, color: theme.text },
  dayRain: { width: 40, textAlign: 'right', fontFamily: font.medium, fontSize: type.caption, color: theme.primary },
  dayTemp: { width: 76, textAlign: 'right', fontFamily: font.semibold, fontSize: type.small, color: theme.text },
  dayMin: { fontFamily: font.regular, color: theme.muted },
  locate: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: theme.primarySoft },
  locateText: { fontFamily: font.semibold, fontSize: type.caption, color: theme.primary },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  tile: { width: '31.5%', flexGrow: 1, backgroundColor: theme.surface, borderRadius: 14, paddingVertical: 10, alignItems: 'center', gap: 2, ...shadow },
  tileValue: { fontFamily: font.semibold, fontSize: type.body, color: theme.text },
  tileLabel: { fontFamily: font.regular, fontSize: type.caption, color: theme.muted },
  source: { textAlign: 'center', fontFamily: font.regular, fontSize: type.caption, color: theme.muted, marginTop: 4 },
}));
