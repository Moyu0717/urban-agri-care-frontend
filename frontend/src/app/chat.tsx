import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type ScrollViewInstance } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Banner, Icon, RoundButton, goBack, goHome } from '../components/Ui';
import { useKeyboardHeight } from '../components/Motion';
import GuidanceMarkdown from '../components/GuidanceMarkdown';
import { font, lineHeight, shadow, statusColors, theme, type, themed } from '../theme';
import { useLocalStore } from '../services/storage/LocalStore';
import { effective } from '../services/feedback/corrections';
import { localQuick } from '../services/api/guidance';
import { askLeafChat, suggestedQuestions, type ChatMessage } from '../services/chat/leafChat';
import { conditionName } from '../services/insight/explain';
import { L } from '../services/insight/text';
import { useThemeVersion } from '../useThemeVersion';

/** Leaf chat: questions about one scan, answered from that scan and its care guidance (English or BM). */
export default function LeafChat() {
  useThemeVersion();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data } = useLocalStore();
  const stored = data.diagnoses.find((d) => d.id === id);
  const diagnosis = stored ? effective(stored) : undefined;
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const request = useRef<AbortController | null>(null);
  const list = useRef<ScrollViewInstance | null>(null);
  const keyboard = useKeyboardHeight();
  const insets = useSafeAreaInsets();
  useEffect(() => () => request.current?.abort(), []);
  // New message or keyboard opened: keep the latest message in view.
  useEffect(() => { const timer = setTimeout(() => list.current?.scrollToEnd({ animated: true }), 60); return () => clearTimeout(timer); }, [messages.length, sending, keyboard]);

  const header = <View style={s.top}>
    <RoundButton icon="chevron-back" label="Back" onPress={goBack} />
    <View style={s.topMid}><Text style={s.topTitle}>{L('Leaf chat', 'Sembang daun')}</Text>{diagnosis ? <Text style={s.topSub} numberOfLines={1}>{conditionName(diagnosis.label)}</Text> : null}</View>
    <RoundButton icon="home-outline" label="Home" onPress={goHome} />
  </View>;
  if (!diagnosis) return <SafeAreaView style={s.safe}>{header}<View style={{ padding: 16 }}><Banner tone="error" text={L('Scan not found.', 'Imbasan tidak dijumpai.')} /></View></SafeAreaView>;

  const severity = diagnosis.correction ? undefined : stored?.severity;
  const guidance = [
    localQuick({ label: diagnosis.label, severity })?.markdown,
    ...data.guidance.filter((g) => g.diagnosisId === diagnosis.id).map((g) => g.markdown),
  ].filter(Boolean).join('\n\n');
  const tone = statusColors(diagnosis.status);
  const asked = new Set(messages.filter((m) => m.role === 'user').map((m) => m.content));
  const suggestions = suggestedQuestions().filter((q) => !asked.has(q));

  const send = async (question: string) => {
    const q = question.trim();
    if (!q || sending) return;
    const history = messages;
    setMessages([...history, { role: 'user', content: q }]); setText(''); setSending(true);
    const controller = new AbortController(); request.current = controller;
    try {
      const answer = await askLeafChat({ diagnosis: { label: diagnosis.label, confidence: diagnosis.correction ? undefined : diagnosis.confidence, severity }, guidance, question: q, history }, controller.signal);
      if (!controller.signal.aborted) setMessages((old) => [...old, answer]);
    } catch { /* left the screen */ } finally { if (!controller.signal.aborted) setSending(false); }
  };

  const welcome = L(
    `Hi! I'm your leaf helper. This scan shows **${conditionName(diagnosis.label)}**. Ask me what it is, how it spreads, what to do first or how to tell it's getting better. I only answer about this leaf, so I can't help with fruit or eating.`,
    `Hai! Saya pembantu daun anda. Imbasan ini menunjukkan **${conditionName(diagnosis.label)}**. Tanya saya apa penyakit ini, cara ia merebak, apa perlu dibuat dahulu atau cara tahu ia semakin pulih. Saya hanya menjawab tentang daun ini, jadi saya tidak boleh membantu tentang buah atau makanan.`);

  // The keyboard covers the bottom of the screen: lift the typing bar to sit just above it.
  const lift = keyboard > 0 ? Math.max(0, keyboard - (Platform.OS === 'ios' ? insets.bottom : 0)) : 0;
  return <SafeAreaView style={s.safe} edges={['top', 'left', 'right', 'bottom']}>
    {header}
    <ScrollView ref={list} style={{ flex: 1 }} contentContainerStyle={s.list} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive">
      <Bot tone={tone.main}><GuidanceMarkdown markdown={welcome} /></Bot>
      {messages.map((m, i) => m.role === 'user'
        ? <View key={i} style={[s.bubble, s.mine]}><Text style={s.mineText}>{m.content}</Text></View>
        : <Bot key={i} tone={m.offTopic ? theme.muted : tone.main} soft={m.offTopic}>
          {m.offTopic ? <Text style={s.refusedTag}>{L('Only questions about this leaf', 'Hanya soalan tentang daun ini')}</Text> : null}
          <GuidanceMarkdown markdown={m.content} />
          {m.offline ? <Text style={s.tag}>{L('Offline answer from the care guidance', 'Jawapan luar talian daripada panduan rawatan')}</Text> : null}
        </Bot>)}
      {sending ? <Bot tone={tone.main}><View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}><ActivityIndicator color={tone.main} /><Text style={s.tag}>{L('Thinking…', 'Sedang berfikir…')}</Text></View></Bot> : null}
    </ScrollView>
    <View style={[s.composer, { marginBottom: lift }]}>
      {suggestions.length && !sending ? <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={s.chips}>
        {suggestions.map((q) => <Pressable key={q} accessibilityRole="button" onPress={() => void send(q)} style={[s.chip, { borderColor: tone.main }]}><Text style={[s.chipText, { color: tone.main }]}>{q}</Text></Pressable>)}
      </ScrollView> : null}
      <View style={s.inputRow}>
        <TextInput value={text} onChangeText={setText} placeholder={L('Ask about this leaf…', 'Tanya tentang daun ini…')} placeholderTextColor={theme.muted}
          style={s.input} maxLength={500} returnKeyType="send" submitBehavior="submit" onSubmitEditing={() => void send(text)} />
        <Pressable accessibilityRole="button" accessibilityLabel={L('Send', 'Hantar')} disabled={!text.trim() || sending} onPress={() => void send(text)} style={[s.send, { backgroundColor: tone.main }, (!text.trim() || sending) && { opacity: 0.4 }]}><Icon name="arrow-up" size={20} color="#fff" /></Pressable>
      </View>
    </View>
  </SafeAreaView>;
}

/** An answer bubble with the leaf helper's avatar. */
function Bot({ children, tone, soft = false }: { children: React.ReactNode; tone: string; soft?: boolean }) {
  return <View style={s.botRow}>
    <View style={[s.avatar, { backgroundColor: tone }]}><Icon name="leaf" size={15} color="#fff" /></View>
    <View style={[s.bubble, s.theirs, soft && s.refused]}>{children}</View>
  </View>;
}

const s = themed(() => StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.background },
  top: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 8, borderBottomWidth: 1, borderColor: theme.border },
  topMid: { flex: 1, alignItems: 'center' },
  topTitle: { fontFamily: font.bold, fontSize: type.body, color: theme.text },
  topSub: { fontFamily: font.regular, fontSize: type.caption, color: theme.muted },
  list: { padding: 16, paddingBottom: 8 },
  botRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, marginBottom: 12, maxWidth: '92%' },
  avatar: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  bubble: { borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10 },
  mine: { alignSelf: 'flex-end', backgroundColor: theme.primary, borderBottomRightRadius: 6, marginBottom: 12, maxWidth: '85%' },
  theirs: { flexShrink: 1, backgroundColor: theme.surface, borderBottomLeftRadius: 6, ...shadow },
  refused: { backgroundColor: theme.surfaceAlt },
  refusedTag: { fontFamily: font.semibold, fontSize: type.caption, color: theme.muted, marginBottom: 2 },
  mineText: { fontFamily: font.regular, fontSize: type.body, color: '#fff', lineHeight: lineHeight(type.body) },
  tag: { fontFamily: font.regular, fontSize: type.caption, color: theme.muted, marginTop: 4 },
  composer: { borderTopWidth: 1, borderColor: theme.border, backgroundColor: theme.background, paddingTop: 8, paddingBottom: 8 },
  chips: { gap: 8, paddingHorizontal: 16, paddingBottom: 8 },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  chipText: { fontFamily: font.semibold, fontSize: type.small },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16 },
  input: { flex: 1, height: 46, borderRadius: 23, backgroundColor: theme.surface, paddingHorizontal: 16, fontFamily: font.regular, fontSize: type.body, color: theme.text, borderWidth: 1, borderColor: theme.border },
  send: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
}));
