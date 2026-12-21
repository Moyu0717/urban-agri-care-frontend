import type { Candidate, Diagnosis } from '../../types/models';
import { isHealthyLabel, parseLabel } from '../../data/labels';
import { L } from './text';

/** Below this confidence a saved result also shows the model's runner-up side by side. */
export const SECOND_OPINION_BELOW = 0.75;

/** The two guesses to compare for a saved scan, or undefined when the model was sure enough. */
export function secondOpinionFor(diagnosis: Pick<Diagnosis, 'label' | 'confidence' | 'alternatives'>): [Candidate, Candidate] | undefined {
  const next = diagnosis.alternatives?.[0];
  if (diagnosis.confidence === undefined || !next || diagnosis.confidence >= SECOND_OPINION_BELOW || next.confidence < 0.05) return undefined;
  return [{ label: diagnosis.label, confidence: diagnosis.confidence }, next];
}

const virus = /virus|curl|mosaic|mottle|yellowish/i;
const pest = /mite|whitefly/i;

/** Which photo to take next so the model can tell the two guesses apart. */
export function nextPhotoTip(a: string, b: string): string {
  const pa = parseLabel(a); const pb = parseLabel(b);
  if (pa.crop !== pb.crop) return L('Photograph the whole leaf, with its edge and tip, flat in daylight, so the plant type is clear.', 'Ambil gambar seluruh daun, termasuk tepi dan hujungnya, rata dalam cahaya siang, supaya jenis pokok jelas.');
  if (isHealthyLabel(a) || isHealthyLabel(b)) return L('Photograph the side of the leaf with the most spots or yellowing, close up and in focus.', 'Ambil gambar bahagian daun yang paling banyak bintik atau kekuningan, dari dekat dan jelas.');
  if (pest.test(a) || pest.test(b)) return L('Turn the leaf over and photograph its underside close up: mites and whiteflies hide there.', 'Terbalikkan daun dan ambil gambar bahagian bawahnya dari dekat: hama dan lalat putih bersembunyi di situ.');
  if (virus.test(a) !== virus.test(b) || (virus.test(a) && virus.test(b))) return L('Step back a little and photograph the top of one whole leaf, so its colour pattern and curling show.', 'Undur sedikit dan ambil gambar bahagian atas satu daun penuh, supaya corak warna dan keritingnya kelihatan.');
  return L('Get close to one spot in daylight (no flash), so its rings, edges and colour are sharp.', 'Dekatkan kamera pada satu bintik dalam cahaya siang (tanpa denyar), supaya gelang, tepi dan warnanya jelas.');
}

/** Two guesses are "close" when the runner-up is within this many points of the best guess. */
export const CLOSE_GAP = 0.25;

/** Honest wording for why the AI held back: torn between two close answers, or simply below its confidence bar. */
export function secondOpinionIntro(guesses: [Candidate, Candidate], saved: boolean): string {
  const [best, next] = guesses;
  const pct = (c: number) => `${Math.round(c * 100)}%`;
  const bar = pct(SECOND_OPINION_BELOW);
  if (saved) return L('The AI is not fully sure. These are its two best guesses:', 'AI tidak begitu pasti. Ini dua tekaan terbaiknya:');
  if (best.confidence - next.confidence < CLOSE_GAP) return L(`The AI is torn between two close answers (${pct(best.confidence)} vs ${pct(next.confidence)}), so nothing was saved. If you know which one it is, tap it to save it as your choice.`, `AI ragu-ragu antara dua jawapan yang hampir sama (${pct(best.confidence)} lawan ${pct(next.confidence)}), jadi tiada apa disimpan. Jika anda tahu yang mana satu, ketik untuk simpan sebagai pilihan anda.`);
  return L(`The AI leans towards its best guess (${pct(best.confidence)}), but it needs at least ${bar} to give an answer on its own, so nothing was saved. If you agree, or you know it is the runner-up, tap it to save it as your choice.`, `AI condong kepada tekaan terbaiknya (${pct(best.confidence)}), tetapi ia perlu sekurang-kurangnya ${bar} untuk memberi jawapan sendiri, jadi tiada apa disimpan. Jika anda setuju, atau anda tahu ia tempat kedua, ketik untuk simpan sebagai pilihan anda.`);
}

/** A diagnosis the user picked from the second-opinion guesses (status from the label, marked as their choice). */
export function chosenDiagnosis(guesses: [Candidate, Candidate], index: 0 | 1, id: string, photoUri: string, createdAt = new Date().toISOString()): Diagnosis {
  const picked = guesses[index];
  const other = guesses[1 - index];
  const { crop, condition } = parseLabel(picked.label);
  return { id, label: picked.label, crop, condition, status: isHealthyLabel(picked.label) ? 'Healthy' : 'Unhealthy', confidence: picked.confidence, createdAt, isMock: false, photoUri, alternatives: [other], userChoice: true };
}
