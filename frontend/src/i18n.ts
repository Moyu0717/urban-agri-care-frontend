/**
 * App language: English or Bahasa Melayu. Text is looked up by its English wording, so anything not yet
 * translated simply stays in English. Changing the language redraws every screen at once (like the theme).
 *
 *   t('Take Photo')                       -> 'Ambil Gambar' in Bahasa Melayu
 *   t('Saved to {name}', { name: 'Tomato 1' })
 */
import { redrawAll } from './theme';
import { ms } from './data/ms';

export type Lang = 'en' | 'ms';
const PREF_FILE = 'lang-pref.txt';
const PREF_KEY = 'urban-agri-care:lang';
const isLang = (value: unknown): value is Lang => value === 'en' || value === 'ms';

function readLang(): Lang {
  try {
    if (typeof localStorage !== 'undefined') { const v = localStorage.getItem(PREF_KEY); return isLang(v) ? v : 'en'; }
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { File, Paths } = require('expo-file-system') as typeof import('expo-file-system');
    const file = new File(Paths.document, PREF_FILE);
    const v = file.exists ? file.textSync().trim() : 'en';
    return isLang(v) ? v : 'en';
  } catch { return 'en'; }
}

function saveLang(value: Lang) {
  if (typeof localStorage !== 'undefined') { localStorage.setItem(PREF_KEY, value); return; }
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { File, Paths } = require('expo-file-system') as typeof import('expo-file-system');
  const file = new File(Paths.document, PREF_FILE);
  if (!file.exists) file.create();
  file.write(value);
}

export let lang: Lang = readLang();

export function setLang(value: Lang) {
  lang = value;
  try { saveLang(value); } catch { /* still applied for this session */ }
  redrawAll();
}

/** For tests. */
export function setLangForTest(value: Lang) { lang = value; }

/** The text in the app language, with {name} placeholders filled in. */
export function t(text: string, vars?: Record<string, string | number>): string {
  const base = lang === 'ms' ? ms[text] ?? text : text;
  return vars ? base.replace(/\{(\w+)\}/g, (all, key: string) => (key in vars ? String(vars[key]) : all)) : base;
}

/** Locale for dates. */
export const dateLocale = () => (lang === 'ms' ? 'ms-MY' : 'en-GB');
