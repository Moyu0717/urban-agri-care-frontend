import type { Diagnosis, FocusArea } from '../../types/models';
import { isHealthyLabel, parseLabel, displayCondition } from '../../data/labels';
import { t } from '../../i18n';
import { L } from './text';

/** What each disease typically looks like on the leaf, in plain words: [English, Bahasa Melayu]. */
export const diseaseSigns: Record<string, [string, string]> = {
  Chilli___Anthracnose: ['sunken dark spots with pale centres', 'bintik gelap yang tenggelam dengan bahagian tengah pucat'],
  Chilli___Damping_Off: ['a weak, wilting seedling with dark, rotting tissue', 'anak benih lemah dan layu dengan tisu gelap yang reput'],
  Chilli___Leaf_Curl_Virus: ['leaves curling upwards and crinkling', 'daun yang keriting ke atas dan berkedut'],
  Chilli___Leaf_Spot: ['small round brown spots on the leaf', 'bintik perang kecil yang bulat pada daun'],
  Chilli___Veinal_Mottle_Virus: ['patchy light and dark green along the veins', 'tompok hijau muda dan tua di sepanjang urat daun'],
  Chilli___Whitefly: ['tiny white insects and pale, sticky patches', 'serangga putih kecil dan tompok pucat yang melekit'],
  Chilli___Yellowish: ['the leaf turning yellow overall', 'daun yang menjadi kuning secara menyeluruh'],
  'Pepper,_bell___Bacterial_spot': ['small water-soaked spots that turn brown', 'bintik kecil berair yang bertukar perang'],
  Potato___Early_blight: ['brown spots with rings like a target', 'bintik perang dengan gelang seperti papan sasaran'],
  Potato___Late_blight: ['large dark, wet-looking patches', 'tompok gelap besar yang kelihatan basah'],
  Rice___Bacterial_Leaf_Blight: ['yellow to straw-coloured stripes from the leaf tip', 'jalur kuning hingga warna jerami dari hujung daun'],
  Rice___Brown_Spot: ['oval brown spots scattered on the leaf', 'bintik perang bujur yang bertaburan pada daun'],
  Rice___Leaf_Blast: ['diamond-shaped spots with grey centres', 'bintik berbentuk berlian dengan bahagian tengah kelabu'],
  Rice___Leaf_scald: ['banded, scalded-looking patches near the tip', 'tompok berjalur seperti melecur berhampiran hujung daun'],
  Rice___Sheath_Blight: ['oval grey-green patches with brown edges', 'tompok hijau kelabu bujur dengan tepi perang'],
  Tomato___Bacterial_spot: ['small dark spots, sometimes with a yellow ring', 'bintik gelap kecil, kadang-kadang dengan gelang kuning'],
  Tomato___Early_blight: ['brown spots with rings like a target', 'bintik perang dengan gelang seperti papan sasaran'],
  Tomato___Late_blight: ['large dark, wet-looking patches', 'tompok gelap besar yang kelihatan basah'],
  Tomato___Leaf_Mold: ['pale yellow patches on top of the leaf', 'tompok kuning pucat di permukaan atas daun'],
  Tomato___Septoria_leaf_spot: ['many small round spots with dark edges', 'banyak bintik bulat kecil dengan tepi gelap'],
  'Tomato___Spider_mites Two-spotted_spider_mite': ['fine pale speckles and sometimes webbing', 'bintik halus pucat dan kadang-kadang sarang'],
  Tomato___Target_Spot: ['brown spots with rings like a target', 'bintik perang dengan gelang seperti papan sasaran'],
  Tomato___Tomato_Yellow_Leaf_Curl_Virus: ['small leaves curling up with yellow edges', 'daun kecil yang keriting ke atas dengan tepi kuning'],
  Tomato___Tomato_mosaic_virus: ['a light and dark green mosaic pattern', 'corak mozek hijau muda dan hijau tua'],
};

const areaWords: Record<FocusArea, [string, string]> = {
  'top-left': ['top left', 'kiri atas'], top: ['top', 'bahagian atas'], 'top-right': ['top right', 'kanan atas'],
  left: ['left side', 'sebelah kiri'], center: ['middle', 'bahagian tengah'], right: ['right side', 'sebelah kanan'],
  'bottom-left': ['bottom left', 'kiri bawah'], bottom: ['bottom', 'bahagian bawah'], 'bottom-right': ['bottom right', 'kanan bawah'],
};
const colourWords = { yellow: ['yellow', 'kuning'], brown: ['brown', 'perang'], dark: ['dark', 'gelap'] } as const;

/** Readable "Tomato early blight" style name in the app language. */
export function conditionName(label: string) {
  const { crop, condition } = parseLabel(label);
  return `${t(crop)} · ${t(displayCondition(condition))}`;
}

/**
 * Plain-language reasons for a scan, from the model's own answer: the typical signs of the disease, where it looked
 * (Grad-CAM), whether that was the leaf and its damaged tissue, how sure it was and what it nearly said instead.
 */
export function explainDiagnosis(diagnosis: Pick<Diagnosis, 'label' | 'confidence' | 'explanation' | 'alternatives' | 'severity'>): string[] {
  const reasons: string[] = [];
  const healthy = isHealthyLabel(diagnosis.label);
  const { condition } = parseLabel(diagnosis.label);
  const name = t(displayCondition(condition));
  const signs = diseaseSigns[diagnosis.label];
  if (healthy) reasons.push(L('The leaf looks evenly green, without the spots, curling or yellowing that the diseases it knows cause.', 'Daun kelihatan hijau sekata, tanpa bintik, keriting atau kekuningan yang disebabkan oleh penyakit yang dikenalinya.'));
  else if (signs) reasons.push(L(`It matched the pattern of ${name}: ${signs[0]}.`, `Ia sepadan dengan corak ${name}: ${signs[1]}.`));
  const e = diagnosis.explanation;
  if (e) {
    const where = areaWords[e.focusArea];
    const spread = e.focusSpread === 'focused'
      ? L(`It looked hardest at one small patch in the ${where[0]} of the photo.`, `Ia paling banyak melihat satu tompok kecil di ${where[1]} gambar.`)
      : e.focusSpread === 'wide'
        ? L(`It looked across much of the leaf, most of all at the ${where[0]}, so the signs seem spread out.`, `Ia melihat sebahagian besar daun, terutamanya di ${where[1]}, jadi tanda-tandanya kelihatan merebak.`)
        : L(`It looked hardest at the ${where[0]} of the photo (the red area in "AI focus").`, `Ia paling banyak melihat ${where[1]} gambar (kawasan merah dalam "Fokus AI").`);
    reasons.push(spread);
    if (!healthy && e.onSymptomsPercent !== undefined && e.onSymptomsPercent >= 40) {
      const colour = e.symptomColour ? colourWords[e.symptomColour] : undefined;
      reasons.push(colour
        ? L(`Most of what it looked at is ${colour[0]}, damaged tissue, so it based the answer on the spots themselves.`, `Kebanyakan kawasan yang dilihatnya ialah tisu ${colour[1]} yang rosak, jadi jawapannya berdasarkan bintik itu sendiri.`)
        : L('Most of what it looked at is damaged tissue, so it based the answer on the spots themselves.', 'Kebanyakan kawasan yang dilihatnya ialah tisu rosak, jadi jawapannya berdasarkan bintik itu sendiri.'));
    } else if (e.onLeafPercent !== undefined && e.onLeafPercent < 50) {
      reasons.push(L('Part of what it looked at is background, not leaf. A closer photo of one leaf will give a surer answer.', 'Sebahagian kawasan yang dilihatnya ialah latar belakang, bukan daun. Gambar satu daun yang lebih dekat akan memberi jawapan yang lebih pasti.'));
    } else if (e.onLeafPercent !== undefined) {
      reasons.push(L(`${Math.round(e.onLeafPercent)}% of its attention was on the leaf itself, not the background.`, `${Math.round(e.onLeafPercent)}% perhatiannya pada daun itu sendiri, bukan latar belakang.`));
    }
  }
  if (diagnosis.severity && !healthy) reasons.push(L(`About ${Math.round(diagnosis.severity.affectedPercent)}% of the leaf shows symptoms.`, `Kira-kira ${Math.round(diagnosis.severity.affectedPercent)}% daripada daun menunjukkan simptom.`));
  if (diagnosis.confidence !== undefined) {
    const sure = Math.round(diagnosis.confidence * 100);
    const next = diagnosis.alternatives?.[0];
    reasons.push(next && next.confidence >= 0.01
      ? L(`It is ${sure}% sure. Its next guess was ${conditionName(next.label)} at ${Math.round(next.confidence * 100)}%.`, `Ia ${sure}% yakin. Tekaan seterusnya ialah ${conditionName(next.label)} pada ${Math.round(next.confidence * 100)}%.`)
      : L(`It is ${sure}% sure of this answer.`, `Ia ${sure}% yakin dengan jawapan ini.`));
  }
  return reasons;
}
