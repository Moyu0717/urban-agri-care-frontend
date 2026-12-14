import { createElement, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import * as ImagePicker from 'expo-image-picker';
import { Button, Icon, goBack } from '../components/Ui';
import { detectorHtml, parseDetectorMessage, type DetectorMessage } from '../services/live/detectorPage';
import { saveDataUrlPhoto } from '../services/storage/photos';
import { font, statusColors, type } from '../theme';
import { useThemeVersion } from '../useThemeVersion';

type Phase = 'permission' | 'loading' | 'live' | 'denied' | 'failed';

/**
 * Live leaf detection: the camera preview with a box on every leaf, green when healthy, red when diseased.
 * The model runs on the phone inside a WebView, a few frames per second. Tap a box to scan that leaf.
 */
export default function Live() {
  useThemeVersion();
  const [phase, setPhase] = useState<Phase>('permission');
  const [counts, setCounts] = useState({ healthy: 0, diseased: 0 });
  const [attempt, setAttempt] = useState(0);
  const opening = useRef(false);
  const healthy = statusColors('Healthy').main;
  const diseased = statusColors('Unhealthy').main;
  const unsure = statusColors('Uncertain').main;
  const html = useMemo(() => detectorHtml({ healthy, diseased, unsure, font: 'Plus Jakarta Sans' }), [healthy, diseased, unsure]);

  useEffect(() => {
    let active = true;
    // The WebView asks Android for the camera too, but asking first gives the normal permission prompt.
    (async () => {
      try {
        const permission = typeof document !== 'undefined' ? { granted: true } : await ImagePicker.requestCameraPermissionsAsync();
        if (active) setPhase(permission.granted ? 'loading' : 'denied');
      } catch { if (active) setPhase('denied'); }
    })();
    return () => { active = false; };
  }, [attempt]);

  const onMessage = useCallback((message: DetectorMessage | null) => {
    if (!message) return;
    if (message.type === 'ready') setPhase('live');
    else if (message.type === 'error') setPhase(message.reason === 'camera' ? 'denied' : 'failed');
    else if (message.type === 'stats') setCounts((old) => old.healthy === message.healthy && old.diseased === message.diseased ? old : { healthy: message.healthy, diseased: message.diseased });
    else if (message.type === 'crop' && !opening.current) {
      opening.current = true;
      try {
        const uri = saveDataUrlPhoto(message.data);
        router.push({ pathname: '/scan', params: { photo: uri } });
      } catch (cause) { console.error('[live] could not save the leaf:', cause); }
      setTimeout(() => { opening.current = false; }, 1500);
    }
  }, []);

  const retry = () => { setPhase('permission'); setAttempt((n) => n + 1); };
  const showView = phase === 'loading' || phase === 'live';

  return <View style={s.root}>
    {showView ? <Detector key={attempt} html={html} onMessage={onMessage} /> : null}
    {phase === 'loading' || phase === 'permission' ? <View style={s.center} pointerEvents="none"><ActivityIndicator color="#fff" size="large" /></View> : null}
    {phase === 'denied' || phase === 'failed' ? <View style={s.center}>
      <Icon name={phase === 'denied' ? 'videocam-off-outline' : 'cloud-offline-outline'} size={36} color="#fff" />
      <Text style={s.message}>{phase === 'denied' ? 'Camera not available' : 'Could not load the leaf model'}</Text>
      <Button label="Retry" icon="refresh" onPress={retry} small />
    </View> : null}
    <SafeAreaView edges={['top', 'left', 'right']} style={s.top} pointerEvents="box-none">
      <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={goBack} hitSlop={8} style={({ pressed }) => [s.round, pressed && { opacity: 0.6 }]}>
        <Icon name="chevron-back" size={20} color="#fff" />
      </Pressable>
      {phase === 'live' ? <View style={s.counts}>
        <Count color={healthy} value={counts.healthy} label="Healthy" />
        <Count color={diseased} value={counts.diseased} label="Diseased" />
      </View> : null}
    </SafeAreaView>
    {phase === 'live' ? <SafeAreaView edges={['bottom']} style={s.bottom} pointerEvents="none">
      <View style={s.hint}><Icon name="hand-left-outline" size={14} color="#fff" /><Text style={s.hintText}>Tap a box to scan</Text></View>
    </SafeAreaView> : null}
  </View>;
}

function Count({ color, value, label }: { color: string; value: number; label: string }) {
  return <View style={s.count} accessibilityLabel={`${value} ${label}`}>
    <View style={[s.dot, { backgroundColor: color }]} />
    <Text style={s.countText}>{value}</Text>
  </View>;
}

/** Phone: a WebView. Web: an iframe with camera access (same page, same messages). */
function Detector({ html, onMessage }: { html: string; onMessage: (message: DetectorMessage | null) => void }) {
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const listener = (event: MessageEvent) => { if (typeof event.data === 'string') onMessage(parseDetectorMessage(event.data)); };
    window.addEventListener('message', listener);
    return () => window.removeEventListener('message', listener);
  }, [onMessage]);
  if (typeof document !== 'undefined') return createElement('iframe', { srcDoc: html, allow: 'camera', style: { border: 0, width: '100%', height: '100%', position: 'absolute', inset: 0 } });
  return <WebView
    style={s.web}
    // An https origin makes the page a secure context, which the camera API needs.
    source={{ html, baseUrl: 'https://localhost/' }}
    originWhitelist={['*']}
    javaScriptEnabled
    mediaPlaybackRequiresUserAction={false}
    allowsInlineMediaPlayback
    mediaCapturePermissionGrantType="grant"
    onMessage={(event: WebViewMessageEvent) => onMessage(parseDetectorMessage(event.nativeEvent.data))}
    onError={() => onMessage({ type: 'error', reason: 'model', message: 'page' })}
  />;
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  web: { flex: 1, backgroundColor: '#000' },
  center: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: 14, padding: 24 },
  message: { fontFamily: font.semibold, fontSize: type.body, color: '#fff' },
  top: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 8 },
  round: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' },
  counts: { flexDirection: 'row', gap: 8 },
  count: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, height: 32, borderRadius: 16, backgroundColor: 'rgba(0,0,0,0.45)' },
  dot: { width: 10, height: 10, borderRadius: 5 },
  countText: { fontFamily: font.bold, fontSize: type.body, color: '#fff' },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center', paddingBottom: 16 },
  hint: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, height: 32, borderRadius: 16, backgroundColor: 'rgba(0,0,0,0.45)' },
  hintText: { fontFamily: font.medium, fontSize: type.small, color: '#fff' },
});
