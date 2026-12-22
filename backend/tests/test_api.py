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


# What Pl@ntNet would name for each of our crops (stubbed in test_real_leaves, so no key or network is needed).
PLANTNET_NAME = {"Chilli": ("Chili pepper", "Capsicum annuum"), "Pepper,_bell": ("Bell pepper", "Capsicum annuum"),
                 "Tomato": ("Tomato", "Solanum lycopersicum"), "Potato": ("Potato", "Solanum tuberosum"),
                 "Rice": ("Asian rice", "Oryza sativa")}


@pytest.mark.skipif(not os.environ.get("TEST_LEAF_DIR"), reason="TEST_LEAF_DIR not set")
def test_real_leaves(monkeypatch):
    """Real test leaves: never a wrong diagnosis. A retake ("not sure") or "not supported" is allowed, because the
    answer policy is strict on purpose, but at least half must still get the right answer."""
    root = Path(os.environ["TEST_LEAF_DIR"])
    tried = right = 0
    wrong = []
    for d in sorted(p for p in root.iterdir() if p.is_dir() and p.name in NAMES):
        expected = classifier.MODEL_TO_TREATMENT_LABEL[d.name]
        common, scientific = PLANTNET_NAME[expected.split("___", 1)[0]]
        monkeypatch.setattr(main, "identify_plant", lambda _, c=common, s=scientific: {
            "is_leaf": True, "common_name": c, "scientific_name": s, "confidence": "high", "score": 0.9,
            "source": "plantnet"})
        for f in sorted(d.iterdir())[:3]:
            r = post(f.read_bytes())
            tried += 1
            if r.status_code == 200:
                if r.json()["label"] == expected:
                    right += 1
                else:
                    wrong.append(f"{d.name}/{f.name} -> {r.json()['label']}")
            else:
                assert r.status_code == 422, r.text
    assert tried and not wrong, wrong
    assert right / tried >= 0.5, f"{right}/{tried} answered"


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


# --- Severity estimate (severity.py) --------------------------------------------

import severity  # noqa: E402

LEAF_PHOTO = Path(__file__).parent / "fixtures" / "tomato_early_blight.jpg"


def _leaf(spots):
    """A green leaf on grey with `spots` brown squares: a known affected share."""
    from PIL import ImageDraw
    img = Image.new("RGB", (200, 200), (128, 128, 128))
    d = ImageDraw.Draw(img)
    d.ellipse((20, 20, 180, 180), fill=(40, 140, 40))
    for i in range(spots):
        x, y = 50 + (i % 4) * 25, 50 + (i // 4) * 25
        d.rectangle((x, y, x + 18, y + 18), fill=(120, 70, 20))
    buf = io.BytesIO()
    img.save(buf, "PNG")
    return buf.getvalue()


def test_severity_grows_with_the_spots():
    clean, few, many = (severity.measure(_leaf(n))[0] for n in (0, 2, 16))
    assert clean < 1.0 < few < many
    assert severity.level_for(few) == "mild" and severity.level_for(many) == "severe"


def test_severity_levels():
    assert [severity.level_for(p) for p in (0, 9.9, 10, 24.9, 25, 80)] == [
        "mild", "mild", "moderate", "moderate", "severe", "severe"]


def test_healthy_leaves_and_non_leaves_get_no_severity():
    assert severity.severity_for(_leaf(5), "Tomato___healthy") is None
    assert severity.severity_for(jpeg((128, 128, 128)), "Tomato___Early_blight") is None


def test_diagnosis_carries_severity():
    r = post(LEAF_PHOTO.read_bytes())
    assert r.status_code == 200
    s = r.json()["severity"]
    assert s["level"] in ("mild", "moderate", "severe") and 0 <= s["affected_percent"] <= 100


def test_ask_ai_prompt_mentions_severity(monkeypatch):
    seen = {}

    class Fake:
        def create(self, **kw):
            seen["prompt"] = kw["messages"][1]["content"]
            msg = type("M", (), {"content": "plan"})
            return type("R", (), {"choices": [type("C", (), {"message": msg})]})

    monkeypatch.setattr(main.client.chat, "completions", Fake())
    r = client.post("/ask-ai", json={"disease_name": "Tomato Early blight", "severity": "severe", "affected_percent": 31.4})
    assert r.status_code == 200 and "severe (about 31% of the leaf" in seen["prompt"]
    assert client.post("/ask-ai", json={"disease_name": "Tomato Early blight"}).status_code == 200
    assert "infection looks" not in seen["prompt"]
    assert client.post("/ask-ai", json={"disease_name": "x", "severity": "extreme"}).status_code == 422


def test_ask_ai_can_answer_in_malay(monkeypatch):
    seen = {}

    class Fake:
        def create(self, **kw):
            seen["system"] = kw["messages"][0]["content"]
            msg = type("M", (), {"content": "pelan"})
            return type("R", (), {"choices": [type("C", (), {"message": msg})]})

    monkeypatch.setattr(main.client.chat, "completions", Fake())
    assert client.post("/ask-ai", json={"disease_name": "Tomato Early blight", "language": "ms"}).status_code == 200
    assert "Bahasa Melayu" in seen["system"]
    assert client.post("/ask-ai", json={"disease_name": "Tomato Early blight"}).status_code == 200
    assert "Bahasa Melayu" not in seen["system"]
    assert client.post("/ask-ai", json={"disease_name": "x", "language": "fr"}).status_code == 422


# --- AI explains itself (explain.py) --------------------------------------------

import explain  # noqa: E402


def test_diagnosis_carries_an_explanation():
    body = post(LEAF.read_bytes()).json()
    e = body["explanation"]
    assert e["focus_area"] in {"top-left", "top", "top-right", "left", "center", "right",
                               "bottom-left", "bottom", "bottom-right"}
    assert e["focus_spread"] in ("focused", "medium", "wide")
    assert 0 <= e["on_leaf_percent"] <= 100 and 0 <= e["on_symptoms_percent"] <= 100
    assert e["symptom_colour"] in (None, "yellow", "brown", "dark")


def test_explanation_sees_focus_on_the_spots():
    # Brown squares sit in the upper-left of the leaf; a grid that looks there is "on the symptoms".
    grid = [[0.0] * 7 for _ in range(7)]
    grid[2][2] = 1.0
    grid[2][3] = 0.8
    facts = explain.explain(_leaf(4), grid)
    assert facts["focus_area"] == "top-left"
    assert facts["focus_spread"] == "focused"
    assert facts["on_symptoms_percent"] > 50 and facts["symptom_colour"] == "brown"
    clean = explain.explain(_leaf(0), grid)
    assert clean["on_symptoms_percent"] < 20 and clean["symptom_colour"] is None


def test_explanation_areas_and_failures():
    assert explain._area(0, 0, 7) == "top-left" and explain._area(3, 3, 7) == "center"
    assert explain._area(6, 3, 7) == "bottom" and explain._area(3, 6, 7) == "right"
    assert explain.explanation_for(_leaf(2), None) is None
    assert explain.explanation_for(b"not an image", {"grid": [[1.0]]}) is None
    assert explain.explain(_leaf(2), [[0.0, 0.0], [0.0, 0.0]]) is None


# --- Second opinion: the two best guesses when the model is not sure -------------

def test_not_sure_photo_comes_with_two_guesses(monkeypatch):
    def not_sure(_):
        raise classifier.NotSureError(classifier.NOT_SURE_MESSAGE, [
            {"label": "Tomato___Early_blight", "confidence": 0.41},
            {"label": "Tomato___Target_Spot", "confidence": 0.33},
            {"label": "Tomato___healthy", "confidence": 0.1}])
    monkeypatch.setattr(main, "diagnose_image", not_sure)
    r = post(jpeg())
    assert r.status_code == 422 and r.json()["detail"] == classifier.NOT_SURE_MESSAGE
    assert [g["label"] for g in r.json()["second_opinion"]] == ["Tomato___Early_blight", "Tomato___Target_Spot"]


def test_diagnosis_lists_top_predictions():
    body = post(LEAF.read_bytes()).json()
    top = body["top_predictions"]
    assert top[0]["label"] == body["label"] and 1 <= len(top) <= 3
    assert all(0 <= g["confidence"] <= 1 for g in top)


# --- Live camera scan ------------------------------------------------------------

def live(data):
    return client.post("/diagnose/live", files={"file": ("leaf.jpg", data, "image/jpeg")})


def test_live_scan_answers_quickly_with_a_status():
    r = live(LEAF.read_bytes())
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "ok" and body["label"] == "Tomato___Early_blight"
    assert "heatmap" not in body and "treatment" not in body
    assert live(b"").status_code == 400


def test_live_scan_statuses(monkeypatch):
    def raises(error):
        def run(_):
            raise error
        return run
    cases = [
        (classifier.NotSureError(classifier.NOT_SURE_MESSAGE, [{"label": "Rice___Brown_Spot", "confidence": 0.4}]), "not_sure"),
        (classifier.UnsupportedLeafError(classifier.UNSUPPORTED_LEAF_MESSAGE), "unsupported"),
        (classifier.LowQualityImageError(classifier.NOT_A_LEAF_MESSAGE), "not_leaf"),
        (classifier.LowQualityImageError("The uploaded image is empty."), "retake"),
    ]
    for error, status in cases:
        monkeypatch.setattr(main, "diagnose_image", raises(error))
        r = live(jpeg())
        assert r.status_code == 200 and r.json()["status"] == status, status


# --- Leaf chat: on-topic questions only -------------------------------------------

import leaf_topic  # noqa: E402


class FakeChat:
    def __init__(self, answer="Remove the spotted leaves and keep them dry."):
        self.answer = answer
        self.calls = []

    def create(self, **kw):
        self.calls.append(kw)
        msg = type("M", (), {"content": self.answer})
        return type("R", (), {"choices": [type("C", (), {"message": msg})]})


def chat(question, **extra):
    return client.post("/leaf-chat", json={"label": "Tomato___Early_blight", "question": question, **extra})


def test_leaf_chat_answers_on_topic_questions_from_the_scan(monkeypatch):
    fake = FakeChat()
    monkeypatch.setattr(main.client.chat, "completions", fake)
    r = chat("How fast does it spread to my other plants?", confidence=0.91, severity="moderate", affected_percent=14.2,
             care_guidance="## Quick fixes\n- Water at the base.")
    assert r.status_code == 200 and r.json()["on_topic"] is True
    assert r.json()["answer"].startswith("Remove the spotted leaves")
    system = fake.calls[0]["messages"][0]["content"]
    assert "Tomato Early blight" in system and "moderate" in system and "Water at the base." in system
    assert "OFF_TOPIC" in system and "fruit" in system
    assert TREATMENTS["Tomato___Early_blight"]["quick_fixes"][0] in system


def test_leaf_chat_refuses_fruit_and_eating_without_asking_the_ai(monkeypatch):
    fake = FakeChat()
    monkeypatch.setattr(main.client.chat, "completions", fake)
    for q in ["Can I still eat the tomatoes?", "Is the fruit safe?", "When can I harvest?",
              "Boleh saya makan buah tomato ini?", "How do I cook these leaves?"]:
        r = chat(q)
        assert r.status_code == 200 and r.json()["on_topic"] is False and r.json()["reason"] == "fruit", q
        assert "leaves, not fruit" in r.json()["answer"]
    assert fake.calls == []
    assert "bukan buah" in chat("Boleh makan buah ini?", language="ms").json()["answer"]


def test_leaf_chat_refuses_other_topics(monkeypatch):
    fake = FakeChat()
    monkeypatch.setattr(main.client.chat, "completions", fake)
    r = chat("Who is the president of America?")
    assert r.json()["on_topic"] is False and r.json()["reason"] == "off_topic" and fake.calls == []
    # Unclear questions go to the AI, which answers OFF_TOPIC when they are not about the leaf.
    monkeypatch.setattr(main.client.chat, "completions", FakeChat("OFF_TOPIC"))
    r = chat("Tell me something fun", language="ms")
    assert r.json()["on_topic"] is False and r.json()["answer"].startswith("Maaf")


def test_leaf_chat_keeps_pest_questions():
    assert leaf_topic.classify("What is eating my leaves?") == "on_topic"
    assert leaf_topic.classify("Ulat makan daun saya, apa patut buat?") == "on_topic"
    assert leaf_topic.classify("Is it safe to eat the leaves?") == "fruit"
    assert leaf_topic.classify("Kenapa daun jadi kuning?") == "on_topic"
    assert chat("x" * 501).status_code == 422


# --- Answer policy: never guess (answer_policy.json, retake.py, Pl@ntNet crop check) -----------------

import retake  # noqa: E402


def test_answer_policy_file_is_read_and_has_safe_defaults(tmp_path, monkeypatch):
    p = classifier.answer_policy()
    assert p["min_confidence"] >= 0.75 and p["require_crop_agreement"] is True
    custom = tmp_path / "policy.json"
    custom.write_text(json.dumps({"min_confidence": 0.99, "unknown": 1}))
    monkeypatch.setattr(classifier, "ANSWER_POLICY_FILE", custom)
    assert classifier.answer_policy()["min_confidence"] == 0.99 and "unknown" not in classifier.answer_policy()
    # A stricter threshold turns the clear test leaf (93%) into a retake with tips, not a guess.
    r = post(LEAF.read_bytes())
    assert r.status_code == 422 and r.json()["detail"] == classifier.NOT_SURE_MESSAGE
    assert r.json()["reason"] == "low_confidence" and r.json()["retake_tips"]
    assert len(r.json()["retake_tip_text"]) == len(r.json()["retake_tips"])


def test_crop_model_must_agree(monkeypatch):
    real = classifier._crop_of
    monkeypatch.setattr(classifier, "_crop_of", lambda label: "Rice")
    r = post(LEAF.read_bytes())
    assert r.status_code == 422 and r.json()["reason"] == "crop_disagrees"
    assert "show_whole_leaf" in r.json()["retake_tips"]
    monkeypatch.setattr(classifier, "_crop_of", real)


def test_retake_tips_read_the_photo():
    dark = jpeg((10, 20, 10))
    assert "too_dark" in retake.photo_tips(dark)
    assert "too_bright" in retake.photo_tips(jpeg((255, 255, 255)))
    assert "leaf_too_small" in retake.photo_tips(jpeg((128, 128, 128)))
    tips = retake.retake_tips(_leaf(3), "plant_mismatch")
    assert "show_whole_leaf" in tips and len(tips) <= 3
    assert all(t in retake.TIP_TEXT for t in tips)


def _plantnet(monkeypatch, plant):
    monkeypatch.setattr(main, "identify_plant", lambda _: plant)
    return post(LEAF.read_bytes())


def test_plantnet_agreeing_keeps_the_answer(monkeypatch):
    r = _plantnet(monkeypatch, {"is_leaf": True, "common_name": "Tomato", "scientific_name": "Solanum lycopersicum", "confidence": "high"})
    assert r.status_code == 200 and r.json()["label"] == "Tomato___Early_blight"
    # Pl@ntNet unavailable: a tomato answer still stands.
    assert _plantnet(monkeypatch, None).status_code == 200


def test_plantnet_naming_another_crop_means_retake_never_a_wrong_disease(monkeypatch):
    r = _plantnet(monkeypatch, {"is_leaf": True, "common_name": "Potato", "scientific_name": "Solanum tuberosum", "confidence": "high"})
    assert r.status_code == 422 and r.json()["reason"] == "plant_mismatch"
    assert r.json()["plant_name"] == "potato" and "potato leaf" in r.json()["detail"]
    assert "label" not in r.json() and "treatment" not in r.json()


def test_plantnet_naming_another_plant_gives_its_name_only(monkeypatch):
    r = _plantnet(monkeypatch, {"is_leaf": True, "common_name": "Mango", "scientific_name": "Mangifera indica", "confidence": "high", "family": "", "score": 0.8})
    assert r.status_code == 422 and r.json()["plant"]["common_name"] == "Mango"
    r = _plantnet(monkeypatch, {"is_leaf": False, "common_name": "", "scientific_name": "", "confidence": "low"})
    assert r.status_code == 422 and r.json()["detail"] == classifier.NOT_A_LEAF_MESSAGE


def test_chilli_answers_need_plantnet(monkeypatch):
    def chilli(_):
        return {"label": "Chilli___Leaf_Spot", "confidence": 0.9, "model_version": "x", "details": {"top_predictions": []}}
    monkeypatch.setattr(main, "diagnose_image", chilli)
    monkeypatch.setattr(main, "identify_plant", lambda _: None)
    r = post(LEAF.read_bytes())
    assert r.status_code == 422 and r.json()["reason"] == "plant_mismatch"
    monkeypatch.setattr(main, "identify_plant", lambda _: {"is_leaf": True, "common_name": "Chili pepper", "scientific_name": "Capsicum annuum", "confidence": "high"})
    assert post(LEAF.read_bytes()).status_code == 200


def test_live_scan_gives_photo_advice_on_the_spot(monkeypatch):
    def not_sure(_):
        raise classifier.NotSureError(classifier.NOT_SURE_MESSAGE, [{"label": "Rice___Brown_Spot", "confidence": 0.4}])
    monkeypatch.setattr(main, "diagnose_image", not_sure)
    body = live(jpeg((10, 20, 10))).json()
    assert body["status"] == "not_sure" and "too_dark" in body["retake_tips"]
    monkeypatch.undo()
    ok = live(LEAF.read_bytes()).json()
    assert ok["status"] == "ok" and isinstance(ok["retake_tips"], list)


def test_live_scan_never_names_chilli_or_pepper_without_the_full_check(monkeypatch):
    # Chilli/pepper answers need the Pl@ntNet check, which live frames skip: live asks for the full check instead.
    def chilli(_):
        return {"label": "Chilli___Leaf_Spot", "confidence": 0.97, "details": {"top_predictions": []}}
    monkeypatch.setattr(main, "diagnose_image", chilli)
    monkeypatch.setattr(classifier, "USE_LEAF_CHECKS", True)
    body = live(jpeg()).json()
    assert body["status"] == "not_sure" and body["reason"] == "needs_full_check" and body["can_save"] is True
    assert "label" not in body and body["top_predictions"] == []


def test_gallery_photos_are_answered_without_the_strict_policy(monkeypatch):
    # Camera photos keep the strict answer policy; gallery photos (can't be retaken) use the model's own bar.
    def run(_, strict=True):
        if strict:
            raise classifier.NotSureError(classifier.NOT_SURE_MESSAGE, [{"label": "Potato___Late_blight", "confidence": 0.62},
                                                                         {"label": "Potato___healthy", "confidence": 0.2}])
        return {"label": "Potato___Late_blight", "confidence": 0.62, "model_version": "t", "details": {"top_predictions": []}}
    monkeypatch.setattr(main, "diagnose_image", run)
    assert post(jpeg()).status_code == 422
    r = client.post("/diagnose?source=gallery", files={"file": ("leaf.jpg", jpeg(), "image/jpeg")})
    assert r.status_code == 200 and r.json()["label"] == "Potato___Late_blight"


def test_gallery_not_sure_gives_guesses_never_retake_tips(monkeypatch):
    def run(_, strict=True):
        raise classifier.NotSureError(classifier.NOT_SURE_MESSAGE, [{"label": "Rice___Brown_Spot", "confidence": 0.3},
                                                                     {"label": "Rice___Leaf_Blast", "confidence": 0.25}],
                                      reason="crop_disagrees")
    monkeypatch.setattr(main, "diagnose_image", run)
    body = client.post("/diagnose?source=gallery", files={"file": ("leaf.jpg", jpeg((10, 20, 10)), "image/jpeg")}).json()
    assert body["retake_tips"] == [] and len(body["second_opinion"]) == 2 and "retake" not in body["detail"].lower()


def test_gallery_answer_is_not_blocked_when_plantnet_names_another_of_our_crops(monkeypatch):
    monkeypatch.setattr(main, "diagnose_image", lambda _, strict=True: {
        "label": "Potato___Early_blight", "confidence": 0.9, "model_version": "t", "details": {"top_predictions": []}})
    monkeypatch.setattr(classifier, "USE_LEAF_CHECKS", True)
    monkeypatch.setattr(main, "identify_plant", lambda _: {"is_leaf": True, "common_name": "Tomato", "scientific_name": "Solanum lycopersicum",
                                                            "confidence": "high", "candidates": "Tomato"})
    gallery = client.post("/diagnose?source=gallery", files={"file": ("leaf.jpg", jpeg(), "image/jpeg")})
    assert gallery.status_code == 200 and gallery.json()["label"] == "Potato___Early_blight"
    assert post(jpeg()).status_code == 422  # camera photos keep the plant check
