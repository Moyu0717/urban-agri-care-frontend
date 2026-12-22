import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Banner, Button, Card, Icon, Page, Pill, goBack, type IconName } from '../components/Ui';
import { font, shadow, theme, type, themed } from '../theme';
import PersistedPhoto from '../components/PersistedPhoto';
import PlantGrowthLoader from '../components/PlantGrowthLoader';
import { ApiError, apiMode, type OtherPlant, type RetakeTip } from '../services/api/client';
import { diagnosePhoto, toDiagnosis } from '../services/api/diagnose';
import { uid } from '../services/plants/resolve';
import { choosePhoto } from '../services/storage/photos';
import { useLocalStore } from '../services/storage/LocalStore';
import type { Candidate, Diagnosis } from '../types/models';
import { useThemeVersion } from '../useThemeVersion';
import { t } from '../i18n';
import { apiMessage } from '../services/api/messages';
import { RetakeCard, SecondOpinionCard } from '../components/InsightCards';
import { L } from '../services/insight/text';
import { chosenDiagnosis } from '../services/insight/secondOpinion';

/** Three steps to a photo the model can read, in the order you do them. */
const tips: { icon: IconName; label: string; hint: string }[] = [
  { icon: 'leaf-outline', label: 'Pick one sick leaf', hint: 'The one with the clearest spots' },
  { icon: 'sunny-outline', label: 'Find good light', hint: 'Daylight, no shadow on the leaf' },
  { icon: 'expand-outline', label: 'Fill the frame', hint: 'Get close and hold still' },
];

export default function Scan() {
  useThemeVersion();
  return apiMode === 'live' ? <LiveScan /> : <DemoScan />;
}

/** Live: pick a photo, POST it to /diagnose, save the result (and the treatment it carries) and open it. */
function LiveScan() {
  const { update } = useLocalStore();
  const [photo, setPhoto] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const [otherPlant, setOtherPlant] = useState<OtherPlant | null>(null);
  const [guesses, setGuesses] = useState<[Candidate, Candidate] | null>(null);
  const [retakeTips, setRetakeTips] = useState<RetakeTip[]>([]);
  // Where the photo came from: a gallery photo can't be retaken, so it gets no camera tips.
  const [source, setSource] = useState<'camera' | 'library'>('camera');
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  const analyse = useCallback(async (uri: string, from: 'camera' | 'library') => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setError(''); setOtherPlant(null); setGuesses(null); setRetakeTips([]); setRunning(true);
    try {
      const result = await diagnosePhoto(uri, controller.signal, from === 'library' ? 'gallery' : 'camera');
      const { diagnosis, guidance } = toDiagnosis(result, uid('scan'), uri);
      await update((data) => ({ ...data, diagnoses: [...data.diagnoses, diagnosis], guidance: guidance ? [...data.guidance.filter((item) => item.id !== guidance.id), guidance] : data.guidance }));
      if (!controller.signal.aborted) router.replace({ pathname: '/result', params: { id: diagnosis.id } });
    } catch (cause) {
      if (controller.signal.aborted) return;
      setRunning(false);
      // A leaf of a plant we don't diagnose: show its name only. Nothing is saved.
      if (cause instanceof ApiError && cause.plant) { setOtherPlant(cause.plant); return; }
      if (cause instanceof ApiError && cause.tips) setRetakeTips(cause.tips);
      // Not sure between two answers: show both side by side and which photo to take next (second opinion).
      if (cause instanceof ApiError && cause.candidates && cause.candidates.length >= 2) { setGuesses([cause.candidates[0], cause.candidates[1]]); return; }
      // Backend and network answers already show as a message; only an unexpected fault is a red error.
      if (cause instanceof ApiError) console.log('[scan] failed:', cause.code, cause.message); else console.error('[scan] save/navigate failed:', cause);
      setError(cause instanceof ApiError ? apiMessage(cause.message) : 'Could not save. Try again.');
    }
  }, [update]);

  const pick = async (source: 'camera' | 'library') => {
    setError(''); setOtherPlant(null); setGuesses(null); setRetakeTips([]);
    try {
      const uri = await choosePhoto(source);
      if (!uri) return;
      setPhoto(uri); setSource(source);
      void analyse(uri, source);
    } catch (cause) { setError(cause instanceof Error ? apiMessage(cause.message) : String(cause)); }
  };
  // The user knows which guess is right: save it as their choice and open the result.
  const choose = async (index: 0 | 1) => {
    if (!guesses || !photo) return;
    try {
      const diagnosis = chosenDiagnosis(guesses, index, uid('scan'), photo);
      await update((data) => ({ ...data, diagnoses: [...data.diagnoses, diagnosis] }));
      router.replace({ pathname: '/result', params: { id: diagnosis.id } });
    } catch (cause) { console.error('[scan] save choice failed:', cause); setError('Could not save your choice. Please retry.'); }
  };
  const fromGallery = source === 'library';
  const cancel = () => { request.current?.abort(); setRunning(false); goBack(); };

  return <Page title={running ? 'Analyzing Leaf' : 'Scan Leaf'} back>
    {photo ? <PersistedPhoto uri={photo} height={220} cover /> : null}
    {running ? <PlantGrowthLoader active stepMs={420} /> : null}
    {error ? <Banner tone="error" text={error} /> : null}
    {otherPlant && !running ? <OtherPlantCard plant={otherPlant} /> : null}
    {guesses && !running ? <SecondOpinionCard saved={false} guesses={guesses} fromGallery={fromGallery} onPick={(_label, index) => void choose(index)} onRetake={() => void pick(fromGallery ? 'library' : 'camera')} /> : null}
    {retakeTips.length && !running && !otherPlant && !fromGallery ? <RetakeCard tips={retakeTips} /> : null}
    {!photo && !running ? <View style={s.tips}>{tips.map((tip, i) => <View key={tip.label} style={s.tip}>
      <View style={s.tipNum}><Text style={s.tipNumText}>{i + 1}</Text></View>
      <View style={s.tipIcon}><Icon name={tip.icon} size={22} /></View>
      <View style={{ flex: 1 }}><Text style={s.tipText}>{t(tip.label)}</Text><Text style={s.tipHint}>{t(tip.hint)}</Text></View>
    </View>)}</View> : null}
    {running ? <Button label="Cancel" icon="close" onPress={cancel} outline /> : <View style={{ gap: 10 }}>
      {photo && error ? <Button label="Retry" icon="refresh" onPress={() => void analyse(photo, source)} /> : null}
      <Button label={otherPlant ? 'Scan Another Leaf' : 'Take Photo'} icon="camera-outline" onPress={() => void pick('camera')} outline={!!(photo && error)} />
      <Button label="Choose from Gallery" icon="images-outline" onPress={() => void pick('library')} outline />
      <Button label={L('Live camera scan', 'Imbasan kamera langsung')} icon="videocam-outline" onPress={() => router.push('/live-scan')} outline />
    </View>}
  </Page>;
}

/** A leaf outside the 26 supported classes: its name only, with no diagnosis, care, saving or journal. */
function OtherPlantCard({ plant }: { plant: OtherPlant }) {
  const sure = t(plant.confidence === 'high' ? 'Likely match' : plant.confidence === 'medium' ? 'Possible match' : 'Best guess');
  const percent = (score?: number) => (score === undefined ? '' : ` · ${Math.round(score * 100)}%`);
  return <Card style={s.other}>
    <View style={s.otherHead}>
      <View style={s.tipIcon}><Icon name="leaf-outline" size={22} /></View>
      <Text style={s.otherKicker}>{t('This leaf looks like')}</Text>
    </View>
    <Text style={s.otherName} accessibilityRole="header">{plant.commonName}</Text>
    {plant.scientificName ? <Text style={s.otherSci}>{plant.scientificName}{plant.family ? ` · ${plant.family}` : ''}</Text> : null}
    <View style={{ flexDirection: 'row', marginTop: 10 }}><Pill label={`${sure}${percent(plant.score)}`} tone={plant.confidence === 'high' ? 'green' : 'warn'} icon="search-outline" /></View>
    {plant.confidence !== 'high' && plant.alternatives.length ? <View style={s.otherAlts}>
      <Text style={s.otherKicker}>{t('It could also be')}</Text>
      {plant.alternatives.map((alt) => <Text key={alt.commonName} style={s.otherAlt}>{alt.commonName}{alt.scientificName && alt.scientificName !== alt.commonName ? <Text style={s.otherSciInline}> ({alt.scientificName})</Text> : null}{percent(alt.score)}</Text>)}
    </View> : null}
    <Text style={s.otherNote}>{t('We can only name this plant. Disease checks, care tips and saving are for chilli, pepper, potato, rice and tomato leaves.')}</Text>
  </Card>;
}

/** Mock mode: no network, a fixed sample diagnosis after one loader cycle. */
function DemoScan() {
  const { update } = useLocalStore();
  const [running, setRunning] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!running) return;
    let active = true;
    const timer = setTimeout(async () => {
      if (process.env.EXPO_PUBLIC_MOCK_SCAN_ERROR === '1') { if (active) { setRunning(false); setError('Demo analysis failed. Retry or return Home.'); } return; }
      const id = `demo-${Date.now()}`;
      const diagnosis: Diagnosis = { id, label: 'Tomato___Early_blight', crop: 'Tomato', condition: 'Early blight', status: 'Unhealthy', confidence: 0.92, createdAt: new Date().toISOString(), isMock: true };
      try { await update((data) => ({ ...data, diagnoses: [...data.diagnoses, diagnosis] })); if (active) router.replace({ pathname: '/result', params: { id } }); }
      catch { if (active) { setRunning(false); setError('Could not save demo diagnosis. Please retry.'); } }
    }, 3400); // one full growth cycle (8 × 420 ms) in demo mode
    return () => { active = false; clearTimeout(timer); };
  }, [running, update]);
  return <Page title="Analyzing Leaf" back>
    <PlantGrowthLoader active={running} stepMs={420} />
    {error ? <Banner tone="error" text={error} /> : null}
    <Button label={error ? 'Retry Demo' : 'Cancel'} icon={error ? 'refresh' : 'close'} onPress={() => error ? (setError(''), setRunning(true)) : goBack()} outline />
  </Page>;
}

const s = themed(() => StyleSheet.create({
  tips: { gap: 8, marginBottom: 16 },
  tip: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 16, backgroundColor: theme.surface, ...shadow },
  tipNum: { width: 24, height: 24, borderRadius: 12, backgroundColor: theme.primary, alignItems: 'center', justifyContent: 'center' },
  tipNumText: { fontFamily: font.bold, fontSize: type.small, color: '#fff' },
  tipIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: theme.primarySoft, alignItems: 'center', justifyContent: 'center' },
  tipText: { fontFamily: font.semibold, fontSize: type.body, color: theme.text },
  tipHint: { fontFamily: font.regular, fontSize: type.small, color: theme.muted, marginTop: 2 },
  other: { marginBottom: 16, gap: 2 },
  otherHead: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 },
  otherKicker: { fontFamily: font.semibold, fontSize: type.small, color: theme.muted },
  otherName: { fontFamily: font.bold, fontSize: type.display, color: theme.text },
  otherSci: { fontFamily: font.regular, fontStyle: 'italic', fontSize: type.body, color: theme.muted },
  otherAlts: { marginTop: 12, gap: 4 },
  otherAlt: { fontFamily: font.semibold, fontSize: type.body, color: theme.text },
  otherSciInline: { fontFamily: font.regular, fontStyle: 'italic', color: theme.muted },
  otherNote: { fontFamily: font.regular, fontSize: type.small, color: theme.muted, marginTop: 12 },
}));
