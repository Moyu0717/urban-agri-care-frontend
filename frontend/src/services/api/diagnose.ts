import { isHealthyLabel, parseLabel } from '../../data/labels';
import type { Diagnosis, DiagnosisStatus, Guidance, Severity } from '../../types/models';
import { ApiError, requestJson } from './client';
import { buildMultipartFile } from './multipart';
import { readPhotoAsJpeg } from './nativePhoto';
import { quickGuidance, treatmentMarkdown } from './guidance';
import { adaptSeverity } from '../care/severity';

/** Below this confidence the result is shown as Uncertain instead of a firm answer. */
export const UNCERTAIN_BELOW = 0.6;

export type DiagnoseResult = { label: string; confidence: number; modelVersion?: string; treatment?: unknown; treatmentAvailable: boolean; heatmap?: string; severity?: Severity };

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
  };
}

export function statusFor(label: string, confidence: number): DiagnosisStatus {
  if (confidence < UNCERTAIN_BELOW) return 'Uncertain';
  return isHealthyLabel(label) ? 'Healthy' : 'Unhealthy';
}

/** Builds the stored diagnosis, plus the quick guidance when the response already carried the treatment record. */
export function toDiagnosis(result: DiagnoseResult, id: string, photoUri: string, createdAt = new Date().toISOString()): { diagnosis: Diagnosis; guidance?: Guidance } {
  const { crop, condition } = parseLabel(result.label);
  const diagnosis: Diagnosis = { id, label: result.label, crop, condition, status: statusFor(result.label, result.confidence), confidence: result.confidence, createdAt, isMock: false, photoUri, ...(result.heatmap ? { heatmap: result.heatmap } : {}), ...(result.severity ? { severity: result.severity } : {}) };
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

export async function diagnosePhoto(uri: string, signal?: AbortSignal): Promise<DiagnoseResult> {
  const timeout = Number(process.env.EXPO_PUBLIC_DIAGNOSE_TIMEOUT_MS) > 0 ? Number(process.env.EXPO_PUBLIC_DIAGNOSE_TIMEOUT_MS) : 30000;
  if (typeof document === 'undefined') {
    // Android/iOS: re-encode to a plain JPEG, max 1024px wide (gallery photos can be HEIC/AVIF/WebP/PNG or huge).
    // Expo SDK 58's global fetch (expo/fetch) can't send React Native { uri } parts or RN Blobs, so read the JPEG's
    // bytes and build the multipart body ourselves: the backend gets exactly the image file.
    const bytes = await readPhotoAsJpeg(uri);
    if (!bytes.length) throw new ApiError('image', 'The photo could not be read. Try another photo.');
    const { body, contentType } = buildMultipartFile('file', bytes, 'leaf.jpg', 'image/jpeg');
    return adaptDiagnosis(await requestJson('/diagnose', { method: 'POST', headers: { 'Content-Type': contentType }, body }, signal, timeout));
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
  return adaptDiagnosis(await requestJson('/diagnose', { method: 'POST', body: form }, signal, timeout));
}
