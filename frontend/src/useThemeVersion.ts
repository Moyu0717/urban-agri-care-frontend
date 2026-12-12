import { useSyncExternalStore } from 'react';
import { subscribeTheme, themeVersion } from './theme';

/** Redraws the calling screen when the theme changes. Call it at the top of every screen. */
export function useThemeVersion() {
  return useSyncExternalStore(subscribeTheme, themeVersion, themeVersion);
}
