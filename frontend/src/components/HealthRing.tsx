import { StyleSheet, Text, View } from 'react-native';
import { font, isDark, theme, type, themed } from '../theme';
import type { HealthBand } from '../services/insight/health';

/** Colour of each health band (green → amber → red), for light and dark mode. */
export function bandColour(band: HealthBand) {
  const light = { thriving: '#3C7A43', recovering: '#7A9A3A', 'needs-care': '#C08A1A', 'at-risk': '#B23A2E' };
  const dark = { thriving: '#6FB574', recovering: '#A8C46A', 'needs-care': '#D9AE4A', 'at-risk': '#E0675A' };
  return (isDark ? dark : light)[band];
}

const TICKS = 48;

/** Fitness-style ring of ticks, filled clockwise up to the score (0..100), with the score in the middle. */
export default function HealthRing({ score, band, size = 120, label }: { score: number; band: HealthBand; size?: number; label?: string }) {
  const filled = Math.round((Math.max(0, Math.min(100, score)) / 100) * TICKS);
  const colour = bandColour(band);
  const tickH = Math.max(5, size * 0.1); const tickW = Math.max(2, size * 0.035);
  return <View accessible accessibilityRole="progressbar" accessibilityLabel={`${label ?? ''} ${score} / 100`} accessibilityValue={{ min: 0, max: 100, now: score }} style={{ width: size, height: size }}>
    {Array.from({ length: TICKS }, (_, i) => <View key={i} style={[s.tick, {
      width: tickW, height: tickH, left: size / 2 - tickW / 2, top: size / 2 - tickH / 2,
      backgroundColor: i < filled ? colour : theme.border,
      transform: [{ rotate: `${(i / TICKS) * 360}deg` }, { translateY: -(size / 2 - tickH / 2) }],
    }]} />)}
    <View style={s.center} pointerEvents="none">
      <Text style={[s.score, { fontSize: size * 0.3, color: colour }]}>{score}</Text>
      {label && size >= 90 ? <Text style={[s.label, { fontSize: Math.max(10, size * 0.1) }]} numberOfLines={1}>{label}</Text> : null}
    </View>
  </View>;
}

const s = themed(() => StyleSheet.create({
  tick: { position: 'absolute', borderRadius: 2 },
  center: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  score: { fontFamily: font.bold },
  label: { fontFamily: font.semibold, color: theme.muted, marginTop: -2, fontSize: type.caption },
}));
