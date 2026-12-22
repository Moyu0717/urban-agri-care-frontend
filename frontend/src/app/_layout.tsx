import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { PlusJakartaSans_400Regular } from '@expo-google-fonts/plus-jakarta-sans/400Regular';
import { PlusJakartaSans_500Medium } from '@expo-google-fonts/plus-jakarta-sans/500Medium';
import { PlusJakartaSans_600SemiBold } from '@expo-google-fonts/plus-jakarta-sans/600SemiBold';
import { PlusJakartaSans_700Bold } from '@expo-google-fonts/plus-jakarta-sans/700Bold';
import { ToastProvider } from '../components/Motion';
import { LocalStoreProvider, useLocalStore } from '../services/storage/LocalStore';
import { useWelcomeSeen } from '../services/onboarding/welcome';
import { font, isDark, theme } from '../theme';
import { useThemeVersion } from '../useThemeVersion';
import AppSplash, { useMinimumTime } from '../components/AppSplash';
import { initNotifications } from '../services/reminders/local';
import { useEffect } from 'react';

const tabScreens = ['index', 'schedule', 'plants', 'history', 'welcome'];

/**
 * Screens open only after saved data and the welcome flag are read. Before that every list is empty,
 * so Home flashed the first-time hint and a reopened Journal/Result/Care Plan redirected or said "not found".
 */
function Screens() {
  const { ready } = useLocalStore();
  const welcomeSeen = useWelcomeSeen();
  const shown = useMinimumTime(1200);
  if (!ready || welcomeSeen === null || !shown) return <AppSplash />;
  return <Stack screenOptions={{ headerShown: false, animation: 'slide_from_right', contentStyle: { backgroundColor: theme.background } }}>{tabScreens.map((name) => <Stack.Screen key={name} name={name} options={{ animation: 'none' }} />)}</Stack>;
}

export default function Layout() {
  useThemeVersion();
  // Reminders that fire while the app is open must show too (iPhone hides them without a handler).
  useEffect(() => { initNotifications(); }, []);
  // One font family for the whole app. Bundled with the app, so it works offline and in Expo Go.
  const [loaded, failed] = useFonts({
    [font.regular]: PlusJakartaSans_400Regular,
    [font.medium]: PlusJakartaSans_500Medium,
    [font.semibold]: PlusJakartaSans_600SemiBold,
    [font.bold]: PlusJakartaSans_700Bold,
  });
  // Navigation colours follow the app theme, so a screen sliding in never shows the default white behind it.
  const base = isDark ? DarkTheme : DefaultTheme;
  const navTheme = { ...base, colors: { ...base.colors, background: theme.background, card: theme.background } };
  return <View style={{ flex: 1, backgroundColor: theme.background }}>
    {!loaded && !failed ? <AppSplash /> : <ThemeProvider value={navTheme}><LocalStoreProvider><ToastProvider><StatusBar style={isDark ? 'light' : 'dark'} /><Screens /></ToastProvider></LocalStoreProvider></ThemeProvider>}
  </View>;
}
