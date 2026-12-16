"""API tests for the backend. Run from backend/:  python -m pytest tests -q

Set TEST_LEAF_DIR to a folder with one sub-folder per model class (for example
a Datasets test folder) to also check that real leaf photos get a diagnosis.
"""
import io
import json
import os
import sys
from pathlib import Path

import pytest

os.environ.setdefault("GROQ_API_KEY", "test-key")
os.environ.setdefault("WARM_UP_MODEL", "0")
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi.testclient import TestClient  # noqa: E402
from PIL import Image  # noqa: E402

import classifier  # noqa: E402
import main  # noqa: E402

client = TestClient(main.app)
TREATMENTS = json.loads((Path(main.__file__).parent / "treatments.json").read_text(encoding="utf-8"))
NAMES = json.loads(classifier.DISEASE_NAMES_FILE.read_text(encoding="utf-8"))


def jpeg(color=(30, 120, 40), size=(300, 300)):
    buf = io.BytesIO()
    Image.new("RGB", size, color).save(buf, "JPEG")
    return buf.getvalue()


def post(data, name="leaf.jpg", ctype="image/jpeg"):
    return client.post("/diagnose", files={"file": (name, data, ctype)})


def test_health():
    assert client.get("/health").json()["status"] == "ok"


def test_every_model_class_has_a_treatment():
    for n in NAMES:
        label = classifier.MODEL_TO_TREATMENT_LABEL[n]
        assert label in TREATMENTS, label
        assert client.get(f"/treatments/{label}").status_code == 200


def test_models_match_their_names():
    state = classifier._load_models()
    assert len(state["disease_names"]) == len(NAMES)


def test_rejects_non_images():
    assert post(b"not an image").status_code == 400
    assert post(b"", ctype="image/jpeg").status_code == 400
    assert post(jpeg(), name="x.gif", ctype="image/gif").status_code == 415


def test_plain_photo_gets_an_answer_or_a_clear_message():
    r = post(jpeg())
    assert r.status_code in (200, 422), r.text
    if r.status_code == 422:
        assert r.json()["detail"] in (classifier.NOT_A_LEAF_MESSAGE, classifier.UNSUPPORTED_LEAF_MESSAGE,
                                      classifier.NOT_SURE_MESSAGE)
    else:
        assert r.json()["label"] in TREATMENTS


@pytest.mark.skipif(not os.environ.get("TEST_LEAF_DIR"), reason="TEST_LEAF_DIR not set")
def test_real_leaves():
    root = Path(os.environ["TEST_LEAF_DIR"])
    tried = right = 0
    for d in sorted(p for p in root.iterdir() if p.is_dir() and p.name in NAMES):
        for f in sorted(d.iterdir())[:3]:
            r = post(f.read_bytes())
            tried += 1
            if r.status_code == 200 and r.json()["label"] == classifier.MODEL_TO_TREATMENT_LABEL[d.name]:
                right += 1
    assert tried and right / tried >= 0.85, f"{right}/{tried}"


# --- Leaves of other plants: name only (plant_id.py) ---------------------------

import plant_id  # noqa: E402


def _unsupported(monkeypatch, plant):
    def raise_unsupported(_):
        raise classifier.UnsupportedLeafError(classifier.UNSUPPORTED_LEAF_MESSAGE)
    monkeypatch.setattr(main, "diagnose_image", raise_unsupported)
    monkeypatch.setattr(main, "identify_plant", lambda _: plant)
    return post(jpeg())


def test_other_plant_leaf_gets_its_name_only(monkeypatch):
    r = _unsupported(monkeypatch, {"is_leaf": True, "common_name": "Mango", "scientific_name": "Mangifera indica",
                                   "family": "Anacardiaceae", "confidence": "high", "score": 0.83,
                                   "source": "plantnet"})
    assert r.status_code == 422
    body = r.json()
    assert body["supported"] is False
    assert body["plant"]["common_name"] == "Mango"
    assert "Mango" in body["detail"] and "Mangifera indica" in body["detail"]
    assert "treatment" not in body and "label" not in body


def test_other_plant_that_is_not_a_plant_is_still_rejected(monkeypatch):
    r = _unsupported(monkeypatch, {"is_leaf": False, "common_name": "", "scientific_name": "", "confidence": "low"})
    assert r.status_code == 422 and r.json()["detail"] == classifier.NOT_A_LEAF_MESSAGE
    assert "plant" not in r.json()


def test_one_of_our_crops_is_never_shown_as_another_plant(monkeypatch):
    for common, scientific in [("Tomato", "Solanum lycopersicum"), ("Garden pepper", "Capsicum annuum"),
                               ("Potato", "Solanum tuberosum"), ("Asian rice", "Oryza sativa")]:
        r = _unsupported(monkeypatch, {"is_leaf": True, "common_name": common, "scientific_name": scientific,
                                       "confidence": "high"})
        assert r.status_code == 422 and r.json()["detail"] == classifier.NOT_SURE_MESSAGE, common
        assert "plant" not in r.json()


def test_our_crop_as_a_runner_up_still_means_retake(monkeypatch):
    r = _unsupported(monkeypatch, {"is_leaf": True, "common_name": "Black nightshade", "scientific_name": "Solanum nigrum",
                                   "confidence": "medium", "candidates": "Solanum nigrum | Solanum lycopersicum Tomato"})
    assert r.status_code == 422 and r.json()["detail"] == classifier.NOT_SURE_MESSAGE


def test_without_plantnet_the_old_message_stays(monkeypatch):
    r = _unsupported(monkeypatch, None)
    assert r.status_code == 422 and r.json()["detail"] == classifier.UNSUPPORTED_LEAF_MESSAGE


def test_identify_plant_is_off_without_a_key(monkeypatch):
    monkeypatch.delenv("PLANTNET_API_KEY", raising=False)
    assert plant_id.identify_plant(jpeg()) is None


def test_parse_plantnet_response():
    data = {"results": [{"score": 0.71, "species": {"scientificNameWithoutAuthor": "Mangifera indica",
                                                   "commonNames": ["mango", "Mango tree"],
                                                   "family": {"scientificNameWithoutAuthor": "Anacardiaceae"}}}]}
    answer = plant_id.parse_response(data)
    assert answer["common_name"] == "Mango" and answer["confidence"] == "high"
    assert answer["family"] == "Anacardiaceae"
    assert "Mangifera indica" in answer["candidates"]
    unsure = plant_id.parse_response({"results": [
        {"score": 0.34, "species": {"scientificNameWithoutAuthor": "Ficus maxima", "commonNames": ["Hicatee fig"]}},
        {"score": 0.21, "species": {"scientificNameWithoutAuthor": "Mangifera indica", "commonNames": ["Mango"]}},
        {"score": 0.01, "species": {"scientificNameWithoutAuthor": "X y"}}]})
    assert unsure["confidence"] == "medium"
    assert [a["common_name"] for a in unsure["alternatives"]] == ["Mango"]
    weak = plant_id.parse_response({"results": [{"score": 0.03, "species": {"scientificNameWithoutAuthor": "X y"}}]})
    assert weak["common_name"] == ""
    assert plant_id.parse_response({"results": []}) is None


# --- Grad-CAM heatmap (heatmap.py) ----------------------------------------------

import heatmap  # noqa: E402

LEAF = Path(__file__).parent / "fixtures" / "tomato_early_blight.jpg"


def test_diagnosis_carries_a_heatmap():
    r = post(LEAF.read_bytes())
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["label"] == "Tomato___Early_blight"
    h = body["heatmap"]
    assert h["method"] == "grad-cam" and h["image"].startswith("data:image/jpeg;base64,")
    grid = h["grid"]
    assert len(grid) == 7 and all(len(row) == 7 for row in grid)
    assert max(max(row) for row in grid) == 1.0 and min(min(row) for row in grid) >= 0.0


def test_heatmap_does_not_change_the_answer(monkeypatch):
    with_map = post(LEAF.read_bytes()).json()
    monkeypatch.setattr(heatmap, "USE_HEATMAP", False)
    without = post(LEAF.read_bytes()).json()
    assert without["heatmap"] is None
    assert (with_map["label"], with_map["confidence"]) == (without["label"], without["confidence"])


def test_grad_cam_matches_the_model_head():
    # Global average pooling of the feature map, through the Dense weights, gives the model's own top class.
    probs, fmap, weights = heatmap._model().run(classifier._preprocess(LEAF.read_bytes()))
    assert int((fmap.mean(axis=(0, 1)) @ weights.T).argmax()) == int(probs.argmax())


def test_a_failing_heatmap_never_fails_the_diagnosis(monkeypatch):
    def boom(*_):
        raise RuntimeError("no map")
    monkeypatch.setattr(heatmap, "class_activation_map", boom)
    r = post(LEAF.read_bytes())
    assert r.status_code == 200 and r.json()["heatmap"] is None
