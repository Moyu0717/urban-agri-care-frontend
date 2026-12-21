/**
 * Which leaf-chat questions are answered. Same lists as the backend (backend/leaf_topic.py), so the app can
 * refuse at once, even offline. The model only looks at leaves, so fruit, harvest, eating and cooking are refused.
 */
import { L } from '../insight/text';

export type Topic = 'fruit' | 'off_topic' | 'on_topic' | 'unclear';
const re = (words: string) => new RegExp(`(^|[^\\p{L}])(${words})(?=$|[^\\p{L}])`, 'iu');

const FRUIT = re('fruits?|fruiting|berry|berries|tubers?|harvest\\p{L}*|yield|edible|cook\\p{L}*|recipes?|taste\\p{L}*|tasty|delicious|dish|meal|salad|sauce|sambal|vitamins?|calories?|safe to eat|buah\\p{L}*|ubi|tuai\\p{L}*|dimakan|masak\\p{L}*|resepi|sedap|lauk|hidangan|khasiat|selamat dimakan');
const EAT = re('eat|eats|eating|eaten|makan|memakan');
const PEST_EATING_LEAF = re('leaf|leaves|daun|pests?|insects?|bugs?|caterpillars?|worms?|snails?|slugs?|beetles?|mites?|ulat|serangga|perosak|hama|siput|kumbang');
const PERSON_EATING = re('safe|can i|can we|could i|should i|i eat|we eat|you eat|people|humans?|kids?|children|family|boleh saya|boleh kita|selamat|saya makan|kita makan|orang|kanak-kanak|keluarga');
const OFF_TOPIC = re('math\\p{L}*|equation|calculate|homework|essay|poem|story|joke|coding|programming|python|javascript|bitcoin|crypto|stocks?|football|movies?|songs?|music|games?|politic\\p{L}*|election|president|prime minister|religion|translate|capital of|who is|who are|girlfriend|boyfriend|matematik|cerita|lagu|filem|permainan|politik|pilihan raya|agama|terjemah\\p{L}*|ibu negara');
const STRONG = 'leaf|leaves|plant|plants|disease\\p{L}*|infect\\p{L}*|spots?|spotted|blight|mold|mould|virus\\p{L}*|bacteri\\p{L}*|fung\\p{L}*|pests?|mites?|whitefl\\p{L}*|symptoms?|lesions?|diagnos\\p{L}*|scan\\p{L}*|daun|pokok|tanaman|penyakit|jangkitan|bintik|hawar|kulat|bakteria|perosak|hama|simptom|imbas\\p{L}*';
const WEAK = 'insects?|sign|signs|yellow\\p{L}*|brown\\p{L}*|curl\\p{L}*|wilt\\p{L}*|rot\\p{L}*|spread\\p{L}*|contagious|cause\\p{L}*|why|treat\\p{L}*|cure\\p{L}*|spray\\p{L}*|fungicide\\p{L}*|pesticide\\p{L}*|neem|copper|prune\\p{L}*|pruning|remove|water\\p{L}*|fertili[sz]\\p{L}*|compost\\p{L}*|soil|sunlight|shade|humid\\p{L}*|rain\\p{L}*|prevent\\p{L}*|protect\\p{L}*|recover\\p{L}*|heal\\p{L}*|better|worse|severity|severe|mild|moderate|photo|confiden\\p{L}*|care|steps?|plan|schedule|how long|how often|isolate|other plants|garden|pot|seedlings?|stem|veins?|serangga|kuning|perang|keriting|layu|reput|merebak|sebab|punca|kenapa|mengapa|rawat\\p{L}*|ubat|sembur\\p{L}*|cantas|buang|siram\\p{L}*|baja|tanah|cahaya|matahari|teduh|lembap|hujan|cegah|pencegahan|pulih|sembuh|teruk|ringan|sederhana|gambar|foto|yakin|langkah|pelan|jadual|berapa lama|berapa kerap|asingkan|pokok lain|kebun|pasu|anak benih|batang|urat';
const STRONG_TOPIC = re(STRONG);
const ON_TOPIC = re(`${STRONG}|${WEAK}`);

export function classifyQuestion(question: string): Topic {
  const text = question.trim();
  if (!text) return 'off_topic';
  if (FRUIT.test(text)) return 'fruit';
  if (EAT.test(text) && (PERSON_EATING.test(text) || !PEST_EATING_LEAF.test(text))) return 'fruit';
  if (OFF_TOPIC.test(text) && !STRONG_TOPIC.test(text)) return 'off_topic';
  return ON_TOPIC.test(text) ? 'on_topic' : 'unclear';
}

export function refusal(kind: 'fruit' | 'off_topic'): string {
  return kind === 'fruit'
    ? L("I can only help with the leaf in this scan. The model checks leaves, not fruit, so I can't say anything about the fruit, the harvest or whether it is safe to eat. You can ask me about the leaf's disease, its symptoms or its care steps.",
      'Saya hanya boleh membantu tentang daun dalam imbasan ini. Model ini memeriksa daun, bukan buah, jadi saya tidak boleh memberi maklumat tentang buah, hasil tuaian atau sama ada ia selamat dimakan. Anda boleh bertanya tentang penyakit daun, simptomnya atau langkah rawatannya.')
    : L('Sorry, I can only answer questions about this leaf scan: the diagnosis, its symptoms, how it spreads and the care steps. Try one of the suggested questions.',
      'Maaf, saya hanya boleh menjawab soalan tentang imbasan daun ini: diagnosis, simptom, cara ia merebak dan langkah rawatan. Cuba salah satu soalan cadangan.');
}
