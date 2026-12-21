import type { LiveResult } from '../api/diagnose';
import { nextPhotoTip } from './secondOpinion';
import { L } from './text';

/** The same answer this many frames in a row before live scan names it (one odd frame is never shown). */
export const STEADY_FRAMES = 3;
/** This many frames in a row without a usable leaf: maybe a picture on a screen, so say so. */
export const SCREEN_HINT_AFTER = 3;

export type LiveTone = 'ok' | 'wait' | 'warn' | 'error';
export type LiveView = { tone: LiveTone; title: string; body?: string; showAnswer: boolean; canSave: boolean; screenHint: boolean };

/**
 * What live scan shows right now. Every state has a title, so the panel is never blank.
 * `steady` = how many frames in a row gave this same result; `offFrames` = frames in a row without a usable leaf.
 */
export function liveView(state: { result: LiveResult | null; steady: number; offFrames: number; waitingMs: number; cameraReady: boolean; error?: string }): LiveView {
  const { result, steady, offFrames, waitingMs, cameraReady, error } = state;
  const screenHint = offFrames >= SCREEN_HINT_AFTER;
  if (error) return { tone: 'error', title: error, body: L('Still trying. Check your internet connection.', 'Masih mencuba. Semak sambungan internet anda.'), showAnswer: false, canSave: false, screenHint };
  if (!cameraReady) return { tone: 'wait', title: L('Starting the camera…', 'Memulakan kamera…'), showAnswer: false, canSave: false, screenHint: false };
  if (!result) return { tone: 'wait', title: L('Point the camera at one leaf…', 'Halakan kamera pada satu daun…'), body: waitingMs > 4000 ? L('Connecting to the AI. After a quiet spell the server can take up to a minute to wake up.', 'Menyambung ke AI. Selepas lama tidak digunakan, pelayan boleh mengambil masa sehingga satu minit untuk bangun.') : undefined, showAnswer: false, canSave: false, screenHint: false };
  const steadyNow = steady >= STEADY_FRAMES;
  switch (result.status) {
    case 'ok':
      return steadyNow
        ? { tone: 'ok', title: L('Steady. Tap Check this leaf to save it.', 'Stabil. Ketik Periksa daun ini untuk menyimpannya.'), showAnswer: true, canSave: true, screenHint: false }
        : { tone: 'wait', title: L(`Checking… hold still (${Math.min(steady, STEADY_FRAMES)}/${STEADY_FRAMES})`, `Memeriksa… pegang dengan stabil (${Math.min(steady, STEADY_FRAMES)}/${STEADY_FRAMES})`), showAnswer: false, canSave: false, screenHint: false };
    case 'not_leaf':
      return { tone: 'warn', title: L('No leaf in view', 'Tiada daun kelihatan'), body: L('Point the camera at one real leaf.', 'Halakan kamera pada sehelai daun sebenar.'), showAnswer: false, canSave: false, screenHint };
    case 'unsupported':
      return { tone: 'warn', title: L('Not a leaf we can check', 'Bukan daun yang boleh kami periksa'), body: L('Live scan checks chilli, pepper, potato, rice and tomato leaves.', 'Imbasan langsung memeriksa daun cili, lada, kentang, padi dan tomato.'), showAnswer: false, canSave: false, screenHint };
    case 'retake':
      return { tone: 'warn', title: L('Move closer', 'Dekatkan kamera'), body: L('Keep one leaf inside the frame, in good light.', 'Pastikan satu daun dalam bingkai, dalam cahaya yang baik.'), showAnswer: false, canSave: false, screenHint };
    case 'not_sure':
      if (result.reason === 'needs_full_check') return steadyNow
        ? { tone: 'wait', title: L('This leaf needs a full check', 'Daun ini perlu pemeriksaan penuh'), body: L('Tap Check this leaf. The full scan also confirms the plant type before answering.', 'Ketik Periksa daun ini. Imbasan penuh turut mengesahkan jenis pokok sebelum menjawab.'), showAnswer: false, canSave: !!result.canSave, screenHint: false }
        : { tone: 'wait', title: L(`Checking… hold still (${Math.min(steady, STEADY_FRAMES)}/${STEADY_FRAMES})`, `Memeriksa… pegang dengan stabil (${Math.min(steady, STEADY_FRAMES)}/${STEADY_FRAMES})`), showAnswer: false, canSave: false, screenHint: false };
      return { tone: 'warn', title: L('Not sure yet', 'Belum pasti'), body: result.candidates.length >= 2 ? nextPhotoTip(result.candidates[0].label, result.candidates[1].label) : L('Move closer and hold still.', 'Dekatkan kamera dan pegang dengan stabil.'), showAnswer: false, canSave: false, screenHint };
  }
}

/** Shown after a few frames without a usable leaf: photos of a screen confuse the AI. */
export const screenHintText = () => L('Pointing at a picture on a screen? Screens add glare and stripes the AI can\'t read. Save the picture and use Choose from Gallery instead.', 'Menghalakan kamera pada gambar di skrin? Skrin menghasilkan silau dan jalur yang tidak dapat dibaca AI. Simpan gambar itu dan guna Pilih dari Galeri.');
