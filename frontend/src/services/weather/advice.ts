import type { ScheduleSlot } from '../../types/models';
import { t } from '../../i18n';

/** One day of the Open-Meteo forecast. */
export type WeatherDay = { date: string; rainMm: number; rainChance: number; humidity: number; tempMax: number; tempMin?: number; code: number; uv?: number; sunrise?: string; sunset?: string };
/** The weather right now (Open-Meteo "current", updated every 15 minutes), and the rain chance in the next 3 hours. */
export type WeatherHour = { time: string; temp: number; code: number; rainChance: number };
export type WeatherNow = { time: string; temp: number; humidity: number; rainingMm: number; code: number; rainChanceSoon: number; hours?: WeatherHour[]; feels?: number; wind?: number };
export type Forecast = { fetchedAt: string; place: string; approximate: boolean; days: WeatherDay[]; now?: WeatherNow };

/** WMO weather code -> a short description and icon. */
export function describeCode(code: number, rainingMm = 0): { label: string; icon: 'rainy' | 'sunny' | 'cloudy' | 'thunder' } {
  if (code >= 95) return { label: 'Thunderstorm', icon: 'thunder' };
  if (rainingMm > 0 || (code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return { label: 'Raining', icon: 'rainy' };
  if (code === 45 || code === 48) return { label: 'Foggy', icon: 'cloudy' };
  if (code >= 2) return { label: 'Cloudy, not raining', icon: 'cloudy' };
  return { label: code === 1 ? 'Mostly clear' : 'Clear', icon: 'sunny' };
}

/** The days that change reminders (rainy or humid), so reminders are re-set only when these change. */
export const weatherSignature = (forecast: Forecast | null | undefined) =>
  (forecast?.days ?? []).map((day) => `${day.date}:${rainyDay(day) ? 'r' : ''}${fungusRisk(day) ? 'f' : ''}`).join(',');

/** Rain that waters the plants for you: skip that day's watering. */
export const RAIN_SKIP_MM = 5;
/** Long humid, warm days are when leaf fungi (blights, spots, mould, blast) spread fastest. */
export const FUNGUS_HUMIDITY = 85;
export const FUNGUS_TEMP: [number, number] = [18, 33];

export const rainyDay = (day?: WeatherDay) => !!day && day.rainMm >= RAIN_SKIP_MM;
export const fungusRisk = (day?: WeatherDay) => !!day && day.humidity >= FUNGUS_HUMIDITY && day.tempMax >= FUNGUS_TEMP[0] && day.tempMax <= FUNGUS_TEMP[1];

/** The forecast for a yyyy-mm-dd date, if it has one. */
export const dayOf = (forecast: Forecast | null | undefined, date: string) => forecast?.days.find((day) => day.date === date);

/** A watering step on a day with enough rain: it is skipped (no reminder, marked on the list). */
export const skipForRain = (slot: Pick<ScheduleSlot, 'kind' | 'date'>, forecast: Forecast | null | undefined) => slot.kind === 'water' && rainyDay(dayOf(forecast, slot.date));

/** Plain advice for one day, for the Home card. */
export function adviceFor(day: WeatherDay, plantNames: string[]): { icon: 'rainy' | 'water' | 'sunny' | 'cloudy'; text: string; warn: boolean; tags: string[] } {
  const full = adviceText(day, plantNames);
  // Short labels for the compact card: what to do today, in two or three words each.
  const tags = [rainyDay(day) ? 'Skip watering' : day.tempMax >= 33 ? 'Water early' : '', fungusRisk(day) ? 'Check for spots' : ''].filter(Boolean);
  return { ...full, tags: tags.length ? tags : ['Care as planned'] };
}

function adviceText(day: WeatherDay, plantNames: string[]): { icon: 'rainy' | 'water' | 'sunny' | 'cloudy'; text: string; warn: boolean } {
  const who = plantNames.length === 0 ? t('your plants') : plantNames.length === 1 ? plantNames[0] : t('{a} and {b}', { a: plantNames.slice(0, -1).join(', '), b: plantNames[plantNames.length - 1] });
  const rain = rainyDay(day);
  const fungus = fungusRisk(day);
  if (rain && fungus) return { icon: 'rainy', warn: true, text: t("Today's forecast: about {mm} mm of rain in total, so skip watering. The air stays very humid (average {h}%), so fungus can spread: check {who} for new spots.", { mm: Math.round(day.rainMm), h: Math.round(day.humidity), who }) };
  if (rain) return { icon: 'rainy', warn: false, text: t("Today's forecast: about {mm} mm of rain in total, so skip watering.", { mm: Math.round(day.rainMm) }) };
  if (fungus) return { icon: 'water', warn: true, text: t('Very humid today (average {h}%): high fungus risk. Check {who} for new spots and keep the leaves dry.', { h: Math.round(day.humidity), who }) };
  if (day.tempMax >= 33) return { icon: 'sunny', warn: false, text: t('Hot day ({t}°C): water early in the morning at the base.', { t: Math.round(day.tempMax) }) };
  return { icon: day.rainChance >= 50 ? 'cloudy' : 'sunny', warn: false, text: t('Normal day: follow your care steps as planned.') };
}

/** Open-Meteo daily answer -> days. Throws on a shape it does not know. */
export function adaptForecast(value: unknown, place: string, approximate: boolean, now = new Date()): Forecast {
  const daily = (value as { daily?: Record<string, unknown> } | null)?.daily;
  const list = (key: string) => (Array.isArray(daily?.[key]) ? (daily![key] as unknown[]) : null);
  const time = list('time');
  if (!time || !time.every((t) => typeof t === 'string')) throw new Error('Weather answer has no days.');
  const num = (key: string, i: number) => { const v = list(key)?.[i]; return typeof v === 'number' && Number.isFinite(v) ? v : 0; };
  const current = (value as { current?: Record<string, unknown> } | null)?.current;
  const hourly = (value as { hourly?: Record<string, unknown> } | null)?.hourly;
  const cur = (key: string) => { const v = current?.[key]; return typeof v === 'number' && Number.isFinite(v) ? v : undefined; };
  const soon = Array.isArray(hourly?.precipitation_probability) ? (hourly!.precipitation_probability as unknown[]).slice(0, 3).filter((v): v is number => typeof v === 'number') : [];
  const nowValue: WeatherNow | undefined = current && cur('temperature_2m') !== undefined && cur('relative_humidity_2m') !== undefined
    ? { time: typeof current.time === 'string' ? current.time : '', temp: cur('temperature_2m')!, humidity: cur('relative_humidity_2m')!, rainingMm: cur('precipitation') ?? 0, code: cur('weather_code') ?? 0, rainChanceSoon: soon.length ? Math.max(...soon) : 0, ...(hoursOf(hourly, typeof current.time === 'string' ? current.time : '')), ...(cur('apparent_temperature') !== undefined ? { feels: cur('apparent_temperature') } : {}), ...(cur('wind_speed_10m') !== undefined ? { wind: cur('wind_speed_10m') } : {}) }
    : undefined;
  const days = (time as string[]).map((date, i) => ({ date, rainMm: num('precipitation_sum', i), rainChance: num('precipitation_probability_max', i), humidity: num('relative_humidity_2m_mean', i), tempMax: num('temperature_2m_max', i), ...(list('temperature_2m_min') ? { tempMin: num('temperature_2m_min', i) } : {}), code: num('weather_code', i), ...(list('uv_index_max') ? { uv: num('uv_index_max', i) } : {}), ...(typeof list('sunrise')?.[i] === 'string' ? { sunrise: list('sunrise')![i] as string } : {}), ...(typeof list('sunset')?.[i] === 'string' ? { sunset: list('sunset')![i] as string } : {}) }));
  return { fetchedAt: now.toISOString(), place, approximate, days, ...(nowValue ? { now: nowValue } : {}) };
}

/** The next hours after `nowTime` (hourly temperature + weather code), for the card's hour row. */
function hoursOf(hourly: Record<string, unknown> | undefined, nowTime: string): { hours?: WeatherHour[] } {
  const times = hourly?.time; const temps = hourly?.temperature_2m; const codes = hourly?.weather_code; const rain = hourly?.precipitation_probability;
  if (!Array.isArray(times) || !Array.isArray(temps) || !Array.isArray(codes)) return {};
  const hours = times.map((time, i) => ({ time, temp: temps[i], code: codes[i], rainChance: Array.isArray(rain) && typeof rain[i] === 'number' ? rain[i] as number : 0 }))
    .filter((h): h is WeatherHour => typeof h.time === 'string' && typeof h.temp === 'number' && typeof h.code === 'number' && h.time > nowTime)
    .slice(0, 24);
  return hours.length ? { hours } : {};
}

export function forecastUrl(latitude: number, longitude: number) {
  // Rounded to about 1 km: enough for the weather, and the exact position never leaves the phone.
  const lat = latitude.toFixed(2); const lon = longitude.toFixed(2);
  return `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,precipitation,weather_code,apparent_temperature,wind_speed_10m&hourly=precipitation_probability,temperature_2m,weather_code&forecast_hours=25&daily=precipitation_sum,precipitation_probability_max,relative_humidity_2m_mean,temperature_2m_max,temperature_2m_min,weather_code,uv_index_max,sunrise,sunset&timezone=auto&forecast_days=7`;
}

/**
 * What the reminders should say: every future, unfinished step, except watering on a rainy day, plus one
 * "fungus risk" warning on each humid day of the schedule (at that day's first step, or 08:00).
 */
export function reminderPlan(slots: ScheduleSlot[], forecast: Forecast | null | undefined, plantName: string, now = Date.now()): { date: Date; body: string }[] {
  const at = (date: string, minutes: number) => { const [y, m, d] = date.split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1, Math.floor(minutes / 60), minutes % 60, 0, 0); };
  // A rainy day still reminds about watering, so no step goes silent, but says to water only if the soil is dry.
  const steps = slots.filter((slot) => !slot.done).map((slot) => ({ date: at(slot.date, slot.time), body: skipForRain(slot, forecast) ? t('Rain forecast today: {task} Only if the soil is still dry.', { task: slot.task }) : slot.task }));
  const days = [...new Set(slots.map((slot) => slot.date))];
  const warnings = days.filter((date) => fungusRisk(dayOf(forecast, date))).map((date) => {
    const first = Math.min(...slots.filter((slot) => slot.date === date).map((slot) => slot.time));
    return { date: at(date, Number.isFinite(first) ? Math.max(0, first - 5) : 8 * 60), body: t("Humid day: high fungus risk. Check {plant}'s leaves for new spots.", { plant: plantName }) };
  });
  return [...steps, ...warnings].filter((item) => item.date.getTime() > now).sort((a, b) => a.date.getTime() - b.date.getTime()).slice(0, 40);
}
