// import { Platform } from 'react-native';
// import * as Notifications from 'expo-notifications';
// import type { ScheduleSlot } from '../../types/models';

// Notifications.setNotificationHandler({ handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }) });
// export async function scheduleCheckIn(plantName: string, date: Date): Promise<string> {
//   if (date.getTime() <= Date.now()) throw new Error('Choose a future date and time.');
//   if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync('care-check-in', { name: 'Plant care check-ins', importance: 3 });
//   const existing = await Notifications.getPermissionsAsync();
//   const permission = existing.granted ? existing : await Notifications.requestPermissionsAsync();
//   if (!permission.granted) throw new Error('Reminder not enabled: notification permission denied.');
//   return Notifications.scheduleNotificationAsync({ content: { title: `Check ${plantName}`, body: 'Time for your plant care check-in.' }, trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date, ...(Platform.OS === 'android' ? { channelId: 'care-check-in' } : {}) } });
// }
// export async function cancelCheckIn(id?: string) { if (id) await Notifications.cancelScheduledNotificationAsync(id); }

// /**
//  * Replace a schedule's reminders: cancels the old ones, then (when `on`) schedules one
//  * notification per future, unfinished step. Web has no local notifications, so it only keeps the setting.
//  */
// export async function syncSlotReminders(plantName: string, slots: ScheduleSlot[], on: boolean, oldIds: string[] = []): Promise<string[]> {
//   await Promise.all(oldIds.map((id) => Notifications.cancelScheduledNotificationAsync(id).catch(() => undefined)));
//   if (!on || Platform.OS === 'web') return [];
//   if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync('care-check-in', { name: 'Plant care check-ins', importance: 3 });
//   const existing = await Notifications.getPermissionsAsync();
//   const permission = existing.granted ? existing : await Notifications.requestPermissionsAsync();
//   if (!permission.granted) throw new Error('Notifications are off for this app.');
//   const now = Date.now();
//   const due = slots.map((slot) => ({ slot, date: slotDate(slot) })).filter((item) => !item.slot.done && item.date.getTime() > now).slice(0, 40);
//   return Promise.all(due.map(({ slot, date }) => Notifications.scheduleNotificationAsync({ content: { title: plantName, body: slot.task }, trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date, ...(Platform.OS === 'android' ? { channelId: 'care-check-in' } : {}) } })));
// }
// export function slotDate(slot: ScheduleSlot) { const d = new Date(`${slot.date}T00:00:00`); d.setMinutes(slot.time); return d; }
import { Platform } from 'react-native';
import type * as NotificationsModule from 'expo-notifications';
import type { ScheduleSlot } from '../../types/models';
import { reminderPlan } from '../weather/advice';
import { cachedForecast } from '../weather/forecast';

type NotificationsApi = typeof NotificationsModule;
let loaded: NotificationsApi | null | undefined;
/** Android: whether the care-check-in channel exists. Without it, reminders use the default channel. */
let channelReady = false;
const channel = () => (Platform.OS === 'android' && channelReady ? { channelId: 'care-check-in' } : {});

/**
 * Loads expo-notifications on first use instead of at app start. If its native modules are missing
 * (for example in a version of Expo Go without them), reminders are turned off instead of crashing the app.
 */
function notifications(): NotificationsApi | null {
  if (loaded !== undefined) return loaded;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('expo-notifications') as NotificationsApi;
    mod.setNotificationHandler({
      handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
    });
    loaded = mod;
  } catch (error) {
    console.warn('[reminders] notifications unavailable:', error);
    loaded = null;
  }
  return loaded;
}

/** Call once at app start: sets how notifications show while the app is open (banner + sound). Without it, a
 * reminder that fires while the app is in front is not shown on iPhone. */
export function initNotifications() {
  if (Platform.OS !== 'web') notifications();
}

function requireNotifications(): NotificationsApi {
  const mod = notifications();
  if (!mod) throw new Error('Reminders are not available in this build of the app.');
  return mod;
}

async function ensurePermission(Notifications: NotificationsApi): Promise<void> {
  if (Platform.OS === 'web') return;
  if (Platform.OS === 'android') {
    // Expo Go 58 on Android rejects every setNotificationChannelAsync call (a NullPointerException inside Expo Go).
    // That used to stop reminders before the permission prompt; now they fall back to the default channel.
    try {
      await Notifications.setNotificationChannelAsync('care-check-in', {
        name: 'Plant care check-ins',
        importance: Notifications.AndroidImportance.HIGH,
      });
      channelReady = true;
    } catch (error) {
      console.warn('[reminders] could not create the care-check-in channel, using the default one:', error);
      channelReady = false;
    }
  }
  const existing = await Notifications.getPermissionsAsync();
  const isAllowed =
    existing.granted ||
    existing.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL;
  if (isAllowed) return;

  const requested = await Notifications.requestPermissionsAsync({
    ios: { allowAlert: true, allowBadge: true, allowSound: true },
  });
  const grantedAfter =
    requested.granted ||
    requested.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL;
  if (!grantedAfter) {
    throw new Error(Platform.OS === 'android' ? 'Notifications are off. Turn them on in Android Settings > Apps > Urban Agri-Care (or Expo Go) > Notifications.' : 'Notifications are off. Turn them on in iPhone Settings > Urban Agri-Care > Notifications (or Expo Go, when testing in Expo Go).');
  }
}

export async function scheduleCheckIn(plantName: string, date: Date): Promise<string> {
  if (date.getTime() <= Date.now()) throw new Error('Choose a future date and time.');
  const Notifications = requireNotifications();
  await ensurePermission(Notifications);
  return Notifications.scheduleNotificationAsync({
    content: {
      title: `Check ${plantName}`,
      body: 'Time for your plant care check-in.',
      sound: true,
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date,
      ...channel(),
    },
  });
}

export async function cancelCheckIn(id?: string) {
  if (id) await notifications()?.cancelScheduledNotificationAsync(id);
}

/**
 * Replace a schedule's reminders: cancels the old ones, then (when `on`) schedules one
 * notification per future, unfinished step.
 */
export async function syncSlotReminders(
  plantName: string,
  slots: ScheduleSlot[],
  on: boolean,
  oldIds: string[] = [],
): Promise<string[]> {
  const Notifications = Platform.OS === 'web' ? null : notifications();
  if (!Notifications) return [];
  await Promise.all(
    oldIds.map((id) => Notifications.cancelScheduledNotificationAsync(id).catch(() => undefined)),
  );
  if (!on || Platform.OS === 'web') return [];

  await ensurePermission(Notifications);
  // Weather-aware: no watering reminder on a rainy day, and a fungus warning on humid days (last saved forecast).
  // A step set for the current minute (for example edited to "now") still fires, a few seconds from now.
  const now = Date.now();
  const due = reminderPlan(slots, await cachedForecast(), plantName, now - 60_000)
    .map((item) => (item.date.getTime() <= now + 2000 ? { ...item, date: new Date(now + 5000) } : item));

  return Promise.all(
    due.map(({ body, date }) =>
      Notifications.scheduleNotificationAsync({
        content: {
          title: plantName,
          body,
          sound: true,
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date,
          ...channel(),
        },
      }),
    ),
  );
}

/** A notification a few seconds after reminders are switched on, so the user sees right away that they arrive. */
export async function confirmReminders(plantName: string, upcoming: number): Promise<void> {
  const Notifications = Platform.OS === 'web' ? null : notifications();
  if (!Notifications) return;
  await Notifications.scheduleNotificationAsync({
    content: {
      title: 'Reminders are on',
      body: upcoming ? `You'll get ${plantName}'s next ${upcoming === 1 ? 'care step' : `${upcoming} care steps`} here.` : `${plantName} has no upcoming care steps yet.`,
      sound: true,
    },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 3, ...channel() },
  }).catch(() => undefined);
}

export function slotDate(slot: ScheduleSlot) {
  const [y, m, d] = slot.date.split('-').map(Number);
  const hours = Math.floor(slot.time / 60);
  const mins = slot.time % 60;
  return new Date(y, (m || 1) - 1, d || 1, hours, mins, 0, 0);
}