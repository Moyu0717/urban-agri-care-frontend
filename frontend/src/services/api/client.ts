import type { Candidate } from '../../types/models';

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
  constructor(public code: ApiErrorCode, message: string, public status?: number, public plant?: OtherPlant, public candidates?: Candidate[], public tips?: RetakeTip[]) { super(message); }
}

const isCandidate = (value: unknown): value is Candidate => !!value && typeof value === 'object'
  && typeof (value as Candidate).label === 'string' && !!(value as Candidate).label.trim()
  && typeof (value as Candidate).confidence === 'number' && (value as Candidate).confidence >= 0 && (value as Candidate).confidence <= 1;
/** A list of { label, confidence } guesses (best first); anything malformed is left out. */
export function adaptCandidates(value: unknown, max = 3): Candidate[] {
  return (Array.isArray(value) ? value : []).filter(isCandidate).slice(0, max).map((c) => ({ label: c.label.trim(), confidence: c.confidence }));
}

/** What to change in the next photo, when the backend asks for a retake instead of guessing (backend/retake.py). */
export const retakeTipCodes = ['too_dark', 'too_bright', 'blurry', 'leaf_too_small', 'one_leaf_plain_background', 'show_whole_leaf', 'closest_spots'] as const;
export type RetakeTip = typeof retakeTipCodes[number];
/** The known tip codes in a `retake_tips` list, in order. */
export const adaptTips = (tips: unknown): RetakeTip[] => (Array.isArray(tips) ? tips : []).filter((tip): tip is RetakeTip => retakeTipCodes.includes(tip as RetakeTip));
export function errorTips(raw: string): RetakeTip[] | undefined {
  try {
    const list = adaptTips((JSON.parse(raw) as { retake_tips?: unknown }).retake_tips);
    return list.length ? list : undefined;
  } catch { return undefined; }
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
export function errorForStatus(status: number, detail?: string, plant?: OtherPlant, candidates?: Candidate[], tips?: RetakeTip[]): ApiError {
  if (status === 404) return new ApiError('missing', detail ?? 'No matching record was found.', 404);
  if ([400, 413, 415, 422].includes(status)) return new ApiError('image', detail ?? 'The photo could not be analysed.', status, status === 422 ? plant : undefined, status === 422 ? candidates : undefined, status === 422 ? tips : undefined);
  if (status === 503) return new ApiError('unavailable', detail ?? 'The service is not available right now.', 503);
  return new ApiError(status >= 500 ? 'server' : 'http', detail ?? `Backend returned HTTP ${status}.`, status);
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
    if (!response.ok) throw errorForStatus(response.status, errorDetail(raw), errorPlant(raw), errorCandidates(raw), errorTips(raw));
    try { return JSON.parse(raw); } catch { throw new ApiError('non-json', 'Backend returned a non-JSON response.'); }
  } catch (error) {
    // A photo the backend turned away (not a leaf, another plant…) is an answer, not a failure: don't log it as an error.
    // A request the app cancelled itself (live scan's next frame, leaving a screen) is not a failure: stay quiet.
    // Timeouts and lost connections are shown on screen, so they are only a warning here, not a red error overlay.
    const cancelled = !timedOut && (signal?.aborted || controller.signal.aborted);
    const quiet = cancelled || (error instanceof ApiError && error.code === 'image');
    // Only a server fault or a malformed reply is a red error; answers the app shows on screen (4xx) are warnings.
    const serious = error instanceof ApiError && (error.code === 'server' || error.code === 'format' || error.code === 'non-json');
    if (!quiet) (serious ? console.error : console.warn)('[api] fetch failed:', `${apiBaseUrl}${path}`, error);
    if (error instanceof ApiError) throw error;
    if (timedOut) throw new ApiError('timeout', 'The request timed out.');
    if (signal?.aborted) throw new ApiError('cancelled', 'Request cancelled.');
    throw new ApiError('network', 'Cannot reach the backend. Check the phone and server network.');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}
