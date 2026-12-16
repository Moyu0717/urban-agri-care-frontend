# Urban Agri-Care Backend

## Leaf diagnosis models (`models/`)

| File | What it is |
|---|---|
| `disease_classifier.tflite` + `disease_class_names.json` | MobileNetV2, 26 leaf classes (chilli, pepper, potato, rice, tomato), v3 (trained with 7,219 extra rice photos). Two outputs: class probabilities and the feature vector used by the open-set check. |
| `crop_classifier.tflite` + `crop_names.json` | Which crop the leaf is from (5 classes); reported in `details.crop`. |
| `gate_classifier.tflite` + `gate_names.json` | Is this a supported leaf, another plant's leaf, or not a leaf at all? |
| `decision.json` | Thresholds for the checks, all chosen on validation photos, and which checks are on. |

`/diagnose` checks each photo in this order and answers HTTP 422 with a plain message when it turns it away:

1. Gate: "This doesn't look like a plant leaf…" or "This leaf isn't one of the plants we support…".
2. Open-set check: the photo is too far from every leaf class the model knows → "This leaf isn't one of the plants we support…".
3. Confidence below the threshold → "We're not sure about this photo. Please retake it…".

### Leaves of other plants: name only

When a photo is turned away as "not one of the plants we support" (steps 1 and 2), the backend asks
[Pl@ntNet](https://my.plantnet.org) which plant it is (`plant_id.py`) and the 422 answer says so, for example
"This looks like a Mango leaf (Mangifera indica)…", with the name in a `plant` field. The app shows only the
name: no diagnosis, care, saving or journal. If Pl@ntNet says it is not a plant, the answer is "This doesn't
look like a plant leaf". If it names one of our own crops, the answer is the "please retake" message. Photos of
the 26 classes never reach Pl@ntNet, and no model or threshold changed.

Set `PLANTNET_API_KEY` (free key from https://my.plantnet.org/settings/api-key, 500 identifications a day; leave
"expose my API key" off). Without it, or if Pl@ntNet fails or the day's quota is used up, the old message is
shown. `IDENTIFY_OTHER_LEAVES=0` turns the feature off.

Set `USE_LEAF_CHECKS=0` to switch the three checks off (the model then always answers).

Test results on the 5,634 held-back test photos (run through this backend's own code, `tools/evaluate_model.py`):
95.9% answered, 99.0% of those correct; 4.2% asked to retake or turned away.
Leaves of plants the model never saw (grape, soybean, squash): 87.8% turned away. Everyday objects (Caltech-101): 99.4% turned away.

Tests: `python -m pytest tests -q` (set `TEST_LEAF_DIR` to a folder of class sub-folders to also check real photos).
