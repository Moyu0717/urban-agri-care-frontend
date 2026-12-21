import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Banner, Icon, Page } from '../components/Ui';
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
  useEffect(() => () => request.current?.abort(), []);
  if (!diagnosis) return <Page title="Leaf chat" back><Banner tone="error" text={L('Scan not found.', 'Imbasan tidak dijumpai.')} /></Page>;
  const severity = diagnosis.correction ? undefined : stored?.severity;
  const guidance = [
    localQuick({ label: diagnosis.label, severity })?.markdown,
    ...data.guidance.filter((g) => g.diagnosisId === diagnosis.id).map((g) => g.markdown),
  ].filter(Boolean).join('\n\n');
  const tone = statusColors(diagnosis.status);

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

  // The input is pinned to the bottom (it rises with the keyboard), like any chat app.
  return <Page title="Leaf chat" back footer={
    <View style={s.inputRow}>
      <TextInput value={text} onChangeText={setText} placeholder={L('Ask about this leaf…', 'Tanya tentang daun ini…')} placeholderTextColor={theme.muted} style={s.input} maxLength={500} multiline onSubmitEditing={() => void send(text)} />
      <Pressable accessibilityRole="button" accessibilityLabel={L('Send', 'Hantar')} disabled={!text.trim() || sending} onPress={() => void send(text)} style={[s.send, (!text.trim() || sending) && { opacity: 0.4 }]}><Icon name="send" size={18} color="#fff" /></Pressable>
    </View>
  }>
    <View style={[s.scan, { backgroundColor: tone.soft }]}>
      <Icon name="leaf" size={18} color={tone.main} />
      <View style={{ flex: 1 }}><Text style={s.scanName}>{conditionName(diagnosis.label)}</Text>
        <Text style={s.scanSub}>{L('Questions about this leaf only.', 'Soalan tentang daun ini sahaja.')}</Text></View>
    </View>
    {messages.map((m, i) => <View key={i} style={[s.bubble, m.role === 'user' ? s.mine : s.theirs, m.offTopic && s.refused]}>
      {m.role === 'assistant' ? <GuidanceMarkdown markdown={m.content} /> : <Text style={s.mineText}>{m.content}</Text>}
      {m.offline ? <Text style={s.tag}>{L('Offline answer from the care guidance', 'Jawapan luar talian daripada panduan rawatan')}</Text> : null}
    </View>)}
    {sending ? <View style={[s.bubble, s.theirs, { flexDirection: 'row', gap: 8, alignItems: 'center' }]}><ActivityIndicator color={theme.primary} /><Text style={s.tag}>{L('Thinking…', 'Sedang berfikir…')}</Text></View> : null}
    {!messages.length ? <View style={s.chips}>{suggestedQuestions().map((q) => <Pressable key={q} accessibilityRole="button" onPress={() => void send(q)} style={s.chip}><Text style={s.chipText}>{q}</Text></Pressable>)}</View> : null}
  </Page>;
}

const s = themed(() => StyleSheet.create({
  scan: { flexDirection: 'row', gap: 10, borderRadius: 16, padding: 12, marginBottom: 14 },
  scanName: { fontFamily: font.bold, fontSize: type.body, color: theme.text },
  scanSub: { fontFamily: font.regular, fontSize: type.caption, color: theme.muted, marginTop: 2, lineHeight: lineHeight(type.caption) },
  bubble: { borderRadius: 18, padding: 12, marginBottom: 10, maxWidth: '92%' },
  mine: { alignSelf: 'flex-end', backgroundColor: theme.primary },
  // Answers take the full bubble width: step lists inside would otherwise shrink to a narrow column.
  theirs: { alignSelf: 'flex-start', width: '92%', backgroundColor: theme.surface, ...shadow },
  refused: { borderWidth: 1, borderColor: theme.border },
  mineText: { fontFamily: font.regular, fontSize: type.body, color: '#fff', lineHeight: lineHeight(type.body) },
  tag: { fontFamily: font.regular, fontSize: type.caption, color: theme.muted, marginTop: 4 },
  chips: { gap: 8, marginBottom: 12 },
  chip: { alignSelf: 'flex-start', borderWidth: 1, borderColor: theme.primary, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  chipText: { fontFamily: font.semibold, fontSize: type.small, color: theme.primary },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  input: { flex: 1, minHeight: 44, maxHeight: 120, borderRadius: 16, backgroundColor: theme.surface, paddingHorizontal: 14, paddingVertical: 10, fontFamily: font.regular, fontSize: type.body, color: theme.text, ...shadow },
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: theme.primary, alignItems: 'center', justifyContent: 'center' },
}));
