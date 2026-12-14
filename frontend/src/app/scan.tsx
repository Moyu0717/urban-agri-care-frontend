import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Banner, Button, Icon, Page, goBack, type IconName } from '../components/Ui';
import { font, shadow, theme, type, themed } from '../theme';
import PersistedPhoto from '../components/PersistedPhoto';
import PlantGrowthLoader from '../components/PlantGrowthLoader';
import { ApiError, apiMode } from '../services/api/client';
import { diagnosePhoto, toDiagnosis } from '../services/api/diagnose';
import { uid } from '../services/plants/resolve';
import { choosePhoto } from '../services/storage/photos';
import { useLocalStore } from '../services/storage/LocalStore';
import type { Diagnosis } from '../types/models';
import { useThemeVersion } from '../useThemeVersion';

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
  // `photo`: a leaf cut out of the live camera, scanned straight away.
  const { photo: given } = useLocalSearchParams<{ photo?: string }>();
  const [photo, setPhoto] = useState<string | null>(given ?? null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  const analyse = useCallback(async (uri: string) => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setError(''); setRunning(true);
    try {
      const result = await diagnosePhoto(uri, controller.signal);
      const { diagnosis, guidance } = toDiagnosis(result, uid('scan'), uri);
      await update((data) => ({ ...data, diagnoses: [...data.diagnoses, diagnosis], guidance: guidance ? [...data.guidance.filter((item) => item.id !== guidance.id), guidance] : data.guidance }));
      if (!controller.signal.aborted) router.replace({ pathname: '/result', params: { id: diagnosis.id } });
    } catch (cause) {
      console.error('[scan] save/navigate failed:', cause);
      if (controller.signal.aborted) return;
      setRunning(false);
      setError(cause instanceof ApiError ? cause.message : 'Could not save the result. Please retry.');
    }
  }, [update]);

  const started = useRef(false);
  useEffect(() => { if (given && !started.current) { started.current = true; void analyse(given); } }, [given, analyse]);

  const pick = async (source: 'camera' | 'library') => {
    setError('');
    try {
      const uri = await choosePhoto(source);
      if (!uri) return;
      setPhoto(uri);
      void analyse(uri);
    } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); }
  };
  const cancel = () => { request.current?.abort(); setRunning(false); goBack(); };

  return <Page title={running ? 'Analyzing Leaf' : 'Scan Leaf'} back>
    {photo ? <PersistedPhoto uri={photo} height={220} cover /> : null}
    {running ? <PlantGrowthLoader active stepMs={420} /> : null}
    {error ? <Banner tone="error" text={error} /> : null}
    {!photo && !running ? <View style={s.tips}>{tips.map((tip, i) => <View key={tip.label} style={s.tip}>
      <View style={s.tipNum}><Text style={s.tipNumText}>{i + 1}</Text></View>
      <View style={s.tipIcon}><Icon name={tip.icon} size={22} /></View>
      <View style={{ flex: 1 }}><Text style={s.tipText}>{tip.label}</Text><Text style={s.tipHint}>{tip.hint}</Text></View>
    </View>)}</View> : null}
    {running ? <Button label="Cancel" icon="close" onPress={cancel} outline /> : <View style={{ gap: 10 }}>
      {photo && error ? <Button label="Retry" icon="refresh" onPress={() => void analyse(photo)} /> : null}
      <Button label="Take Photo" icon="camera-outline" onPress={() => void pick('camera')} outline={!!(photo && error)} />
      <Button label="Choose from Gallery" icon="images-outline" onPress={() => void pick('library')} outline />
      {!photo ? <Button label="Live Camera" icon="videocam-outline" onPress={() => router.push('/live')} outline /> : null}
    </View>}
  </Page>;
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
}));
