import { t } from '../../i18n';

/**
 * The backend answers in English. Fixed messages are translated as they are (see data/ms.ts); this one names the
 * crop, so it is matched by pattern and rebuilt in the app's language.
 */
const LOOKS_LIKE = /^This looks like an? (.+?) leaf, but the photo isn't clear enough to tell its condition\.\s*(.*)$/;

export function apiMessage(text: string): string {
  const match = LOOKS_LIKE.exec(text.trim());
  if (!match) return t(text);
  const crop = match[1].charAt(0).toUpperCase() + match[1].slice(1);
  const lead = t('This looks like a {crop} leaf, but the photo is not clear enough to tell its condition.', { crop: t(crop).toLowerCase() });
  return match[2] ? `${lead} ${t(match[2])}` : lead;
}
