"""Which questions the leaf chat answers.

The chat only talks about the leaf in one scan: its diagnosis, symptoms, cause, spread, care steps,
prevention and how to check recovery. The model only looks at leaves, so questions about the fruit,
the harvest, eating or cooking are always turned away, and so is anything unrelated to the plant.

:func:`classify` is a fast first check that needs no AI:

* ``"fruit"``: about fruit, tubers, harvest, eating or cooking. Always refused (but "what is eating
  my leaves?" is about pests on the leaf, so it is not).
* ``"off_topic"``: clearly about something else (maths, coding, news, homework...). Always refused.
* ``"on_topic"``: mentions the leaf, the disease, symptoms or care. Sent to the AI.
* ``"unclear"``: none of the above. Sent to the AI, which is told to answer OFF_TOPIC if it is not
  about this leaf; without the AI it is refused.

The app has the same lists (src/services/chat/topic.ts) so it can refuse at once, even offline.
"""

import re

# Fruit, tubers, harvest and cooking (English and Bahasa Melayu): always refused.
FRUIT = re.compile(
    r"\b(fruits?|fruiting|berry|berries|tubers?|harvest\w*|yield|edible|cook\w*|recipes?|taste\w*|tasty|"
    r"delicious|dish|meal|salad|sauce|sambal|vitamins?|calories?|safe to eat|"
    r"buah\w*|ubi|tuai\w*|dimakan|masak\w*|resepi|sedap|lauk|hidangan|khasiat|selamat dimakan)\b",
    re.I,
)

# Eating. Refused, except when something is eating the leaf ("what is eating my leaves?").
EAT = re.compile(r"\b(eat|eats|eating|eaten|makan|memakan)\b", re.I)
PEST_EATING_LEAF = re.compile(
    r"\b(leaf|leaves|daun|pests?|insects?|bugs?|caterpillars?|worms?|snails?|slugs?|beetles?|mites?|"
    r"ulat|serangga|perosak|hama|siput|kumbang)\b",
    re.I,
)
PERSON_EATING = re.compile(
    r"\b(safe|can i|can we|could i|should i|i eat|we eat|you eat|people|humans?|kids?|children|family|"
    r"boleh saya|boleh kita|selamat|saya makan|kita makan|orang|kanak-kanak|keluarga)\b",
    re.I,
)

# Clearly something else.
OFF_TOPIC = re.compile(
    r"\b(math\w*|equation|calculate|homework|essay|poem|story|joke|coding|programming|python|javascript|"
    r"bitcoin|crypto|stocks?|football|movies?|songs?|music|games?|politic\w*|election|president|"
    r"prime minister|religion|translate|capital of|who is|who are|girlfriend|boyfriend|"
    r"matematik|cerita|lagu|filem|permainan|politik|pilihan raya|agama|terjemah\w*|ibu negara)\b",
    re.I,
)

# Words that tie a question to the leaf and its care (English and Bahasa Melayu).
STRONG = (
    r"leaf|leaves|plant|plants|disease\w*|infect\w*|spots?|spotted|blight|mold|mould|virus\w*|bacteri\w*|"
    r"fung\w*|pests?|mites?|whitefl\w*|symptoms?|lesions?|diagnos\w*|scan\w*|"
    r"daun|pokok|tanaman|penyakit|jangkitan|bintik|hawar|kulat|bakteria|perosak|hama|simptom|imbas\w*"
)
WEAK = (
    r"insects?|sign|signs|yellow\w*|brown\w*|curl\w*|wilt\w*|rot\w*|spread\w*|contagious|cause\w*|why|"
    r"treat\w*|cure\w*|spray\w*|fungicide\w*|pesticide\w*|neem|copper|prune\w*|pruning|remove|water\w*|"
    r"fertili[sz]\w*|compost\w*|soil|sunlight|shade|humid\w*|rain\w*|prevent\w*|protect\w*|recover\w*|"
    r"heal\w*|better|worse|severity|severe|mild|moderate|photo|confiden\w*|care|steps?|plan|schedule|"
    r"how long|how often|isolate|other plants|garden|pot|seedlings?|stem|veins?|"
    r"serangga|kuning|perang|keriting|layu|reput|merebak|sebab|punca|kenapa|mengapa|rawat\w*|ubat|"
    r"sembur\w*|cantas|buang|siram\w*|baja|tanah|cahaya|matahari|teduh|lembap|hujan|cegah|pencegahan|"
    r"pulih|sembuh|teruk|ringan|sederhana|gambar|foto|yakin|langkah|pelan|jadual|berapa lama|"
    r"berapa kerap|asingkan|pokok lain|kebun|pasu|anak benih|batang|urat"
)
STRONG_TOPIC = re.compile(rf"\b({STRONG})\b", re.I)
ON_TOPIC = re.compile(rf"\b({STRONG}|{WEAK})\b", re.I)


def classify(question):
    """"fruit", "off_topic", "on_topic" or "unclear" for one chat question."""
    text = (question or "").strip()
    if not text:
        return "off_topic"
    if FRUIT.search(text):
        return "fruit"
    if EAT.search(text) and (PERSON_EATING.search(text) or not PEST_EATING_LEAF.search(text)):
        return "fruit"
    if OFF_TOPIC.search(text) and not STRONG_TOPIC.search(text):
        return "off_topic"
    return "on_topic" if ON_TOPIC.search(text) else "unclear"


REFUSALS = {
    "fruit": {
        "en": ("I can only help with the leaf in this scan. The model checks leaves, not fruit, so I can't say "
               "anything about the fruit, the harvest or whether it is safe to eat. You can ask me about the "
               "leaf's disease, its symptoms or its care steps."),
        "ms": ("Saya hanya boleh membantu tentang daun dalam imbasan ini. Model ini memeriksa daun, bukan buah, "
               "jadi saya tidak boleh memberi maklumat tentang buah, hasil tuaian atau sama ada ia selamat "
               "dimakan. Anda boleh bertanya tentang penyakit daun, simptomnya atau langkah rawatannya."),
    },
    "off_topic": {
        "en": ("Sorry, I can only answer questions about this leaf scan: the diagnosis, its symptoms, how it "
               "spreads and the care steps. Try one of the suggested questions."),
        "ms": ("Maaf, saya hanya boleh menjawab soalan tentang imbasan daun ini: diagnosis, simptom, cara ia "
               "merebak dan langkah rawatan. Cuba salah satu soalan cadangan."),
    },
}


def refusal(kind, language):
    """The polite refusal for a "fruit" or "off_topic" question, in the app's language."""
    texts = REFUSALS["fruit" if kind == "fruit" else "off_topic"]
    return texts["ms" if language == "ms" else "en"]
