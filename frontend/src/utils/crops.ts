import type { IconName } from '../components/Ui';

/** Icon for a crop category; unknown crops fall back to a generic leaf. */
export function cropIcon(crop: string): IconName {
  const name = crop.toLowerCase();
  // Crop-shaped glyphs from MaterialCommunityIcons (see Icon in Ui.tsx).
  if (name.includes('tomato')) return 'mci:fruit-cherries';
  if (name.includes('chilli') || name.includes('chili')) return 'mci:chili-hot-outline';
  if (name.includes('pepper')) return 'mci:chili-mild-outline';
  if (name.includes('potato')) return 'mci:sprout-outline';
  if (name.includes('rice') || name.includes('paddy')) return 'mci:rice';
  return 'leaf-outline';
}
