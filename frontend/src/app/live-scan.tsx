import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Banner, Button, Icon, Page, goBack } from '../components/Ui';
import { font, lineHeight, statusColors, theme, type, themed } from '../theme';
import { apiMode, ApiError } from '../services/api/client';
import { diagnoseLive, diagnosePhoto, toDiagnosis, type LiveResult } from '../services/api/diagnose';
import { uid } from '../services/plants/resolve';
import { useLocalStore } from '../services/storage/LocalStore';
import { isHealthyLabel } from '../data/labels';
import { conditionName } from '../services/insight/explain';
import { liveView, screenHintText } from '../services/insight/live';
import { L } from '../services/insight/text';
import { retakeTipText } from '../components/InsightCards';
import { useThemeVersion } from '../useThemeVersion';

/** Pause between frames, so the phone and the server are not flooded. */
const FRAME_GAP_MS = 900;
/** The first frame may wake a sleeping server (Render), so it gets longer than the usual 8 s. */
const FIRST_FRAME_TIMEOUT_MS = 45000;
/** A camera that takes longer than this to give a frame is reported, never waited on forever. */
const CAMERA_TIMEOUT_MS = 6000;

/** Rejects when the promise takes longer than `ms`, so one stuck step can't freeze the loop. */
function within<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    promise.then((value) => { clearTimeout(timer); resolve(value); }, (cause) => { clearTimeout(timer); reject(cause); });
  });
}

/** Words for a failed frame. A 404 means the server runs an older backend without live scan. */
function frameError(cause: unknown): string {
  if (cause instanceof ApiError) {
    if (cause.code === 'missing' || cause.status === 404) return L('Live scan is not on the server yet. Deploy the latest backend on Render.', 'Imbasan langsung belum ada di pelayan. Lancarkan backend terkini di Render.');
    if (cause.code === 'timeout') return L('The AI is taking too long to answer.', 'AI mengambil masa terlalu lama untuk menjawab.');
    if (cause.code === 'network') return L('No connection to the AI server.', 'Tiada sambungan ke pelayan AI.');
    return cause.message;
  }
  return cause instanceof Error && cause.message ? cause.message : L('The camera frame could not be checked.', 'Bingkai kamera tidak dapat diperiksa.');
}

/** Live camera scan: the diagnosis updates while you point the camera at a leaf; "Save this scan" keeps it. */
export default function LiveScan() {
  useThemeVersion();
  const { update } = useLocalStore();
  const [permission, requestPermission] = useCameraPermissions();
  const camera = useRef<CameraView | null>(null);
  const [ready, setReady] = useState(false);
  const [focused, setFocused] = useState(true);
  const [result, setResult] = useState<LiveResult | null>(null);
  const [steady, setSteady] = useState(0);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  // The full check's answer when it can't save (not sure, other plant…): stays until the next tap.
  const [saveError, setSaveError] = useState('');
  const [offFrames, setOffFrames] = useState(0);
  const [waitingMs, setWaitingMs] = useState(0);
  const busy = useRef(false);
  const last = useRef('');
  const answered = useRef(false);
  // The camera is used even if onCameraReady never fires (some Android phones): after 3 s we try anyway.
  useEffect(() => { const timer = setTimeout(() => setReady(true), 3000); return () => clearTimeout(timer); }, []);
  // How long the first answer has been awaited, for the "server is waking up" note.
  useEffect(() => {
    if (result || !ready) return;
    const started = Date.now();
    const timer = setInterval(() => setWaitingMs(Date.now() - started), 1000);
    return () => clearInterval(timer);
  }, [result, ready]);
  useFocusEffect(useCallback(() => { setFocused(true); return () => setFocused(false); }, []));

  useEffect(() => {
    if (!ready || !focused || saving || !permission?.granted) return;
    let active = true;
    const controller = new AbortController();
    const loop = async () => {
      while (active) {
        if (!busy.current && camera.current) {
          busy.current = true;
          try {
            let next: LiveResult;
            if (apiMode !== 'live') {
              await new Promise((r) => setTimeout(r, 700));
              next = { status: 'ok', label: 'Tomato___Early_blight', confidence: 0.9, candidates: [], message: '', tips: [] };
            } else {
              const photo = await within(camera.current.takePictureAsync({ quality: 0.35, skipProcessing: true, shutterSound: false }), CAMERA_TIMEOUT_MS, L('The camera did not give a picture. Go back and open Live scan again.', 'Kamera tidak memberi gambar. Kembali dan buka Imbasan langsung sekali lagi.'));
              if (!active) break;
              if (!photo?.uri) throw new Error(L('The camera did not give a picture. Go back and open Live scan again.', 'Kamera tidak memberi gambar. Kembali dan buka Imbasan langsung sekali lagi.'));
              next = await diagnoseLive(photo.uri, controller.signal, answered.current ? undefined : FIRST_FRAME_TIMEOUT_MS);
              answered.current = true;
            }
            if (!active) break;
            const key = `${next.status}:${next.label ?? ''}:${next.reason ?? ''}`;
            setSteady((n) => (key === last.current ? n + 1 : 1));
            last.current = key;
            const usable = next.status === 'ok' || next.reason === 'needs_full_check';
            setOffFrames((n) => (usable ? 0 : n + 1));
            setResult(next); setError('');
          } catch (cause) {
            if (!active) break;
            // A failed frame clears the old answer, so nothing stale stays on screen.
            last.current = ''; setSteady(0); setResult(null);
            setError(frameError(cause));
          } finally { busy.current = false; }
        }
        await new Promise((r) => setTimeout(r, FRAME_GAP_MS));
      }
    };
    void loop();
    return () => { active = false; controller.abort(); };
  }, [ready, focused, saving, permission?.granted]);

  /** Takes one sharp photo and runs the full diagnosis (heatmap, severity, care), like the normal scan. */
  const save = async () => {
    if (!camera.current || saving) return;
    setSaving(true); setSaveError('');
    try {
      while (busy.current) await new Promise((r) => setTimeout(r, 100));
      const photo = await camera.current.takePictureAsync({ quality: 0.85, shutterSound: false });
      if (!photo?.uri) throw new Error('no photo');
      if (apiMode !== 'live') { router.replace('/scan'); return; }
      const full = await diagnosePhoto(photo.uri);
      const { diagnosis, guidance } = toDiagnosis(full, uid('scan'), photo.uri);
      await update((data) => ({ ...data, diagnoses: [...data.diagnoses, diagnosis], guidance: guidance ? [...data.guidance.filter((g) => g.id !== guidance.id), guidance] : data.guidance }));
      router.replace({ pathname: '/result', params: { id: diagnosis.id } });
    } catch (cause) {
      setSaving(false);
      setSaveError(cause instanceof ApiError ? cause.message : L('Could not save this scan. Hold still and try again.', 'Imbasan tidak dapat disimpan. Pegang kamera dengan stabil dan cuba lagi.'));
    }
  };

  if (!permission) return <Page title="Live scan" back><Text style={s.wait}>…</Text></Page>;
  if (!permission.granted) return <Page title="Live scan" back>
    <View style={s.permit}><Icon name="videocam-outline" size={40} /><Text style={s.permitText}>{L('Live scan needs the camera to check the leaf while you point at it. Nothing is saved until you tap Save.', 'Imbasan langsung memerlukan kamera untuk memeriksa daun semasa anda menghalakannya. Tiada apa disimpan sehingga anda ketik Simpan.')}</Text></View>
    <Button label={L('Allow camera', 'Benarkan kamera')} icon="videocam-outline" onPress={() => void requestPermission()} />
    <Button label="Back" icon="chevron-back" onPress={goBack} outline />
  </Page>;

  const view = liveView({ result, steady, offFrames, waitingMs, cameraReady: ready, error });
  // The disease name shows only once the same answer came back several frames in a row.
  const ok = view.showAnswer && result?.status === 'ok' && result.label;
  const tone = statusColors(ok ? (isHealthyLabel(result.label!) ? 'Healthy' : 'Unhealthy') : 'Uncertain');
  const viewColour = view.tone === 'ok' ? tone.main : view.tone === 'error' ? theme.danger : view.tone === 'warn' ? statusColors('Uncertain').main : theme.muted;
  const viewIcon = view.tone === 'ok' ? 'checkmark-circle' : view.tone === 'error' ? 'cloud-offline-outline' : view.tone === 'warn' ? 'alert-circle-outline' : 'scan-outline';

  return <View style={s.screen}>
    <CameraView ref={camera} style={StyleSheet.absoluteFill} facing="back" onCameraReady={() => setReady(true)} animateShutter={false} />
    <View style={s.frame} pointerEvents="none"><View style={[s.frameBox, { borderColor: ok ? tone.main : '#ffffffaa' }]} /></View>
    <View style={s.top}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={goBack} style={s.round}><Icon name="chevron-back" size={22} color="#fff" /></Pressable>
      <View style={s.livePill}><View style={s.liveDot} /><Text style={s.liveText}>{L('LIVE', 'LANGSUNG')}{apiMode !== 'live' ? ' (demo)' : ''}</Text></View>
      <View style={{ width: 40 }} />
    </View>
    <View style={s.panel}>
      {ok ? <>
        <Text style={s.kicker}>{L('The AI sees', 'AI nampak')}</Text>
        <Text style={s.name} numberOfLines={2}>{conditionName(result.label!)}</Text>
        <View style={s.barRow}><View style={s.bar}><View style={[s.barFill, { width: `${Math.round((result.confidence ?? 0) * 100)}%`, backgroundColor: tone.main }]} /></View><Text style={[s.pct, { color: tone.main }]}>{Math.round((result.confidence ?? 0) * 100)}%</Text></View>
      </> : null}
      <View style={s.statusRow}>
        <Icon name={viewIcon} size={20} color={viewColour} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[s.statusTitle, { color: view.tone === 'error' ? theme.danger : theme.text }]}>{view.title}</Text>
          {view.body ? <Text style={s.hint}>{view.body}</Text> : null}
        </View>
      </View>
      {view.screenHint ? <View style={s.advice}><Icon name="tv-outline" size={16} color={statusColors('Uncertain').main} /><Text style={[s.adviceText, { flex: 1 }]}>{screenHintText()}</Text></View> : null}
      {!view.screenHint && result?.tips.length ? <View style={s.advice}>
        <Icon name="bulb-outline" size={16} color={statusColors('Uncertain').main} />
        <View style={{ flex: 1, gap: 2 }}>{result.tips.slice(0, ok ? 1 : 2).map((tip) => <Text key={tip} style={s.adviceText}>{retakeTipText(tip)}</Text>)}</View>
      </View> : null}
      {saveError ? <Banner tone="error" text={saveError} /> : null}
      <Button label={saving ? L('Checking…', 'Memeriksa…') : L('Check this leaf', 'Periksa daun ini')} icon="checkmark-circle-outline" disabled={!view.canSave || saving} onPress={() => void save()} />
    </View>
  </View>;
}

const s = themed(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000' },
  wait: { color: theme.muted, fontFamily: font.regular },
  permit: { alignItems: 'center', gap: 12, padding: 20 },
  permitText: { fontFamily: font.regular, fontSize: type.body, color: theme.text, textAlign: 'center', lineHeight: lineHeight(type.body) },
  frame: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', paddingBottom: 160 },
  frameBox: { width: '72%', aspectRatio: 1, borderWidth: 3, borderRadius: 28 },
  top: { position: 'absolute', top: 50, left: 16, right: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  round: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#00000077', alignItems: 'center', justifyContent: 'center' },
  livePill: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#00000077', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999 },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#ef4444' },
  liveText: { color: '#fff', fontFamily: font.bold, fontSize: type.caption },
  panel: { position: 'absolute', left: 12, right: 12, bottom: 24, backgroundColor: theme.surface, borderRadius: 22, padding: 16, gap: 6 },
  kicker: { fontFamily: font.semibold, fontSize: type.caption, color: theme.muted },
  name: { fontFamily: font.bold, fontSize: type.title, color: theme.text },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  bar: { flex: 1, height: 8, borderRadius: 4, backgroundColor: theme.surfaceAlt, overflow: 'hidden' },
  barFill: { height: 8, borderRadius: 4 },
  pct: { fontFamily: font.bold, fontSize: type.body },
  alt: { fontFamily: font.semibold, fontSize: type.body, color: theme.text },
  advice: { flexDirection: 'row', gap: 8, backgroundColor: statusColors('Uncertain').soft, borderRadius: 12, padding: 8 },
  adviceText: { fontFamily: font.semibold, fontSize: type.small, color: theme.text, lineHeight: lineHeight(type.small) },
  statusRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  statusTitle: { fontFamily: font.semibold, fontSize: type.body, lineHeight: lineHeight(type.body) },
  hint: { fontFamily: font.regular, fontSize: type.small, color: theme.muted, lineHeight: lineHeight(type.small), marginBottom: 4 },
}));
