"""Leaf image classifier.

This module exposes a single entry point, :func:`predict_leaf`, which the API
calls with the raw bytes of an uploaded image.

It runs the team's trained models from ``models/``, converted from Keras to
TensorFlow Lite so the server only needs the small LiteRT runtime instead of
full TensorFlow (about 100 MB of memory instead of about 750 MB):

* ``disease_classifier.tflite``: MobileNetV2 fine-tuned on 29 leaf classes
  (Chilli, Pepper, Potato, Rice, Tomato). Its output order is given by
  ``disease_class_names.json``.
* ``crop_classifier.tflite``: MobileNetV2 that names the crop (5 classes, order
  in ``crop_names.json``). It is reported as a cross-check in ``details``.
* ``gate_classifier.tflite`` (optional): a small MobileNetV2 that answers
  "supported leaf, another plant's leaf, or not a leaf?" (order in
  ``gate_names.json``), so a photo of a phone or a face is not given a disease.
* ``decision.json`` (optional): the thresholds for the checks above and for the
  "unsupported leaf" (open-set) check, which compares the disease model's
  feature vector with the average of each class. The disease model then has a
  second output: those features. All thresholds were chosen on validation photos
  in the training repo (Workshop-2-AI-Models, Codes/openset.py, train_gate.py,
  confidence_threshold.py).

When a check fails, :func:`predict_leaf` raises :class:`LowQualityImageError`
with a message for the user, which the API returns as HTTP 422 and the app
shows as is.

To update a model, retrain in Keras, then run
``python tools/convert_to_tflite.py <model.keras> models/<name>.tflite``.

The model's class names were taken from the training folders and do not match
the keys of ``treatments.json`` (for example ``Tomato_healthy`` versus
``Tomato___healthy``). :data:`MODEL_TO_TREATMENT_LABEL` maps every model class
to its ``treatments.json`` key, so the API keeps returning the labels the app
already understands.

The models are loaded once, on first use, so importing this module stays fast.
"""

import io
import json
import os
import threading
from pathlib import Path

import numpy as np
from PIL import Image, ImageOps, UnidentifiedImageError

from leaf_crop import crop_to_leaf

# MODELS_DIR can be pointed elsewhere (e.g. for tests) with AGRI_MODELS_DIR.
MODELS_DIR = Path(os.environ.get("AGRI_MODELS_DIR") or Path(__file__).resolve().parent / "models")
DISEASE_MODEL_FILE = MODELS_DIR / "disease_classifier.tflite"
DISEASE_NAMES_FILE = MODELS_DIR / "disease_class_names.json"
CROP_MODEL_FILE = MODELS_DIR / "crop_classifier.tflite"
CROP_NAMES_FILE = MODELS_DIR / "crop_names.json"
GATE_MODEL_FILE = MODELS_DIR / "gate_classifier.tflite"
GATE_NAMES_FILE = MODELS_DIR / "gate_names.json"
DECISION_FILE = MODELS_DIR / "decision.json"

MODEL_VERSION = "mobilenetv2-26class-v4-realworld"

# Messages shown to the user when a photo is turned away.
NOT_A_LEAF_MESSAGE = "This doesn't look like a plant leaf. Please photograph a single leaf."
UNSUPPORTED_LEAF_MESSAGE = (
    "This leaf isn't one of the plants we support (chilli, pepper, potato, rice, tomato)."
)
NOT_SURE_MESSAGE = (
    "We're not sure about this photo. Please retake it in good light, close to one leaf."
)

# Set USE_LEAF_CHECKS=0 to turn the not-a-leaf / unsupported / not-sure checks off.
USE_LEAF_CHECKS = os.environ.get("USE_LEAF_CHECKS", "1") != "0"

# Set LEAF_CROP=1 to crop the photo to the main leaf before the models see it.
# It only crops when a clear leaf takes up a small part of the photo (busy
# background, leaf far away); photos where the leaf fills the frame are unchanged.
LEAF_CROP = os.environ.get("LEAF_CROP", "0") == "1"

# Both models take 224x224 RGB input.
INPUT_SIZE = (224, 224)

# How pixels are scaled before inference. The saved models contain no
# Rescaling layer, so this must match what the training notebook did:
#   "mobilenet_v2": x / 127.5 - 1  (tf.keras.applications.mobilenet_v2.preprocess_input)
#   "unit":         x / 255
#   "raw":          x unchanged (0..255)
PREPROCESSING = os.environ.get("MODEL_PREPROCESSING", "mobilenet_v2")

# When the app may give a disease answer at all (answer_policy.json, next to this file, so a new model in
# models/ does not overwrite it). ANSWER_POLICY_FILE points elsewhere; missing keys fall back to these defaults.
ANSWER_POLICY_FILE = Path(os.environ.get("ANSWER_POLICY_FILE") or Path(__file__).resolve().parent / "answer_policy.json")
DEFAULT_POLICY = {
    "min_confidence": 0.75,
    "require_crop_agreement": True,
    "min_crop_confidence": 0.8,
    "verify_crop_with_plantnet": True,
    "capsicum_needs_plantnet": True,
}


def answer_policy():
    """The answer policy: answer_policy.json over DEFAULT_POLICY (read on every call, so edits apply at once)."""
    policy = dict(DEFAULT_POLICY)
    try:
        with open(ANSWER_POLICY_FILE, "r", encoding="utf-8") as file:
            policy.update({k: v for k, v in json.load(file).items() if k in DEFAULT_POLICY})
    except (OSError, ValueError):
        pass
    return policy


# Set LOAD_CROP_MODEL=0 to skip the crop model.
LOAD_CROP_MODEL = os.environ.get("LOAD_CROP_MODEL", "1") != "0"

# Model class name -> treatments.json key.
MODEL_TO_TREATMENT_LABEL = {
    "Bacterial Leaf Blight": "Rice___Bacterial_Leaf_Blight",
    "Brown Spot": "Rice___Brown_Spot",
    "Chilli __Whitefly": "Chilli___Whitefly",
    "Chilli __Yellowish": "Chilli___Yellowish",
    "Chilli__Anthracnos": "Chilli___Anthracnose",
    "Chilli__Damping_Off": "Chilli___Damping_Off",
    "Chilli__Leaf_Curl_Virus": "Chilli___Leaf_Curl_Virus",
    "Chilli__Leaf_Spot": "Chilli___Leaf_Spot",
    "Chilli__Veinal_Mottle_Virus": "Chilli___Veinal_Mottle_Virus",
    "Chilli___healthy": "Chilli___healthy",
    "Healthy Rice Leaf": "Rice___healthy",
    "Leaf Blast": "Rice___Leaf_Blast",
    "Leaf scald": "Rice___Leaf_scald",
    "Pepper__bell___Bacterial_spot": "Pepper,_bell___Bacterial_spot",
    "Pepper__bell___healthy": "Pepper,_bell___healthy",
    "Potato___Early_blight": "Potato___Early_blight",
    "Potato___Late_blight": "Potato___Late_blight",
    "Potato___healthy": "Potato___healthy",
    "Sheath Blight": "Rice___Sheath_Blight",
    "Tomato_Bacterial_spot": "Tomato___Bacterial_spot",
    "Tomato_Early_blight": "Tomato___Early_blight",
    "Tomato_Late_blight": "Tomato___Late_blight",
    "Tomato_Leaf_Mold": "Tomato___Leaf_Mold",
    "Tomato_Septoria_leaf_spot": "Tomato___Septoria_leaf_spot",
    "Tomato_Spider_mites_Two_spotted_spider_mite": (
        "Tomato___Spider_mites Two-spotted_spider_mite"
    ),
    "Tomato__Target_Spot": "Tomato___Target_Spot",
    "Tomato__Tomato_YellowLeaf__Curl_Virus": (
        "Tomato___Tomato_Yellow_Leaf_Curl_Virus"
    ),
    "Tomato__Tomato_mosaic_virus": "Tomato___Tomato_mosaic_virus",
    "Tomato_healthy": "Tomato___healthy",
}

TOP_K = 3


class LowQualityImageError(ValueError):
    """Raised when an uploaded image cannot be read or classified."""


class UnsupportedLeafError(LowQualityImageError):
    """The photo is a leaf, but not of one of the supported plants.

    The API then tries to name the plant (``plant_id.py``) instead of only
    turning the photo away.
    """


class NotSureError(LowQualityImageError):
    """The photo is a supported leaf, but the model is not sure enough of one answer.

    ``top`` holds the model's best guesses (``label`` and ``confidence``), so the app can show a
    second opinion (the top two side by side) instead of only asking for a new photo.
    """

    def __init__(self, message, top=None, reason="low_confidence"):
        super().__init__(message)
        self.top = list(top or [])
        # Why: "low_confidence", "crop_disagrees" (the crop model names another plant) or "plant_mismatch" (Pl@ntNet).
        self.reason = reason


class _TfliteModel:
    """One LiteRT interpreter; calls are serialised because it is not thread-safe.

    A model may have a second output, its feature vector (the disease model, for
    the unsupported-leaf check). The class probabilities are the smaller output.
    """

    def __init__(self, path, feature_size=None):
        from ai_edge_litert.interpreter import Interpreter

        self._interpreter = Interpreter(model_path=str(path), num_threads=1)
        self._interpreter.allocate_tensors()
        self._input = self._interpreter.get_input_details()[0]["index"]
        outputs = sorted(self._interpreter.get_output_details(), key=lambda o: int(o["shape"][-1]))
        self._output = outputs[0]["index"]
        self.num_classes = int(outputs[0]["shape"][-1])
        self._features = outputs[-1]["index"] if len(outputs) > 1 else None
        self._lock = threading.Lock()

    @property
    def has_features(self):
        return self._features is not None

    def __call__(self, batch):
        return self.run(batch)[0]

    def run(self, batch):
        """(probabilities, features or None) for one image."""
        with self._lock:
            self._interpreter.set_tensor(self._input, batch)
            self._interpreter.invoke()
            probs = self._interpreter.get_tensor(self._output)[0].copy()
            feats = (self._interpreter.get_tensor(self._features)[0].copy()
                     if self._features is not None else None)
            return probs, feats


_lock = threading.Lock()
_state = {}


def _read_names(path):
    with open(path, "r", encoding="utf-8") as file:
        return json.load(file)


def _load_models():
    """Load the models once and cache them for later requests."""
    if _state:
        return _state

    with _lock:
        if _state:
            return _state

        disease_names = _read_names(DISEASE_NAMES_FILE)
        unmapped = [n for n in disease_names if n not in MODEL_TO_TREATMENT_LABEL]
        if unmapped:
            raise RuntimeError(f"No treatments.json label for classes: {unmapped}")

        disease_model = _TfliteModel(DISEASE_MODEL_FILE)
        if disease_model.num_classes != len(disease_names):
            raise RuntimeError("Disease model output size does not match its class names.")

        crop_model = crop_names = None
        if LOAD_CROP_MODEL and CROP_MODEL_FILE.exists():
            crop_names = _read_names(CROP_NAMES_FILE)
            crop_model = _TfliteModel(CROP_MODEL_FILE)

        decision = _read_names(DECISION_FILE) if DECISION_FILE.exists() else {}
        gate_model = gate_names = None
        if decision.get("use_gate") and GATE_MODEL_FILE.exists():
            gate_names = _read_names(GATE_NAMES_FILE)
            gate_model = _TfliteModel(GATE_MODEL_FILE)
        openset = None
        if decision.get("use_openset") and disease_model.has_features:
            o = decision["openset"]
            if o["classes"] != disease_names:
                raise RuntimeError("decision.json open-set classes do not match the disease model.")
            openset = {
                "centroids": np.asarray(o["centroids"], dtype=np.float32),
                "thresholds": np.asarray(o["thresholds"], dtype=np.float32),
            }

        _state.update(
            disease_model=disease_model,
            disease_names=disease_names,
            crop_model=crop_model,
            crop_names=crop_names,
            gate_model=gate_model,
            gate_names=gate_names,
            decision=decision,
            openset=openset,
        )
        return _state


def warm_up():
    """Load the models and run one dummy prediction (optional, at startup)."""
    state = _load_models()
    dummy = np.zeros((1, *INPUT_SIZE, 3), dtype=np.float32)
    state["disease_model"](dummy)
    if state["crop_model"] is not None:
        state["crop_model"](dummy)
    if state["gate_model"] is not None:
        state["gate_model"](dummy)


def _preprocess(image_bytes):
    try:
        with Image.open(io.BytesIO(image_bytes)) as image:
            image = ImageOps.exif_transpose(image)  # Respect phone rotation.
            if LEAF_CROP:
                image = crop_to_leaf(image)
            rgb = image.convert("RGB").resize(INPUT_SIZE, Image.BILINEAR)
    except (UnidentifiedImageError, OSError) as error:
        raise LowQualityImageError(
            "The uploaded file is not a readable image."
        ) from error

    pixels = np.asarray(rgb, dtype=np.float32)
    if PREPROCESSING == "mobilenet_v2":
        pixels = pixels / 127.5 - 1.0
    elif PREPROCESSING == "unit":
        pixels = pixels / 255.0
    return pixels[np.newaxis, ...].astype(np.float32)


def _crop_of(label):
    return label.split("___", 1)[0].replace(",_bell", "")


def predict_leaf(image_bytes, strict=True):
    """Classify a leaf image with the trained model.

    Args:
        image_bytes: Raw bytes of a JPEG, PNG or WebP image.

    Returns:
        A dict with ``label`` (a key in ``treatments.json``), ``confidence``
        between 0 and 1, ``model_version`` and ``details`` (top predictions
        and the crop model's opinion).

    Raises:
        LowQualityImageError: If the image is empty or unreadable.

    ``strict=False`` (gallery photos, which can't be retaken): the leaf checks still run, but only
    decision.json's own confidence bar applies, not the stricter answer policy or the crop agreement.
    """
    if not image_bytes:
        raise LowQualityImageError("The uploaded image is empty.")

    batch = _preprocess(image_bytes)
    state = _load_models()
    decision = state["decision"]
    checks = {}

    # 1. Is it a leaf we support at all?
    if USE_LEAF_CHECKS and state["gate_model"] is not None:
        gate_probs = state["gate_model"](batch)
        gate_names = state["gate_names"]
        not_supported = 1.0 - float(gate_probs[gate_names.index("supported_leaf")])
        checks["gate"] = {n: round(float(p), 4) for n, p in zip(gate_names, gate_probs)}
        if not_supported >= float(decision["gate"]["threshold_not_supported"]):
            kind = gate_names[int(np.argmax(gate_probs))]
            if kind == "not_leaf":
                raise LowQualityImageError(NOT_A_LEAF_MESSAGE)
            raise UnsupportedLeafError(UNSUPPORTED_LEAF_MESSAGE)

    probs, features = state["disease_model"].run(batch)
    order = np.argsort(probs)[::-1]
    names = state["disease_names"]

    top = [
        {
            "label": MODEL_TO_TREATMENT_LABEL[names[i]],
            "confidence": round(float(probs[i]), 4),
        }
        for i in order[:TOP_K]
    ]
    best = top[0]

    # 2. Is it close enough to the leaves of the class the model picked?
    if USE_LEAF_CHECKS and state["openset"] is not None and features is not None:
        f = features / (np.linalg.norm(features) + 1e-12)
        k = int(order[0])
        distance = 1.0 - float(np.dot(f, state["openset"]["centroids"][k]))
        checks["openset_distance"] = round(distance, 4)
        if distance > float(state["openset"]["thresholds"][k]):
            raise UnsupportedLeafError(UNSUPPORTED_LEAF_MESSAGE)

    # 3. Is the model sure enough? The stricter of decision.json's threshold and the answer policy.
    policy = answer_policy() if USE_LEAF_CHECKS and strict else {}
    min_conf = max(float(decision.get("confidence_threshold") or 0.0), float(policy.get("min_confidence") or 0.0)) if USE_LEAF_CHECKS else None
    if min_conf is not None and best["confidence"] < min_conf:
        raise NotSureError(NOT_SURE_MESSAGE, top)

    details = {"method": "tflite-mobilenetv2", "top_predictions": top}
    if checks:
        details["checks"] = checks

    if state["crop_model"] is not None:
        crop_probs = state["crop_model"](batch)
        crop_index = int(np.argmax(crop_probs))
        crop = state["crop_names"][crop_index]
        details["crop"] = {
            "label": crop,
            "confidence": round(float(crop_probs[crop_index]), 4),
            "agrees_with_disease_model": crop == _crop_of(best["label"]),
        }
        # 4. The separate crop model must name the same plant, and be sure of it.
        if policy.get("require_crop_agreement") and (
            not details["crop"]["agrees_with_disease_model"]
            or details["crop"]["confidence"] < float(policy.get("min_crop_confidence") or 0.0)
        ):
            raise NotSureError(NOT_SURE_MESSAGE, top, reason="crop_disagrees")

    return {
        "label": best["label"],
        "confidence": min(max(best["confidence"], 0.0), 1.0),
        "model_version": MODEL_VERSION,
        "details": details,
    }
