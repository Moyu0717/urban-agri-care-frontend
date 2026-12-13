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
