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
