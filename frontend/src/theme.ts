/** Font family names registered in app/_layout.tsx. Use these instead of fontWeight. */
export const font = {
  regular: 'Jakarta-Regular',
  medium: 'Jakarta-Medium',
  semibold: 'Jakarta-SemiBold',
  bold: 'Jakarta-Bold',
} as const;

/** Light, dark, or follow the phone's own setting. */
export type ThemePref = 'system' | 'light' | 'dark';
const PREF_FILE = 'theme-pref.txt';
const PREF_KEY = 'urban-agri-care:theme';
const isPref = (value: unknown): value is ThemePref => value === 'system' || value === 'light' || value === 'dark';

/**
 * Read synchronously, before any screen builds its styles, so the whole app starts in the right colours.
 * Phone: a small text file; web: localStorage. Anything unreadable means "system".
 */
function readPref(): ThemePref {
  try {
    if (typeof localStorage !== 'undefined') { const v = localStorage.getItem(PREF_KEY); return isPref(v) ? v : 'system'; }
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { File, Paths } = require('expo-file-system') as typeof import('expo-file-system');
    const file = new File(Paths.document, PREF_FILE);
    const v = file.exists ? file.textSync().trim() : 'system';
    return isPref(v) ? v : 'system';
  } catch { return 'system'; }
}
function systemScheme(): 'light' | 'dark' {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Appearance } = require('react-native') as typeof import('react-native');
    return Appearance.getColorScheme() === 'dark' ? 'dark' : 'light';
  } catch { return 'light'; }
}


/** Remembers the choice for the next launch. Phone: a small text file; web: localStorage. */
function saveThemePref(pref: ThemePref): void {
  if (typeof localStorage !== 'undefined') { localStorage.setItem(PREF_KEY, pref); return; }
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { File, Paths } = require('expo-file-system') as typeof import('expo-file-system');
  const file = new File(Paths.document, PREF_FILE);
  if (!file.exists) file.create();
  file.write(pref);
}

// Leafora-inspired palette: soft cream backgrounds, deep forest green, sage accents.
const light = {
  background: '#F4F1E8',
  surface: '#FFFDF7',
  surfaceAlt: '#EFEBDF',
  primary: '#2F4B32',
  primaryDark: '#22382A',
  primarySoft: '#E3E8DA',
  sage: '#8FA487',
  sageLight: '#DCE3D2',
  text: '#1F2A20',
  muted: '#6D7266',
  border: '#E6E1D3',
  danger: '#B23A2E',
  dangerSoft: '#F5DCD6',
  warning: '#9A7420',
  warningSoft: '#F6ECD2',
  demoBackground: '#F6ECD2',
  demoText: '#7A5B14',
  radius: 18,
};
// Same greens at night: dark forest surfaces, a lighter green for text and icons, white text stays readable on buttons.
const dark: typeof light = {
  background: '#111611',
  surface: '#1A211A',
  surfaceAlt: '#232B22',
  primary: '#4F8553',
  primaryDark: '#B9D3B2',
  primarySoft: '#263526',
  sage: '#8FA487',
  sageLight: '#2C3A2B',
  text: '#E8EDE4',
  muted: '#A1AA9A',
  border: '#2E382D',
  danger: '#E0675A',
  dangerSoft: '#3A2220',
  warning: '#D9AE4A',
  warningSoft: '#3A3120',
  demoBackground: '#3A3120',
  demoText: '#E8C979',
  radius: 18,
};

/** Live colours: this object is updated in place when the theme changes, and screens redraw at once (no restart). */
export const theme: typeof light = { ...light };
export let themePref: ThemePref = readPref();
export let isDark = false;
/** Toast and other dark chips: stays dark in both themes so white text on it reads. */
export let inkBackground: string = light.primaryDark;

let version = 0;
const listeners = new Set<() => void>();
function apply() {
  isDark = (themePref === 'system' ? systemScheme() : themePref) === 'dark';
  Object.assign(theme, isDark ? dark : light);
  inkBackground = isDark ? '#2C452E' : light.primaryDark;
  version += 1;
  listeners.forEach((listener) => listener());
}
apply();
// "Phone setting" follows the phone live: switching iOS/Android dark mode updates the app straight away.
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Appearance } = require('react-native') as typeof import('react-native');
  Appearance.addChangeListener(() => { if (themePref === 'system') apply(); });
} catch { /* not running in React Native (tests) */ }

/** Switches the theme instantly and remembers the choice. */
export function setThemePref(pref: ThemePref): void {
  themePref = pref;
  try { saveThemePref(pref); } catch { /* still applied for this session */ }
  apply();
}
/** Redraws every screen (used when the app language changes). */
export function redrawAll(): void { apply(); }
export const subscribeTheme = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const themeVersion = () => version;

/**
 * Styles that follow the theme: the factory runs again after a theme change, the first time a style is read.
 * Use instead of a plain StyleSheet.create at the bottom of a file.
 */
export function themed<T extends object>(factory: () => T): T {
  let built = -1; let cache = {} as T;
  const current = () => { if (built !== version) { cache = factory(); built = version; } return cache; };
  return new Proxy({} as T, {
    get: (_, key) => (current() as Record<string | symbol, unknown>)[key],
    has: (_, key) => key in current(),
    ownKeys: () => Reflect.ownKeys(current()),
    getOwnPropertyDescriptor: (_, key) => { const d = Reflect.getOwnPropertyDescriptor(current(), key); return d ? { ...d, configurable: true } : undefined; },
  });
}

export const shadow = {
  shadowColor: '#2F4B32',
  shadowOpacity: 0.07,
  shadowRadius: 14,
  shadowOffset: { width: 0, height: 6 },
  elevation: 2,
} as const;

/**
 * One type scale for the whole app, so headings and body text never drift.
 * display: page titles · title: section and card headings
 * body: normal text and buttons · small: secondary text · caption: labels, tab names, pills.
 */
export const type = {
  display: 20,
  title: 16,
  body: 14,
  small: 13,
  caption: 12,
} as const;
export const lineHeight = (size: number) => Math.round(size * (size >= 20 ? 1.25 : 1.45));

/** Status colours: green for Healthy, red for Unhealthy, amber for anything uncertain. */
export type StatusColors = { main: string; soft: string; tint: string };
export function statusColors(status?: string): StatusColors {
  if (isDark) {
    if (status === 'Healthy') return { main: '#6FB574', soft: '#22352A', tint: '#152017' };
    if (status === 'Unhealthy') return { main: '#E0675A', soft: '#3A2420', tint: '#1E1514' };
    return { main: '#D9AE4A', soft: '#3A3120', tint: '#1D1912' };
  }
  if (status === 'Healthy') return { main: '#3C7A43', soft: '#DCEBD6', tint: '#EEF4EA' };
  if (status === 'Unhealthy') return { main: '#B23A2E', soft: '#F5D9D3', tint: '#FAEDEA' };
  return { main: '#A87A12', soft: '#F4E6C2', tint: '#FAF3E2' };
}
export const statusTone = (status?: string): 'green' | 'danger' | 'warn' => (status === 'Healthy' ? 'green' : status === 'Unhealthy' ? 'danger' : 'warn');
