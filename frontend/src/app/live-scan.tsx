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
import { nextPhotoTip } from '../services/insight/secondOpinion';
import { L } from '../services/insight/text';
import { retakeTipText } from '../components/InsightCards';
import { useThemeVersion } from '../useThemeVersion';

/** Pause between frames, so the phone and the server are not flooded. */
const FRAME_GAP_MS = 900;
/** Same answer this many frames in a row = steady, and the result can be saved. */
const STEADY_FRAMES = 2;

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
  const busy = useRef(false);
  const last = useRef('');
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
              const photo = await camera.current.takePictureAsync({ quality: 0.35, skipProcessing: true, shutterSound: false });
              if (!active || !photo?.uri) break;
              next = await diagnoseLive(photo.uri, controller.signal);
            }
            if (!active) break;
            const key = `${next.status}:${next.label ?? ''}`;
            setSteady((n) => (key === last.current ? n + 1 : 1));
            last.current = key;
            setResult(next); setError('');
          } catch (cause) {
            if (!active) break;
            setError(cause instanceof ApiError ? cause.message : L('The camera frame could not be checked.', 'Bingkai kamera tidak dapat diperiksa.'));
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
    setSaving(true); setError('');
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
      setError(cause instanceof ApiError ? cause.message : L('Could not save this scan. Hold still and try again.', 'Imbasan tidak dapat disimpan. Pegang kamera dengan stabil dan cuba lagi.'));
    }
  };

  if (!permission) return <Page title="Live scan" back><Text style={s.wait}>…</Text></Page>;
  if (!permission.granted) return <Page title="Live scan" back>
    <View style={s.permit}><Icon name="videocam-outline" size={40} /><Text style={s.permitText}>{L('Live scan needs the camera to check the leaf while you point at it. Nothing is saved until you tap Save.', 'Imbasan langsung memerlukan kamera untuk memeriksa daun semasa anda menghalakannya. Tiada apa disimpan sehingga anda ketik Simpan.')}</Text></View>
    <Button label={L('Allow camera', 'Benarkan kamera')} icon="videocam-outline" onPress={() => void requestPermission()} />
    <Button label="Back" icon="chevron-back" onPress={goBack} outline />
  </Page>;

  const ok = result?.status === 'ok' && result.label;
  const tone = statusColors(ok ? (isHealthyLabel(result.label!) ? 'Healthy' : (result.confidence ?? 0) < 0.6 ? 'Uncertain' : 'Unhealthy') : 'Uncertain');
  const isSteady = ok && steady >= STEADY_FRAMES;
  const hint = !result ? L('Point the camera at one leaf…', 'Halakan kamera pada satu daun…')
    : result.status === 'not_leaf' ? L('No leaf in view. Point at one leaf.', 'Tiada daun kelihatan. Halakan pada satu daun.')
      : result.status === 'unsupported' ? L('This leaf is not chilli, pepper, potato, rice or tomato.', 'Daun ini bukan cili, lada, kentang, padi atau tomato.')
        : result.status === 'retake' ? L('Move closer and keep the leaf in good light.', 'Dekatkan kamera dan pastikan daun dalam cahaya yang baik.')
          : result.status === 'not_sure' ? (result.candidates.length >= 2 ? nextPhotoTip(result.candidates[0].label, result.candidates[1].label) : L('Not sure yet. Move closer and hold still.', 'Belum pasti. Dekatkan kamera dan pegang dengan stabil.'))
            : isSteady ? L('Steady. Tap Save to keep this scan.', 'Stabil. Ketik Simpan untuk menyimpan imbasan ini.') : L('Hold still…', 'Pegang dengan stabil…');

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
      </> : result?.status === 'not_sure' && result.candidates.length >= 2 ? <>
        <Text style={s.kicker}>{L('Not sure: two guesses', 'Belum pasti: dua tekaan')}</Text>
        {result.candidates.slice(0, 2).map((c) => <Text key={c.label} style={s.alt}>{conditionName(c.label)} · {Math.round(c.confidence * 100)}%</Text>)}
      </> : null}
      {result?.tips.length ? <View style={s.advice}>
        <Icon name="bulb-outline" size={16} color={statusColors('Uncertain').main} />
        <View style={{ flex: 1, gap: 2 }}>{result.tips.slice(0, ok ? 1 : 2).map((tip) => <Text key={tip} style={s.adviceText}>{retakeTipText(tip)}</Text>)}</View>
      </View> : null}
      <Text style={s.hint}>{hint}</Text>
      {error ? <Banner tone="error" text={error} /> : null}
      <Button label={saving ? L('Saving…', 'Menyimpan…') : L('Save this scan', 'Simpan imbasan ini')} icon="checkmark-circle-outline" disabled={!isSteady || saving} onPress={() => void save()} />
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
  hint: { fontFamily: font.regular, fontSize: type.small, color: theme.muted, lineHeight: lineHeight(type.small), marginBottom: 4 },
}));
