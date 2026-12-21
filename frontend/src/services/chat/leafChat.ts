import type { Diagnosis } from '../../types/models';
import { ApiError, guidanceMode, requestJson } from '../api/client';
import { lang } from '../../i18n';
import { classifyQuestion, refusal } from './topic';
import { L } from '../insight/text';

export type ChatMessage = { role: 'user' | 'assistant'; content: string; offTopic?: boolean; offline?: boolean };

/** Suggested first questions, in the app language. */
export const suggestedQuestions = () => [
  L('What should I do first?', 'Apa yang patut saya buat dahulu?'),
  L('Can it spread to my other plants?', 'Bolehkah ia merebak ke pokok lain?'),
  L('Why did the AI say this?', 'Kenapa AI kata begini?'),
  L('How do I know the leaf is getting better?', 'Bagaimana saya tahu daun semakin pulih?'),
];

/** POST /leaf-chat → { answer, on_topic, reason }. */
export function adaptChat(value: unknown): { answer: string; onTopic: boolean } {
  const data = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  if (typeof data.answer !== 'string' || !data.answer.trim()) throw new ApiError('format', 'Leaf chat answer is empty.');
  return { answer: data.answer.trim(), onTopic: data.on_topic !== false };
}

const words = (text: string) => new Set(text.toLowerCase().split(/[^\p{L}]+/u).filter((w) => w.length > 3));

/** Without the backend: the care-guidance lines that share the most words with the question. */
export function offlineAnswer(question: string, guidance: string): string {
  const lines = guidance.split('\n').map((line) => line.replace(/^[#>*\-\d.\s]+/, '').trim()).filter((line) => line.length > 12);
  const asked = words(question);
  const ranked = lines.map((line) => ({ line, hits: [...words(line)].filter((w) => asked.has(w)).length })).sort((a, b) => b.hits - a.hits);
  const best = (ranked[0]?.hits ? ranked.filter((r) => r.hits > 0) : ranked).slice(0, 3).map((r) => `- ${r.line}`);
  if (!best.length) return L('The leaf chat needs the internet right now. Open Quick care for this scan\'s steps.', 'Sembang daun memerlukan internet sekarang. Buka Rawatan pantas untuk langkah imbasan ini.');
  return `${L('I could not reach the AI, so here are the closest steps from this scan\'s care guidance:', 'Saya tidak dapat menghubungi AI, jadi ini langkah paling hampir daripada panduan rawatan imbasan ini:')}\n${best.join('\n')}`;
}

/**
 * One answer about this scan only. Off-topic questions (fruit, eating, anything not about the leaf) are refused here
 * at once and again by the backend; if the backend cannot be reached, the answer comes from the care guidance.
 */
export async function askLeafChat(input: { diagnosis: Pick<Diagnosis, 'label' | 'confidence' | 'severity'>; guidance: string; question: string; history: ChatMessage[] }, signal?: AbortSignal): Promise<ChatMessage> {
  const kind = classifyQuestion(input.question);
  if (kind === 'fruit' || kind === 'off_topic') return { role: 'assistant', content: refusal(kind), offTopic: true };
  if (guidanceMode !== 'live') {
    if (kind === 'unclear') return { role: 'assistant', content: refusal('off_topic'), offTopic: true };
    return { role: 'assistant', content: offlineAnswer(input.question, input.guidance), offline: true };
  }
  const body = {
    label: input.diagnosis.label, question: input.question, language: lang,
    ...(input.diagnosis.confidence !== undefined ? { confidence: input.diagnosis.confidence } : {}),
    ...(input.diagnosis.severity ? { severity: input.diagnosis.severity.level, affected_percent: input.diagnosis.severity.affectedPercent } : {}),
    ...(input.guidance ? { care_guidance: input.guidance.slice(0, 7900) } : {}),
    history: input.history.filter((m) => !m.offTopic && !m.offline).slice(-8).map((m) => ({ role: m.role, content: m.content.slice(0, 1990) })),
  };
  try {
    const answer = adaptChat(await requestJson('/leaf-chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, signal, 45000));
    return { role: 'assistant', content: answer.answer, offTopic: !answer.onTopic };
  } catch (cause) {
    if (cause instanceof ApiError && cause.code === 'cancelled') throw cause;
    if (kind === 'unclear') return { role: 'assistant', content: refusal('off_topic'), offTopic: true };
    return { role: 'assistant', content: offlineAnswer(input.question, input.guidance), offline: true };
  }
}
