import { isHealthyLabel, parseLabel } from '../../data/labels';
import type { Candidate, Diagnosis, DiagnosisStatus, Explanation, Guidance, Severity } from '../../types/models';
import { ApiError, adaptCandidates, adaptTips, requestJson, type RetakeTip } from './client';
import { buildMultipartFile } from './multipart';
import { readPhotoAsJpeg } from './nativePhoto';
import { quickGuidance, treatmentMarkdown } from './guidance';
import { adaptSeverity } from '../care/severity';

/** Below this confidence the result is shown as Uncertain instead of a firm answer. */
export const UNCERTAIN_BELOW = 0.6;

export type DiagnoseResult = { label: string; confidence: number; modelVersion?: string; treatment?: unknown; treatmentAvailable: boolean; heatmap?: string; severity?: Severity; alternatives?: Candidate[]; explanation?: Explanation };

const focusAreas = ['top-left', 'top', 'top-right', 'left', 'center', 'right', 'bottom-left', 'bottom', 'bottom-right'] as const;
const percent = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100 ? value : undefined);
/** The `explanation` facts of a /diagnose answer (explain.py), when they are well formed. */
export function adaptExplanation(value: unknown): Explanation | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const data = value as Record<string, unknown>;
  const area = focusAreas.find((item) => item === data.focus_area);
  const spread = data.focus_spread === 'focused' || data.focus_spread === 'medium' || data.focus_spread === 'wide' ? data.focus_spread : undefined;
  if (!area || !spread) return undefined;
  const colour = data.symptom_colour === 'yellow' || data.symptom_colour === 'brown' || data.symptom_colour === 'dark' ? data.symptom_colour : undefined;
  const onLeaf = percent(data.on_leaf_percent); const onSymptoms = percent(data.on_symptoms_percent);
  return { focusArea: area, focusSpread: spread, ...(onLeaf !== undefined ? { onLeafPercent: onLeaf } : {}), ...(onSymptoms !== undefined ? { onSymptomsPercent: onSymptoms } : {}), ...(colour ? { symptomColour: colour } : {}) };
}

/** The Grad-CAM picture of a /diagnose answer (`heatmap.image`), when it is a JPEG or PNG data URL. */
export function heatmapImage(value: unknown): string | undefined {
  const image = value && typeof value === 'object' ? (value as { image?: unknown }).image : undefined;
  return typeof image === 'string' && /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(image) ? image : undefined;
}

/** POST /diagnose → { success, label, confidence (0..1), model_version, treatment, treatment_available, message }. */
export function adaptDiagnosis(value: unknown): DiagnoseResult {
  if (!value || typeof value !== 'object') throw new ApiError('format', 'Diagnosis response must be an object.');
  const data = value as Record<string, unknown>;
  if (typeof data.label !== 'string' || !data.label.trim()) throw new ApiError('format', 'Diagnosis response has no label.');
  if (typeof data.confidence !== 'number' || !Number.isFinite(data.confidence) || data.confidence < 0 || data.confidence > 1) throw new ApiError('format', 'Diagnosis confidence must be a number from 0 to 1.');
  return {
    label: data.label.trim(),
    confidence: data.confidence,
    modelVersion: typeof data.model_version === 'string' ? data.model_version : undefined,
    treatment: data.treatment ?? undefined,
    treatmentAvailable: data.treatment_available === true && !!data.treatment,
    heatmap: heatmapImage(data.heatmap),
    severity: adaptSeverity(data.severity),
    alternatives: adaptCandidates(data.top_predictions).filter((item) => item.label !== data.label),
    explanation: adaptExplanation(data.explanation),
  };
}

export function statusFor(label: string, confidence: number): DiagnosisStatus {
  if (confidence < UNCERTAIN_BELOW) return 'Uncertain';
  return isHealthyLabel(label) ? 'Healthy' : 'Unhealthy';
}

/** Builds the stored diagnosis, plus the quick guidance when the response already carried the treatment record. */
export function toDiagnosis(result: DiagnoseResult, id: string, photoUri: string, createdAt = new Date().toISOString()): { diagnosis: Diagnosis; guidance?: Guidance } {
  const { crop, condition } = parseLabel(result.label);
  const diagnosis: Diagnosis = { id, label: result.label, crop, condition, status: statusFor(result.label, result.confidence), confidence: result.confidence, createdAt, isMock: false, photoUri, ...(result.heatmap ? { heatmap: result.heatmap } : {}), ...(result.severity ? { severity: result.severity } : {}), ...(result.alternatives?.length ? { alternatives: result.alternatives } : {}), ...(result.explanation ? { explanation: result.explanation } : {}) };
  let guidance: Guidance | undefined;
  if (result.treatmentAvailable) {
    try { guidance = quickGuidance(diagnosis, treatmentMarkdown(result.treatment)); } catch { guidance = undefined; } // fall back to GET /treatments on the result screen
  }
  return { diagnosis, guidance };
}

const mimeTypes: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif' };
export const mimeFor = (uri: string) => mimeTypes[uri.split('?')[0].split('.').pop()?.toLowerCase() ?? ''] ?? 'image/jpeg';

/** Uploads the photo as multipart field `file`. React Native's FormData takes a { uri, name, type } file part. */
// export async function diagnosePhoto(uri: string, signal?: AbortSignal): Promise<DiagnoseResult> {
//   const form = new FormData();
//   if (typeof document !== 'undefined') {
//     // Web: the browser's FormData needs a real Blob (the photo is a data or blob URL).
//     const blob = await (await fetch(uri)).blob();
//     const type = blob.type || 'image/jpeg';
//     form.append('file', blob, `leaf.${type.split('/')[1] === 'jpeg' ? 'jpg' : type.split('/')[1] || 'jpg'}`);
//   } else {
//     const name = uri.split('/').pop() || 'leaf.jpg';
//     form.append('file', { uri, name, type: mimeFor(uri) } as unknown as Blob);
//   }
//   const timeout = Number(process.env.EXPO_PUBLIC_DIAGNOSE_TIMEOUT_MS) > 0 ? Number(process.env.EXPO_PUBLIC_DIAGNOSE_TIMEOUT_MS) : 30000;
//   return adaptDiagnosis(await requestJson('/diagnose', { method: 'POST', body: form }, signal, timeout));
// }

/** `source: 'gallery'`: the photo can't be retaken, so the backend answers it without the strict camera policy. */
export async function diagnosePhoto(uri: string, signal?: AbortSignal, source: 'camera' | 'gallery' = 'camera'): Promise<DiagnoseResult> {
  const timeout = Number(process.env.EXPO_PUBLIC_DIAGNOSE_TIMEOUT_MS) > 0 ? Number(process.env.EXPO_PUBLIC_DIAGNOSE_TIMEOUT_MS) : 30000;
  return adaptDiagnosis(await uploadPhoto(source === 'gallery' ? '/diagnose?source=gallery' : '/diagnose', uri, signal, timeout));
}

/** POSTs the photo as multipart field `file` to `path` and returns the parsed JSON answer. */
async function uploadPhoto(path: string, uri: string, signal: AbortSignal | undefined, timeout: number): Promise<unknown> {
  if (typeof document === 'undefined') {
    // Android/iOS: re-encode to a plain JPEG, max 1024px wide (gallery photos can be HEIC/AVIF/WebP/PNG or huge).
    // Expo SDK 58's global fetch (expo/fetch) can't send React Native { uri } parts or RN Blobs, so read the JPEG's
    // bytes and build the multipart body ourselves: the backend gets exactly the image file.
    const bytes = await readPhotoAsJpeg(uri);
    if (!bytes.length) throw new ApiError('image', 'The photo could not be read. Try another photo.');
    const { body, contentType } = buildMultipartFile('file', bytes, 'leaf.jpg', 'image/jpeg');
    return requestJson(path, { method: 'POST', headers: { 'Content-Type': contentType }, body }, signal, timeout);
  }
  const form = new FormData();
  const fileResponse = await fetch(uri);
  const rawBlob = await fileResponse.blob();

  const detected = (rawBlob.type || mimeFor(uri)).toLowerCase().split(';')[0];
  const allowedTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
  const finalType = allowedTypes.has(detected) ? detected : 'image/jpeg';
  const ext = finalType === 'image/png' ? 'png' : finalType === 'image/webp' ? 'webp' : 'jpg';

  const blob = new Blob([rawBlob], { type: finalType });
  form.append('file', blob, `leaf.${ext}`);
  return requestJson(path, { method: 'POST', body: form }, signal, timeout);
}

/** What the live camera shows: a quick answer, or why there is none (not a leaf, not sure…). */
export type LiveStatus = 'ok' | 'not_sure' | 'unsupported' | 'not_leaf' | 'retake';
export type LiveResult = { status: LiveStatus; label?: string; confidence?: number; candidates: Candidate[]; message: string; /** Photo advice for this frame (too dark, blurry…), most useful first. */ tips: RetakeTip[]; /** Why the backend held back (e.g. needs_full_check). */ reason?: string; /** The full scan may still answer this frame (chilli/pepper need the plant check). */ canSave?: boolean };

/** POST /diagnose/live → { status, label?, confidence?, top_predictions?, message }. */
export function adaptLive(value: unknown): LiveResult {
  if (!value || typeof value !== 'object') throw new ApiError('format', 'Live response must be an object.');
  const data = value as Record<string, unknown>;
  const statuses: LiveStatus[] = ['ok', 'not_sure', 'unsupported', 'not_leaf', 'retake'];
  const status = statuses.find((item) => item === data.status);
  if (!status) throw new ApiError('format', 'Live response has no known status.');
  const candidates = adaptCandidates(data.top_predictions);
  const message = typeof data.message === 'string' ? data.message : '';
  const tips = adaptTips(data.retake_tips);
  const reason = typeof data.reason === 'string' ? data.reason : undefined;
  if (status !== 'ok') return { status, candidates, message, tips, ...(reason ? { reason } : {}), ...(data.can_save === true ? { canSave: true } : {}) };
  if (typeof data.label !== 'string' || !data.label.trim() || typeof data.confidence !== 'number' || data.confidence < 0 || data.confidence > 1) throw new ApiError('format', 'Live response has no label.');
  return { status, label: data.label.trim(), confidence: data.confidence, candidates, message, tips };
}

/** One live camera frame. Short timeout: a slow frame is simply skipped. */
export async function diagnoseLive(uri: string, signal?: AbortSignal, timeout = 8000): Promise<LiveResult> {
  return adaptLive(await uploadPhoto('/diagnose/live', uri, signal, timeout));
}
