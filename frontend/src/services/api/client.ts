import type { Candidate } from '../../types/models';
import { shortDetail } from './messages';

export type ApiErrorCode = 'configuration' | 'timeout' | 'network' | 'missing' | 'image' | 'unavailable' | 'server' | 'http' | 'non-json' | 'format' | 'cancelled';
/** A leaf outside the supported crops, named by the backend (Pl@ntNet). Name only: no diagnosis, care or saving. */
export type OtherPlant = {
  commonName: string; scientificName: string; family: string; confidence: 'high' | 'medium' | 'low';
  /** 0..1 from Pl@ntNet, when given. */
  score?: number;
  /** Pl@ntNet's next guesses. */
  alternatives: { commonName: string; scientificName: string; score?: number }[];
};

export class ApiError extends Error {
  constructor(public code: ApiErrorCode, message: string, public status?: number, public plant?: OtherPlant, public candidates?: Candidate[]) { super(message); }
}

const isCandidate = (value: unknown): value is Candidate => !!value && typeof value === 'object'
  && typeof (value as Candidate).label === 'string' && !!(value as Candidate).label.trim()
  && typeof (value as Candidate).confidence === 'number' && (value as Candidate).confidence >= 0 && (value as Candidate).confidence <= 1;
/** A list of { label, confidence } guesses (best first); anything malformed is left out. */
export function adaptCandidates(value: unknown, max = 3): Candidate[] {
  return (Array.isArray(value) ? value : []).filter(isCandidate).slice(0, max).map((c) => ({ label: c.label.trim(), confidence: c.confidence }));
}

/** The model's two best guesses the backend adds to a 422 when it was not sure (second opinion). */
export function errorCandidates(raw: string): Candidate[] | undefined {
  try {
    const list = adaptCandidates((JSON.parse(raw) as { second_opinion?: unknown }).second_opinion, 2);
    return list.length ? list : undefined;
  } catch { return undefined; }
}

/** The `plant` the backend adds to a 422 when it could name a leaf it does not diagnose. */
export function errorPlant(raw: string): OtherPlant | undefined {
  try {
    const plant = (JSON.parse(raw) as { plant?: Record<string, unknown> }).plant;
    if (!plant || typeof plant.common_name !== 'string' || !plant.common_name.trim()) return undefined;
    const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
    const score = (value: unknown) => (typeof value === 'number' && value >= 0 && value <= 1 ? value : undefined);
    const confidence = plant.confidence === 'high' || plant.confidence === 'medium' ? plant.confidence : 'low';
    const alternatives = (Array.isArray(plant.alternatives) ? plant.alternatives : [])
      .filter((a): a is Record<string, unknown> => !!a && typeof a === 'object' && !!text((a as Record<string, unknown>).common_name))
      .slice(0, 2)
      .map((a) => ({ commonName: text(a.common_name), scientificName: text(a.scientific_name), score: score(a.score) }));
    return { commonName: plant.common_name.trim(), scientificName: text(plant.scientific_name), family: text(plant.family), confidence, score: score(plant.score), alternatives };
  } catch { return undefined; }
}

export const apiBaseUrl = process.env.EXPO_PUBLIC_API_BASE_URL?.replace(/\/$/, '') ?? '';
/** `live` sends scans and guidance requests to the backend; anything else keeps the on-device demo data. */
export const guidanceMode = process.env.EXPO_PUBLIC_GUIDANCE_MODE === 'live' ? 'live' : 'mock';
export const apiMode = guidanceMode;
export const timeoutMs = Number(process.env.EXPO_PUBLIC_API_TIMEOUT_MS) > 0 ? Number(process.env.EXPO_PUBLIC_API_TIMEOUT_MS) : 12000;

/** FastAPI puts the reason in `detail`. Returns it when the body is that shape. */
export function errorDetail(raw: string): string | undefined {
  try {
    const detail = (JSON.parse(raw) as { detail?: unknown }).detail;
    return typeof detail === 'string' && detail.trim() ? detail.trim() : undefined;
  } catch { return undefined; }
}

/** Maps a failed backend status to an error code. 400/413/415/422 are about the uploaded image. */
export function errorForStatus(status: number, detail?: string, plant?: OtherPlant, candidates?: Candidate[]): ApiError {
  // Messages stay short: the backend's long ones are shortened, and server faults get one plain line (details go to the log).
  if (status === 404) return new ApiError('missing', detail ? shortDetail(detail) : 'Not found.', 404);
  if ([400, 413, 415, 422].includes(status)) return new ApiError('image', detail ? shortDetail(detail) : 'Could not check this photo. Try again.', status, status === 422 ? plant : undefined, status === 422 ? candidates : undefined);
  if (status === 503) return new ApiError('unavailable', 'Server busy. Try again soon.', 503);
  return new ApiError(status >= 500 ? 'server' : 'http', 'Server error. Try again.', status);
}

// export async function requestJson(path: string, init: RequestInit = {}, signal?: AbortSignal, timeout = timeoutMs): Promise<unknown> {
//   if (!apiBaseUrl) throw new ApiError('configuration', 'Set EXPO_PUBLIC_API_BASE_URL to a phone-reachable backend URL.');
//   const controller = new AbortController();
//   let timedOut = false;
//   const abort = () => controller.abort();
//   signal?.addEventListener('abort', abort, { once: true });
//   const timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeout);
//   try {
//     const response = await fetch(`${apiBaseUrl}${path}`, { ...init, signal: controller.signal });
//     const raw = await response.text();
//     if (!response.ok) throw errorForStatus(response.status, errorDetail(raw));
//     try { return JSON.parse(raw); } catch { throw new ApiError('non-json', 'Backend returned a non-JSON response.'); }
//   } catch (error) {
//     if (error instanceof ApiError) throw error;
//     if (timedOut) throw new ApiError('timeout', 'The request timed out.');
//     if (signal?.aborted) throw new ApiError('cancelled', 'Request cancelled.');
//     throw new ApiError('network', 'Cannot reach the backend. Check the phone and server network.');
//   } finally {
//     clearTimeout(timer);
//     signal?.removeEventListener('abort', abort);
//   }
// }

export async function requestJson(path: string, init: RequestInit = {}, signal?: AbortSignal, timeout = timeoutMs): Promise<unknown> {
  if (!apiBaseUrl) throw new ApiError('configuration', 'Set EXPO_PUBLIC_API_BASE_URL to a phone-reachable backend URL.');
  const controller = new AbortController();
  let timedOut = false;
  const abort = () => controller.abort();
  signal?.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeout);
  try {
    const response = await fetch(`${apiBaseUrl}${path}`, { ...init, signal: controller.signal });
    const raw = await response.text();
    if (!response.ok) throw errorForStatus(response.status, errorDetail(raw), errorPlant(raw), errorCandidates(raw));
    try { return JSON.parse(raw); } catch { throw new ApiError('non-json', 'Server error. Try again.'); }
  } catch (error) {
    // The user already sees a message for these, so no red error box in Expo Go; the details stay in the Metro log.
    console.log('[api] request failed:', `${apiBaseUrl}${path}`, error instanceof Error ? error.message : error);
    if (error instanceof ApiError) throw error;
    if (timedOut) throw new ApiError('timeout', 'Server is slow. Try again.');
    if (signal?.aborted) throw new ApiError('cancelled', 'Cancelled.');
    throw new ApiError('network', 'No connection. Check your internet.');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}
