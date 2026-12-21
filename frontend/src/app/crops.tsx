import { Image, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { PressScale } from '../components/Motion';
import { Icon, Page } from '../components/Ui';
import { cropLabels } from '../data/labels';
import { guideImages } from '../data/guideImages';
import { cropIcon } from '../utils/crops';
import { font, shadow, theme, type, themed } from '../theme';
import { useThemeVersion } from '../useThemeVersion';

/** Supported Plants: the crops the scanner recognises. Tap one to see its diseases. */
export default function SupportedPlants() {
  useThemeVersion();
  const crops = Object.keys(cropLabels);
  return <Page title="Supported Plants" back>
    <View style={s.grid}>
      {crops.map((name, index) => index % 2 ? null : crops.slice(index, index + 2)).filter((pair): pair is string[] => !!pair).map((pair) => <View key={pair[0]} style={s.row}>{pair.map((name) => {
        const diseases = cropLabels[name].filter((item) => item.condition !== 'healthy').length;
        // A healthy leaf of this crop from the training photos, so each card shows the plant it stands for.
        const healthy = cropLabels[name].find((item) => item.condition === 'healthy');
        const photo = guideImages[healthy?.label ?? ''] ?? Object.entries(guideImages).find(([label]) => label.startsWith(`${cropLabels[name][0]?.label.split('___')[0]}___`))?.[1];
        return <View key={name} style={{ flex: 1 }}><PressScale accessibilityRole="button" accessibilityLabel={name} scaleTo={0.96} onPress={() => router.push({ pathname: '/guide', params: { crop: name } })} style={s.card}>
          {photo ? <Image source={photo} style={s.photo} resizeMode="cover" accessibilityIgnoresInvertColors /> : <View style={s.icon}><Icon name={cropIcon(name)} size={30} /></View>}
          <Text style={s.name}>{name}</Text>
          <Text style={s.count}>{diseases} {diseases === 1 ? 'disease' : 'diseases'}</Text>
        </PressScale></View>;
      })}{pair.length === 1 ? <View style={{ flex: 1 }} /> : null}</View>)}
    </View>
  </Page>;
}

const s = themed(() => StyleSheet.create({
  grid: { gap: 12 },
  row: { flexDirection: 'row', gap: 12 },
  card: { borderRadius: theme.radius, backgroundColor: theme.surface, padding: 14, ...shadow },
  icon: { height: 84, borderRadius: 14, backgroundColor: theme.primarySoft, alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  photo: { height: 84, width: '100%', borderRadius: 14, backgroundColor: theme.primarySoft, marginBottom: 10 },
  name: { fontFamily: font.semibold, fontSize: type.body, color: theme.text },
  count: { fontFamily: font.regular, fontSize: type.small, color: theme.muted, marginTop: 2 },
}));
