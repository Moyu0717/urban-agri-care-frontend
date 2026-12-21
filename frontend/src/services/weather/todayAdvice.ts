import type { ScheduleSlot } from '../../types/models';
import { t } from '../../i18n';
import { formatTime } from '../routine/schedule';
import { fungusRisk, rainyDay, type WeatherDay, type WeatherHour } from './advice';

export type TodayTask = { task: string; time: number; kind: ScheduleSlot['kind']; plant: string; done?: boolean };
export type AdviceLine = { icon: 'rainy-outline' | 'sunny-outline' | 'water-outline' | 'medkit-outline' | 'eye-outline' | 'leaf-outline' | 'checkmark-circle-outline'; text: string; warn?: boolean };

const HOT = 33;
const names = (list: string[]) => { const u = [...new Set(list)]; return u.length <= 1 ? (u[0] ?? '') : t('{a} and {b}', { a: u.slice(0, -1).join(', '), b: u[u.length - 1] }); };
/** Rain chance in the hour of a step (minutes after midnight), when that hour is in the forecast. */
const rainAt = (hours: WeatherHour[], minutes: number) => hours.find((h) => Number(h.time.slice(11, 13)) === Math.floor(minutes / 60))?.rainChance;

/**
 * Short advice for today, from the weather and today's care steps: first what changes a planned step
 * (skip watering, water earlier, spray before or after rain), then the general advice for the day.
 * At most four lines.
 */
export function todayAdvice(day: WeatherDay, hours: WeatherHour[], tasks: TodayTask[]): AdviceLine[] {
  const open = tasks.filter((task) => !task.done);
  const lines: AdviceLine[] = [];
  const rain = rainyDay(day);
  const hot = day.tempMax >= HOT;

  const watering = open.filter((task) => task.kind === 'water');
  if (watering.length && rain) lines.push({ icon: 'rainy-outline', text: t('Skip watering {plants} today: about {mm} mm of rain.', { plants: names(watering.map((task) => task.plant)), mm: Math.round(day.rainMm) }) });
  else if (watering.length && hot) {
    const late = watering.filter((task) => task.time > 10 * 60);
    if (late.length) lines.push({ icon: 'sunny-outline', text: t('Water {plants} before 10:00, not {time}: up to {temp}°C today.', { plants: names(late.map((task) => task.plant)), time: formatTime(late[0].time), temp: Math.round(day.tempMax) }), warn: true });
  }

  for (const task of open.filter((item) => item.kind === 'treat')) {
    const chance = rainAt(hours, task.time) ?? (rain ? day.rainChance : 0);
    if (chance >= 50) lines.push({ icon: 'medkit-outline', text: t('Rain likely at {time} ({pct}%): treat {plant} when the leaves are dry.', { time: formatTime(task.time), pct: Math.round(chance), plant: task.plant }), warn: true });
  }

  if (fungusRisk(day)) {
    const who = names(tasks.map((task) => task.plant));
    lines.push({ icon: 'eye-outline', text: who ? t('Very humid ({h}%): check {who} for new spots.', { h: Math.round(day.humidity), who }) : t('Very humid ({h}%): check leaves for new spots.', { h: Math.round(day.humidity) }), warn: true });
    lines.push({ icon: 'water-outline', text: t('Water at the base, in the morning, and keep leaves dry.') });
  }
  if (!watering.length && rain) lines.push({ icon: 'rainy-outline', text: t('About {mm} mm of rain today: no watering needed.', { mm: Math.round(day.rainMm) }) });
  if (!watering.length && hot && !rain) lines.push({ icon: 'sunny-outline', text: t('Hot ({temp}°C): water early, and shade young plants at noon.', { temp: Math.round(day.tempMax) }) });

  if (!lines.length) lines.push(open.length
    ? { icon: 'checkmark-circle-outline', text: t("Good weather for today's {n} care steps.", { n: open.length }) }
    : { icon: 'leaf-outline', text: t('Normal day: no extra care needed.') });
  return lines.slice(0, 4);
}

/**
 * One or two words per forecast day for the day columns, from that day's weather and its planned care steps
 * (the same rules as the reminders: rain skips watering, humid days mean checking for spots).
 */
export function dayTags(day: WeatherDay, steps: (Pick<TodayTask, 'kind' | 'done'> & { time?: number })[], hours: WeatherHour[] = []): { text: string; warn?: boolean }[] {
  const open = steps.filter((step) => !step.done);
  const tags: { text: string; warn?: boolean }[] = [];
  const water = open.some((step) => step.kind === 'water');
  // Today the hourly forecast at the step's time decides (same rule as the tips); other days use the day's rain.
  const treat = open.some((step) => step.kind === 'treat' && (step.time !== undefined && rainAt(hours, step.time) !== undefined ? rainAt(hours, step.time)! >= 50 : rainyDay(day) || day.rainChance >= 60));
  if (water && rainyDay(day)) tags.push({ text: 'No watering' });
  else if (water && day.tempMax >= HOT) tags.push({ text: 'Water early', warn: true });
  if (treat) tags.push({ text: 'Treat when dry', warn: true });
  if (fungusRisk(day)) tags.push({ text: 'Check spots', warn: true });
  return tags.slice(0, 2);
}
