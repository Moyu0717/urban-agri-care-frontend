import { t } from '../../i18n';

/**
 * Error messages are kept to a few words: nobody reads a paragraph. The backend's longer answers are mapped to
 * these short ones here, then translated (data/ms.ts). Anything unknown is shown as it is.
 */
const SHORT: Record<string, string> = {
  "This doesn't look like a plant leaf. Please photograph a single leaf.": 'Not a leaf. Photograph one leaf.',
  "This leaf isn't one of the plants we support (chilli, pepper, potato, rice, tomato).": 'This plant is not supported yet.',
  "We're not sure about this photo. Please retake it in good light, close to one leaf.": 'Not clear. Retake closer, in good light.',
  'The uploaded file is not a readable image.': 'Cannot read this photo.',
  'The uploaded file is not a valid image.': 'Cannot read this photo.',
  'The uploaded image is empty.': 'Cannot read this photo.',
  'Image must be 10 MB or smaller.': 'Photo too big (max 10 MB).',
  'Upload a JPEG, PNG or WebP image.': 'Use a JPG, PNG or WebP photo.',
  'The image could not be processed.': 'Could not check this photo. Try again.',
  'No treatment record found for this label.': 'No care steps for this yet.',
};
const LOOKS_LIKE = /^This looks like an? (.+?) leaf, but the photo isn't clear enough to tell its condition\./;

/** The short English form of a backend message (still English, so tests and logs can read it). */
export function shortDetail(text: string): string {
  const trimmed = text.trim();
  const match = LOOKS_LIKE.exec(trimmed);
  if (match) return `Looks like ${match[1].toLowerCase()}. Retake closer, in good light.`;
  return SHORT[trimmed] ?? trimmed;
}

const LOOKS_SHORT = /^Looks like (.+?)\. Retake closer, in good light\.$/;

/** A backend or app message, short and in the app's language. */
export function apiMessage(text: string): string {
  const short = shortDetail(text);
  const match = LOOKS_SHORT.exec(short);
  if (!match) return t(short);
  const crop = match[1].charAt(0).toUpperCase() + match[1].slice(1);
  return t('Looks like {crop}. Retake closer, in good light.', { crop: t(crop).toLowerCase() });
}
