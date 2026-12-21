import { lang } from '../../i18n';

/** English or Bahasa Melayu text, picked by the app language (for the longer sentences of the new features). */
export const L = (en: string, ms: string) => (lang === 'ms' ? ms : en);
