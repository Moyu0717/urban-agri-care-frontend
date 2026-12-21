import { useEffect, useState } from 'react';
import { Animated, Easing, Image, StyleSheet, Text, View } from 'react-native';

/** Same green as the native splash (app.json), so the hand-over from the native splash is seamless. */
export const SPLASH_GREEN = '#2F4B32';
const leaf = require('../../assets/splash-leaf.png');

/**
 * Shown while the fonts and saved data load: the leaf grows in and sways, three dots pulse, and a thin bar fills.
 * Uses the system font on purpose (the app font may still be loading).
 */
export default function AppSplash() {
  const [grow] = useState(() => new Animated.Value(0));
  const [sway] = useState(() => new Animated.Value(0));
  const [pulse] = useState(() => new Animated.Value(0));
  const [fill] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.spring(grow, { toValue: 1, friction: 5, tension: 40, useNativeDriver: true }).start();
    const loops = [
      Animated.loop(Animated.sequence([
        Animated.timing(sway, { toValue: 1, duration: 1100, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(sway, { toValue: 0, duration: 1100, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ])),
      Animated.loop(Animated.timing(pulse, { toValue: 1, duration: 1200, easing: Easing.linear, useNativeDriver: true })),
      Animated.loop(Animated.timing(fill, { toValue: 1, duration: 1600, easing: Easing.inOut(Easing.cubic), useNativeDriver: true })),
    ];
    loops.forEach((loop) => loop.start());
    return () => loops.forEach((loop) => loop.stop());
  }, [grow, sway, pulse, fill]);

  const scale = grow.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] });
  const rotate = sway.interpolate({ inputRange: [0, 1], outputRange: ['-6deg', '6deg'] });
  const textIn = grow.interpolate({ inputRange: [0, 0.6, 1], outputRange: [0, 0, 1] });
  const textUp = grow.interpolate({ inputRange: [0, 1], outputRange: [16, 0] });
  const barX = fill.interpolate({ inputRange: [0, 1], outputRange: [-120, 120] });

  return <View style={s.screen} accessibilityLabel="Urban Agri-Care is loading">
    <View style={s.glow} />
    <Animated.View style={{ opacity: grow, transform: [{ scale }, { rotate }] }}>
      <Image source={leaf} style={s.leaf} resizeMode="contain" />
    </Animated.View>
    <Animated.View style={{ alignItems: 'center', opacity: textIn, transform: [{ translateY: textUp }] }}>
      <Text style={s.name}>Urban Agri-Care</Text>
      <Text style={s.tagline}>Healthy leaves, happy plants</Text>
    </Animated.View>
    <View style={s.dots}>{[0, 1, 2].map((i) => {
      const start = i / 3; const peak = start + 0.2;
      const opacity = pulse.interpolate({ inputRange: [0, start, Math.min(peak, 0.99), 1], outputRange: [0.3, 0.3, 1, 0.3], extrapolate: 'clamp' });
      const lift = pulse.interpolate({ inputRange: [0, start, Math.min(peak, 0.99), 1], outputRange: [0, 0, -6, 0], extrapolate: 'clamp' });
      return <Animated.View key={i} style={[s.dot, { opacity, transform: [{ translateY: lift }] }]} />;
    })}</View>
    <View style={s.track}><Animated.View style={[s.bar, { transform: [{ translateX: barX }] }]} /></View>
  </View>;
}

/** True once `ms` have passed, so the splash is seen as a moment, not a flicker. */
export function useMinimumTime(ms: number) {
  const [done, setDone] = useState(false);
  useEffect(() => { const timer = setTimeout(() => setDone(true), ms); return () => clearTimeout(timer); }, [ms]);
  return done;
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: SPLASH_GREEN, alignItems: 'center', justifyContent: 'center', gap: 18 },
  glow: { position: 'absolute', width: 320, height: 320, borderRadius: 160, backgroundColor: '#4F8553', opacity: 0.35 },
  leaf: { width: 150, height: 150 },
  name: { color: '#fff', fontSize: 30, fontWeight: '800', letterSpacing: 0.5 },
  tagline: { color: '#D7E5CF', fontSize: 15, marginTop: 4 },
  dots: { flexDirection: 'row', gap: 8, marginTop: 10 },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: '#fff' },
  track: { position: 'absolute', bottom: 70, width: 120, height: 4, borderRadius: 2, backgroundColor: '#ffffff33', overflow: 'hidden' },
  bar: { width: 60, height: 4, borderRadius: 2, backgroundColor: '#fff' },
});
