import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Sheet } from '../components/Motion';
import GuidanceMarkdown from '../components/GuidanceMarkdown';
import { Banner, Chip, Page, Row } from '../components/Ui';
import { cropLabels, displayCondition, type LabelOption } from '../data/labels';
import { fixtureMarkdown } from '../data/fixtures/guidance';
import { getQuickTreatment } from '../services/api/guidance';
import { guidanceMode } from '../services/api/client';
import { cropIcon } from '../utils/crops';
import { guideImage } from '../data/guideImages';
import { L } from '../services/insight/text';
import { font, theme, type, themed } from '../theme';
import { useThemeVersion } from '../useThemeVersion';

/** Disease Guide: every condition the model can detect, grouped by crop. Tap one to read its treatment. */
export default function DiseaseGuide() {
  useThemeVersion();
  const params = useLocalSearchParams<{ crop?: string }>();
  const crops = Object.keys(cropLabels);
  const [crop, setCrop] = useState(params.crop && cropLabels[params.crop] ? params.crop : 'All');
  const [open, setOpen] = useState<(LabelOption & { crop: string }) | null>(null);
  const [state, setState] = useState<{ loading: boolean; markdown: string; error: string }>({ loading: false, markdown: '', error: '' });

  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const show = (item: LabelOption & { crop: string }) => {
    controller.current?.abort();
    const current = new AbortController(); controller.current = current;
    setOpen(item);
    setState({ loading: true, markdown: '', error: '' });
    (guidanceMode === 'mock' ? Promise.resolve({ markdown: fixtureMarkdown.quick }) : getQuickTreatment(item.label, current.signal))
      .then((value) => { if (!current.signal.aborted) setState({ loading: false, markdown: value.markdown, error: '' }); })
      .catch((error: unknown) => { if (!current.signal.aborted) setState({ loading: false, markdown: '', error: error instanceof Error ? error.message : 'Could not load this guide.' }); });
  };

  const shown = (crop === 'All' ? crops : [crop]).flatMap((name) => cropLabels[name].filter((item) => item.condition !== 'healthy').map((item) => ({ ...item, crop: name })));

  return <Page title="Disease Guide" back>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.filters}>
      <Chip icon="apps-outline" label="All" active={crop === 'All'} onPress={() => setCrop('All')} />
      {crops.map((name) => <Chip key={name} icon={cropIcon(name)} label={name} active={crop === name} onPress={() => setCrop(name)} />)}
    </ScrollView>
    {shown.map((item) => <Row key={item.label} icon={cropIcon(item.crop)} thumb={guideImage(item.label) ? <Image source={guideImage(item.label)} style={s.thumb} accessibilityIgnoresInvertColors /> : undefined} title={displayCondition(item.condition)} subtitle={item.crop} onPress={() => show(item)} />)}
    <Sheet visible={!!open} onClose={() => { controller.current?.abort(); setOpen(null); }} title={open ? `${open.crop} · ${displayCondition(open.condition)}` : ''}>
      {open && guideImage(open.label) ? <View style={s.photos}>
        <View style={s.photoBox}><Image source={guideImage(open.label)} style={s.photo} accessibilityLabel={displayCondition(open.condition)} /><Text style={s.photoCap}>{L('This disease', 'Penyakit ini')}</Text></View>
        {guideImage(`${open.label.split('___')[0]}___healthy`) ? <View style={s.photoBox}><Image source={guideImage(`${open.label.split('___')[0]}___healthy`)} style={s.photo} accessibilityLabel="Healthy leaf" /><Text style={s.photoCap}>{L('Healthy leaf', 'Daun sihat')}</Text></View> : null}
      </View> : null}
      {open && guideImage(open.label) ? <Text style={s.photoNote}>{L('Example photos from the training dataset the AI learned from.', 'Contoh gambar daripada set data latihan yang dipelajari AI.')}</Text> : null}
      {state.loading ? <View style={s.loading}><ActivityIndicator /></View> : null}
      {state.error ? <Banner tone="error" text={state.error} /> : null}
      {state.markdown ? <GuidanceMarkdown markdown={state.markdown} /> : null}
    </Sheet>
  </Page>;
}

const s = themed(() => StyleSheet.create({
  filters: { gap: 6, paddingBottom: 14, paddingRight: 8 },
  loading: { paddingVertical: 32, alignItems: 'center' },
  thumb: { width: '100%', height: '100%' },
  photos: { flexDirection: 'row', gap: 10, marginBottom: 6 },
  photoBox: { flex: 1, gap: 4 },
  photo: { width: '100%', aspectRatio: 1, borderRadius: 14, backgroundColor: theme.surfaceAlt },
  photoCap: { fontFamily: font.semibold, fontSize: type.caption, color: theme.muted, textAlign: 'center' },
  photoNote: { fontFamily: font.regular, fontSize: type.caption, color: theme.muted, marginBottom: 10 },
}));
