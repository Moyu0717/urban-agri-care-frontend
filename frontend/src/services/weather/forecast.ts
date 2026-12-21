import AsyncStorage from '@react-native-async-storage/async-storage';
import { Linking, Platform } from 'react-native';
import { adaptForecast, forecastUrl, weatherSignature, type Forecast } from './advice';

/**
 * Weather from Open-Meteo (free, no key or sign-up). The phone's location is asked once; without it the
 * forecast is for Kuala Lumpur. The forecast is kept for a few hours so reminders can use it offline.
 */
// v2: hours, min temperature and the plant tiles; older saved forecasts are fetched again.
const KEY = 'urban-agri-care:weather:v2';
// The card shows the weather right now, so it is refreshed every half hour (Open-Meteo updates every 15 minutes).
const FRESH_MS = 30 * 60 * 1000;
const DEFAULT = { latitude: 3.139, longitude: 101.687, place: 'Kuala Lumpur' };

export async function cachedForecast(): Promise<Forecast | null> {
  try { const raw = await AsyncStorage.getItem(KEY); return raw ? (JSON.parse(raw) as Forecast) : null; } catch { return null; }
}

async function position(): Promise<{ latitude: number; longitude: number; place: string; approximate: boolean }> {
  if (Platform.OS === 'web') return { ...DEFAULT, approximate: true };
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Location = require('expo-location') as typeof import('expo-location');
    const existing = await Location.getForegroundPermissionsAsync();
    const permission = existing.granted || !existing.canAskAgain ? existing : await Location.requestForegroundPermissionsAsync();
    if (!permission.granted) return { ...DEFAULT, approximate: true };
    // Lowest accuracy (network) is enough for the weather, and works when the phone's precise location is off.
    const fix = (await Location.getLastKnownPositionAsync({ maxAge: 6 * 60 * 60 * 1000 })) ?? (await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Lowest }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 8000)),
    ]));
    if (!fix) return { ...DEFAULT, approximate: true };
    return { latitude: fix.coords.latitude, longitude: fix.coords.longitude, place: 'Your area', approximate: false };
  } catch {
    return { ...DEFAULT, approximate: true };
  }
}

/**
 * Asks for the phone's location (for the weather page's "Use my location"). When Android will not ask again,
 * the app's settings page opens instead. Returns whether location is allowed now.
 */
export async function askLocation(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Location = require('expo-location') as typeof import('expo-location');
    const asked = await Location.requestForegroundPermissionsAsync();
    if (asked.granted) return true;
    if (!asked.canAskAgain) await Linking.openSettings().catch(() => undefined);
    return false;
  } catch { return false; }
}

/** The forecast, from the cache when it is fresh. `fresh`: just downloaded and its rainy or humid days differ from before. */
export async function getForecast(force = false, timeoutMs = 10000): Promise<{ forecast: Forecast | null; fresh: boolean }> {
  const cached = await cachedForecast();
  // A forecast saved before the card had an hour row (no `now.hours`) is fetched again.
  if (!force && cached && Date.now() - new Date(cached.fetchedAt).getTime() < FRESH_MS) return { forecast: cached, fresh: false };
  // The timer starts after the location question, so a slow answer to the permission prompt does not cancel the download.
  const where = await position();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(forecastUrl(where.latitude, where.longitude), { signal: controller.signal });
    if (!response.ok) throw new Error(`Weather service answered ${response.status}`);
    const forecast = adaptForecast(await response.json(), where.place, where.approximate);
    await AsyncStorage.setItem(KEY, JSON.stringify(forecast)).catch(() => undefined);
    return { forecast, fresh: weatherSignature(forecast) !== weatherSignature(cached) };
  } catch {
    return { forecast: cached, fresh: false }; // offline: keep the last forecast, or none
  } finally { clearTimeout(timer); }
}
