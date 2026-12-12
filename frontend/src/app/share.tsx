import { useRef, useState, type ComponentRef } from 'react';
import { captureRef } from 'react-native-view-shot';
import * as Sharing from 'expo-sharing';
import { Platform, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import BeforeAfter from '../components/BeforeAfter';
import { Banner, Button, Choice, Icon, Page, ui, Notice, goHome } from '../components/Ui';
import { formatDateTime } from '../utils/dates';
import { useLocalStore } from '../services/storage/LocalStore';
import { font, shadow, theme, type, lineHeight, themed } from '../theme';
import { effective } from '../services/feedback/corrections';
import { displayCondition } from '../data/labels';
import { useThemeVersion } from '../useThemeVersion';

const DAY = 86400000;

export default function ShareCard() {
  useThemeVersion();
  const { plantId, observationId } = useLocalSearchParams<{ plantId: string; observationId?: string }>();
  const { data } = useLocalStore();
  const [message, setMessage] = useState('');
  const cardRef = useRef<ComponentRef<typeof View>>(null);
  const [exporting, setExporting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [now] = useState(() => Date.now());
  const plant = data.plants.find((item) => item.id === plantId);
  const diagnoses = data.diagnoses.map(effective).filter((item) => item.plantId === plantId).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  // Journal photos and scan photos of this plant, oldest first, so the first scan can be the "before" picture.
  const journalPhotos = data.journal.filter((item) => item.plantId === plantId && item.photoUri);
  const photos = [...journalPhotos, ...diagnoses.filter((item) => item.photoUri && !journalPhotos.some((entry) => entry.photoUri === item.photoUri))]
    .map((item) => ({ photoUri: item.photoUri!, createdAt: item.createdAt })).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const plans = data.plans.filter((item) => item.plantId === plantId);
  // Care steps now live in each plan's schedule; older plans may still have plain tasks.
  const tasks = [...plans.flatMap((plan) => plan.tasks), ...plans.flatMap((plan) => plan.schedule?.slots ?? [])];
  const done = tasks.filter((task) => task.done).length;
  // Compare observations, newest first. The card shows the chosen one (default: the newest) with its own two photos.
  const observations = data.journal.filter((item) => item.plantId === plantId && item.kind === 'observation').sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const [pickedId, setPickedId] = useState(observationId);
  const observation = observations.find((item) => item.id === pickedId) ?? observations[0];
  const start = diagnoses[0]?.createdAt ?? plant?.createdAt;
  const days = start ? Math.max(1, Math.floor((now - new Date(start).getTime()) / DAY) + 1) : 1;
  const condition = diagnoses[0] ? displayCondition(diagnoses[0].condition) : undefined;
  const photoDate = (uri: string) => photos.find((p) => p.photoUri === uri)?.createdAt ?? observation?.createdAt ?? '';
  const pair = observation?.photos?.length === 2 ? observation.photos.map((uri) => ({ photoUri: uri, createdAt: photoDate(uri) })) : null;
  const first = pair ? pair[0] : photos[0];
  const latest = pair ? pair[1] : photos.length > 1 ? photos[photos.length - 1] : undefined;

  if (!plant) return <Page title="Share Progress" back><Banner tone="error" text="Plant not found." /><Button label="Home" icon="home-outline" onPress={goHome} /></Page>;

  const summary = [
    `${plant.name} (${plant.crop}) — Day ${days} of care`,
    condition ? `Started with: ${condition}${diagnoses[0]?.isMock ? ' (sample diagnosis)' : ''}` : null,
    tasks.length ? `Care tasks done: ${done}/${tasks.length}` : null,
    observation ? `My observation: ${observation.text.replace(' (user observation, not a model conclusion)', '')}` : null,
    'Tracked with Urban Agri-Care',
  ].filter(Boolean).join('\n');

  const shareText = async () => {
    const result = await Share.share({ message: summary, title: `${plant.name} progress` });
    setMessage(result.action === Share.sharedAction ? 'Progress card shared.' : '');
  };
  // Share the card itself as a picture. The card is redrawn without its buttons first, then captured.
  const share = async () => {
    if (busy) return;
    setBusy(true);
    try {
      if (Platform.OS === 'web' || !(await Sharing.isAvailableAsync())) { await shareText(); return; }
      setExporting(true);
      await new Promise((resolve) => setTimeout(resolve, 400));
      const uri = await captureRef(cardRef, { format: 'png', quality: 1, result: 'tmpfile' });
      setExporting(false);
      await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: `${plant.name} progress`, UTI: 'public.png' });
    } catch {
      setExporting(false);
      try { await shareText(); } catch (cause) { setMessage(`Could not open the share sheet: ${String(cause)}`); }
    } finally { setBusy(false); }
  };

  return <Page title="Share Progress" back>
    {observations.length > 1 ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.picks}>
      {observations.map((item) => <Choice key={item.id} label={formatDateTime(item.createdAt)} icon="git-compare-outline" active={item.id === observation?.id} onPress={() => setPickedId(item.id)} />)}
    </ScrollView> : null}
    <View ref={cardRef} collapsable={false} style={s.card}>
      <View style={s.cardTop}>
        <Text style={ui.label}>Recovery card</Text>
        <View style={s.dayBadge}><Text style={s.dayNum}>{days}</Text><Text style={s.dayLabel}>{days === 1 ? 'day' : 'days'}</Text></View>
      </View>
      <Text style={s.name}>{plant.name}</Text>
      <Text style={ui.italic}>{plant.crop}{condition ? ` · ${condition}` : ''}</Text>

      <BeforeAfter exporting={exporting} before={first?.photoUri ? { uri: first.photoUri, createdAt: first.createdAt } : undefined} now={latest?.photoUri ? { uri: latest.photoUri, createdAt: latest.createdAt } : undefined} />

      {observation ? <View style={s.quote}><Icon name="chatbubble-ellipses-outline" size={16} color={theme.muted} /><Text style={s.quoteText}>{observation.text.replace(' (user observation, not a model conclusion)', '')}</Text></View> : null}
      <View style={s.brandRow}><Icon name="leaf" size={14} /><Text style={s.brand}>Urban Agri-Care</Text></View>
    </View>

    <Notice message={message} onClear={() => setMessage('')} />
    <Button label={busy ? 'Preparing…' : 'Share Progress'} icon="share-social-outline" disabled={busy} onPress={() => void share()} />
    {photos.length < 2 ? <Button label="Add a Journal Photo" icon="camera-outline" outline onPress={() => router.dismissTo({ pathname: '/journal', params: { plantId } })} /> : null}
  </Page>;
}
const s = themed(() => StyleSheet.create({
  picks: { gap: 8, paddingBottom: 14 },
  card: { backgroundColor: theme.surface, borderRadius: 28, padding: 20, marginBottom: 16, ...shadow },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  dayBadge: { backgroundColor: theme.primary, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 6, alignItems: 'center' },
  dayNum: { color: '#fff', fontFamily: font.bold, letterSpacing: -0.3, fontSize: type.title, lineHeight: lineHeight(type.title) },
  dayLabel: { color: '#fff', fontSize: type.caption, fontFamily: font.semibold },
  name: { fontFamily: font.bold, letterSpacing: -0.3, fontSize: type.display, lineHeight: lineHeight(type.display), color: theme.text, marginTop: 4 },
  quote: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', marginTop: 14, padding: 12, borderRadius: 14, backgroundColor: theme.surfaceAlt },
  quoteText: { flex: 1, color: theme.text, fontFamily: font.regular, fontSize: type.small, lineHeight: lineHeight(type.small) },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 6, justifyContent: 'center', marginTop: 16 },
  brand: { color: theme.primary, fontFamily: font.bold, fontSize: type.small, letterSpacing: 1.5, textTransform: 'uppercase' },
}));
