import { useEffect, useState } from 'react';
import { BackHandler, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { FadeIn, PressScale } from '../components/Motion';
import { Icon, type IconName } from '../components/Ui';
import { markWelcomeSeen } from '../services/onboarding/welcome';
import { font, shadow, theme, type, themed } from '../theme';
import { useThemeVersion } from '../useThemeVersion';

/** Three picture steps that explain the whole app: scan, read the answer, look after the plant. */
const steps: { icon: IconName; badge: IconName; title: string; text: string }[] = [
  { icon: 'camera', badge: 'leaf', title: 'Take a photo of a leaf', text: 'Pick a leaf that looks sick.' },
  { icon: 'medkit', badge: 'checkmark', title: 'See what is wrong', text: 'We show the problem and the fix.' },
  { icon: 'calendar', badge: 'flame', title: 'Care for it every day', text: 'Tick your tasks. Keep your streak.' },
];

export default function Welcome() {
  useThemeVersion();
  const { replay } = useLocalSearchParams<{ replay?: string }>();
  const [index, setIndex] = useState(0);
  const step = steps[index];
  const last = index === steps.length - 1;
  // Android Back goes to the previous step like the on-screen Back button; only on step 1 does it leave (or close the app).
  useEffect(() => {
    if (index === 0) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { setIndex((i) => Math.max(0, i - 1)); return true; });
    return () => sub.remove();
  }, [index]);
  const finish = async (next: '/scan' | '/') => {
    await markWelcomeSeen();
    if (replay && next === '/') { router.back(); return; }
    if (replay) { router.replace(next); return; }
    // First launch: keep Home underneath, so Back from the scan or its result lands on Home instead of closing the app.
    router.replace('/');
    if (next === '/scan') router.push('/scan');
  };

  return <SafeAreaView style={s.safe} edges={['top', 'bottom', 'left', 'right']}>
    <View style={s.top}>
      <Text style={s.count}>{index + 1} / {steps.length}</Text>
      {last ? <View /> : <Pressable accessibilityRole="button" onPress={() => void finish('/')} hitSlop={10}><Text style={s.skip}>Skip</Text></Pressable>}
    </View>

    <FadeIn key={index} style={s.body}>
      <View style={s.art}>
        <View style={s.circle}><Icon name={step.icon} size={84} color={theme.primary} /></View>
        <View style={s.badge}><Icon name={step.badge} size={26} color="#fff" /></View>
      </View>
      <Text style={s.title}>{step.title}</Text>
      <Text style={s.text}>{step.text}</Text>
    </FadeIn>

    <View style={s.dots}>{steps.map((item, i) => <Pressable key={item.title} accessibilityRole="button" accessibilityLabel={`Step ${i + 1}`} onPress={() => setIndex(i)} hitSlop={8}><View style={[s.dot, i === index && s.dotOn]} /></Pressable>)}</View>

    <View style={s.actions}>
      {last ? <>
        <PressScale accessibilityRole="button" onPress={() => void finish('/scan')} style={s.primary}><Icon name="scan" size={22} color="#fff" /><Text style={s.primaryText}>Scan my first leaf</Text></PressScale>
        <Pressable accessibilityRole="button" onPress={() => void finish('/')} style={s.secondary}><Text style={s.secondaryText}>Look around first</Text></Pressable>
      </> : <>
        <PressScale accessibilityRole="button" onPress={() => setIndex(index + 1)} style={s.primary}><Text style={s.primaryText}>Next</Text><Icon name="arrow-forward" size={22} color="#fff" /></PressScale>
        {index > 0 ? <Pressable accessibilityRole="button" onPress={() => setIndex(index - 1)} style={s.secondary}><Text style={s.secondaryText}>Back</Text></Pressable> : <View style={s.secondary} />}
      </>}
    </View>
  </SafeAreaView>;
}

const s = themed(() => StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.background, paddingHorizontal: 24 },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: 8, minHeight: 40 },
  count: { fontFamily: font.medium, fontSize: type.small, color: theme.muted },
  skip: { fontFamily: font.semibold, fontSize: type.body, color: theme.muted },
  body: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14 },
  art: { width: 220, height: 220, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  circle: { width: 200, height: 200, borderRadius: 100, backgroundColor: theme.primarySoft, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', right: 18, bottom: 22, width: 56, height: 56, borderRadius: 28, backgroundColor: theme.primary, borderWidth: 4, borderColor: theme.background, alignItems: 'center', justifyContent: 'center', ...shadow },
  title: { fontFamily: font.bold, fontSize: 26, lineHeight: 32, color: theme.text, textAlign: 'center' },
  text: { fontFamily: font.regular, fontSize: 17, lineHeight: 24, color: theme.muted, textAlign: 'center', maxWidth: 300 },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 8, marginBottom: 20 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: theme.border },
  dotOn: { width: 24, backgroundColor: theme.primary },
  actions: { gap: 6, paddingBottom: 12 },
  primary: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, minHeight: 58, borderRadius: 18, backgroundColor: theme.primary, ...shadow },
  primaryText: { fontFamily: font.bold, fontSize: 18, color: '#fff' },
  secondary: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  secondaryText: { fontFamily: font.semibold, fontSize: type.body, color: theme.muted },
}));
